import fs from "node:fs/promises";
import path from "node:path";
import { SkillsError } from "./errors.js";
import { assertSkillLimits, MAX_SKILL_BYTES, writeSkillFile } from "./library.js";
import { resolveInside } from "./paths.js";

const ALLOWED_HOSTS = new Set(["skills.sh", "api.github.com", "raw.githubusercontent.com"]);
const REPO_PATTERN = /^[a-z0-9-]+\/[a-z0-9._-]+$/i;
const GITHUB_ACCEPT = "application/vnd.github+json";

function upstreamError() {
  return new SkillsError("UPSTREAM", "The upstream skills service did not return a usable response", 502);
}

function repoInputError() {
  return new SkillsError("INVALID_PATH", "Use a GitHub owner/repo or repository URL");
}

export function isGithubRepo(input) {
  return typeof input === "string" && REPO_PATTERN.test(input) && !/\/\.{1,2}$/.test(input);
}

export async function skillsFetch(input, { token, accept, maxBytes = MAX_SKILL_BYTES, timeoutMs = 15000 } = {}) {
  let url;
  try {
    url = new URL(input);
  } catch {
    // The same validation error applies to malformed URLs and unlisted hosts.
  }
  if (!url || url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname) ||
      url.username || url.password || url.port) {
    throw new SkillsError("HOST_NOT_ALLOWED", "Outbound host is not allowed");
  }
  const headers = new Headers({ "User-Agent": "momana-skills" });
  if (accept) headers.set("Accept", accept);
  try {
    if (token && url.hostname === "api.github.com") headers.set("Authorization", `Bearer ${token}`);
    const response = await fetch(url.href, { headers, redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
    const reader = response.body?.getReader();
    const chunks = [];
    let size = 0;
    if (reader) {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new SkillsError("LIMIT_EXCEEDED", "Upstream response exceeds the size limit", 413);
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
    }
    const bytes = Buffer.concat(chunks, size);
    return {
      status: response.status,
      headers: response.headers,
      ok: response.ok,
      text: async () => bytes.toString("utf8"),
      json: async () => JSON.parse(bytes.toString("utf8")),
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    };
  } catch (error) {
    if (error instanceof SkillsError) throw error;
    throw upstreamError();
  }
}

async function parseJson(response) {
  try {
    return await response.json();
  } catch {
    throw upstreamError();
  }
}

export async function searchSkillsSh(q, limit = 20) {
  const query = new URLSearchParams({ q, limit: String(limit) });
  const response = await skillsFetch(`https://skills.sh/api/search?${query}`);
  if (!response.ok) throw upstreamError();
  const payload = await parseJson(response);
  if (!Array.isArray(payload?.skills)) throw upstreamError();
  return payload.skills.filter((item) => typeof item?.id === "string").map(({ id, name, source, skillId, installs }) => {
    const installable = isGithubRepo(source);
    return { id, name, source, skillId, installs, installable, repo: installable ? source : null };
  });
}

function validRef(ref) {
  return typeof ref === "string" && ref.length > 0 && !/[\s\0\\?#]/.test(ref) &&
    ref.split("/").every((segment) => segment && segment !== "." && segment !== "..");
}

function validRelativeRepoPath(value) {
  return typeof value === "string" && !/[\\\0:]/.test(value) &&
    value.split("/").every((segment) => segment && segment !== "." && segment !== "..");
}

export function parseRepoInput(input) {
  if (typeof input !== "string") throw repoInputError();
  const trimmed = input.trim();
  const match = /^https:\/\/github\.com\/([^?#]+?)\/?$/i.exec(trimmed);
  const [owner, repoInput, tree, ...tail] = (match?.[1] ?? trimmed).split("/");
  const repo = repoInput?.replace(/\.git$/i, "");
  if (!isGithubRepo(`${owner}/${repo}`) || !repoInput || (!match && tree !== undefined)) throw repoInputError();
  if (tree === undefined) return { owner, repo, ref: null, path: null };
  if (tree !== "tree" || !tail.length) throw repoInputError();
  let ref, skillPath;
  try {
    [ref, ...skillPath] = tail.map(decodeURIComponent);
  } catch {
    throw repoInputError();
  }
  const repoPath = skillPath.join("/");
  if (!validRef(ref) || (skillPath.length && !validRelativeRepoPath(repoPath))) throw repoInputError();
  return { owner, repo, ref, path: repoPath || null };
}

async function githubJson(url, token, maxBytes) {
  const response = await skillsFetch(url, { token, accept: GITHUB_ACCEPT, maxBytes });
  if (response.status === 404) throw new SkillsError("NOT_FOUND", "GitHub repository, ref or tree not found", 404);
  if ([403, 429].includes(response.status) && response.headers.get("x-ratelimit-remaining") === "0") {
    throw new SkillsError("RATE_LIMIT", "GitHub rate limit reached. Add a token in Skills settings or try again later", 429);
  }
  if (!response.ok) throw upstreamError();
  return parseJson(response);
}

function validCommit(sha) {
  return typeof sha === "string" && /^[a-z0-9_-]+$/i.test(sha);
}

export async function getRepoTree({ owner, repo, ref }, token) {
  if (!isGithubRepo(`${owner}/${repo}`) || typeof owner !== "string" || typeof repo !== "string") throw repoInputError();
  const base = `https://api.github.com/repos/${owner}/${repo}`;
  if (ref == null) {
    ref = (await githubJson(base, token))?.default_branch;
    if (!validRef(ref)) throw upstreamError();
  } else if (!validRef(ref)) {
    throw repoInputError();
  }
  const commit = await githubJson(`${base}/commits/${encodeURIComponent(ref)}`, token);
  const commitSha = commit?.sha;
  if (!validCommit(commitSha)) throw upstreamError();
  const tree = await githubJson(`${base}/git/trees/${commitSha}?recursive=1`, token, 8_000_000);
  if (!Array.isArray(tree?.tree)) throw upstreamError();
  return {
    repo, ref, commitSha, rootTreeSha: tree.sha ?? commit.commit?.tree?.sha ?? null,
    entries: tree.tree, truncated: tree.truncated === true,
  };
}

export function listRepoSkills({ repo, entries }) {
  const treeShas = new Map(entries.filter((entry) => entry?.type === "tree").map((entry) => [entry.path, entry.sha]));
  return entries.filter((entry) => entry?.type === "blob" && entry.mode !== "120000" &&
    validRelativeRepoPath(entry.path) && path.posix.basename(entry.path) === "SKILL.md")
    .map((entry) => {
      const skillPath = entry.path.slice(0, -"SKILL.md".length).replace(/\/$/, "");
      const name = skillPath ? path.posix.basename(skillPath) : repo;
      return { name, skillPath, treeSha: treeShas.get(skillPath) ?? null };
    });
}

export async function downloadSkill({ owner, repo, commitSha, entries, skillPath, truncated }, destDir) {
  if (truncated) throw upstreamError();
  if (!isGithubRepo(`${owner}/${repo}`) || !validCommit(commitSha) ||
      (skillPath !== "" && !validRelativeRepoPath(skillPath))) throw repoInputError();
  const prefix = skillPath ? `${skillPath}/` : "";
  const files = entries.filter((entry) => entry?.type === "blob" && entry.mode !== "120000" &&
    typeof entry.path === "string" && entry.path.startsWith(prefix));
  assertSkillLimits(files.length, files.reduce((sum, { size }) => sum + Math.max(0, size || 0), 0));
  for (const file of files) {
    if (!validRelativeRepoPath(file.path)) throw repoInputError();
    resolveInside(destDir, file.path.slice(prefix.length));
  }
  let bytes = 0;
  for (const file of files) {
    const encoded = file.path.split("/").map(encodeURIComponent).join("/");
    const url = `https://raw.githubusercontent.com/${owner}/${repo}/${commitSha}/${encoded}`;
    const response = await skillsFetch(url, { maxBytes: MAX_SKILL_BYTES - bytes });
    if (!response.ok) throw upstreamError();
    const data = Buffer.from(await response.arrayBuffer());
    bytes += data.length;
    const relative = file.path.slice(prefix.length);
    await writeSkillFile(destDir, relative, data);
    if (file.mode === "100755") await fs.chmod(resolveInside(destDir, relative), 0o755);
  }
}
