import { Badge } from "@/shared/components";

const SKILLS_API = "/api/skills";

export function skillEndpoint(name) {
  return "/" + encodeURIComponent(name);
}

export function skillPage(name) {
  return "/dashboard/skills/" + encodeURIComponent(name);
}

export async function requestSkills(endpoint = "", { method = "GET", body, signal } = {}) {
  const json = body !== undefined && !(body instanceof FormData);
  const response = await fetch(SKILLS_API + endpoint, {
    method,
    signal,
    ...(json ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { body }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw Object.assign(new Error(data?.error || `Skills request failed (${response.status})`), { code: data?.code });
  }
  return data;
}

export function AgentBadge({ skill }) {
  const github = skill.source?.sourceType === "github";
  return (
    <Badge variant={github ? "neutral" : "success"} className={`shrink-0 rounded-sm! ${github ? "bg-surface-3!" : ""}`}>
      {github ? "GitHub" : "Local"}
    </Badge>
  );
}

export function findTargetPreset(presets, target) {
  return presets.find(({ id, path }) => target.agentId === id || target.path === path);
}

export function sortTargetsGlobalFirst(targets) {
  return [...targets].sort((a, b) => (b.agentId === "global") - (a.agentId === "global"));
}

export function agentReadsLibrary(presets, target, libraryDir) {
  const preset = findTargetPreset(presets, target);
  if (!preset?.readsAgentsDir) return false;
  const home = preset.path.slice(0, -preset.dir.slice(1).length);
  const windows = /^[a-z]:|^\\\\/i.test(home);
  return windows
    ? libraryDir.replaceAll("\\", "/").toLowerCase() === `${home.replaceAll("\\", "/").toLowerCase()}/.agents/skills`
    : libraryDir === `${home}/.agents/skills`;
}

export const AGENT_LIBRARY_WARNING = "This agent already loads ~/.agents/skills — every library skill is visible to it; linking here loads it twice.";
export const AGENT_GLOBAL_HINT = "Also sees every skill enabled in Global.";
export const LOCK_WARNING = "npx skills also tracks this skill; a later npx skills update/add may re-create or overwrite it.";
