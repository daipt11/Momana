import { describe, expect, it } from "vitest";
import { buildCliInput, ClaudeCodeRequestError } from "../../open-sse/services/claudeCodeRequest.js";
import { CLAUDE_SYSTEM_PROMPT } from "../../open-sse/config/appConstants.js";

const build = (body) => buildCliInput({ model: "claude-haiku-5-5", messages: [], ...body }, { cwd: "/w", version: "2.1.358" });

const hist = [
  { role: "user", content: "Price of BTC?" },
  { role: "assistant", content: [
    { type: "thinking", thinking: "x", signature: "s" },
    { type: "tool_use", id: "t1", name: "get_price", input: { symbol: "BTC" }, cache_control: { type: "ephemeral" } } ] },
  { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "91234" }] },
];

describe("buildCliInput", () => {
  it("puts a single user message on stdin with client_composed and no transcript", () => {
    const r = build({ messages: [{ role: "user", content: "hi @/etc/passwd" }] });
    expect(r.transcript).toEqual([]);
    expect(r.stdinMessage).toEqual({ type: "user", client_composed: true, parent_tool_use_id: null,
      message: { role: "user", content: [{ type: "text", text: "hi @/etc/passwd" }] } });
  });
  it("keeps trailing tool results in the transcript and asks to continue from them", () => {
    const r = build({ messages: hist });
    expect(r.transcript.map((l) => l.type)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(r.transcript.at(-1).message).toMatchObject({ stop_reason: "end_turn", content: [{ type: "text", text: "I have the tool results." }] });
    expect(r.stdinMessage.message.content).toEqual([{ type: "text", text: "Continue with my request using the tool results above." }]);
  });
  it("chains lines, prefixes tool names, drops thinking and cache_control", () => {
    const [a, b, c] = build({ messages: hist }).transcript;
    expect(a.parentUuid).toBeNull();
    expect(b.parentUuid).toBe(a.uuid);
    expect(c.parentUuid).toBe(b.uuid);
    expect(new Set([a.sessionId, b.sessionId, c.sessionId]).size).toBe(1);
    expect(b.message.content).toEqual([{ type: "tool_use", id: "t1", name: "mcp__m__get_price", input: { symbol: "BTC" } }]);
    expect(b.message.stop_reason).toBe("tool_use");
  });
  it("drops a tool result whose call is missing", () => {
    const r = build({ messages: [hist[2], { role: "user", content: "And now?" }] });
    expect(JSON.stringify(r.transcript)).not.toContain("tool_result");
    expect(r.stdinMessage.message.content[0].text).toBe("And now?");
  });
  it("drops a tool call whose result is missing", () => {
    const r = build({ messages: [hist[0], hist[1], { role: "user", content: "Never mind" }] });
    expect(JSON.stringify(r.transcript)).not.toContain("tool_use");
    expect(r.transcript.map((l) => l.type)).toEqual(["user"]);
    expect(r.stdinMessage.message.content[0].text).toBe("Never mind");
  });
  it("removes redacted_thinking and nested cache_control, keeps images, does not mutate the input", () => {
    const image = { type: "image", source: { type: "base64", media_type: "image/png", data: "AA==" } };
    const cc = { type: "ephemeral" };
    const messages = [
      hist[0],
      { role: "assistant", content: [{ type: "redacted_thinking", data: "d" }, hist[1].content[1]] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: [{ type: "text", text: "1", cache_control: cc }, image] }] },
      { role: "assistant", content: "ok" },
      { role: "user", content: [image, { type: "text", text: "see", cache_control: cc }] },
    ];
    const before = structuredClone(messages);
    const r = build({ messages });
    expect(JSON.stringify([r.transcript, r.stdinMessage])).not.toMatch(/cache_control|redacted_thinking/);
    expect(r.transcript[2].message.content[0].content).toEqual([{ type: "text", text: "1" }, image]);
    expect(r.stdinMessage.message.content).toEqual([image, { type: "text", text: "see" }]);
    expect(messages).toEqual(before);
  });
  it.each([[[{ role: "user", content: "a" }, { role: "assistant", content: "b" }]], [[{ role: "user", content: "" }]]])(
    "still sends one valid stdin message", (messages) => {
    expect(build({ messages }).stdinMessage.message.content).toEqual([{ type: "text", text: "Continue." }]);
  });
  it("joins system blocks without the injected Claude Code identity", () => {
    expect(build({ system: [{ type: "text", text: CLAUDE_SYSTEM_PROMPT }, { type: "text", text: "Be terse" }] }).systemPrompt).toBe("Be terse");
  });
  it("maps effort and tools", () => {
    const r = build({ output_config: { effort: "low" }, tools: [{ name: "f", description: "d", input_schema: { type: "object", properties: {} } }] });
    expect(r.effort).toBe("low");
    expect(r.tools).toEqual([{ name: "f", description: "d", inputSchema: { type: "object", properties: {} } }]);
    expect(build({}).effort).toBeNull();
  });
  it.each([
    [{ tool_choice: { type: "any" }, tools: [{ name: "f" }] }],
    [{ tool_choice: { type: "tool", name: "f" }, tools: [{ name: "f" }] }],
    [{ tools: [{ name: "x".repeat(57) }] }],
    [{ tools: [{ type: "web_search_20250305", name: "web_search" }] }],
    [{ model: "--settings" }],
    [{ output_config: { effort: "--mcp-config" } }],
  ])("refuses what the CLI cannot do", (body) => {
    expect(() => build(body)).toThrow(ClaudeCodeRequestError);
  });
  it("drops tools when tool_choice is none", () => {
    expect(build({ tool_choice: { type: "none" }, tools: [{ name: "f" }] }).tools).toEqual([]);
  });
});
