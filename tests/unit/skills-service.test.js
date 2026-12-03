import fs from "node:fs/promises";
import path from "node:path";
import { beforeEach, expect, it } from "vitest";
import { useSkillsFixture, writeSkill } from "./skills-fixture.js";

const fixture = useSkillsFixture();
let service;
let db;
let treeSha;
let failFile;

const repo = "vercel-labs/skills";
const skillPath = "skills/foo";
const install = { repo, skillPath };

beforeEach(async () => {
  delete global._dbAdapter;
  treeSha = "folder-v1";
  failFile = false;
  fetch.mockImplementation(async (input) => {
    const { hostname, pathname } = new URL(input);
    if (hostname === "api.github.com") {
      if (pathname === "/repos/vercel-labs/skills") return Response.json({ default_branch: "main" });
      if (pathname === "/repos/vercel-labs/skills/commits/main") return Response.json({ sha: "commit-sha" });
      if (pathname === "/repos/vercel-labs/skills/git/trees/commit-sha") return Response.json({ sha: "root-sha", tree: [
        { type: "tree", path: "skills/foo", sha: treeSha },
        { type: "blob", mode: "100644", path: "skills/foo/SKILL.md", sha: "skill-md" },
        { type: "blob", mode: "100644", path: "skills/foo/note.md", sha: "note-md" },
      ] });
    }
    if (hostname === "raw.githubusercontent.com") {
      if (pathname.endsWith("/SKILL.md")) return new Response("# Remote skill");
      if (pathname.endsWith("/note.md")) return new Response("Notes", { status: failFile ? 500 : 200 });
    }
    throw new Error("Unexpected URL in skills test");
  });
  service = await import("@/lib/skills/service.js");
  db = await import("@/lib/db/index.js");
});

async function addTarget(name) {
  return db.addSkillTarget({ name, kind: "agent", path: path.join(fixture.home, name, "skills") });
}

async function link(target, name) {
  await fs.mkdir(target.path, { recursive: true });
  await fs.symlink(path.join(fixture.library, name), path.join(target.path, name), "dir");
}

it("adopts a lock source and shows linked and conflicting target entries", async () => {
  await writeSkill(fixture.library, "agent-desktop-linux");
  await writeSkill(fixture.library, "same-name");
  const lock = path.join(fixture.home, ".agents", ".skill-lock.json");
  await fs.mkdir(path.dirname(lock), { recursive: true });
  const contents = JSON.stringify({ version: 3, skills: { "agent-desktop-linux": {
    sourceType: "github", source: repo, skillPath: "skills/agent-desktop-linux/SKILL.md", skillFolderHash: "folder-hash",
  } } });
  await fs.writeFile(lock, contents);
  const target = await addTarget(".claude");
  await link(target, "agent-desktop-linux");
  await writeSkill(target.path, "delegating-to-workers");
  await writeSkill(target.path, "same-name");

  const overview = await service.getOverview();
  expect(overview.skills).toEqual([
    expect.objectContaining({
      name: "agent-desktop-linux", lockTracked: true, status: "unknown", links: expect.objectContaining({ [target.id]: "linked" }),
      source: expect.objectContaining({ sourceType: "github", repo, ref: null, installedTreeSha: "folder-hash" }),
    }),
    expect.objectContaining({ name: "same-name", links: expect.objectContaining({ [target.id]: "conflict" }) }),
  ]);
  expect(overview.targets[0].unmanaged).toContainEqual({ name: "delegating-to-workers", kind: "dir", hasSkill: true });
  await expect(fs.readFile(lock, "utf8")).resolves.toBe(contents);
  expect(fetch).not.toHaveBeenCalled();
});

it("reports missing library and target directories without creating them", async () => {
  const target = await addTarget("missing");
  await expect(service.getOverview()).resolves.toMatchObject({
    libraryDir: fixture.library,
    libraryExists: false,
    skills: [],
    targets: [
      { id: target.id, exists: false },
      { agentId: "global", path: path.join(fixture.home, ".agents", "skills"), exists: false },
    ],
  });
  await expect(fs.lstat(fixture.library)).rejects.toMatchObject({ code: "ENOENT" });
  await expect(fs.lstat(target.path)).rejects.toMatchObject({ code: "ENOENT" });
  await expect(fs.lstat(path.join(fixture.home, ".agents", "skills"))).rejects.toMatchObject({ code: "ENOENT" });
});

it("installs a GitHub skill, records its source and refuses to replace it by default", async () => {
  await expect(service.installFromGithub(install)).resolves.toEqual({ name: "foo" });
  const file = path.join(fixture.library, "foo", "SKILL.md");
  await expect(fs.readFile(file, "utf8")).resolves.toBe("# Remote skill");
  await expect(db.getSkillSource("foo")).resolves.toMatchObject({
    sourceType: "github", repo, skillPath, ref: "main", installedTreeSha: "folder-v1", installedCommit: "commit-sha",
    remoteTreeSha: "folder-v1", localHash: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  await expect(service.installFromGithub(install)).rejects.toMatchObject({ code: "EXISTS" });
});

it("preserves existing files and removes the staging directory after a failed replacement download", async () => {
  const existing = await writeSkill(fixture.library, "foo", "# Original");
  failFile = true;
  await expect(service.installFromGithub({ ...install, replace: true })).rejects.toMatchObject({ code: "UPSTREAM" });
  await expect(fs.readdir(fixture.library)).resolves.toEqual(["foo"]);
  await expect(fs.readFile(path.join(existing, "SKILL.md"), "utf8")).resolves.toBe("# Original");
  await expect(fs.readdir(path.dirname(fixture.library))).resolves.toEqual(["skills"]);
  await expect(db.getSkillSource("foo")).resolves.toBeNull();
});

it("checks two skills from the same repo and branch with one tree request and marks changes", async () => {
  await service.installFromGithub(install);
  await service.installFromGithub({ ...install, name: "second" });
  treeSha = "folder-v2";
  fetch.mockClear();
  await expect(service.checkUpdates()).resolves.toEqual([
    { name: "foo", status: "update-available" },
    { name: "second", status: "update-available" },
  ]);
  expect(fetch.mock.calls.filter(([url]) => url.includes("/git/trees/"))).toHaveLength(1);
  await expect(db.getSkillSource("foo")).resolves.toMatchObject({ remoteTreeSha: "folder-v2", checkedAt: expect.any(String) });
});

it("requires force for local edits and preserves them in a backup when updated", async () => {
  await service.installFromGithub(install);
  const file = path.join(fixture.library, "foo", "SKILL.md");
  await fs.writeFile(file, "# Edited");
  treeSha = "folder-v2";
  await expect(service.updateSkill("foo", {})).rejects.toMatchObject({ code: "CONFLICT", status: 409 });
  const { backup } = await service.updateSkill("foo", { force: true });
  expect(path.dirname(backup)).toBe(path.join(fixture.data, "skill-backups"));
  await expect(fs.readFile(path.join(backup, "SKILL.md"), "utf8")).resolves.toBe("# Edited");
  await expect(fs.readFile(file, "utf8")).resolves.toBe("# Remote skill");
  await expect(db.getSkillSource("foo")).resolves.toMatchObject({ installedTreeSha: "folder-v2" });
});

it("renames a skill and recreates its links in all targets", async () => {
  await service.installFromGithub(install);
  const targets = [await addTarget("first"), await addTarget("second")];
  for (const target of targets) await link(target, "foo");

  await service.renameSkill("foo", "renamed");
  for (const target of targets) {
    await expect(fs.lstat(path.join(target.path, "foo"))).rejects.toMatchObject({ code: "ENOENT" });
    await expect(fs.realpath(path.join(target.path, "renamed"))).resolves.toBe(path.join(fixture.library, "renamed"));
  }
  await expect(db.getSkillSource("renamed")).resolves.toMatchObject({ repo });
  await expect(db.getSkillSource("foo")).resolves.toBeNull();
});

it("refuses to rename if a new target entry would conflict", async () => {
  await writeSkill(fixture.library, "foo");
  const target = await addTarget("first");
  await link(target, "foo");
  const existing = await writeSkill(target.path, "renamed", "# Target copy");

  await expect(service.renameSkill("foo", "renamed")).rejects.toMatchObject({ code: "CONFLICT" });
  await expect(fs.realpath(path.join(target.path, "foo"))).resolves.toBe(path.join(fixture.library, "foo"));
  await expect(fs.readFile(path.join(existing, "SKILL.md"), "utf8")).resolves.toBe("# Target copy");
});

it("deletes library links, preserves real target folders and backs up the skill", async () => {
  await service.installFromGithub(install);
  const linked = await addTarget("linked");
  const unmanaged = await addTarget("unmanaged");
  await link(linked, "foo");
  const original = await writeSkill(unmanaged.path, "foo", "# Target copy");

  const { backup } = await service.deleteSkill("foo");
  await expect(fs.lstat(path.join(linked.path, "foo"))).rejects.toMatchObject({ code: "ENOENT" });
  await expect(fs.readFile(path.join(original, "SKILL.md"), "utf8")).resolves.toBe("# Target copy");
  await expect(fs.readFile(path.join(backup, "SKILL.md"), "utf8")).resolves.toBe("# Remote skill");
  await expect(db.getSkillSource("foo")).resolves.toBeNull();
});

// npx skills links agent folders through ~/.agents/skills (agent -> global -> library),
// so removing the global link first must not turn the chained link into a conflict.
async function chainedLinks() {
  await service.installFromGithub(install);
  // Targets are listed by createdAt: register the global one first, as on a real install.
  const global = await addTarget("global");
  await new Promise((resolve) => setTimeout(resolve, 5));
  const agent = await addTarget("agent");
  await link(global, "foo");
  await fs.mkdir(agent.path, { recursive: true });
  await fs.symlink(path.join(global.path, "foo"), path.join(agent.path, "foo"), "dir");
  return { global, agent };
}

it("deletes a skill whose agent link chains through another target's link", async () => {
  const { global, agent } = await chainedLinks();
  await service.deleteSkill("foo");
  await expect(fs.lstat(path.join(global.path, "foo"))).rejects.toMatchObject({ code: "ENOENT" });
  await expect(fs.lstat(path.join(agent.path, "foo"))).rejects.toMatchObject({ code: "ENOENT" });
});

it("renames a skill whose agent link chains through another target's link", async () => {
  const { global, agent } = await chainedLinks();
  await service.renameSkill("foo", "renamed");
  await expect(fs.realpath(path.join(global.path, "renamed"))).resolves.toBe(path.join(fixture.library, "renamed"));
  await expect(fs.realpath(path.join(agent.path, "renamed"))).resolves.toBe(path.join(fixture.library, "renamed"));
});

it("changes library metadata and repoints eligible links without moving skill folders", async () => {
  await service.installFromGithub(install);
  const target = await addTarget("linked");
  await link(target, "foo");
  const replacement = path.join(fixture.home, "replacement");
  const skill = await writeSkill(replacement, "foo");
  await expect(service.setLibraryDir(replacement, { repointLinks: true })).resolves.toEqual({ moved: [], skipped: [], repointed: 1, left: 0 });
  await expect(service.getLibraryDir()).resolves.toBe(replacement);
  await expect(fs.realpath(path.join(target.path, "foo"))).resolves.toBe(skill);
  await expect(fs.lstat(path.join(fixture.library, "foo"))).resolves.toBeDefined();
  await expect(db.listSkillSources()).resolves.toEqual([]);
});

it("rejects a library setting that resolves to the home directory through an alias", async () => {
  const alias = path.join(fixture.root, "alias");
  await fs.symlink(fixture.home, alias, "dir");
  await expect(service.setLibraryDir(alias, {})).rejects.toMatchObject({ code: "INVALID_PATH" });
  await expect(service.getLibraryDir()).resolves.toBe(fixture.library);
});

it("returns only a token presence flag from the settings handlers, including on clear", async () => {
  const { GET, PUT } = await import("@/app/api/skills/settings/route.js");
  const url = "http://localhost/api/skills/settings";
  const put = (githubToken) => PUT(new Request(url, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ githubToken }),
  }));
  const set = await put("test-fixture-token");
  expect(set.status).toBe(200);
  expect(set.headers.get("cache-control")).toBe("no-store");
  expect(await set.json()).toEqual({
    libraryDir: "~/.momana/skills", libraryDirResolved: fixture.library, hasGithubToken: true,
  });
  expect(await (await GET()).json()).toMatchObject({ hasGithubToken: true });
  expect(await (await put(null)).json()).toMatchObject({ hasGithubToken: false });
});

it("rejects a browser mutation from another origin before saving skills settings", async () => {
  const { PUT } = await import("@/app/api/skills/settings/route.js");
  const response = await PUT(new Request("http://localhost/api/skills/settings", {
    method: "PUT", headers: { "Sec-Fetch-Site": "same-site" },
    body: JSON.stringify({ libraryDir: path.join(fixture.home, "another-library") }),
  }));
  expect(response.status).toBe(403);
  await expect(service.getLibraryDir()).resolves.toBe(fixture.library);
});

it("imports a multipart folder and reads a nested file via async route params", async () => {
  const importer = await import("@/app/api/skills/import/route.js");
  const files = await import("@/app/api/skills/[name]/files/route.js");
  const form = new FormData();
  form.set("name", "upload");
  form.append("files", new Blob(["# Upload"]), "SKILL.md");
  form.append("relativePath", "folder/SKILL.md");
  form.append("files", new Blob(["Nested"]), "note.md");
  form.append("relativePath", "folder/docs/note.md");
  const imported = await importer.POST(new Request("http://localhost/api/skills/import", { method: "POST", body: form }));
  expect(imported.ok).toBe(true);
  const result = await files.GET(new Request("http://localhost/api/skills/upload/files?path=docs/note.md"),
    { params: Promise.resolve({ name: "upload" }) });
  expect(await result.json()).toEqual({ size: 6, content: "Nested" });
});

it("tells discovery which upstream skill is installed under a local alias", async () => {
  await writeSkill(fixture.library, "foo", "# Local copy");
  await expect(service.browseRepo(repo)).resolves.toMatchObject({
    skills: [{ name: "foo", skillPath, installed: false }],
  });
  await service.installFromGithub({ ...install, name: "aliased" });
  await expect(service.browseRepo(repo)).resolves.toMatchObject({
    skills: [{ name: "foo", skillPath, installed: true }],
  });
});

it("restores repointed links if the new library setting cannot be saved", async () => {
  await service.installFromGithub(install);
  const target = await addTarget("linked");
  await link(target, "foo");
  const replacement = path.join(fixture.home, "replacement");
  await writeSkill(replacement, "foo");
  const { getAdapter } = await import("@/lib/db/driver.js");
  const adapter = await getAdapter();
  adapter.exec("CREATE TRIGGER reject_settings BEFORE INSERT ON settings BEGIN SELECT RAISE(ABORT, 'fixture'); END");

  await expect(service.setLibraryDir(replacement, { repointLinks: true })).rejects.toThrow("fixture");
  await expect(service.getLibraryDir()).resolves.toBe(fixture.library);
  await expect(fs.realpath(path.join(target.path, "foo"))).resolves.toBe(path.join(fixture.library, "foo"));
  await expect(db.getSkillSource("foo")).resolves.toMatchObject({ sourceType: "github" });
});

it("auto-registers Global target when library is elsewhere and skips it when library is ~/.agents/skills", async () => {
  const globalPath = path.join(fixture.home, ".agents", "skills");
  const overview = await service.getOverview();
  expect(overview.targets).toEqual([
    expect.objectContaining({ name: "Global (all agents)", kind: "agent", agentId: "global", path: globalPath }),
  ]);

  await db.removeSkillTarget(overview.targets[0].id);
  await service.setLibraryDir("~/.agents/skills", {});
  const sharedOverview = await service.getOverview();
  expect(sharedOverview.targets).toEqual([]);
});

it("moves skill folders, repoints links, keeps sources, and skips existing names when moveSkills is true", async () => {
  await service.installFromGithub(install);
  await writeSkill(fixture.library, "conflict", "# Old copy");
  const target = await addTarget("linked");
  await link(target, "foo");

  const nextLib = path.join(fixture.home, "moved-library");
  const existing = await writeSkill(nextLib, "conflict", "# New copy");

  await expect(service.setLibraryDir(nextLib, { moveSkills: true })).resolves.toEqual({
    moved: ["foo"], skipped: ["conflict"], repointed: 1, left: 0,
  });
  await expect(service.getLibraryDir()).resolves.toBe(nextLib);
  await expect(fs.lstat(path.join(fixture.library, "foo"))).rejects.toMatchObject({ code: "ENOENT" });
  await expect(fs.readFile(path.join(nextLib, "foo", "SKILL.md"), "utf8")).resolves.toBe("# Remote skill");
  await expect(fs.readFile(path.join(existing, "SKILL.md"), "utf8")).resolves.toBe("# New copy");
  await expect(fs.readFile(path.join(fixture.library, "conflict", "SKILL.md"), "utf8")).resolves.toBe("# Old copy");
  await expect(fs.realpath(path.join(target.path, "foo"))).resolves.toBe(path.join(nextLib, "foo"));
  await expect(db.getSkillSource("foo")).resolves.toMatchObject({ sourceType: "github", repo });
});
