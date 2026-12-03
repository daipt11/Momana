import fs from "node:fs/promises";
import path from "node:path";
import { SkillsError } from "./errors.js";
import { getSkillDir, hasSkillFile, importFromPath, moveSkillEntry, moveToBackup } from "./library.js";
import { isInside, lstatOrNull, realpathForMissing, validateSkillName } from "./paths.js";

const LINK_TYPE = process.platform === "win32" ? "junction" : "dir";

function conflict() {
  return new SkillsError("CONFLICT", "Target entry conflicts with the library", 409);
}

async function realpathOrNull(file) {
  try {
    return await fs.realpath(file);
  } catch (error) {
    if (["ENOENT", "ELOOP", "ENOTDIR"].includes(error.code)) return null;
    throw error;
  }
}

function isLibraryChild(library, absolute) {
  return path.relative(library, absolute) !== "" && isInside(library, absolute);
}

export async function getLinkState(libraryDir, targetDir, name) {
  const entry = path.join(targetDir, validateSkillName(name));
  const stat = await lstatOrNull(entry);
  if (!stat) return "absent";
  if (!stat.isSymbolicLink()) return "conflict";

  const realLibrary = await realpathOrNull(libraryDir);
  const actual = await realpathOrNull(entry);
  if (actual) {
    const expected = await realpathOrNull(path.join(libraryDir, name));
    return realLibrary && expected && isLibraryChild(realLibrary, actual) &&
      path.relative(actual, expected) === "" ? "linked" : "conflict";
  }

  const linkText = await fs.readlink(entry);
  const normalized = process.platform === "win32" ? linkText.replaceAll("\\", "/") : linkText;
  // A parent segment after a named directory may resolve across another symlink.
  if (normalized.replace(/^(?:(?:\.\.?\/)*)/, "").split("/").includes("..")) return "conflict";
  const linkPath = path.resolve(await fs.realpath(targetDir), linkText);
  try {
    const proposed = await realpathForMissing(linkPath);
    const library = realLibrary ?? await realpathForMissing(libraryDir);
    if (isLibraryChild(library, proposed)) return "broken";
  } catch (error) {
    if (!["ENOENT", "ELOOP", "ENOTDIR"].includes(error.code)) throw error;
  }
  return "conflict";
}

export async function scanTarget(libraryDir, targetDir, libraryNames) {
  const states = Object.fromEntries(libraryNames.map((name) => [name, "absent"]));
  let entries;
  try {
    entries = await fs.readdir(targetDir, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return { exists: false, states, unmanaged: [] };
    throw error;
  }

  const unmanaged = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const { name } = entry;
    try {
      validateSkillName(name);
    } catch {
      continue;
    }
    const state = await getLinkState(libraryDir, targetDir, name);
    if (Object.hasOwn(states, name) || state === "broken" || state === "linked") {
      states[name] = state;
    }
    if (["linked", "broken", "absent"].includes(state)) continue;
    const entryPath = path.join(targetDir, name);
    const info = { name, kind: entry.isDirectory() ? "dir" : "file", hasSkill: await hasSkillFile(entryPath) };
    if (entry.isSymbolicLink()) {
      info.kind = "symlink";
      const resolvedPath = await realpathOrNull(entryPath);
      if (resolvedPath) info.resolvedPath = resolvedPath;
    }
    unmanaged.push(info);
  }
  return { exists: true, states, unmanaged };
}

async function symlink(source, dest) {
  try {
    await fs.symlink(source, dest, LINK_TYPE);
  } catch (error) {
    if (error.code === "EEXIST") throw conflict();
    throw error;
  }
}

async function replaceLink(entry, source, oldText) {
  await removeLink(path.dirname(entry), path.basename(entry), oldText);
  try {
    await symlink(source, entry);
  } catch (error) {
    await symlink(oldText, entry).catch(() => {});
    throw error;
  }
}

export async function linkSkill(libraryDir, targetDir, name) {
  const source = await getSkillDir(libraryDir, name);
  const entry = path.join(targetDir, name);
  const original = await lstatOrNull(entry);
  const oldText = original?.isSymbolicLink() ? await fs.readlink(entry) : null;
  const state = await getLinkState(libraryDir, targetDir, name);
  if (state === "linked") return;
  if (state === "conflict") throw conflict();
  if (state === "broken") {
    if (oldText === null) throw conflict();
    await replaceLink(entry, source, oldText);
    return;
  }
  await fs.mkdir(targetDir, { recursive: true });
  await symlink(source, entry);
}

export async function unlinkSkill(libraryDir, targetDir, name) {
  const entry = path.join(targetDir, validateSkillName(name));
  if (!(await lstatOrNull(entry))?.isSymbolicLink()) throw conflict();
  const oldText = await fs.readlink(entry);
  const state = await getLinkState(libraryDir, targetDir, name);
  if (state !== "linked" && state !== "broken") throw conflict();
  await removeLink(targetDir, name, oldText);
}

export async function removeLink(targetDir, name, expectedText) {
  const entry = path.join(targetDir, validateSkillName(name));
  if (!(await lstatOrNull(entry))?.isSymbolicLink()) throw conflict();
  if (expectedText !== undefined && await fs.readlink(entry) !== expectedText) throw conflict();
  await fs.unlink(entry);
}

export async function adoptEntry(libraryDir, targetDir, name, resolution) {
  const entry = path.join(targetDir, validateSkillName(name));
  const dest = path.join(libraryDir, name);
  if (!["import", "keep-library", "keep-target"].includes(resolution) || !(await hasSkillFile(entry))) {
    throw new SkillsError("INVALID_PATH", "Adoption requires a skill folder and a valid resolution");
  }
  const state = await getLinkState(libraryDir, targetDir, name);
  if (state !== "conflict") throw conflict();
  const realEntry = await fs.realpath(entry);
  const realLibrary = await realpathForMissing(libraryDir);
  if (isInside(realLibrary, realEntry) || isInside(realEntry, realLibrary)) throw conflict();
  const existing = await lstatOrNull(dest);
  if (resolution === "import" && existing) throw conflict();
  if (resolution !== "import") await getSkillDir(libraryDir, name);

  const backups = [];
  const stat = await fs.lstat(entry);
  const oldText = stat.isSymbolicLink() ? await fs.readlink(entry) : null;
  let libraryBackup;
  let targetBackup;
  let imported = false;
  try {
    if (resolution === "keep-target") {
      libraryBackup = await moveToBackup(dest, name);
      backups.push(libraryBackup);
    }

    if (resolution === "keep-library") {
      if (oldText === null) {
        targetBackup = await moveToBackup(entry, name);
        backups.push(targetBackup);
      }
    } else if (oldText !== null) {
      await importFromPath(libraryDir, entry, name);
      imported = true;
    } else {
      await fs.mkdir(libraryDir, { recursive: true });
      await moveSkillEntry(entry, dest);
      imported = true;
    }

    if (oldText !== null) await replaceLink(entry, dest, oldText);
    else await symlink(dest, entry);
    return { backups };
  } catch (error) {
    if (imported && oldText !== null) await fs.rm(dest, { recursive: true });
    if (imported && oldText === null) await moveSkillEntry(dest, entry);
    if (targetBackup) await moveSkillEntry(targetBackup, entry);
    if (libraryBackup) await moveSkillEntry(libraryBackup, dest);
    throw error;
  }
}

export async function repointLinks(oldLibraryDir, newLibraryDir, targetDirs, commit) {
  const oldLibrary = await realpathOrNull(oldLibraryDir);
  const result = { repointed: 0, left: 0 };
  const changes = [];
  try {
    for (const target of oldLibrary ? targetDirs : []) {
      const entries = await fs.readdir(target, { withFileTypes: true }).catch((error) => {
        if (error.code === "ENOENT") return [];
        throw error;
      });
      for (const item of entries) {
        if (!item.isSymbolicLink()) continue;
        const entry = path.join(target, item.name);
        const oldText = await fs.readlink(entry);
        const current = await realpathOrNull(entry);
        let pointsToOldLibrary = Boolean(current && isLibraryChild(oldLibrary, current));
        if (!current) {
          try {
            pointsToOldLibrary = await getLinkState(oldLibraryDir, target, item.name) === "broken";
          } catch (error) {
            if (error.code !== "INVALID_NAME") throw error;
          }
        }
        if (!pointsToOldLibrary) continue;
        if (isInside(entry, newLibraryDir)) {
          result.left++;
          continue;
        }
        let next;
        try {
          next = await getSkillDir(newLibraryDir, item.name);
        } catch (error) {
          if (!["NOT_FOUND", "INVALID_NAME", "INVALID_PATH"].includes(error.code)) throw error;
          result.left++;
          continue;
        }
        await replaceLink(entry, next, oldText);
        changes.push({ entry, oldText, newText: await fs.readlink(entry) });
        result.repointed++;
      }
    }
    await commit?.();
    return result;
  } catch (error) {
    for (const { entry, oldText, newText } of changes.reverse()) {
      await replaceLink(entry, oldText, newText);
    }
    throw error;
  }
}
