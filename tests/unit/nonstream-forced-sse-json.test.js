import { describe, expect, it, vi } from "vitest";

vi.mock("../../open-sse/utils/proxyFetch.js", () => ({ proxyAwareFetch: vi.fn() }));

vi.mock("@/lib/usageDb.js", () => ({
  trackPendingRequest: vi.fn(),
  appendRequestLog: vi.fn(async () => {}),
  saveRequestDetail: vi.fn(async () => {}),
  saveRequestUsage: vi.fn(async () => {}),
}));

import { handleChatCore } from "../../open-sse/handlers/chatCore.js";
import { proxyAwareFetch } from "../../open-sse/utils/proxyFetch.js";

describe("non-streaming clients receiving upstream SSE", () => {
  it("returns only JSON when a forced-stream provider returns a JSON completion", async () => {
    const completion = {
      id: "msg_test", object: "chat.completion", created: 1700000000, model: "claude-haiku-4-5",
      choices: [{ index: 0, message: { role: "assistant", content: "Hello world" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 },
    };
    proxyAwareFetch.mockResolvedValue(new Response(JSON.stringify(completion), {
      headers: { "content-type": "application/json" },
    }));

    const result = await handleChatCore({
      body: { model: "claude-haiku-4-5", stream: false, messages: [{ role: "user", content: "hello" }] },
      modelInfo: { provider: "openai", model: "claude-haiku-4-5" },
      credentials: { apiKey: "test-key" },
      clientRawRequest: { endpoint: "/v1/chat/completions", headers: { accept: "*/*" } },
    });
    const text = await result.response.text();

    expect(() => JSON.parse(text)).not.toThrow();
    expect(result.success).toBe(true);
    expect(result.response.headers.get("content-type")).toBe("application/json");
    expect(text).not.toContain("data: [DONE]");
    expect(JSON.parse(text)).toMatchObject({
      id: "msg_test", choices: [{ message: { content: "Hello world" } }],
    });
  });

  it.each(["openai-compatible-chat-test", "openai"])("returns only JSON for %s", async (provider) => {
    const chunks = [
      { id: "msg_test", object: "chat.completion.chunk", created: 1700000000, model: "test-model", choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }] },
      { id: "msg_test", choices: [{ index: 0, delta: { content: "Hello" }, finish_reason: null }] },
      { id: "msg_test", choices: [{ index: 0, delta: { content: " world" }, finish_reason: null }] },
      { id: "msg_test", choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 } },
    ];
    const bytes = new TextEncoder().encode(chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n");
    proxyAwareFetch.mockResolvedValue(new Response(new ReadableStream({
        start(controller) {
          for (let offset = 0; offset < bytes.length; offset += 23) controller.enqueue(bytes.slice(offset, offset + 23));
          controller.close();
        },
      }), { headers: { "content-type": "text/event-stream" } }));

    const result = await handleChatCore({
      body: { model: "test-model", stream: false, messages: [{ role: "user", content: "hello" }] },
      modelInfo: { provider, model: "test-model" },
      credentials: { apiKey: "test-key", providerSpecificData: { apiType: "chat", baseUrl: "https://example.invalid/v1" } },
      clientRawRequest: { endpoint: "/v1/chat/completions", headers: { accept: "*/*" } },
    });
    const text = await result.response.text();

    expect(result.success).toBe(true);
    expect(result.response.headers.get("content-type")).toBe("application/json");
    expect(text).not.toContain("data: [DONE]");
    expect(JSON.parse(text)).toMatchObject({
      id: "msg_test", object: "chat.completion",
      choices: [{ message: { role: "assistant", content: "Hello world" }, finish_reason: "stop" }],
      usage: { completion_tokens: 3 },
    });
  });
});
