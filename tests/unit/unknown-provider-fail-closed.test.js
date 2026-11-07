import { afterEach, expect, it, vi } from "vitest";
vi.mock("@/lib/usageDb.js", () => ({ trackPendingRequest: vi.fn(), appendRequestLog: vi.fn(async () => {}), saveRequestDetail: vi.fn(async () => {}) }));
vi.mock("../../open-sse/utils/proxyFetch.js", () => ({ proxyAwareFetch: vi.fn(async () => Response.json({})) }));
import { proxyAwareFetch } from "../../open-sse/utils/proxyFetch.js";
import { getExecutor, DefaultExecutor } from "../../open-sse/executors/index.js";
import { handleChatCore } from "../../open-sse/handlers/chatCore.js";
import { handleEmbeddingsCore } from "../../open-sse/handlers/embeddingsCore.js";
import { handleImageGenerationCore } from "../../open-sse/handlers/imageGenerationCore.js";
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });
it.each(["kiro", "claude", "codex", "together", "github", "constructor", "toString"])("rejects %s before building a URL or sending credentials", (provider) => {
  const fetch = vi.fn(async () => Response.json({}));
  vi.stubGlobal("fetch", fetch);
  for (const make of [getExecutor, (id) => new DefaultExecutor(id)]) {
    expect(() => make(provider).buildUrl("test", false, 0, { apiKey: "test-credential" })).toThrow(`Provider ${provider} is not supported`);
  }
  expect(fetch).not.toHaveBeenCalled();
  expect(proxyAwareFetch).not.toHaveBeenCalled();
});
it.each([
  ["nvidia", "https://integrate.api.nvidia.com/v1/chat/completions"],
  ["openrouter", "https://openrouter.ai/api/v1/chat/completions"],
  ["gemini", "https://generativelanguage.googleapis.com/v1beta/models/test:generateContent"],
  ["openai-compatible-xyz", "https://node.example/v1/chat/completions"],
  ["anthropic-compatible-xyz", "https://node.example/v1/messages"],
])("preserves %s endpoint", (provider, url) => {
  expect(getExecutor(provider).buildUrl("test", false, 0, { providerSpecificData: { baseUrl: "https://node.example/v1" } })).toBe(url);
});
it.each([["chat", handleChatCore], ["embeddings", handleEmbeddingsCore], ["image", handleImageGenerationCore]])("returns a normal per-model error from %s without dispatch", async (_name, handler) => {
  const fetch = vi.fn(async () => Response.json({}));
  vi.stubGlobal("fetch", fetch);
  const result = await handler({ body: { messages: [{ role: "user", content: "hello" }], input: "hello", prompt: "hello" }, modelInfo: { provider: "codex", model: "test" }, credentials: { apiKey: "test-credential" } });
  expect(result.success).toBe(false);
  expect(result.status).toBe(400);
  expect((await result.response.json()).error.message).toContain("Provider codex is not supported");
  expect(fetch).not.toHaveBeenCalled();
  expect(proxyAwareFetch).not.toHaveBeenCalled();
});

vi.mock("@/lib/localDb", () => ({ getSettings: async () => ({}) }));
vi.mock("@/sse/services/model.js", () => ({
  getModelInfo: async (id) => ({ provider: id.split("/")[0], model: id.split("/")[1] }),
  getComboModels: async (id) => id === "removed-combo" ? ["kiro/test", "codex/test"] : null,
}));
vi.mock("@/sse/services/auth.js", () => ({
  getProviderCredentials: vi.fn(async () => null), markAccountUnavailable: vi.fn(), clearAccountError: vi.fn(),
  extractApiKey: () => null, isValidApiKey: async () => true,
}));
vi.mock("@/sse/services/tokenRefresh.js", () => ({ updateProviderCredentials: vi.fn(), checkAndRefreshToken: vi.fn() }));
vi.mock("@/sse/services/keyAccess.js", () => ({
  getKeyAccessContext: async () => null, enforceKeyAccess: async () => null,
  filterAdapterModels: async (_key, models) => models,
}));
vi.mock("@/sse/services/systemoneRouter.js", () => ({ resolveSmartChoice: vi.fn() }));
import { handleChat } from "@/sse/handlers/chat.js";
import { getProviderCredentials } from "@/sse/services/auth.js";

it.each(["kiro/test", "removed-combo"])("surfaces unsupported providers in app chat %s before credential lookup", async (model) => {
  const response = await handleChat(new Request("http://localhost/v1/chat/completions", { method: "POST", body: JSON.stringify({ model, messages: [{ role: "user", content: "hello" }] }) }));
  expect(response.status).toBe(400);
  expect((await response.json()).error.message).toContain("is not supported");
  expect(getProviderCredentials).not.toHaveBeenCalled();
  expect(proxyAwareFetch).not.toHaveBeenCalled();
});
