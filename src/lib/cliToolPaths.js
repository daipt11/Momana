import path from "path";
import { getSettings } from "@/lib/db";
import { expandHome } from "@/lib/skills/paths.js";
import { CLI_TOOL_DEFAULT_DIRS } from "@/shared/constants/cliTools";

export { CLI_TOOL_DEFAULT_DIRS };

const MAX_PATH_LENGTH = 1024;

/** Returns the absolute config dir for a tool, honoring the user's override. */
export async function getCliToolDir(toolId) {
  const custom = (await getSettings()).cliToolPaths?.[toolId];
  return path.resolve(expandHome(custom || CLI_TOOL_DEFAULT_DIRS[toolId]));
}

/** True when the user moved this tool off its default dir. */
export async function hasCustomCliToolDir(toolId) {
  return Boolean((await getSettings()).cliToolPaths?.[toolId]);
}

/**
 * Validates a cliToolPaths patch from the dashboard. Empty string drops the override.
 * Throws Error(msg) on bad input so the settings route can answer 400.
 */
export function normalizeCliToolPaths(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("cliToolPaths must be an object");
  const out = {};
  for (const [toolId, raw] of Object.entries(input)) {
    if (!Object.hasOwn(CLI_TOOL_DEFAULT_DIRS, toolId)) throw new Error(`Unknown CLI tool: ${toolId}`);
    if (typeof raw !== "string") throw new Error(`Path for ${toolId} must be a string`);
    const value = raw.trim();
    if (!value) continue;
    if (value.length > MAX_PATH_LENGTH || value.includes("\0")) throw new Error(`Invalid path for ${toolId}`);
    if (!path.isAbsolute(expandHome(value))) throw new Error(`Path for ${toolId} must be absolute or start with ~/`);
    out[toolId] = value;
  }
  return out;
}
