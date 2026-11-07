import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("@/lib/localDb", () => ({ getApiKeys: async () => [], getSettings: vi.fn(), validateApiKey: vi.fn() }));
vi.mock("@/shared/utils/machineId", () => ({ getConsistentMachineId: async () => "internal-test-token" }));
import { pingModelByKind } from "../../src/app/api/models/test/ping.js";
import { isInternalModelTest } from "../../src/dashboardGuard.js";
afterEach(() => vi.unstubAllGlobals());
describe("internal model tests", () => {
  it.each(["llm", "embedding", "image", "stt", "systemone"])("marks %s probes and preserves long errors", async (kind) => {
    const detail = "x".repeat(1000);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: { message: detail } }), { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await pingModelByKind("openai/test", kind);
    expect(new Headers(fetchMock.mock.calls[0][1].headers).get("x-9r-model-test")).toBe("1");
    expect(result.error).toContain(detail);
  });
  it.each([
    [{ "x-9r-model-test": "1", "x-9r-cli-token": "internal-test-token" }, true],
    [{ "x-9r-model-test": "1" }, false],
    [{ "x-9r-model-test": "1", "x-9r-cli-token": "wrong" }, false],
    [{ "x-9r-cli-token": "internal-test-token" }, false],
  ])("requires both the marker and valid internal token: %j", async (headers, expected) => {
    expect(await isInternalModelTest(new Request("http://localhost", { headers }))).toBe(expected);
  });
});
