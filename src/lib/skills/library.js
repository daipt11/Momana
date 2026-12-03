import { constants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { SkillsError } from "./errors.js";
import { parseFrontmatter, scaffoldSkillMd } from "./frontmatter.js";
import {
  assertRealInside, getSkillBackupDir, isInside, lstatOrNull, resolveInside, validateSkillName,
} from "./paths.js";

export const MAX_SKILL_FILES = 200;
export const MAX_SKILL_BYTES = 5_000_000;
const EDITOR_LIMIT = 1024 * 1024;

function existsError() {
  return new SkillsError("EXISTS", "A library entry already exists with this name", 409);
}

async function statOrNull(file) {
  try {
    return await fs.stat(file);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ELOOP" || error.code === "ENOTDIR") return null;
    throw error;
  }
}

export async function hasSkillFile(dir) {
  if (!(await statOrNull(dir))?.isDirectory()) return false;
  const file = path.join(dir, "SKILL.md");
  if (!(await statOrNull(file))?.isFile()) return false;
  try {
    await assertRealInside(dir, file);
    return true;
  } catch (error) {
    if (error.code === "INVALID_PATH") return false;
    throw error;
  }
}

export async function getSkillDir(libraryDir, name) {
  const dir = path.join(libraryDir, validateSkillName(name));
  const stat = await lstatOrNull(dir);
  if (!stat) throw new SkillsError("NOT_FOUND", "Skill not found", 404);
  await assertRealInside(libraryDir, dir);
  if ((stat.isSymbolicLink() && path.relative(await fs.realpath(libraryDir), await fs.realpath(dir)) === "") ||
      !(await hasSkillFile(dir))) throw new SkillsError("NOT_FOUND", "Skill not found", 404);
  return dir;
}

export async function listLibrary(libraryDir) {
  const entries = await fs.readdir(libraryDir, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const skills = [];
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    try {
      const dir = await getSkillDir(libraryDir, entry.name);
      const { content } = await readSkillFile(dir, "SKILL.md");
      const { name, description } = parseFrontmatter(content ?? "");
      skills.push({
        name: entry.name, displayName: name || entry.name, description: description || "",
        dir, isSymlink: entry.isSymbolicLink(),
      });
    } catch (error) {
      if (!["INVALID_NAME", "INVALID_PATH", "NOT_FOUND", "ENOENT"].includes(error.code)) throw error;
    }
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name));
}

export async function createSkill(libraryDir, { name, description }) {
  const dir = path.join(libraryDir, validateSkillName(name));
  if (description !== undefined && typeof description !== "string") {
    throw new SkillsError("INVALID_PATH", "Description must be text");
  }
  await fs.mkdir(libraryDir, { recursive: true });
  try {
    await fs.mkdir(dir);
  } catch (error) {
    if (error.code === "EEXIST") throw existsError();
    throw error;
  }
  try {
    await writeSkillFile(dir, "SKILL.md", scaffoldSkillMd({ name, description }));
  } catch (error) {
    await fs.rmdir(dir).catch(() => {});
    throw error;
  }
}

export async function renameSkillDir(libraryDir, from, to) {
  const source = await getSkillDir(libraryDir, from);
  const dest = path.join(libraryDir, validateSkillName(to));
  if (await lstatOrNull(dest)) throw existsError();
  await fs.rename(source, dest);
}

export async function moveSkillEntry(source, dest) {
  if (await lstatOrNull(dest)) throw existsError();
  try {
    await fs.rename(source, dest);
  } catch (error) {
    if (error.code !== "EXDEV") throw error;
    const stage = await fs.mkdtemp(path.join(path.dirname(dest), ".momana-skill-"));
    const copy = path.join(stage, "entry");
    try {
      await copyEntry(source, copy);
      if (await lstatOrNull(dest)) throw existsError();
      await fs.rename(copy, dest);
      await fs.rm(source, { recursive: true });
    } finally {
      await fs.rm(stage, { recursive: true, force: true });
    }
  }
}

export async function moveToBackup(srcDir, name) {
  const base = getSkillBackupDir(name);
  await fs.mkdir(path.dirname(base), { recursive: true });
  let backup = base;
  for (let suffix = 1; await lstatOrNull(backup); suffix++) backup = `${base}-${suffix}`;
  await moveSkillEntry(srcDir, backup);
  return backup;
}

export async function listSkillFiles(skillDir) {
  const files = [];
  async function walk(dir, prefix) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      const relative = prefix + entry.name;
      const stat = await fs.lstat(fullPath);
      if (stat.isSymbolicLink()) files.push({ path: relative, size: stat.size, isDir: false, isSymlink: true });
      if (stat.isFile() || stat.isDirectory()) {
        files.push({ path: relative, size: stat.size, isDir: stat.isDirectory() });
      }
      if (stat.isDirectory()) await walk(fullPath, relative + "/");
    }
  }
  await walk(skillDir, "");
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

export async function readSkillFile(skillDir, relative) {
  const file = resolveInside(skillDir, relative);
  await assertRealInside(skillDir, file);
  const stat = await statOrNull(file);
  if (!stat?.isFile()) throw new SkillsError("NOT_FOUND", "File not found", 404);
  if (stat.size > EDITOR_LIMIT) return { size: stat.size, tooLarge: true };
  const handle = await fs.open(await fs.realpath(file), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const buffer = Buffer.alloc(EDITOR_LIMIT + 1);
    const { bytesRead: size } = await handle.read(buffer);
    if (size > EDITOR_LIMIT) return { size: (await handle.stat()).size, tooLarge: true };
    if (buffer.subarray(0, Math.min(size, 8192)).includes(0)) return { size, binary: true };
    return { size, content: buffer.toString("utf8", 0, size) };
  } finally {
    await handle.close();
  }
}

export async function writeSkillFile(skillDir, relative, content) {
  const file = resolveInside(skillDir, relative);
  if (typeof content !== "string" && !Buffer.isBuffer(content)) {
    throw new SkillsError("INVALID_PATH", "File content is required");
  }
  const limit = typeof content === "string" ? EDITOR_LIMIT : MAX_SKILL_BYTES;
  if (Buffer.byteLength(content) > limit) throw new SkillsError("TOO_LARGE", "File is too large", 413);
  await assertRealInside(skillDir, file, { noSymlinks: true });
  const stat = await lstatOrNull(file);
  if (stat && !stat.isFile()) throw new SkillsError("INVALID_PATH", "Expected a regular file");
  const parent = path.dirname(file);
  await fs.mkdir(parent, { recursive: true });
  const temp = await fs.mkdtemp(path.join(parent, ".momana-edit-"));
  try {
    const staged = path.join(temp, "file");
    await fs.writeFile(staged, content);
    if (stat) await fs.chmod(staged, stat.mode & 0o777);
    await assertRealInside(skillDir, file, { noSymlinks: true });
    await fs.rename(staged, file);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

export async function deleteSkillFile(skillDir, relative) {
  const file = resolveInside(skillDir, relative);
  if (path.relative(skillDir, file).toLowerCase() === "skill.md") {
    throw new SkillsError("INVALID_PATH", "Cannot delete SKILL.md");
  }
  await assertRealInside(skillDir, path.dirname(file), { noSymlinks: true });
  const stat = await lstatOrNull(file);
  if (!stat) throw new SkillsError("NOT_FOUND", "File not found", 404);
  if (!stat.isFile() && !stat.isSymbolicLink()) throw new SkillsError("INVALID_PATH", "Expected a file");
  await fs.unlink(file);
}

function copyEntry(source, dest) {
  return fs.cp(source, dest, { recursive: true, dereference: false, verbatimSymlinks: true, force: false, errorOnExist: true });
}

export async function withTempSkillDir(libraryDir, operation) {
  const parent = path.dirname(libraryDir);
  await fs.mkdir(parent, { recursive: true });
  const temp = await fs.mkdtemp(path.join(parent, ".momana-skill-"));
  try {
    return await operation(temp);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

export async function importFromPath(libraryDir, fromPath, name) {
  if (typeof fromPath !== "string" || !path.isAbsolute(fromPath) || fromPath.includes("\0") ||
      !(await hasSkillFile(fromPath))) {
    throw new SkillsError("INVALID_PATH", "Source must be an absolute path to a folder with SKILL.md");
  }
  const source = await fs.realpath(fromPath);
  await fs.mkdir(libraryDir, { recursive: true });
  const realLibrary = await fs.realpath(libraryDir);
  if (isInside(realLibrary, source) || isInside(source, realLibrary)) {
    throw new SkillsError("INVALID_PATH", "Source and library folders must be separate");
  }
  const skillName = validateSkillName(name ?? path.basename(path.resolve(fromPath)));
  const dest = path.join(libraryDir, skillName);
  if (await lstatOrNull(dest)) throw existsError();
  await withTempSkillDir(libraryDir, async (temp) => {
    const copy = path.join(temp, "entry");
    await copyEntry(source, copy);
    for (const file of await listSkillFiles(copy)) {
      if (file.isSymlink) await assertRealInside(copy, resolveInside(copy, file.path));
    }
    await moveSkillEntry(copy, dest);
  });
  return skillName;
}

export function assertSkillLimits(count, size) {
  if (count > MAX_SKILL_FILES || size > MAX_SKILL_BYTES) {
    throw new SkillsError("LIMIT_EXCEEDED", "Skills are limited to 200 files and 5 MB", 413);
  }
}

export async function importUpload(libraryDir, name, files) {
  const dest = path.join(libraryDir, validateSkillName(name));
  assertSkillLimits(files.length, files.reduce((size, file) => size + file.data.length, 0));
  if (await lstatOrNull(dest)) throw existsError();
  await withTempSkillDir(libraryDir, async (temp) => {
    const paths = files.map((file) => {
      resolveInside(temp, file.path);
      return file.path.split("/");
    });
    const strip = paths.every((parts) => parts.length > 1 && parts[0] === paths[0]?.[0]);
    const seen = new Set();
    for (const [index, file] of files.entries()) {
      const relative = paths[index].slice(strip ? 1 : 0).join("/");
      const absolute = resolveInside(temp, relative);
      if (seen.has(absolute)) throw new SkillsError("INVALID_PATH", "Duplicate upload path");
      seen.add(absolute);
      await writeSkillFile(temp, relative, file.data);
    }
    if (!(await hasSkillFile(temp))) throw new SkillsError("INVALID_PATH", "Upload must contain SKILL.md");
    await fs.mkdir(libraryDir, { recursive: true });
    await moveSkillEntry(temp, dest);
  });
}
