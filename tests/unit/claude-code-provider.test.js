import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { AI_PROVIDERS } from "@/shared/constants/providers.js";
import { PROVIDERS } from "../../open-sse/providers/index.js";
import { getExecutor } from "../../open-sse/executors/index.js";
import { ClaudeCodeExecutor } from "../../open-sse/executors/claude-code.js";
import { getCapabilitiesForModel } from "../../open-sse/providers/capabilities.js";
import { resolveProviderAlias } from "../../open-sse/services/model.js";
import { translateRequest } from "../../open-sse/translator/index.js";
import { buildCliInput, TOOL_PREFIX } from "../../open-sse/services/claudeCodeRequest.js";

const toCli = (body) => buildCliInput(
  translateRequest("openai", "claude", "claude-haiku-5-5", body, true, null, "claude-code"),
  { cwd: "/w", version: "2.1.358" },
);

describe("claude-code registry", () => {
  it("is registered, keyless, and off by default", () => {
    expect(AI_PROVIDERS["claude-code"]).toMatchObject({ name: "Claude Code (local)", keyless: true });
    expect(AI_PROVIDERS["claude-code"].noAuth).toBeUndefined();
    expect(AI_PROVIDERS["ollama-local"].keyless).toBe(true);
    expect(PROVIDERS["claude-code"]).toMatchObject({ format: "claude", quirks: { claudeSupportedToolTypes: ["custom"] } });
    expect(getExecutor("claude-code")).toBeInstanceOf(ClaudeCodeExecutor);
  });

  it("uses the ccl alias and leaves cc (CLI tool defaults) alone", () => {
    expect(resolveProviderAlias("ccl")).toBe("claude-code");
    expect(resolveProviderAlias("cc")).toBe("cc");
  });

  it.each(["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5", "claude-fable-5-2"])(
    "%s supports vision and adaptive effort", (m) => {
      expect(getCapabilitiesForModel("claude-code", m)).toMatchObject({
        vision: true, reasoning: true, thinkingFormat: "claude-adaptive", contextWindow: 1000000, maxOutput: 128000,
      });
    });

  it("carries an OpenAI reasoning_effort through to the CLI input", () => {
    expect(toCli({ messages: [{ role: "user", content: "hi" }], reasoning_effort: "low" }).effort).toBe("low");
  });

  it("keeps two parallel tool calls and both separate results in the transcript", () => {
    const call = (id) => ({ id, type: "function", function: { name: "get_price", arguments: "{}" } });
    const { transcript } = toCli({
      messages: [
        { role: "user", content: "prices?" },
        { role: "assistant", content: null, tool_calls: [call("t1"), call("t2")] },
        { role: "tool", tool_call_id: "t1", content: "1" },
        { role: "tool", tool_call_id: "t2", content: "2" },
      ],
      tools: [{ type: "function", function: { name: "get_price", parameters: { type: "object" } } }],
    });
    const blocks = transcript.flatMap((l) => l.message.content);
    expect(blocks.filter((b) => b.type === "tool_use").map((b) => [b.id, b.name]))
      .toEqual([["t1", `${TOOL_PREFIX}get_price`], ["t2", `${TOOL_PREFIX}get_price`]]);
    expect(blocks.filter((b) => b.type === "tool_result").map((b) => b.tool_use_id)).toEqual(["t1", "t2"]);
  });
});

describe("claude-code routes", () => {
  const originalDataDir = process.env.DATA_DIR;
  const probe = vi.fn();
  let tempDir, create, validate, testConnection;

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "momana-claude-code-"));
    process.env.DATA_DIR = tempDir;
    vi.resetModules();
    vi.doMock("next/server", () => ({
      NextResponse: { json: (body, init = {}) => new Response(JSON.stringify(body), { status: init.status || 200 }) },
    }));
    vi.doMock("open-sse/executors/claude-code.js", () => ({
      ClaudeCodeExecutor: class {}, testClaudeCodeConnection: probe,
    }));
    ({ POST: create } = await import("@/app/api/providers/route.js"));
    ({ POST: validate } = await import("@/app/api/providers/validate/route.js"));
    ({ testSingleConnection: testConnection } = await import("@/app/api/providers/[id]/test/testUtils.js"));
  });

  afterAll(() => {
    vi.doUnmock("open-sse/executors/claude-code.js");
    vi.doUnmock("next/server");
    process.env.DATA_DIR = originalDataDir;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const post = (handler, body) => handler(new Request("https://momana.local/api", { method: "POST", body: JSON.stringify(body) }));

  it("creates a connection without a key", async () => {
    const res = await post(create, { provider: "claude-code" });
    expect(res.status).toBe(201);
    expect((await res.json()).connection.name).toBe("Claude Code (local)");
  });

  it("still requires a key for openai", async () => {
    expect((await post(create, { provider: "openai", name: "x" })).status).toBe(400);
  });

  it("returns the CLI probe result from validate, and never fetches", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    probe.mockResolvedValueOnce({ valid: false, error: "Run `claude` on the host and sign in" });
    const res = await post(validate, { provider: "claude-code" });
    expect(await res.json()).toEqual({ valid: false, error: "Run `claude` on the host and sign in" });
    probe.mockResolvedValueOnce({ valid: true });
    expect(await (await post(validate, { provider: "claude-code" })).json()).toEqual({ valid: true, error: null });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("tests a saved connection through the CLI probe", async () => {
    const { connection } = await (await post(create, { provider: "claude-code", name: "t" })).json();
    probe.mockResolvedValueOnce({ valid: true });
    expect(await testConnection(connection.id)).toMatchObject({ valid: true });
  });
});
