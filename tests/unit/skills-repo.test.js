import path from "node:path";
import { beforeEach, expect, it } from "vitest";
import { useSkillsFixture } from "./skills-fixture.js";

const fixture = useSkillsFixture();
let db;

beforeEach(async () => {
  delete global._dbAdapter;
  db = await import("@/lib/db/index.js");
});

it("adds, lists and removes targets and rejects duplicate paths", async () => {
  const input = { name: "Claude Code", kind: "agent", agentId: "claude", path: path.join(fixture.home, ".claude", "skills") };
  const target = await db.addSkillTarget(input);
  expect(target).toMatchObject(input);
  await expect(db.listSkillTargets()).resolves.toEqual([target]);
  await expect(db.addSkillTarget(input)).rejects.toMatchObject({ code: "EXISTS" });
  await expect(db.removeSkillTarget(target.id)).resolves.toBe(true);
  await expect(db.removeSkillTarget(target.id)).resolves.toBe(false);
  await expect(db.listSkillTargets()).resolves.toEqual([]);
});

it("merges source fields, renames the row, and clears sources", async () => {
  await db.upsertSkillSource({ name: "pdf", sourceType: "github", repo: "anthropics/skills", localHash: "first" });
  await db.upsertSkillSource({ name: "pdf", localHash: "second" });
  await db.renameSkillSource("pdf", "portable");
  await expect(db.getSkillSource("pdf")).resolves.toBeNull();
  await expect(db.getSkillSource("portable")).resolves.toMatchObject({
    name: "portable", sourceType: "github", repo: "anthropics/skills", localHash: "second",
  });
  await db.clearSkillSources();
  await expect(db.listSkillSources()).resolves.toEqual([]);
});

it("round-trips a skill secret and clears it with null", async () => {
  await db.setSkillSecret("githubToken", "test-token");
  await expect(db.getSkillSecret("githubToken")).resolves.toBe("test-token");
  await db.setSkillSecret("githubToken", null);
  await expect(db.getSkillSecret("githubToken")).resolves.toBeNull();
});

it("omits the token from exports and preserves all skills tables on database import", async () => {
  await db.setSkillSecret("githubToken", "ghp_test");
  const target = await db.addSkillTarget({ name: "Project", kind: "project", path: path.join(fixture.home, "project") });
  await db.upsertSkillSource({ name: "pdf", sourceType: "local" });
  expect(JSON.stringify(await db.exportDb())).not.toContain("ghp_test");
  const imported = await db.importDb({ settings: {} });
  expect(JSON.stringify(imported)).not.toContain("ghp_test");
  await expect(db.getSkillSecret("githubToken")).resolves.toBe("ghp_test");
  await expect(db.listSkillTargets()).resolves.toEqual([target]);
  await expect(db.getSkillSource("pdf")).resolves.toMatchObject({ sourceType: "local" });
});

it("defaults the library to the shared agents skills folder", async () => {
  await expect(db.getSettings()).resolves.toMatchObject({ skillsLibraryDir: "~/.agents/skills" });
});

it("keeps skills configuration out of the generic settings write path", async () => {
  const settings = await db.updateSettings({
    skillsLibraryDir: path.join(fixture.home, "unchecked"), githubToken: "settings-fixture-token", requireLogin: false,
  });
  expect(settings.skillsLibraryDir).toBe("~/.agents/skills");
  expect(settings.requireLogin).toBe(false);
  expect(settings).not.toHaveProperty("githubToken");
  expect((await db.exportDb()).settings).not.toHaveProperty("githubToken");
});
