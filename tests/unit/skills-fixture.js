import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeEach, afterEach, vi } from "vitest";

export function useSkillsFixture() {
  const fixture = {};
  beforeEach(async () => {
    fixture.root = await fs.mkdtemp(path.join(os.tmpdir(), "momana-skills-"));
    fixture.home = path.join(fixture.root, "home");
    fixture.data = path.join(fixture.root, "data");
    fixture.library = path.join(fixture.home, ".agents", "skills");
    await fs.mkdir(fixture.home);
    vi.stubEnv("HOME", fixture.home);
    vi.stubEnv("USERPROFILE", fixture.home);
    vi.stubEnv("DATA_DIR", fixture.data);
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Unexpected fetch"); }));
    vi.resetModules();
  });
  afterEach(async () => {
    try {
      global._dbAdapter?.instance?.close?.();
    } finally {
      delete global._dbAdapter;
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      await fs.rm(fixture.root, { recursive: true, force: true });
    }
  });
  return fixture;
}

export async function writeSkill(parent, name, content = "# Skill") {
  const dir = path.join(parent, name);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "SKILL.md"), content);
  return dir;
}
