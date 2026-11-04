import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/providers/suggested-models/route.js";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [] }) }));
});
afterEach(() => vi.unstubAllGlobals());

function request(url, type = "openrouter-free") {
  return new Request(`https://9router.local/api/providers/suggested-models?${new URLSearchParams({ url, type })}`);
}

it.each([
  ["openrouter-free", "https://openrouter.ai/api/v1/models"],
  ["opencode-free", "https://opencode.ai/zen/v1/models"],
  ["opencode-go", "https://opencode.ai/zen/go/v1/models"],
  ["mimo-free", "https://models.dev/api.json"],
  ["minimax-code", "https://agent.minimax.cn/mavis/api/v1/models?region=cn&buildEnv=prod"],
  ["minimax-code", "https://agent.minimax.io/mavis/api/v1/models?region=en&buildEnv=prod"],
  ["airforce-free", "https://api.airforce/v1/models"],
  ["nous-free", "https://inference-api.nousresearch.com/v1/models"],
])("allows the %s dashboard catalog at %s", async (type, url) => {
  const response = await GET(request(url, type));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ data: [] });
  expect(fetch).toHaveBeenCalledWith(url, { redirect: "error" });
});

it.each([
  "http://openrouter.ai/api/v1/models",
  "https://127.0.0.1/private",
  "https://[::1]/private",
  "https://169.254.169.254/latest/meta-data/",
  "https://openrouter.ai.attacker.test/models",
  "https://openrouter.ai@attacker.test/models",
  "https://user:password@openrouter.ai/api/v1/models",
  "https://openrouter.ai:8443/api/v1/models",
  "https://models.dev/api.json",
  "file:///etc/passwd",
  "invalid-url",
])("rejects untrusted catalog URL %s before fetching", async (url) => {
  const response = await GET(request(url));
  expect(response.status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

it.each(["toString", "__proto__", "unknown"])("rejects unknown filter %s", async (type) => {
  const response = await GET(request("https://openrouter.ai/api/v1/models", type));
  expect(response.status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});
