import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/localDb", () => ({
  getProviderConnections: vi.fn(), updateProviderConnection: vi.fn(),
  getSettings: vi.fn(), getProxyPools: vi.fn(), validateApiKey: vi.fn(),
}));
vi.mock("@/lib/network/connectionProxy", () => ({ resolveConnectionProxyConfig: async () => ({}), pickProxyPoolId: vi.fn() }));
import { getProviderConnections, updateProviderConnection, getSettings } from "@/lib/localDb";
import { getProviderCredentials, markAccountUnavailable, clearAccountError } from "../../src/sse/services/auth.js";
const connection = { id: "test-account", provider: "openai", apiKey: "fake-key", lastError: "old error", testStatus: "unavailable" };
beforeEach(() => {
  vi.clearAllMocks();
  getProviderConnections.mockResolvedValue([connection]);
  getSettings.mockResolvedValue({ fallbackStrategy: "round-robin" });
});
describe("model test account state", () => {
  it("retains fallback without persisting an error or cooldown", async () => {
    const result = await markAccountUnavailable(connection.id, 429, "rate limited", "openai", "test", null, { skipAccountStateUpdates: true });
    expect(result.shouldFallback).toBe(true);
    expect(updateProviderConnection).not.toHaveBeenCalled();
  });
  it("does not rotate counters or clear existing errors on success", async () => {
    const credentials = await getProviderCredentials("openai", null, "test", { skipAccountStateUpdates: true });
    await clearAccountError(connection.id, credentials, "test");
    expect(credentials.connectionId).toBe(connection.id);
    expect(updateProviderConnection).not.toHaveBeenCalled();
  });
  it("still marks ordinary requests unavailable", async () => {
    await markAccountUnavailable(connection.id, 429, "rate limited", "openai", "test");
    expect(updateProviderConnection).toHaveBeenCalledWith(connection.id, expect.objectContaining({ testStatus: "unavailable", errorCode: 429 }));
  });
});
