import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getDataDir } from "../dataDir.js";
import { timestampSlug } from "../db/version.js";
import { SkillsError } from "./errors.js";

function unsafeWindowsName(name) {
  return process.platform === "win32" && (/[. ]$|[<>:"|?*]/.test(name) ||
    /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name));
}

export function validateSkillName(name) {
  if (typeof name !== "string" || !/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(name) || unsafeWindowsName(name)) {
    throw new SkillsError("INVALID_NAME", "Invalid skill name");
  }
  return name;
}

function invalidPath() {
  return new SkillsError("INVALID_PATH", "Invalid or unsafe path");
}

export function expandHome(input) {
  if (typeof input !== "string" || input.includes("\0")) throw invalidPath();
  if (input === "~") return os.homedir();
  return input.startsWith("~/") ? path.join(os.homedir(), input.slice(2)) : input;
}

export function isInside(root, absolute) {
  const relative = path.relative(root, absolute);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

export function resolveInside(root, relative) {
  if (typeof relative !== "string" || !relative || /[\\\0:]/.test(relative) ||
      path.isAbsolute(relative) ||
      relative.split("/").some((name) => name === ".." || (name !== "." && unsafeWindowsName(name)))) throw invalidPath();
  const absolute = path.resolve(root, relative);
  if (!isInside(root, absolute) || absolute === path.resolve(root)) throw invalidPath();
  return absolute;
}

export async function lstatOrNull(file) {
  try {
    return await fs.lstat(file);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export async function assertRealInside(root, absolute, { noSymlinks = false } = {}) {
  if (typeof absolute !== "string" || !path.isAbsolute(absolute) || absolute.includes("\0")) throw invalidPath();
  const resolvedRoot = path.resolve(root);
  if (!isInside(resolvedRoot, absolute)) throw invalidPath();
  const realRoot = await fs.realpath(resolvedRoot);
  let current = path.resolve(absolute);
  while (current !== resolvedRoot) {
    const stat = await lstatOrNull(current);
    if (stat) {
      if (noSymlinks && stat.isSymbolicLink()) throw invalidPath();
      let real;
      try {
        real = await fs.realpath(current);
      } catch (error) {
        if (error.code === "ENOENT" || error.code === "ELOOP") throw invalidPath();
        throw error;
      }
      if (!isInside(realRoot, real)) throw invalidPath();
      if (!noSymlinks) return;
    }
    current = path.dirname(current);
  }
}

export function validateDirSetting(input) {
  const expanded = expandHome(input);
  if (!path.isAbsolute(expanded)) throw invalidPath();
  const dir = path.resolve(expanded);
  if (dir === path.parse(dir).root || dir === path.resolve(os.homedir())) throw invalidPath();
  return dir;
}

export function validateTargetPath(input, libraryDir) {
  const target = validateDirSetting(input);
  if (path.relative(target, libraryDir) === "") throw invalidPath();
  return target;
}

export function getSkillBackupDir(name) {
  return path.join(getDataDir(), "skill-backups", `${validateSkillName(name)}-${timestampSlug()}`);
}

export async function realpathForMissing(absolute) {
  const parent = path.dirname(absolute);
  if (parent === absolute || await lstatOrNull(absolute)) return fs.realpath(absolute);
  return path.join(await realpathForMissing(parent), path.basename(absolute));
}
