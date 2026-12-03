import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { resolveInside, validateSkillName } from "./paths.js";
import { isGithubRepo } from "./remote.js";

export async function readSkillLock(homeDir = os.homedir()) {
  const entries = new Map();
  try {
    const file = path.join(homeDir, ".agents", ".skill-lock.json");
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.size > 5_000_000) return entries;
    const { version, skills } = JSON.parse(await fs.readFile(file, "utf8"));
    if (version !== 3 || !skills || typeof skills !== "object" || Array.isArray(skills)) return entries;
    for (const [name, skill] of Object.entries(skills)) {
      if (skill?.sourceType !== "github" || !isGithubRepo(skill.source) ||
          typeof skill.skillPath !== "string" || path.posix.basename(skill.skillPath) !== "SKILL.md") continue;
      try {
        validateSkillName(name);
        resolveInside(homeDir, skill.skillPath);
      } catch {
        continue;
      }
      const folder = path.posix.dirname(skill.skillPath);
      entries.set(name, {
        repo: skill.source,
        skillPath: folder === "." ? "" : folder,
        treeSha: typeof skill.skillFolderHash === "string" ? skill.skillFolderHash : null,
      });
    }
  } catch {
    return new Map();
  }
  return entries;
}
