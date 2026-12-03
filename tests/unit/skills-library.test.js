import fs from "node:fs/promises";
import path from "node:path";
import { expect, it } from "vitest";
import { useSkillsFixture, writeSkill } from "./skills-fixture.js";
import {
  createSkill, deleteSkillFile, importFromPath, importUpload, listLibrary, moveToBackup,
  readSkillFile, writeSkillFile,
} from "@/lib/skills/library.js";

const fixture = useSkillsFixture();

it("returns an empty library for a missing directory", async () => {
  await expect(listLibrary(fixture.library)).resolves.toEqual([]);
});

it("lists visible skill folders with frontmatter or folder-name fallbacks", async () => {
  await writeSkill(fixture.library, "one", "---\nname: First\ndescription: Hello\n---\n");
  await writeSkill(fixture.library, "two");
  await writeSkill(fixture.library, ".hidden");
  await fs.mkdir(path.join(fixture.library, "empty"));
  expect(await listLibrary(fixture.library)).toEqual([
    expect.objectContaining({ name: "one", displayName: "First", description: "Hello" }),
    expect.objectContaining({ name: "two", displayName: "two", description: "" }),
  ]);
});

it("creates a scaffold and rejects a duplicate", async () => {
  await createSkill(fixture.library, { name: "foo", description: "Example" });
  expect(await fs.readFile(path.join(fixture.library, "foo", "SKILL.md"), "utf8")).toContain("name: foo");
  await expect(createSkill(fixture.library, { name: "foo" })).rejects.toMatchObject({ code: "EXISTS" });
});

it("refuses escaping paths and symlinked files or directories on write", async () => {
  const dir = await writeSkill(fixture.library, "foo");
  await fs.symlink("SKILL.md", path.join(dir, "alias"));
  await fs.mkdir(path.join(dir, "sub"));
  await fs.symlink("sub", path.join(dir, "linked"), "dir");
  for (const file of ["../outside", "alias", "linked/file"]) {
    await expect(writeSkillFile(dir, file, "oops")).rejects.toMatchObject({ code: "INVALID_PATH" });
  }
  await writeSkillFile(dir, "docs/a.md", "ok");
  await expect(readSkillFile(dir, "docs/a.md")).resolves.toEqual({ size: 2, content: "ok" });
});

it("preserves the root SKILL.md on delete", async () => {
  const dir = await writeSkill(fixture.library, "foo");
  await expect(deleteSkillFile(dir, "./SKILL.md")).rejects.toMatchObject({ code: "INVALID_PATH" });
  await expect(readSkillFile(dir, "SKILL.md")).resolves.toMatchObject({ content: "# Skill" });
});

it("reports large and binary files without returning their contents", async () => {
  const dir = await writeSkill(fixture.library, "foo");
  const size = 1024 * 1024 + 1;
  await fs.writeFile(path.join(dir, "large"), Buffer.alloc(size));
  await fs.writeFile(path.join(dir, "binary"), Buffer.from([1, 0, 2]));
  await expect(readSkillFile(dir, "large")).resolves.toEqual({ size, tooLarge: true });
  await expect(readSkillFile(dir, "binary")).resolves.toEqual({ size: 3, binary: true });
});

it("copies a server skill while rejecting non-skills, library paths and escaping symlinks", async () => {
  const origin = await writeSkill(fixture.home, "foo");
  await expect(importFromPath(fixture.library, origin)).resolves.toBe("foo");
  await expect(fs.readFile(path.join(origin, "SKILL.md"), "utf8")).resolves.toBe("# Skill");
  await expect(fs.readFile(path.join(fixture.library, "foo", "SKILL.md"), "utf8")).resolves.toBe("# Skill");
  for (const from of [fixture.data, path.join(fixture.library, "foo")]) {
    await expect(importFromPath(fixture.library, from, "bar")).rejects.toMatchObject({ code: "INVALID_PATH" });
  }
  await fs.symlink(fixture.home, path.join(origin, "escape"), "dir");
  await expect(importFromPath(fixture.library, origin, "bar")).rejects.toMatchObject({ code: "INVALID_PATH" });
  expect(await fs.readdir(fixture.library)).toEqual(["foo"]);
});

it("strips one shared upload folder and enforces the file count limit", async () => {
  const files = [
    { path: "original/SKILL.md", data: Buffer.from("# Upload") },
    { path: "original/docs/a.md", data: Buffer.from("Notes") },
  ];
  await importUpload(fixture.library, "uploaded", files);
  await expect(readSkillFile(path.join(fixture.library, "uploaded"), "docs/a.md")).resolves.toMatchObject({ content: "Notes" });
  await expect(importUpload(fixture.library, "too-many", [
    ...files, ...Array.from({ length: 199 }, (_, i) => ({ path: `original/f${i}`, data: Buffer.alloc(0) })),
  ])).rejects.toMatchObject({ code: "LIMIT_EXCEEDED" });
});

it("moves the original into a unique backup under DATA_DIR", async () => {
  const original = await writeSkill(fixture.library, "foo", "First");
  const backup = await moveToBackup(original, "foo");
  expect(path.dirname(backup)).toBe(path.join(fixture.data, "skill-backups"));
  await expect(fs.lstat(original)).rejects.toMatchObject({ code: "ENOENT" });
  await writeSkill(fixture.library, "foo", "Second");
  const secondBackup = await moveToBackup(original, "foo");
  expect(secondBackup).not.toBe(backup);
  await expect(fs.readFile(path.join(backup, "SKILL.md"), "utf8")).resolves.toBe("First");
});

it("does not modify a file outside the skill through a hard link", async () => {
  const dir = await writeSkill(fixture.library, "foo");
  const outside = path.join(fixture.home, "outside");
  await fs.writeFile(outside, "original");
  await fs.link(outside, path.join(dir, "linked-file"));

  await writeSkillFile(dir, "linked-file", "updated");
  await expect(fs.readFile(outside, "utf8")).resolves.toBe("original");
  await expect(fs.readFile(path.join(dir, "linked-file"), "utf8")).resolves.toBe("updated");
});
