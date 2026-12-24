// Finds, version-checks, spawns and kills the local `claude` CLI.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";

const MIN_VERSION = [2, 1, 248];
const VERSION_TIMEOUT_MS = 10_000;
const SIGN_IN_TIMEOUT_MS = 15_000;
const ENV_ALLOW = /^(HOME|USER|PATH|LANG|LC_.*|TMPDIR|XDG_.*|CLAUDE_CONFIG_DIR|(HTTP|HTTPS|ALL|NO)_PROXY|(http|https|all|no)_proxy)$/;
const ISOLATION_ARGS = ["--setting-sources", "", "--disable-slash-commands", "--tools", "", "--strict-mcp-config"];
const STREAM_ARGS = ["--input-format", "stream-json", "--output-format", "stream-json"];

export function findClaude() {
  const name = process.platform === "win32" ? "claude.exe" : "claude";
  const dirs = (process.env.PATH || "").split(path.delimiter).filter(path.isAbsolute);
  dirs.push(path.join(os.homedir(), ".local", "bin"));
  for (const dir of dirs) {
    const bin = path.join(dir, name);
    try {
      fs.accessSync(bin, fs.constants.X_OK);
      if (fs.statSync(bin).isFile()) return bin;
    } catch {}
  }
  return null;
}

export function childEnv(source = process.env) {
  const env = Object.fromEntries(Object.entries(source).filter(([key]) => ENV_ALLOW.test(key)));
  return { ...env, ENABLE_TOOL_SEARCH: "false", CLAUDE_CODE_MAX_RETRIES: "1" };
}

export function spawnClaude(bin, args, { cwd }) {
  const child = spawn(bin, args, {
    cwd, env: childEnv(), stdio: "pipe", shell: false, windowsHide: true,
    detached: process.platform !== "win32",
  });
  // Without listeners a failed spawn or an EPIPE would crash the server.
  child.on("error", () => {});
  child.stdin.on("error", () => {});
  return child;
}

const killed = new WeakSet();

export function killClaude(child) {
  if (!child.pid) return;
  // Once the leader is gone and the group was signalled, its pid may be reused.
  if (killed.has(child) && (child.exitCode !== null || child.signalCode !== null)) return;
  killed.add(child);
  try {
    if (process.platform === "win32") child.kill("SIGKILL");
    else process.kill(-child.pid, "SIGKILL");
  } catch {}
}

// Resolves the first value `read` takes from a stdout line, or undefined on exit, error or timeout.
function ask(bin, args, { input, timeoutMs, read }) {
  return new Promise((resolve) => {
    const child = spawnClaude(bin, args, { cwd: os.tmpdir() });
    const done = (value) => {
      clearTimeout(timer);
      killClaude(child);
      resolve(value);
    };
    const timer = setTimeout(done, timeoutMs);
    createInterface({ input: child.stdout }).on("line", (line) => {
      const value = read(line);
      if (value !== undefined) done(value);
    });
    child.stderr.resume();
    child.on("error", () => done());
    child.on("exit", () => killClaude(child));
    child.on("close", () => done());
    if (input) child.stdin.write(input);
    else child.stdin.end();
  }).catch(() => undefined);
}

// shortcut: an update that rewrites the same file is not re-checked, add mtime to the key if that happens
const versions = new Map();

export async function getClaudeVersion(bin) {
  let key;
  try {
    key = fs.realpathSync(bin);
  } catch {
    return "";
  }
  if (versions.has(key)) return versions.get(key);
  const version = await ask(bin, ["--version"], {
    timeoutMs: VERSION_TIMEOUT_MS,
    read: (line) => line.match(/^\s*(\d+\.\d+\.\d+)/)?.[1],
  });
  if (version) versions.set(key, version);
  return version || "";
}

export function isSupportedVersion(version) {
  const parts = String(version).split(".").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return false;
  const diff = parts.map((n, i) => n - MIN_VERSION[i]).find((d) => d !== 0);
  return !(diff < 0);
}

export async function readSignIn(bin) {
  const args = ["-p", ...ISOLATION_ARGS, "--no-session-persistence", "--verbose", ...STREAM_ARGS];
  const signedIn = await ask(bin, args, {
    input: `${JSON.stringify({ type: "control_request", request_id: "1", request: { subtype: "initialize" } })}\n`,
    timeoutMs: SIGN_IN_TIMEOUT_MS,
    read: (line) => {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        return undefined;
      }
      if (message?.type !== "control_response") return undefined;
      // Only the boolean leaves: the account holds the email and organization.
      const account = message.response?.response?.account ?? {};
      return Boolean(account.email || account.subscriptionType || account.apiKeySource
        || (account.tokenSource && account.tokenSource !== "none"));
    },
  });
  return { signedIn: signedIn === true };
}

export function buildArgs({ model, effort }, { systemPrompt, transcript, mcpConfig }) {
  return [
    "-p", "--model", model,
    ...(effort ? ["--effort", effort] : []),
    ...ISOLATION_ARGS,
    ...(mcpConfig ? ["--mcp-config", mcpConfig] : []),
    "--system-prompt-file", systemPrompt,
    ...(transcript ? ["--resume", transcript] : []),
    "--thinking-display", "summarized", "--max-turns", "1", "--no-session-persistence", "--verbose",
    "--include-partial-messages", ...STREAM_ARGS,
  ];
}

// CommonJS for `node -e SOURCE <tools.json>`: stdio MCP server that lists the client's tools and never runs them.
export const MCP_SERVER_SOURCE = `
const fs = require("fs");
const reply = (id, body) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, ...body }) + "\\n");
require("readline").createInterface({ input: process.stdin }).on("line", (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  const { id, method, params } = message || {};
  if (id === undefined || !method) return;
  if (method === "initialize") {
    reply(id, { result: { protocolVersion: params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "momana", version: "1" } } });
  } else if (method === "ping") {
    reply(id, { result: {} });
  } else if (method === "tools/list") {
    reply(id, { result: { tools: JSON.parse(fs.readFileSync(process.argv[1], "utf8")) } });
  } else if (method === "tools/call") {
    reply(id, { error: { code: -32000, message: "Tools are run by the client" } });
  } else {
    reply(id, { error: { code: -32601, message: "Method not found" } });
  }
});
`;
