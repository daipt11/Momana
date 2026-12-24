import { describe, it, expect, afterAll, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { ClaudeCodeExecutor, testClaudeCodeConnection } from "../../open-sse/executors/claude-code.js";
import { makeFakeClaude } from "../helpers/fakeClaude.js";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-data-"));
const previousDataDir = process.env.DATA_DIR;
process.env.DATA_DIR = dataDir;

const MODEL = "claude-sonnet-5-6";
const ev = (event) => ({ type: "stream_event", event });
const init = (tools) => ({ type: "system", subtype: "init", tools });
const start = { type: "message_start", message: { id: "msg_1", role: "assistant", content: [] } };
const stop = { type: "message_stop" };
const text = (t) => ({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: t } });
const toolStart = (index, name) => ({ type: "content_block_start", index, content_block: { type: "tool_use", id: `toolu_${index}`, name, input: {}, caller: { type: "direct" } } });
const answer = [init([]), ev(start), ev(text("Hi")), ev(stop)];
const tool = { name: "get_price", description: "d", input_schema: { type: "object", properties: {} } };
const request = (extra) => ({ model: MODEL, messages: [{ role: "user", content: "secret-prompt" }], ...extra });

const fakes = [];
function setup(scenario, options) {
  const fake = makeFakeClaude(scenario);
  fakes.push(fake);
  const executor = new ClaudeCodeExecutor({ findBinary: () => fake.bin, ...options });
  const run = (extra, signal, stream) => executor.execute({ model: MODEL, body: request(extra), signal, stream }).then((r) => r.response);
  return { fake, executor, run };
}

async function until(check, ms = 2000) {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`timed out: ${check}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
const alive = (pid) => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};
const tempDir = (call) => {
  const i = call.argv.indexOf("--system-prompt-file");
  return i < 0 ? null : path.dirname(call.argv[i + 1]);
};
const gone = (call) => !alive(call.pid) && !(call.childPid && alive(call.childPid)) && !(tempDir(call) && fs.existsSync(tempDir(call)));
const events = (body) => body.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));

// Every outcome of every test must leave no process and no temp dir.
const cancels = [];
afterEach(async () => {
  await Promise.all(cancels.splice(0).map((response) => response.body.cancel().catch(() => {})));
  for (const fake of fakes.splice(0)) {
    await until(() => fake.calls().every(gone));
    fake.cleanup();
  }
});
afterAll(() => {
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe("claude-code executor", () => {
  it("streams text as Claude SSE", async () => {
    const { run } = setup({ lines: answer });
    const response = await run();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    const body = await response.text();
    expect(body.startsWith("event: message_start\ndata: ")).toBe(true);
    expect(body).toContain("event: message_stop\n");
    expect(events(body)).toEqual([start, text("Hi"), stop]);
  });

  it("strips the tool prefix from two parallel calls, then ends", async () => {
    const { run } = setup({ lines: [init(["mcp__m__get_price"]), ev(start), ev(toolStart(0, "mcp__m__get_price")), ev(toolStart(1, "mcp__m__get_price")), ev(stop)], hang: true });
    const blocks = events(await (await run({ tools: [tool] })).text()).filter((e) => e.content_block).map((e) => e.content_block);
    expect(blocks).toEqual([0, 1].map((i) => ({ type: "tool_use", id: `toolu_${i}`, name: "get_price", input: {} })));
  });

  it("stops at message_stop and kills the whole group", async () => {
    const { fake, run } = setup({ lines: answer, hang: true, spawnChild: true });
    await (await run()).text();
    const [call] = fake.calls();
    await until(() => gone(call));
  });

  it("ignores subagent events", async () => {
    const { run } = setup({ lines: [ev(start), { ...ev(text("sub")), parent_tool_use_id: "toolu_x" }, ev(stop)] });
    expect(events(await (await run()).text())).toEqual([start, stop]);
  });

  it("keeps Vietnamese text split mid-character", async () => {
    const { run } = setup({ lines: [ev(start), ev(text("Giá Bitcoin đang tăng")), ev(stop)], splitUtf8: true });
    expect(events(await (await run()).text())[1].delta.text).toBe("Giá Bitcoin đang tăng");
  });

  it("cleans up when the client cancels mid-stream", async () => {
    const { fake, run } = setup({ lines: [ev(start)], hang: true });
    const response = await run();
    await response.body.cancel();
    const [call] = fake.calls();
    await until(() => gone(call));
  });

  it("cleans up when the signal aborts mid-stream", async () => {
    const { fake, run } = setup({ lines: [ev(start)], hang: true });
    const abort = new AbortController();
    const response = await run({}, abort.signal);
    abort.abort();
    await expect(response.text()).rejects.toMatchObject({ name: "AbortError" });
    const [call] = fake.calls();
    await until(() => gone(call));
  });

  it("rejects with AbortError when the signal aborts before the first event", async () => {
    const { fake, run } = setup({ hang: true });
    const abort = new AbortController();
    const pending = expect(run({}, abort.signal)).rejects.toMatchObject({ name: "AbortError" });
    await until(() => fake.calls().length === 1);
    abort.abort();
    await pending;
    await until(() => gone(fake.calls()[0]));
  });

  it("does not spawn for an already aborted signal", async () => {
    const { fake, run } = setup({ lines: answer });
    await expect(run({}, AbortSignal.abort())).rejects.toMatchObject({ name: "AbortError" });
    expect(fake.calls()).toEqual([]);
  });

  it.each([
    ["the CLI exits after message_start", [ev(start)]],
    ["the CLI restarts the message", [ev(start), ev(start), ev(stop)]],
  ])("ends with an error event when %s", async (_, lines) => {
    const { run } = setup({ lines });
    const body = await (await run()).text();
    expect(body).toContain("event: error\n");
    expect(events(body).map((e) => e.type)).toEqual(["message_start", "error"]);
    expect(events(body)[1].error.type).toBe("api_error");
  });

  it("answers 502 on a tool list mismatch", async () => {
    const { run } = setup({ lines: [init(["mcp__m__other"]), ev(start), ev(stop)], hang: true });
    expect((await run({ tools: [tool] })).status).toBe(502);
  });

  it("allows four processes at once", async () => {
    const { run } = setup({ lines: [ev(start)], hang: true });
    const responses = await Promise.all([run(), run(), run(), run(), run()]);
    cancels.push(...responses.filter((r) => r.ok));
    expect(responses.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 429]);
    await cancels.shift().body.cancel();
    const next = await run();
    cancels.push(next);
    expect(next.status).toBe(200);
  });

  it("answers 502 when no event arrives in time", async () => {
    const { fake, run } = setup({ hang: true }, { firstEventTimeoutMs: 1000 });
    expect((await run()).status).toBe(502);
    await until(() => fake.calls().every(gone));
  });

  it.each([true, false])("gives up on a CLI that stalls after the first event (stream %s)", async (stream) => {
    const { executor, run } = setup({ lines: [ev(start)], hang: true }, { stallTimeoutMs: 200 });
    const response = await run({}, undefined, stream);
    const body = await response.text();
    if (stream) expect(events(body).map((e) => e.type)).toEqual(["message_start", "error"]);
    else expect(executor.parseError(response, body)).toEqual({ status: 502, message: "Claude Code stopped answering" });
  }, 4000);

  it("rejects a non-streaming request with AbortError when aborted mid-answer", async () => {
    const { fake, run } = setup({ lines: [ev(start)], hang: true });
    const abort = new AbortController();
    const pending = expect(run({}, abort.signal, false)).rejects.toMatchObject({ name: "AbortError" });
    await until(() => fake.calls()[0]?.stdin.includes("\n"));
    await new Promise((resolve) => setTimeout(resolve, 100));
    abort.abort();
    await pending;
  }, 4000);

  it("leaves no process or prompt file when Momana exits mid-request", async () => {
    const { fake } = setup({ lines: [ev(start)], hang: true });
    const executorUrl = new URL("../../open-sse/executors/claude-code.js", import.meta.url).href;
    const script = path.join(dataDir, "exit-mid-request.mjs");
    fs.writeFileSync(script, `
      const { ClaudeCodeExecutor } = await import(${JSON.stringify(executorUrl)});
      const executor = new ClaudeCodeExecutor({ findBinary: () => ${JSON.stringify(fake.bin)} });
      await executor.execute({ model: ${JSON.stringify(MODEL)}, body: ${JSON.stringify(request())} });
      process.exit(0);
    `);
    execFileSync(process.execPath, [script], { env: { ...process.env, DATA_DIR: dataDir }, timeout: 20_000 });
    const [call] = fake.calls();
    expect(tempDir(call)).toBeTruthy();
    await until(() => gone(call));
  });

  it("releases the slot when the temp files cannot be written", async () => {
    const { run } = setup({ lines: answer }, { maxProcesses: 1 });
    await (await run()).text();
    const previous = process.env.TMPDIR;
    process.env.TMPDIR = path.join(dataDir, "missing");
    try {
      expect((await run()).status).toBe(502);
    } finally {
      if (previous === undefined) delete process.env.TMPDIR;
      else process.env.TMPDIR = previous;
    }
    expect((await run()).status).toBe(200);
  });

  it("keeps files private, the prompt out of argv, and marks stdin", async () => {
    const { fake, run } = setup({ lines: [init(["mcp__m__get_price"]), ev(start)], hang: true });
    const response = await run({ tools: [tool] });
    cancels.push(response);
    await until(() => fake.calls()[0]?.stdin.includes("\n"));
    const [call] = fake.calls();
    const dir = tempDir(call);
    expect(fs.statSync(dir).mode & 0o777).toBe(0o700);
    for (const name of fs.readdirSync(dir)) expect(fs.statSync(path.join(dir, name)).mode & 0o777).toBe(0o600);
    expect(call.argv.some((a) => a.includes("secret-prompt"))).toBe(false);
    expect(JSON.parse(call.stdin).client_composed).toBe(true);
    expect(JSON.parse(fs.readFileSync(path.join(dir, "tools.json"), "utf8"))[0].name).toBe("get_price");
    const { m } = JSON.parse(call.files[path.join(dir, "mcp.json")]).mcpServers;
    expect(m).toMatchObject({ type: "stdio", command: process.execPath });
    expect(m.args.at(-1)).toBe(path.join(dir, "tools.json"));
  });

  it.each([
    ["binary missing", { findBinary: () => null }, {}, 503, "Claude Code is not installed on the Momana host"],
    ["old version", {}, { version: "2.1.100" }, 503, "2.1.248"],
    ["not signed in", {}, { lines: [{ type: "assistant", error: "authentication_failed" }] }, 401, "Run `claude` on the host and sign in"],
    ["rate limited", {}, { lines: [{ type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: 1798105800 } }, { type: "result", is_error: true }] }, 429, "usage limit", 1798105800000],
    ["unknown model", {}, { lines: [{ type: "assistant", error: "model_not_found", api_error_status: 404 }] }, 404, MODEL],
    ["result 429", {}, { lines: [{ type: "result", is_error: true, api_error_status: 429, result: "secret" }] }, 429, "usage limit"],
    ["crash", {}, { exitCode: 1, stderr: "secret /home/x" }, 502, "Claude Code failed"],
  ])("maps %s", async (_, options, scenario, status, message, resetsAtMs) => {
    const { executor, run } = setup(scenario, options);
    const response = await run();
    const parsed = executor.parseError(response, await response.text());
    expect(parsed.status).toBe(status);
    expect(parsed.message).toContain(message);
    expect(parsed.message).not.toContain("secret");
    expect(parsed.resetsAtMs).toBe(resetsAtMs);
  });

  it("maps a request error to 400", async () => {
    const { executor, run } = setup({ lines: answer });
    const response = await run({ tool_choice: { type: "any" } });
    expect(response.status).toBe(400);
    expect(executor.parseError(response, await response.text()).message).toContain("tool_choice");
  });

  it("parses a non-JSON error body", () => {
    const parsed = new ClaudeCodeExecutor().parseError({ status: 502 }, "<html>");
    expect(parsed).toEqual({ status: 502, message: "HTTP 502" });
  });
});

describe("testClaudeCodeConnection", () => {
  const signedIn = { account: { subscriptionType: "max" } };

  it("fails without a model run when not signed in", async () => {
    const { fake, executor } = setup({ control: { account: {} } });
    expect(await testClaudeCodeConnection(executor)).toEqual({ valid: false, error: "Run `claude` on the host and sign in" });
    expect(fake.calls()).toHaveLength(1);
  });

  // The fake answers with fixed lines, so the random code is read from the history it was given.
  it("is valid when the answer holds the code, invalid otherwise", async () => {
    const block = { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } };
    const silent = setup({ control: signedIn, lines: [ev(start), ev(block), ev(text("Hi")), ev(stop)] });
    expect(await testClaudeCodeConnection(silent.executor)).toEqual({ valid: false, error: "Claude Code did not read the resumed conversation" });

    const echo = setup({ control: signedIn, lines: [init(["mcp__m__get_code"]), ev(start), ev(stop)] });
    const execute = echo.executor.execute.bind(echo.executor);
    echo.executor.execute = async (args) => {
      const code = JSON.stringify(args.body).match(/MOMANA-\d{4}/)[0];
      const result = await execute(args);
      const message = await result.response.json();
      return { ...result, response: Response.json({ ...message, content: [{ type: "text", text: code }] }) };
    };
    expect(await testClaudeCodeConnection(echo.executor)).toEqual({ valid: true, error: null });
  });
});
