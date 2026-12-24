// handleChat -> chatCore -> ClaudeCodeExecutor against a fake `claude`.
import { describe, it, expect, afterAll, afterEach, beforeEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeFakeClaude } from "../helpers/fakeClaude.js";

// HOME too: usage logs ignore DATA_DIR, and findClaude falls back to ~/.local/bin.
const home = fs.mkdtempSync(path.join(os.tmpdir(), "cc-chat-"));
const previous = { HOME: process.env.HOME, DATA_DIR: process.env.DATA_DIR, PATH: process.env.PATH };
process.env.HOME = home;
process.env.DATA_DIR = path.join(home, "data");

const { handleChat } = await import("../../src/sse/handlers/chat.js");
const { testClaudeCodeConnection } = await import("../../open-sse/executors/claude-code.js");
const db = await import("../../src/lib/db/index.js");

const ev = (event) => ({ type: "stream_event", event });
const init = (tools = []) => ({ type: "system", subtype: "init", tools });
const start = ev({ type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: "claude-sonnet-5-6", content: [], usage: { input_tokens: 7, output_tokens: 1 } } });
const block = (index, content_block) => ev({ type: "content_block_start", index, content_block });
const delta = (index, d) => ev({ type: "content_block_delta", index, delta: d });
const blockStop = (index) => ev({ type: "content_block_stop", index });
const end = (stop_reason) => [ev({ type: "message_delta", delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 5 } }), ev({ type: "message_stop" })];
const textBlock = (t) => [block(0, { type: "text", text: "" }), delta(0, { type: "text_delta", text: t }), blockStop(0)];
const answer = [init(), start, ...textBlock("Hello"), ...end("end_turn")];
const toolBlock = (index, id, json) => [
  block(index, { type: "tool_use", id, name: "mcp__m__get_price", input: {} }),
  ...json.map((partial_json) => delta(index, { type: "input_json_delta", partial_json })),
  blockStop(index),
];
const twoCalls = [init(["mcp__m__get_price"]), start, ...toolBlock(0, "toolu_a", ['{"coin":', '"btc"}']), ...toolBlock(1, "toolu_b", [""]), ...end("tool_use")];
const broken = [init(), start, ...textBlock("Half")];

const schema = { type: "object", properties: {} };
const openaiTool = { type: "function", function: { name: "get_price", description: "d", parameters: schema } };
const claudeTool = { type: "custom", name: "get_price", description: "d", input_schema: schema };

let connection;
let fake;
const fakes = [];
function withFake(scenario) {
  fake = makeFakeClaude(scenario);
  fakes.push(fake);
  process.env.PATH = [path.dirname(fake.bin), "/usr/bin", "/bin"].join(path.delimiter);
  return fake;
}

const alive = (pid) => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};
async function until(check, ms = 3000) {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`timed out: ${check}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
const chat = (body, endpoint = "/v1/chat/completions") => handleChat(new Request(`http://localhost${endpoint}`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ model: "ccl/claude-sonnet-5-6", messages: [{ role: "user", content: "hi" }], ...body }),
}));
const claudeChat = (body) => chat({ max_tokens: 100, ...body }, "/v1/messages");
const argAfter = (flag) => {
  const { argv } = fake.calls()[0];
  return argv[argv.indexOf(flag) + 1];
};

beforeEach(async () => {
  await db.updateSettings({ requireApiKey: false });
  // A failed request locks its account, so every test gets a fresh one.
  for (const c of await db.getProviderConnections({ provider: "claude-code" })) await db.deleteProviderConnection(c.id);
  connection = await db.createProviderConnection({ provider: "claude-code", authType: "apikey", name: "local" });
});
afterEach(() => {
  for (const f of fakes.splice(0)) f.cleanup();
});
afterAll(() => {
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  fs.rmSync(home, { recursive: true, force: true });
});

describe("claude-code through handleChat, stream: false", () => {
  it("returns the text", async () => {
    withFake({ lines: answer });
    const response = await chat({ stream: false });
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.choices[0].message.content).toBe("Hello");
    expect(json.choices[0].finish_reason).toBe("stop");
    expect(json.usage.completion_tokens).toBe(5);
  });

  it("returns two tool calls with unprefixed names", async () => {
    withFake({ lines: twoCalls });
    const json = await (await chat({ stream: false, tools: [openaiTool] })).json();
    expect(json.choices[0].finish_reason).toBe("tool_calls");
    expect(json.choices[0].message.tool_calls.map((c) => [c.id, c.function.name, JSON.parse(c.function.arguments)]))
      .toEqual([["toolu_a", "get_price", { coin: "btc" }], ["toolu_b", "get_price", {}]]);
  });

  it("returns a Claude message for a Claude request with custom tools", async () => {
    withFake({ lines: twoCalls });
    const response = await claudeChat({ stream: false, tools: [claudeTool] });
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toMatchObject({ type: "message", stop_reason: "tool_use", stop_sequence: null, usage: { output_tokens: 5 } });
    expect(json.content.map((b) => [b.type, b.name, b.input])).toEqual([["tool_use", "get_price", { coin: "btc" }], ["tool_use", "get_price", {}]]);
  });

  it("collects thinking and its signature", async () => {
    withFake({ lines: [init(), start, block(0, { type: "thinking", thinking: "", signature: "" }), delta(0, { type: "thinking_delta", thinking: "hm" }), delta(0, { type: "signature_delta", signature: "sig" }), blockStop(0), block(1, { type: "text", text: "" }), delta(1, { type: "text_delta", text: "ok" }), blockStop(1), ...end("end_turn")] });
    const json = await (await claudeChat({ stream: false })).json();
    expect(json.content).toEqual([{ type: "thinking", thinking: "hm", signature: "sig" }, { type: "text", text: "ok" }]);
  });

  it("answers a mid-answer failure like a failure before the first event", async () => {
    const outcome = async (lines) => {
      withFake({ lines });
      const response = await chat({ stream: false });
      const result = [response.status, (await response.text()).replace(/reset after \w+/, "")];
      await db.updateProviderConnection(connection.id, { "modelLock_claude-sonnet-5-6": null, testStatus: "active" });
      return result;
    };
    const midAnswer = await outcome(broken);
    expect(midAnswer[0]).toBeGreaterThanOrEqual(500);
    expect(midAnswer[1]).toContain("[502]: Claude Code failed");
    expect(midAnswer[1]).not.toContain("Half");
    expect(midAnswer).toEqual(await outcome([init(), { type: "result", is_error: true }]));
  });

  it("streams SSE when the request has no stream field", async () => {
    withFake({ lines: answer });
    const response = await chat({});
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    await response.text();
  });
});

describe("claude-code through handleChat, streaming", () => {
  it("tells an OpenAI client about a mid-answer failure", async () => {
    withFake({ lines: broken });
    const body = await (await chat({ stream: true })).text();
    expect(body).toContain("Half");
    expect(body).toContain('"error":{');
    expect(body).toContain("Claude Code failed");
    expect(body).not.toMatch(/"finish_reason":"/);
    expect(body.trim().endsWith("data: [DONE]")).toBe(true);
  });

  it("tells a Claude client about a mid-answer failure", async () => {
    withFake({ lines: broken });
    const body = await (await claudeChat({ stream: true })).text();
    expect(body).toContain("event: error\n");
    expect(body).not.toContain("message_stop");
  });

  // The Responses translator is not ours to change: it must at least not report completion.
  it("never completes a failed answer for a Responses client", async () => {
    withFake({ lines: broken });
    const body = await (await chat({ stream: true, input: "hi", messages: undefined }, "/v1/responses")).text();
    expect(body).toContain("Half");
    expect(body).not.toContain("response.completed");
  });

  it("passes a clean model and the effort of a thinking suffix", async () => {
    withFake({ lines: answer });
    await (await chat({ stream: true, model: "ccl/claude-sonnet-5-6(high)" })).text();
    expect(argAfter("--model")).toBe("claude-sonnet-5-6");
    expect(argAfter("--effort")).toBe("high");
  });

  it("does not back off the connection when it is busy", async () => {
    withFake({ lines: [init(), start], hang: true });
    const held = [];
    for (let i = 0; i < 4; i++) held.push(await chat({ stream: true }));
    const busy = await chat({ stream: true });
    expect(busy.ok).toBe(false);
    expect((await db.getProviderConnectionById(connection.id)).backoffLevel || 0).toBe(0);
    await Promise.all(held.map((r) => r.body.cancel()));
    await until(() => fake.calls().every((c) => !alive(c.pid)));
  });
});

describe("testClaudeCodeConnection default executor", () => {
  it("shares the process limit between calls", async () => {
    withFake({ control: { account: { subscriptionType: "max" } }, lines: answer, delayMs: 1000 });
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => testClaudeCodeConnection()));
    expect(results.filter((r) => r.error.includes("busy"))).toHaveLength(1);
  });
});
