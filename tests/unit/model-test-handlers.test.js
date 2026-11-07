import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/localDb", () => ({ getSettings: async () => ({}), validateApiKey: vi.fn() }));
vi.mock("@/shared/utils/machineId", () => ({ getConsistentMachineId: async () => "internal-test-token" }));
vi.mock("@/lib/usageDb.js", () => ({ saveRequestUsage: vi.fn() }));
vi.mock("../../src/sse/services/auth.js", () => ({
  getProviderCredentials: vi.fn(), markAccountUnavailable: vi.fn(async () => ({ shouldFallback: true })),
  clearAccountError: vi.fn(), extractApiKey: () => null, isValidApiKey: vi.fn(),
}));
vi.mock("../../src/sse/services/tokenRefresh.js", () => ({ checkAndRefreshToken: async (_, creds) => creds, updateProviderCredentials: vi.fn() }));
vi.mock("../../src/sse/services/model.js", () => ({ getModelInfo: async () => ({ provider: "openai", model: "test" }), getComboModels: vi.fn(async () => null) }));
vi.mock("../../src/sse/services/keyAccess.js", () => ({ getKeyAccessContext: async () => null, enforceKeyAccess: async () => null }));
vi.mock("open-sse/handlers/ttsCore.js", () => ({ handleTtsCore: vi.fn(async () => ({ success: false, status: 429, error: "test error" })) }));
vi.mock("open-sse/handlers/imageGenerationCore.js", () => ({ handleImageGenerationCore: vi.fn(async () => ({ success: false, status: 429, error: "test error" })) }));
vi.mock("open-sse/handlers/imageProviders/index.js", () => ({ getImageAdapter: () => null }));
import { getProviderCredentials, markAccountUnavailable } from "../../src/sse/services/auth.js";
import { handleTts } from "../../src/sse/handlers/tts.js";
import { handleImageGeneration } from "../../src/sse/handlers/imageGeneration.js";
beforeEach(() => {
  vi.clearAllMocks();
  getProviderCredentials.mockResolvedValueOnce({ connectionId: "first" }).mockResolvedValueOnce({ connectionId: "second" }).mockResolvedValue(null);
});
it.each([["tts", handleTts], ["image", handleImageGeneration]])("threads the trusted marker through %s account fallback", async (_, handler) => {
  const response = await handler(new Request("http://localhost/api/v1/test", {
    method: "POST", headers: { "x-9r-model-test": "1", "x-9r-cli-token": "internal-test-token", "content-type": "application/json" },
    body: JSON.stringify({ model: "openai/test", input: "test", prompt: "test" }),
  }));
  expect(response.status).toBe(429);
  expect(getProviderCredentials).toHaveBeenCalledTimes(3);
  expect(getProviderCredentials.mock.calls[0][3].skipAccountStateUpdates).toBe(true);
  expect(markAccountUnavailable).toHaveBeenCalledTimes(2);
  expect(markAccountUnavailable.mock.calls[0][6]).toEqual({ skipAccountStateUpdates: true });
});
