import fs from "node:fs/promises";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { useSkillsFixture } from "./skills-fixture.js";
import { downloadSkill, getRepoTree, listRepoSkills, parseRepoInput, searchSkillsSh, skillsFetch } from "@/lib/skills/remote.js";
import { readSkillLock } from "@/lib/skills/lock.js";

const fixture = useSkillsFixture();

it("rejects insecure and unlisted URLs without fetching", async () => {
  for (const url of ["http://api.github.com", "https://evil.com", "https://api.github.com.evil.com", "https://secret@api.github.com"]) {
    await expect(skillsFetch(url)).rejects.toMatchObject({ code: "HOST_NOT_ALLOWED" });
  }
  expect(fetch).not.toHaveBeenCalled();
});

it("sends credentials only to the GitHub API and disables redirects", async () => {
  fetch.mockImplementation(async () => new Response("ok"));
  for (const host of ["api.github.com", "raw.githubusercontent.com", "skills.sh"]) {
    await skillsFetch(`https://${host}/test`, { token: "fixture-token" });
  }
  const options = fetch.mock.calls.map(([, init]) => init);
  expect(options.map(({ headers }) => new Headers(headers).get("authorization")))
    .toEqual(["Bearer fixture-token", null, null]);
  expect(options.every(({ redirect }) => redirect === "error")).toBe(true);
});

it("caps streamed bodies without trusting an absent content length", async () => {
  fetch.mockImplementation(async () => new Response(new Uint8Array([1, 2, 3])));
  await expect(skillsFetch("https://skills.sh/test", { maxBytes: 2 })).rejects.toMatchObject({ code: "LIMIT_EXCEEDED" });
});

it("maps search results and allows installs only for GitHub repo identifiers", async () => {
  fetch.mockImplementation(async () => Response.json({ skills: [
    { id: "vercel-labs/agent-skills/vercel-react-best-practices", source: "vercel-labs/agent-skills",
      skillId: "vercel-react-best-practices", name: "vercel-react-best-practices", installs: 953224 },
    { id: "open.feishu.cn/lark-event", source: "open.feishu.cn", skillId: "lark-event", name: "lark-event", installs: 1 },
  ] }));
  const results = await searchSkillsSh("react & next");
  const url = new URL(fetch.mock.calls[0][0]);
  expect(url.origin).toBe("https://skills.sh");
  expect(url.searchParams.get("q")).toBe("react & next");
  expect(results).toEqual([
    { id: "vercel-labs/agent-skills/vercel-react-best-practices", source: "vercel-labs/agent-skills",
      skillId: "vercel-react-best-practices", name: "vercel-react-best-practices", installs: 953224,
      installable: true, repo: "vercel-labs/agent-skills" },
    { id: "open.feishu.cn/lark-event", source: "open.feishu.cn", skillId: "lark-event", name: "lark-event",
      installs: 1, installable: false, repo: null },
  ]);
});

it("parses repository inputs and rejects other hosts or traversal", () => {
  expect(parseRepoInput("vercel-labs/skills")).toEqual({ owner: "vercel-labs", repo: "skills", ref: null, path: null });
  expect(parseRepoInput("https://github.com/vercel-labs/skills.git")).toEqual({ owner: "vercel-labs", repo: "skills", ref: null, path: null });
  expect(parseRepoInput("https://github.com/anthropics/skills/tree/main/skills/pdf"))
    .toEqual({ owner: "anthropics", repo: "skills", ref: "main", path: "skills/pdf" });
  for (const input of ["https://evil.com/a/b", "a/b; rm -rf", "a/..", "https://github.com/a/b/tree/main/%2e%2e/secrets"]) {
    expect(() => parseRepoInput(input)).toThrow(expect.objectContaining({ code: "INVALID_PATH" }));
  }
});

it.each([
  [403, { "x-ratelimit-remaining": "0" }, "RATE_LIMIT", 429],
  [404, {}, "NOT_FOUND", 404],
])("maps GitHub %s responses to typed errors", async (status, headers, code, expectedStatus) => {
  fetch.mockImplementation(async () => new Response("{}", { status, headers }));
  await expect(getRepoTree({ owner: "a", repo: "b" })).rejects.toMatchObject({ code, status: expectedStatus });
});

const entries = [
  { path: "SKILL.md", type: "blob", mode: "100644" },
  { path: "skills/pdf", type: "tree", sha: "folder-sha" },
  { path: "skills/pdf/SKILL.md", type: "blob", mode: "100644" },
  { path: "skills/pdf/script x.sh", type: "blob", mode: "100755" },
  { path: "skills/pdf/link", type: "blob", mode: "120000" },
  { path: "skills/pdfish/other", type: "blob", mode: "100644" },
];

it("resolves the default branch, commit and tree and reports truncated responses", async () => {
  fetch.mockImplementationOnce(async () => Response.json({ default_branch: "main" }))
    .mockImplementationOnce(async () => Response.json({ sha: "commit-sha", commit: { tree: { sha: "root-sha" } } }))
    .mockImplementationOnce(async () => Response.json({ tree: entries, truncated: true }));
  await expect(getRepoTree({ owner: "a", repo: "b" })).resolves.toMatchObject({
    ref: "main", commitSha: "commit-sha", rootTreeSha: "root-sha", entries, truncated: true,
  });
  expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
    "https://api.github.com/repos/a/b",
    "https://api.github.com/repos/a/b/commits/main",
    "https://api.github.com/repos/a/b/git/trees/commit-sha?recursive=1",
  ]);
});

it("lists root and nested skills with folder tree hashes", () => {
  expect(listRepoSkills({ repo: "example", entries })).toEqual([
    { name: "example", skillPath: "", treeSha: null },
    { name: "pdf", skillPath: "skills/pdf", treeSha: "folder-sha" },
  ]);
});

it("downloads only regular blobs from the selected folder and keeps executable mode", async () => {
  fetch.mockImplementation(async () => new Response("ok"));
  const input = { owner: "a", repo: "b", commitSha: "abc", entries, skillPath: "skills/pdf" };
  await downloadSkill(input, fixture.home, "fixture-token");
  expect((await fs.readdir(fixture.home)).sort()).toEqual(["SKILL.md", "script x.sh"]);
  expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
    "https://raw.githubusercontent.com/a/b/abc/skills/pdf/SKILL.md",
    "https://raw.githubusercontent.com/a/b/abc/skills/pdf/script%20x.sh",
  ]);
  if (process.platform !== "win32") expect((await fs.stat(path.join(fixture.home, "script x.sh"))).mode & 0o777).toBe(0o755);
  vi.clearAllMocks();
  const many = Array.from({ length: 201 }, (_, i) => ({ type: "blob", path: `skills/pdf/f${i}` }));
  await expect(downloadSkill({ ...input, entries: many }, fixture.home)).rejects.toMatchObject({ code: "LIMIT_EXCEEDED" });
  await expect(downloadSkill({ ...input, entries: [{ type: "blob", path: "skills/pdf/../secret" }] }, fixture.home))
    .rejects.toMatchObject({ code: "INVALID_PATH" });
  expect(fetch).not.toHaveBeenCalled();
});

it("reads the v3 skill lock and tolerates malformed content", async () => {
  const file = path.join(fixture.home, ".agents", ".skill-lock.json");
  await fs.mkdir(path.dirname(file));
  const hash = "76a98a285cb0434f3d39e1a873823556330e398b";
  await fs.writeFile(file, JSON.stringify({ version: 3, skills: {
    "find-skills": { source: "vercel-labs/skills", sourceType: "github", skillPath: "skills/find-skills/SKILL.md", skillFolderHash: hash },
  } }));
  expect(await readSkillLock()).toEqual(new Map([
    ["find-skills", { repo: "vercel-labs/skills", skillPath: "skills/find-skills", treeSha: hash }],
  ]));
  await fs.writeFile(file, "garbage");
  await expect(readSkillLock()).resolves.toEqual(new Map());
});
