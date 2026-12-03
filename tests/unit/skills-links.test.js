import fs from "node:fs/promises";
import path from "node:path";
import { expect, it } from "vitest";
import { useSkillsFixture, writeSkill } from "./skills-fixture.js";
import { hashSkillDir } from "@/lib/skills/hash.js";
import {
  adoptEntry, getLinkState, linkSkill, removeLink, repointLinks, scanTarget, unlinkSkill,
} from "@/lib/skills/links.js";

const fixture = useSkillsFixture();
const target = () => path.join(fixture.home, ".claude", "skills");

it("creates the missing target directory and a library symlink", async () => {
  const skill = await writeSkill(fixture.library, "foo");
  await linkSkill(fixture.library, target(), "foo");
  expect(await fs.realpath(path.join(target(), "foo"))).toBe(skill);
  await expect(getLinkState(fixture.library, target(), "foo")).resolves.toBe("linked");
});

it("does not replace a real target folder", async () => {
  await writeSkill(fixture.library, "foo");
  const original = await writeSkill(target(), "foo", "Target copy");
  await expect(linkSkill(fixture.library, target(), "foo")).rejects.toMatchObject({ code: "CONFLICT" });
  expect((await fs.lstat(original)).isDirectory()).toBe(true);
  await expect(fs.readFile(path.join(original, "SKILL.md"), "utf8")).resolves.toBe("Target copy");
});

it("automatically unlinks only library symlinks", async () => {
  await writeSkill(fixture.library, "foo");
  const outside = await writeSkill(fixture.home, "elsewhere");
  await linkSkill(fixture.library, target(), "foo");
  const foreign = path.join(target(), "foreign");
  await fs.symlink(outside, foreign, "dir");
  await unlinkSkill(fixture.library, target(), "foo");
  await expect(unlinkSkill(fixture.library, target(), "foreign")).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await fs.realpath(foreign)).toBe(outside);
  await removeLink(target(), "foreign");
  await expect(fs.lstat(foreign)).rejects.toMatchObject({ code: "ENOENT" });
  await expect(fs.lstat(outside)).resolves.toBeDefined();
});

it("reports broken library links and repairs them when the skill is restored", async () => {
  const skill = await writeSkill(fixture.library, "foo");
  await linkSkill(fixture.library, target(), "foo");
  await fs.rm(skill, { recursive: true });
  await expect(getLinkState(fixture.library, target(), "foo")).resolves.toBe("broken");
  await writeSkill(fixture.library, "foo");
  await linkSkill(fixture.library, target(), "foo");
  await expect(getLinkState(fixture.library, target(), "foo")).resolves.toBe("linked");
});

it("does not classify a dangling link through a foreign symlink as a broken library link", async () => {
  const outside = await writeSkill(fixture.home, "outside");
  await fs.mkdir(fixture.library, { recursive: true });
  await fs.symlink(outside, path.join(fixture.library, "alias"), "dir");
  await fs.mkdir(target(), { recursive: true });
  await fs.symlink(path.join(fixture.library, "alias", "absent"), path.join(target(), "foo"), "dir");
  await expect(unlinkSkill(fixture.library, target(), "foo")).rejects.toMatchObject({ code: "CONFLICT" });
});

it("reports unmanaged real folders and foreign symlinks with their kinds", async () => {
  const outside = await writeSkill(fixture.home, "other");
  await writeSkill(target(), "local");
  await fs.symlink(outside, path.join(target(), "foreign"), "dir");
  expect(await scanTarget(fixture.library, target(), ["local", "missing"])).toEqual({
    exists: true,
    states: { local: "conflict", missing: "absent" },
    unmanaged: [
      { name: "foreign", kind: "symlink", resolvedPath: outside, hasSkill: true },
      { name: "local", kind: "dir", hasSkill: true },
    ],
  });
});

it("flags unmanaged folders without a top-level SKILL.md", async () => {
  await writeSkill(path.join(target(), "synced"), "nested");
  await fs.symlink(path.join(target(), "synced"), path.join(target(), "alias"), "dir");
  const { unmanaged } = await scanTarget(fixture.library, target(), []);
  expect(unmanaged).toEqual([
    { name: "alias", kind: "symlink", resolvedPath: path.join(target(), "synced"), hasSkill: false },
    { name: "synced", kind: "dir", hasSkill: false },
  ]);
});

it("adopts a real folder by moving it into the library and linking the target", async () => {
  const original = await writeSkill(target(), "foo");
  const hash = await hashSkillDir(original);
  await expect(adoptEntry(fixture.library, target(), "foo", "import")).resolves.toEqual({ backups: [] });
  expect((await fs.lstat(original)).isSymbolicLink()).toBe(true);
  expect(await hashSkillDir(path.join(fixture.library, "foo"))).toBe(hash);
});

it("adopts a foreign symlink by copying its contents and preserving its original", async () => {
  const original = await writeSkill(fixture.home, "origin");
  await fs.mkdir(target(), { recursive: true });
  await fs.symlink(original, path.join(target(), "foo"), "dir");
  await adoptEntry(fixture.library, target(), "foo", "import");
  await expect(fs.readFile(path.join(original, "SKILL.md"), "utf8")).resolves.toBe("# Skill");
  await expect(fs.realpath(path.join(target(), "foo"))).resolves.toBe(path.join(fixture.library, "foo"));
});

it("backs up the displaced real copy when keeping the library version", async () => {
  await writeSkill(fixture.library, "foo", "Library");
  await writeSkill(target(), "foo", "Target");
  const { backups } = await adoptEntry(fixture.library, target(), "foo", "keep-library");
  expect(path.dirname(backups[0])).toBe(path.join(fixture.data, "skill-backups"));
  await expect(fs.readFile(path.join(backups[0], "SKILL.md"), "utf8")).resolves.toBe("Target");
  await expect(fs.readFile(path.join(target(), "foo", "SKILL.md"), "utf8")).resolves.toBe("Library");
});

it("backs up the library version when keeping the target version", async () => {
  await writeSkill(fixture.library, "foo", "Library");
  await writeSkill(target(), "foo", "Target");
  const { backups } = await adoptEntry(fixture.library, target(), "foo", "keep-target");
  await expect(fs.readFile(path.join(backups[0], "SKILL.md"), "utf8")).resolves.toBe("Library");
  await expect(fs.readFile(path.join(fixture.library, "foo", "SKILL.md"), "utf8")).resolves.toBe("Target");
  await expect(getLinkState(fixture.library, target(), "foo")).resolves.toBe("linked");
});

it("repoints links with matching names in the new library and leaves the others", async () => {
  const newLibrary = path.join(fixture.home, "new-library");
  const newFoo = await writeSkill(newLibrary, "foo");
  await writeSkill(fixture.library, "foo");
  const oldBar = await writeSkill(fixture.library, "bar");
  await linkSkill(fixture.library, target(), "foo");
  await linkSkill(fixture.library, target(), "bar");
  await expect(repointLinks(fixture.library, newLibrary, [target()])).resolves.toEqual({ repointed: 1, left: 1 });
  await expect(fs.realpath(path.join(target(), "foo"))).resolves.toBe(newFoo);
  await expect(fs.realpath(path.join(target(), "bar"))).resolves.toBe(oldBar);
});

it("preserves a dangling symlink when a parent segment follows a foreign directory link", async () => {
  const outside = await writeSkill(fixture.home, "outside");
  await fs.mkdir(path.join(outside, "sub"));
  await fs.mkdir(fixture.library, { recursive: true });
  await fs.symlink(path.join(outside, "sub"), path.join(fixture.library, "hop"), "dir");
  await fs.mkdir(target(), { recursive: true });
  const entry = path.join(target(), "foo");
  await fs.symlink(`${fixture.library}/hop/../missing`, entry, "dir");
  await expect(unlinkSkill(fixture.library, target(), "foo")).rejects.toMatchObject({ code: "CONFLICT" });
  expect((await fs.lstat(entry)).isSymbolicLink()).toBe(true);
});
