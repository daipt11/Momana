import fs from "node:fs/promises";
import path from "node:path";
import { expect, it } from "vitest";
import { useSkillsFixture, writeSkill } from "./skills-fixture.js";
import { assertRealInside, resolveInside, validateDirSetting, validateSkillName, validateTargetPath } from "@/lib/skills/paths.js";
import { parseFrontmatter, scaffoldSkillMd } from "@/lib/skills/frontmatter.js";
import { hashSkillDir } from "@/lib/skills/hash.js";

const fixture = useSkillsFixture();

it("validates skill names", () => {
  for (const name of ["find-skills", "a.b_c"]) expect(validateSkillName(name)).toBe(name);
  for (const name of ["", ".", "..", "../x", "a/b", "-x", "x".repeat(65), undefined]) {
    expect(() => validateSkillName(name)).toThrow(expect.objectContaining({ code: "INVALID_NAME" }));
  }
});

it("resolves only contained file paths", () => {
  for (const rel of ["../x", "/etc/passwd", "a/../../x", "a\0b", "C:\\x", "a\\..\\x", "a/../x"]) {
    expect(() => resolveInside(fixture.root, rel)).toThrow(expect.objectContaining({ code: "INVALID_PATH" }));
  }
  expect(resolveInside(fixture.root, "sub/f.md")).toBe(path.join(fixture.root, "sub", "f.md"));
});

it("rejects missing descendants of a symlink outside the root", async () => {
  const outside = path.join(fixture.root, "outside");
  await fs.mkdir(outside);
  await fs.symlink(outside, path.join(fixture.home, "link"), "dir");
  await expect(assertRealInside(fixture.home, path.join(fixture.home, "link", "f"))).rejects.toMatchObject({ code: "INVALID_PATH" });
});

it("rejects relative, root and home directory settings", () => {
  for (const dir of ["relative/x", path.parse(fixture.home).root, fixture.home]) {
    expect(() => validateDirSetting(dir)).toThrow(expect.objectContaining({ code: "INVALID_PATH" }));
  }
  expect(validateDirSetting("~/.momana/skills")).toBe(fixture.library);
  expect(() => validateTargetPath(fixture.library, fixture.library)).toThrow(expect.objectContaining({ code: "INVALID_PATH" }));
});

it("parses CRLF frontmatter and falls back for missing or malformed blocks", () => {
  expect(parseFrontmatter('---\r\nname: foo\r\ndescription: "Bar baz"\r\n---\r\nBody'))
    .toEqual({ name: "foo", description: "Bar baz", body: "Body" });
  for (const text of ["Body", "---\nname: foo\n---trailing\nBody"]) {
    expect(parseFrontmatter(text)).toEqual({ name: null, description: null, body: text });
  }
  const description = 'Line 1\n---\n"quoted"';
  expect(parseFrontmatter(scaffoldSkillMd({ name: "foo", description })).description).toBe(description);
});

it("hashes matching trees identically and detects an edited file without following symlinks", async () => {
  const first = await writeSkill(fixture.home, "first", "A");
  const second = await writeSkill(fixture.home, "second", "A");
  await fs.symlink(fixture.home, path.join(first, "loop"), "dir");
  expect(await hashSkillDir(first)).toBe(await hashSkillDir(second));
  await fs.writeFile(path.join(second, "SKILL.md"), "B");
  expect(await hashSkillDir(first)).not.toBe(await hashSkillDir(second));
});
