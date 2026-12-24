import { it, expect, afterEach, vi } from "vitest";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  findClaude, getClaudeVersion, isSupportedVersion, childEnv, spawnClaude, killClaude,
  readSignIn, MCP_SERVER_SOURCE, buildArgs,
} from "../../open-sse/services/claudeCodeCli.js";
import { makeFakeClaude } from "../helpers/fakeClaude.js";

const cleanups = [];
const fakeClaude = (scenario) => {
  const fake = makeFakeClaude(scenario);
  cleanups.push(fake.cleanup);
  return fake;
};
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-test-"));
  cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
afterEach(() => {
  vi.unstubAllEnvs();
  cleanups.splice(0).forEach((fn) => fn());
});

const alive = (pid) => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};
const gone = (...pids) => vi.waitFor(() => expect(pids.filter(alive)).toEqual([]), { timeout: 2000 });
const recorded = (fake) => vi.waitFor(() => {
  const call = fake.calls()[0];
  expect(call).toBeDefined();
  return call;
}, { timeout: 5000 });

it("passes only allowlisted variables", () => {
  const env = childEnv({ PATH: "/b", HOME: "/h", LC_ALL: "C", https_proxy: "p", CLAUDE_CONFIG_DIR: "/c",
    JWT_SECRET: "1", API_KEY_SECRET: "2", INITIAL_PASSWORD: "3", ANTHROPIC_BASE_URL: "4", ANTHROPIC_API_KEY: "5", NODE_OPTIONS: "6" });
  expect(env).toEqual({ PATH: "/b", HOME: "/h", LC_ALL: "C", https_proxy: "p", CLAUDE_CONFIG_DIR: "/c",
    ENABLE_TOOL_SEARCH: "false", CLAUDE_CODE_MAX_RETRIES: "1" });
});

it.each([["2.1.247", false], ["2.1.248", true], ["2.1.358", true], ["2.2.0", true], ["1.9.999", false], ["", false]])(
  "supports %s: %s", (v, ok) => expect(isSupportedVersion(v)).toBe(ok));

it("builds the exact flags", () => {
  const args = buildArgs({ model: "m1", effort: "low" }, { systemPrompt: "/s", transcript: "/t.jsonl", mcpConfig: "/m" });
  expect(args).toEqual(["-p", "--model", "m1", "--effort", "low", "--setting-sources", "", "--disable-slash-commands",
    "--tools", "", "--strict-mcp-config", "--mcp-config", "/m", "--system-prompt-file", "/s", "--resume", "/t.jsonl",
    "--thinking-display", "summarized", "--max-turns", "1", "--no-session-persistence", "--verbose",
    "--include-partial-messages", "--input-format", "stream-json", "--output-format", "stream-json"]);
});

it("omits optional flags", () => {
  const args = buildArgs({ model: "m1", effort: null }, { systemPrompt: "/s", transcript: null, mcpConfig: null });
  for (const f of ["--effort", "--resume", "--mcp-config"]) expect(args).not.toContain(f);
});

it("finds claude on PATH, then in ~/.local/bin", () => {
  const fake = fakeClaude();
  const home = tempDir();
  vi.stubEnv("HOME", home);
  vi.stubEnv("PATH", `${home}:${path.dirname(fake.bin)}`);
  fs.mkdirSync(path.join(home, "claude"));
  expect(findClaude()).toBe(fake.bin);
  vi.stubEnv("PATH", "");
  expect(findClaude()).toBe(null);
  const local = path.join(home, ".local/bin/claude");
  fs.mkdirSync(path.dirname(local), { recursive: true });
  fs.symlinkSync(fake.bin, local);
  expect(findClaude()).toBe(local);
});

it("parses --version and checks again when the realpath changes", async () => {
  const link = path.join(tempDir(), "claude");
  fs.symlinkSync(fakeClaude({ version: "2.1.358" }).bin, link);
  expect(await getClaudeVersion(link)).toBe("2.1.358");
  fs.unlinkSync(link);
  fs.symlinkSync(fakeClaude({ version: "2.2.0" }).bin, link);
  expect(await getClaudeVersion(link)).toBe("2.2.0");
});

it("caches a version but not a failure", async () => {
  const bin = path.join(tempDir(), "claude");
  const script = (body) => fs.writeFileSync(bin, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  script("exit 1");
  expect(await getClaudeVersion(bin)).toBe("");
  script("echo '2.1.300 (Claude Code)'");
  expect(await getClaudeVersion(bin)).toBe("2.1.300");
  script("exit 1");
  expect(await getClaudeVersion(bin)).toBe("2.1.300");
  expect(await getClaudeVersion(`${bin}-missing`)).toBe("");
});

it("kills the whole group", async () => {
  const fake = fakeClaude({ hang: true, spawnChild: true });
  const child = spawnClaude(fake.bin, ["-p"], { cwd: os.tmpdir() });
  const { pid, childPid } = await recorded(fake);
  expect([pid, childPid].every(alive)).toBe(true);
  killClaude(child);
  killClaude(child);
  await gone(pid, childPid);
  killClaude(child);
});

it("kills what the leader left behind", async () => {
  const fake = fakeClaude({ spawnChild: true });
  const child = spawnClaude(fake.bin, [], { cwd: os.tmpdir() });
  const exited = new Promise((resolve) => child.on("exit", resolve));
  child.stdin.end("{}\n");
  await exited;
  const { childPid } = fake.calls()[0];
  expect(alive(childPid)).toBe(true);
  killClaude(child);
  await gone(childPid);
});

it("ignores a child that never started", () => {
  const child = spawnClaude("/nonexistent/claude", [], { cwd: os.tmpdir() });
  expect(() => killClaude(child)).not.toThrow();
});

it("the fake records the run before it answers", async () => {
  vi.stubEnv("JWT_SECRET", "secret");
  const fake = fakeClaude({ lines: [{ text: "Xin chào 👋" }], splitUtf8: true, exitCode: 3, stderr: "boom" });
  const file = path.join(tempDir(), "system.txt");
  fs.writeFileSync(file, "be brief");
  const child = spawnClaude(fake.bin, ["--system-prompt-file", file], { cwd: os.tmpdir() });
  const chunks = [];
  let err = "";
  child.stdout.on("data", (d) => chunks.push(d));
  child.stderr.on("data", (d) => { err += d; });
  const closed = new Promise((resolve) => child.on("close", resolve));
  await recorded(fake);
  expect(chunks).toEqual([]);
  child.stdin.write("hi\n");
  expect(await closed).toBe(3);
  expect(chunks.length).toBeGreaterThan(1);
  expect(Buffer.concat(chunks).toString()).toBe('{"text":"Xin chào 👋"}\n');
  expect(err).toBe("boom");
  const [call] = fake.calls();
  expect(call).toMatchObject({ pid: child.pid, argv: ["--system-prompt-file", file], stdin: "hi\n", files: { [file]: "be brief" } });
  expect(call.env.JWT_SECRET).toBeUndefined();
});

it.each([
  [{ email: "a@b.c", subscriptionType: "Claude Team" }, true],
  [{ tokenSource: "none", apiProvider: "firstParty" }, false],
])("reads only whether a login exists", async (account, signedIn) => {
  const fake = fakeClaude({ control: { account } });
  expect(await readSignIn(fake.bin)).toEqual({ signedIn });
});

it("is signed out when the CLI exits without answering", async () => {
  expect(await readSignIn(fakeClaude({ exitCode: 1 }).bin)).toEqual({ signedIn: false });
  expect(await readSignIn("/nonexistent/claude")).toEqual({ signedIn: false });
});

it("the MCP server lists tools and refuses calls", async () => {
  const tools = [{ name: "get_weather", description: "d", inputSchema: { type: "object" } }];
  const file = path.join(tempDir(), "tools.json");
  fs.writeFileSync(file, JSON.stringify(tools));
  const server = spawn(process.execPath, ["-e", MCP_SERVER_SOURCE, file], { stdio: ["pipe", "pipe", "inherit"] });
  let out = "";
  server.stdout.on("data", (d) => { out += d; });
  const closed = new Promise((resolve) => server.on("close", resolve));
  server.stdin.end([
    { id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
    { method: "notifications/initialized" },
    { id: 2, method: "tools/list" },
    { id: 3, method: "tools/call", params: { name: "get_weather", arguments: {} } },
    { id: 4, method: "ping" },
    { id: 5, method: "resources/list" },
  ].map((m) => JSON.stringify({ jsonrpc: "2.0", ...m })).join("\n") + "\n");
  expect(await closed).toBe(0);
  const replies = out.trim().split("\n").map(JSON.parse);
  expect(replies.map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
  const [init, list, call, ping, unknown] = replies;
  expect(init.result).toMatchObject({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: expect.any(String) } });
  expect(list.result).toEqual({ tools });
  expect(call.error).toMatchObject({ code: expect.any(Number) });
  expect(call.result).toBeUndefined();
  expect(ping.result).toEqual({});
  expect(unknown.error.code).toBe(-32601);
});
