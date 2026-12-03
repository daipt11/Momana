import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  addSkillTarget, deleteSkillSource, getSettings, getSkillSecret, getSkillSource,
  listSkillSources, listSkillTargets, removeSkillTarget, renameSkillSource, setSkillSecret, updateSkillsLibraryDir, upsertSkillSource,
} from "@/lib/db/index.js";
import { SKILL_AGENT_PRESETS } from "@/shared/constants/skillAgents.js";
import { SkillsError } from "./errors.js";
import { hashSkillDir } from "./hash.js";
import {
  createSkill, deleteSkillFile, getSkillDir, hasSkillFile, importFromPath, importUpload, listLibrary, listSkillFiles,
  moveSkillEntry, moveToBackup, readSkillFile, renameSkillDir, withTempSkillDir, writeSkillFile,
} from "./library.js";
import { adoptEntry, getLinkState, linkSkill, removeLink, repointLinks, scanTarget, unlinkSkill } from "./links.js";
import { readSkillLock } from "./lock.js";
import { expandHome, lstatOrNull, realpathForMissing, validateDirSetting, validateSkillName, validateTargetPath } from "./paths.js";
import { downloadSkill, getRepoTree, listRepoSkills, parseRepoInput } from "./remote.js";

const operationQueue = Symbol.for("momana.skills.operations");
const LINK_TYPE = process.platform === "win32" ? "junction" : "dir";
const GLOBAL_TARGET_DIR = "~/.agents/skills";

function serialized(operation, ...args) {
  const previous = globalThis[operationQueue] ?? Promise.resolve();
  const result = previous.then(() => operation(...args));
  globalThis[operationQueue] = result.catch(() => {});
  return result;
}

function invalid(message) {
  return new SkillsError("INVALID_PATH", message);
}

function notFound(message) {
  return new SkillsError("NOT_FOUND", message, 404);
}

function conflict(message) {
  return new SkillsError("CONFLICT", message, 409);
}

async function directorySetting(input) {
  const absolute = validateDirSetting(input);
  try {
    const real = await realpathForMissing(absolute);
    validateDirSetting(real);
    if (path.relative(await realpathForMissing(os.homedir()), real) === "") throw invalid("Cannot use the home directory");
    const stat = await lstatOrNull(real);
    if (stat && !stat.isDirectory()) throw invalid("Expected a directory");
    return { absolute, real, exists: Boolean(stat) };
  } catch (error) {
    if (["ENOENT", "ENOTDIR", "ELOOP"].includes(error.code)) throw invalid("Invalid directory or symlink");
    throw error;
  }
}

async function targetDirectory(targetPath, libraryDir) {
  const target = await directorySetting(validateTargetPath(targetPath, libraryDir));
  validateTargetPath(target.real, await realpathForMissing(libraryDir));
  return target.absolute;
}

export async function getLibraryDir() {
  return (await directorySetting((await getSettings()).skillsLibraryDir)).absolute;
}

function getGithubToken() {
  return getSkillSecret("githubToken");
}

async function sourceStatus(source, dir) {
  if (!source) return "untracked";
  if (source.remoteTreeSha === "missing") return "source-missing";
  const modified = source.localHash && source.localHash !== await hashSkillDir(dir);
  const update = source.remoteTreeSha && source.remoteTreeSha !== source.installedTreeSha;
  if (modified && update) return "modified+update-available";
  if (modified) return "modified";
  if (update) return "update-available";
  return source.checkedAt ? "up-to-date" : "unknown";
}

async function recordLocalSource(name, dir, sourceType, lockEntry) {
  await upsertSkillSource({
    name, sourceType: lockEntry ? "github" : sourceType, localHash: await hashSkillDir(dir),
    repo: lockEntry?.repo ?? null, ref: null, skillPath: lockEntry?.skillPath ?? null,
    installedTreeSha: lockEntry?.treeSha ?? null, installedCommit: null, remoteTreeSha: null,
    checkedAt: null, installedAt: new Date().toISOString(), updatedAt: null,
  });
}

async function adoptUntracked(skills, lock, sources) {
  let adopted = 0;
  for (const { name, dir } of skills) {
    if (!lock.has(name) || sources.has(name)) continue;
    await recordLocalSource(name, dir, "local", lock.get(name));
    sources.set(name, await getSkillSource(name));
    adopted++;
  }
  return adopted;
}

async function librarySnapshot(libraryDir) {
  const [skills, lock, rows] = await Promise.all([listLibrary(libraryDir), readSkillLock(), listSkillSources()]);
  const sources = new Map(rows.map((row) => [row.name, row]));
  const adopted = await adoptUntracked(skills, lock, sources);
  return { skills, lock, sources, adopted };
}

export function adoptFromLock() {
  return serialized(async () => (await librarySnapshot(await getLibraryDir())).adopted);
}

export function getOverview() {
  return serialized(async () => {
    const libraryDir = await getLibraryDir();
    const { skills, lock, sources } = await librarySnapshot(libraryDir);
    const names = skills.map(({ name }) => name);
    const scans = await scanTargets(libraryDir, names);
    const targets = scans.map(({ states, ...target }) => ({
      ...target, broken: Object.keys(states).filter((name) => states[name] === "broken"),
    }));
    const overview = [];
    for (const { name, displayName, description, dir } of skills) {
      const source = sources.get(name) ?? null;
      overview.push({
        name, displayName, description, source,
        status: await sourceStatus(source, dir),
        lockTracked: lock.has(name),
        links: Object.fromEntries(scans.map(({ id, states }) => [id, states[name]])),
      });
    }
    return { libraryDir, libraryExists: Boolean(await lstatOrNull(libraryDir)), skills: overview, targets };
  });
}

async function ensureGlobalTarget(libraryDir) {
  const globalPath = expandHome(GLOBAL_TARGET_DIR);
  const [realGlobal, realLibrary] = await Promise.all([
    realpathForMissing(globalPath),
    realpathForMissing(libraryDir),
  ]);
  if (path.relative(realGlobal, realLibrary) === "") return;
  const targets = await listSkillTargets();
  for (const target of targets) {
    if (target.path === globalPath || path.relative(realGlobal, await realpathForMissing(target.path)) === "") return;
  }
  await addSkillTarget({ name: "Global (all agents)", kind: "agent", agentId: "global", path: globalPath });
}

async function scanTargets(libraryDir, names) {
  await ensureGlobalTarget(libraryDir);
  const scans = [];
  for (const target of await listSkillTargets()) {
    const dir = await targetDirectory(target.path, libraryDir);
    scans.push({ ...target, ...await scanTarget(libraryDir, dir, names) });
  }
  return scans;
}

async function loadRepo(input, ref) {
  const parsed = parseRepoInput(input);
  const tree = await getRepoTree({ ...parsed, ref: ref ?? parsed.ref }, await getGithubToken());
  return { ...parsed, ...tree };
}

export async function browseRepo(input) {
  const { owner, repo, ref, commitSha, path: prefix, truncated, entries } = await loadRepo(input);
  const snapshot = await serialized(async () => librarySnapshot(await getLibraryDir()));
  const fullRepo = `${owner}/${repo}`.toLowerCase();
  const installed = new Set();
  for (const { name } of snapshot.skills) {
    const source = snapshot.sources.get(name);
    if (source?.sourceType === "github" && source.repo?.toLowerCase() === fullRepo) installed.add(source.skillPath);
  }
  const skills = listRepoSkills({ repo, entries })
    .filter(({ skillPath }) => !prefix || skillPath === prefix || skillPath.startsWith(prefix + "/"))
    .map((skill) => ({ ...skill, installed: installed.has(skill.skillPath) }));
  return { owner, repo, ref, commitSha, skills, truncated };
}

function findRemoteSkill(tree, skillPath) {
  return listRepoSkills(tree).find((skill) => skill.skillPath === skillPath);
}

function remoteTreeSha(tree, skill) {
  const sha = skill.skillPath ? skill.treeSha : tree.rootTreeSha;
  if (typeof sha !== "string" || !sha) throw new SkillsError("UPSTREAM", "GitHub did not return a skill tree hash", 502);
  return sha;
}

async function installRemote(libraryDir, tree, skill, name, { replace, verify, installedAt } = {}) {
  const dest = path.join(libraryDir, name);
  const alreadyExists = () => new SkillsError("EXISTS", "A library entry already exists with this name", 409);
  if (!replace && await lstatOrNull(dest)) throw alreadyExists();
  const sha = remoteTreeSha(tree, skill);
  return withTempSkillDir(libraryDir, async (temp) => {
    await downloadSkill({ ...tree, skillPath: skill.skillPath }, temp);
    if (!(await hasSkillFile(temp))) throw notFound("Downloaded skill has no SKILL.md");
    const localHash = await hashSkillDir(temp);
    await fs.mkdir(libraryDir, { recursive: true });
    await verify?.();
    let backup = null;
    if (await lstatOrNull(dest)) {
      if (!replace) throw alreadyExists();
      backup = await moveToBackup(dest, name);
    }
    let published = false;
    try {
      await moveSkillEntry(temp, dest);
      published = true;
      const now = new Date().toISOString();
      await upsertSkillSource({
        name, sourceType: "github", repo: `${tree.owner}/${tree.repo}`, ref: tree.ref, skillPath: skill.skillPath,
        installedTreeSha: sha, installedCommit: tree.commitSha, localHash, remoteTreeSha: sha,
        installedAt: installedAt ?? now, checkedAt: now, updatedAt: now,
      });
    } catch (error) {
      if (published) await moveSkillEntry(dest, temp);
      if (backup) await moveSkillEntry(backup, dest);
      throw error;
    }
    return { name, backup };
  });
}

export function installFromGithub({ repo, ref, skillPath, name, replace }) {
  return serialized(async () => {
    if (replace !== undefined && typeof replace !== "boolean") throw invalid("Replace must be a boolean");
    const libraryDir = await getLibraryDir();
    const tree = await loadRepo(repo, ref);
    const skill = findRemoteSkill(tree, skillPath ?? tree.path ?? "");
    if (!skill) throw notFound("Skill not found in repository");
    const skillName = validateSkillName(name ?? skill.name);
    await installRemote(libraryDir, tree, skill, skillName, { replace });
    return { name: skillName };
  });
}

export function checkUpdates(names) {
  return serialized(async () => {
    if (names !== undefined && !Array.isArray(names)) throw invalid("Names must be an array");
    const requested = names ? new Set(names.map(validateSkillName)) : null;
    const libraryDir = await getLibraryDir();
    const { skills, sources } = await librarySnapshot(libraryDir);
    const groups = new Map();
    for (const { name, dir } of skills) {
      const source = sources.get(name);
      if (source?.sourceType !== "github" || (requested && !requested.has(name))) continue;
      const key = JSON.stringify([source.repo?.toLowerCase(), source.ref]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ source, dir });
    }

    const results = [];
    let rateLimited = false;
    for (const group of groups.values()) {
      if (rateLimited) {
        results.push(...group.map(({ source }) => ({ name: source.name, error: "RATE_LIMIT" })));
        continue;
      }
      const { repo, ref } = group[0].source;
      let tree;
      try {
        tree = await loadRepo(repo, ref);
      } catch (error) {
        if (!(error instanceof SkillsError)) throw error;
        rateLimited = error.code === "RATE_LIMIT";
        results.push(...group.map(({ source }) => ({ name: source.name, error: error.code })));
        continue;
      }
      const remote = new Map(listRepoSkills(tree).map((skill) => [skill.skillPath, skill]));
      for (const { source, dir } of group) {
        const { name } = source;
        const skill = remote.get(source.skillPath);
        if (!skill && tree.truncated) {
          results.push({ name, error: "UPSTREAM" });
          continue;
        }
        let sha;
        try {
          sha = skill ? remoteTreeSha(tree, skill) : "missing";
        } catch (error) {
          results.push({ name, error: error.code });
          continue;
        }
        const next = await upsertSkillSource({ name, remoteTreeSha: sha, checkedAt: new Date().toISOString() });
        results.push({ name, status: await sourceStatus(next, dir) });
      }
    }
    return results;
  });
}

export function updateSkill(name, { force } = {}) {
  return serialized(async () => {
    if (force !== undefined && typeof force !== "boolean") throw invalid("Force must be a boolean");
    const libraryDir = await getLibraryDir();
    const dir = await getSkillDir(libraryDir, name);
    let source = await getSkillSource(name);
    if (!source) {
      await adoptUntracked([{ name, dir }], await readSkillLock(), new Map());
      source = await getSkillSource(name);
    }
    if (source?.sourceType !== "github") throw notFound("Skill has no GitHub source");
    const verify = async () => {
      if (!force && source.localHash && source.localHash !== await hashSkillDir(dir)) throw conflict("Local edits");
    };
    await verify();
    const tree = await loadRepo(source.repo, source.ref);
    const skill = findRemoteSkill(tree, source.skillPath);
    if (!skill) throw notFound("Skill not found in repository");
    const { backup } = await installRemote(libraryDir, tree, skill, name, {
      replace: true, verify, installedAt: source.installedAt,
    });
    return { backup };
  });
}

async function matchedTargetLinks(libraryDir, name, states) {
  const matches = [];
  for (const target of await listSkillTargets()) {
    const dir = await targetDirectory(target.path, libraryDir);
    if (states.includes(await getLinkState(libraryDir, dir, name))) matches.push(dir);
  }
  return matches;
}

// Callers check every target's state before detaching any link. Re-checking here would break
// chained links (agent -> ~/.agents/skills/<name> -> library): once the global link is gone the
// agent link no longer resolves into the library. removeLink still refuses anything but the
// same symlink that was checked.
async function detachTargetLink(libraryDir, dir, name, removed) {
  const entry = path.join(dir, name);
  const link = await fs.readlink(entry);
  await removeLink(dir, name, link);
  removed.push({ entry, link });
}

async function restoreLinks(removed) {
  for (const { entry, link } of removed) await fs.symlink(link, entry, LINK_TYPE);
}

export function renameSkill(from, to) {
  return serialized(async () => {
    validateSkillName(to);
    const libraryDir = await getLibraryDir();
    await getSkillDir(libraryDir, from);
    if (from === to) return { name: to };
    const targets = await matchedTargetLinks(libraryDir, from, ["linked"]);
    for (const target of targets) {
      if (await lstatOrNull(path.join(target, to))) throw conflict("A target already has an entry with the new name");
    }
    const removed = [];
    const created = [];
    let renamed = false;
    try {
      for (const target of targets) await detachTargetLink(libraryDir, target, from, removed);
      await renameSkillDir(libraryDir, from, to);
      renamed = true;
      for (const target of targets) {
        await linkSkill(libraryDir, target, to);
        created.push(target);
      }
      await renameSkillSource(from, to);
      return { name: to };
    } catch (error) {
      for (const target of created) await unlinkSkill(libraryDir, target, to);
      if (renamed) await renameSkillDir(libraryDir, to, from);
      await restoreLinks(removed);
      throw error;
    }
  });
}

export function deleteSkill(name) {
  return serialized(async () => {
    const libraryDir = await getLibraryDir();
    const dir = await getSkillDir(libraryDir, name);
    const targets = await matchedTargetLinks(libraryDir, name, ["linked", "broken"]);
    const removed = [];
    let backup;
    try {
      for (const target of targets) await detachTargetLink(libraryDir, target, name, removed);
      backup = await moveToBackup(dir, name);
      await deleteSkillSource(name);
      return { backup };
    } catch (error) {
      if (backup) await moveSkillEntry(backup, dir);
      await restoreLinks(removed);
      throw error;
    }
  });
}

export function createLibrarySkill(input) {
  return serialized(async () => {
    const library = await getLibraryDir();
    await createSkill(library, input);
    await recordLocalSource(input.name, path.join(library, input.name), "created");
    return { name: input.name };
  });
}

export function importLibrarySkill({ fromPath, name, files }) {
  return serialized(async () => {
    const library = await getLibraryDir();
    if (files) await importUpload(library, name, files);
    else name = await importFromPath(library, fromPath, name);
    await recordLocalSource(name, path.join(library, name), files ? "upload" : "local", (await readSkillLock()).get(name));
    return { name };
  });
}

export function getLibrarySkillFiles(name, relative = null) {
  return serialized(async () => {
    const dir = await getSkillDir(await getLibraryDir(), name);
    return relative === null ? listSkillFiles(dir) : readSkillFile(dir, relative);
  });
}

export function saveLibrarySkillFile(name, relative, content) {
  return serialized(async () => {
    await writeSkillFile(await getSkillDir(await getLibraryDir(), name), relative, content);
    return { success: true };
  });
}

export function deleteLibrarySkillFile(name, relative) {
  return serialized(async () => {
    await deleteSkillFile(await getSkillDir(await getLibraryDir(), name), relative);
    return { success: true };
  });
}

async function getTarget(id) {
  const target = (await listSkillTargets()).find((entry) => entry.id === id);
  if (!target) throw notFound("Target not found");
  return target;
}

export function getTargets() {
  return serialized(async () => {
    const libraryDir = await getLibraryDir();
    const scans = await scanTargets(libraryDir, []);
    const presets = await Promise.all(SKILL_AGENT_PRESETS.map(async (preset) => {
      const absolute = expandHome(preset.dir);
      const available = await fs.stat(expandHome(preset.detectDir)).then(
        (stat) => stat.isDirectory(),
        (error) => {
          if (["ENOENT", "ENOTDIR", "ELOOP"].includes(error.code)) return false;
          throw error;
        },
      );
      return { ...preset, path: absolute, available, added: scans.some((target) => target.path === absolute) };
    }));
    const targets = scans.map(({ states, ...target }) => ({
      ...target, broken: Object.keys(states).filter((name) => states[name] === "broken"),
    }));
    return { targets, presets };
  });
}

export function registerTarget({ name, kind, agentId, path: targetPath }) {
  return serialized(async () => {
    const preset = SKILL_AGENT_PRESETS.find((item) => item.id === agentId);
    if (!["agent", "project"].includes(kind) || typeof name !== "string" || !name.trim() ||
        (agentId != null && (!preset || kind !== "agent"))) throw invalid("Invalid target name, kind or agent");
    if (preset && (targetPath == null || targetPath === preset.dir)) targetPath = expandHome(preset.dir);
    if (typeof targetPath !== "string" || !path.isAbsolute(targetPath)) throw invalid("Target path must be absolute");
    const library = await getLibraryDir();
    const dir = await targetDirectory(targetPath, library);
    const real = await realpathForMissing(dir);
    for (const other of await listSkillTargets()) {
      if (path.relative(real, await realpathForMissing(other.path)) === "") {
        throw new SkillsError("EXISTS", "This target path is already registered", 409);
      }
    }
    if (preset) await fs.mkdir(dir, { recursive: true });
    return addSkillTarget({ name: name.trim(), kind, agentId, path: dir });
  });
}

export function forgetTarget(id, removeLinks) {
  return serialized(async () => {
    const { path: targetPath } = await getTarget(id);
    const removed = [];
    try {
      if (removeLinks) {
        const library = await getLibraryDir();
        const target = await targetDirectory(targetPath, library);
        const { states } = await scanTarget(library, target, (await listLibrary(library)).map(({ name }) => name));
        for (const [name, state] of Object.entries(states)) {
          if (["linked", "broken"].includes(state)) await detachTargetLink(library, target, name, removed);
        }
      }
      await removeSkillTarget(id);
      return { success: true };
    } catch (error) {
      await restoreLinks(removed);
      throw error;
    }
  });
}

export function toggleTargetLink({ name, targetId, on }) {
  return serialized(async () => {
    if (typeof on !== "boolean") throw invalid("On must be a boolean");
    const library = await getLibraryDir();
    const dir = await targetDirectory((await getTarget(targetId)).path, library);
    if (on) await linkSkill(library, dir, name);
    else if (await getLinkState(library, dir, name) !== "absent") await unlinkSkill(library, dir, name);
    return { success: true };
  });
}

export function removeTargetLink({ name, targetId }) {
  return serialized(async () => {
    const dir = await targetDirectory((await getTarget(targetId)).path, await getLibraryDir());
    await removeLink(dir, name);
    return { success: true };
  });
}

export function adoptTargetSkill(id, { name, resolution }) {
  return serialized(async () => {
    const library = await getLibraryDir();
    const dir = await targetDirectory((await getTarget(id)).path, library);
    const result = await adoptEntry(library, dir, name, resolution);
    if (resolution !== "keep-library" || !await getSkillSource(name)) {
      await recordLocalSource(name, path.join(library, name), "local", (await readSkillLock()).get(name));
    }
    return result;
  });
}

async function changeLibraryDir(newDir, { repointLinks: repoint, moveSkills }) {
  const next = await directorySetting(newDir);
  const previous = await directorySetting(await getLibraryDir());
  const targets = [];
  for (const target of await listSkillTargets()) targets.push(await targetDirectory(target.path, next.absolute));
  const changed = path.relative(previous.real, next.real) !== "";
  if (!changed) {
    await updateSkillsLibraryDir(newDir, false);
    return { moved: [], skipped: [], repointed: 0, left: 0 };
  }
  if (moveSkills) {
    const moved = [];
    const skipped = [];
    const skills = await listLibrary(previous.absolute);
    if (skills.length) await fs.mkdir(next.absolute, { recursive: true });
    for (const { name, dir } of skills) {
      const dest = path.join(next.absolute, name);
      if (await lstatOrNull(dest)) {
        skipped.push(name);
        continue;
      }
      try {
        await moveSkillEntry(dir, dest);
        moved.push(name);
      } catch (error) {
        const summary = moved.length ? `Moved ${moved.join(", ")} before failing on ${name}` : `Failed to move ${name}`;
        throw new SkillsError(error.code || "IO_ERROR", `${summary}: ${error.message}`, error.status || 500);
      }
    }
    const result = await repointLinks(previous.absolute, next.absolute, targets, () => updateSkillsLibraryDir(newDir, false));
    return { moved, skipped, ...result };
  }
  const save = () => updateSkillsLibraryDir(newDir, true);
  if (repoint) return { moved: [], skipped: [], ...(await repointLinks(previous.absolute, next.absolute, targets, save)) };
  await save();
  return { moved: [], skipped: [], repointed: 0, left: 0 };
}

export function setLibraryDir(newDir, options = {}) {
  return serialized(changeLibraryDir, newDir, options);
}

export async function getSkillSettings() {
  const { skillsLibraryDir: libraryDir } = await getSettings();
  return { libraryDir, libraryDirResolved: (await directorySetting(libraryDir)).absolute, hasGithubToken: Boolean(await getGithubToken()) };
}

export function saveSkillSettings({ libraryDir, repointLinks, moveSkills, githubToken }) {
  return serialized(async () => {
    if (repointLinks !== undefined && typeof repointLinks !== "boolean") throw invalid("Repoint links must be a boolean");
    if (moveSkills !== undefined && typeof moveSkills !== "boolean") throw invalid("Move skills must be a boolean");
    if (githubToken !== undefined && githubToken !== null &&
        (typeof githubToken !== "string" || !/^[!-~]{1,4096}$/.test(githubToken.trim()))) {
      throw invalid("GitHub token must be a non-empty string or null");
    }
    let libraryChange = null;
    if (libraryDir !== undefined) libraryChange = await changeLibraryDir(libraryDir, { repointLinks, moveSkills });
    if (githubToken !== undefined) await setSkillSecret("githubToken", githubToken?.trim() ?? null);
    return { ...(await getSkillSettings()), ...(libraryChange && { libraryChange }) };
  });
}
