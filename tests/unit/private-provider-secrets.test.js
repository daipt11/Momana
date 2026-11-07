import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { toProviderConnectionResponse } from "@/lib/providerConnectionResponse.js";

const secrets = {
  copilotToken: "copilot-private", clientSecret: "client-private", idToken: "id-private",
  mimoPassToken: "mimo-private", zcodeJwtToken: "zcode-private", zaiBusinessToken: "zai-private",
  zaiRefreshToken: "refresh-private", sessionToken: "session-private", PASSWORD: "password-private",
};

it.each(["github", "kiro", "xiaomi-mimo", "zcode", "zai", "bedrock", "custom-provider"])(
  "strips secret-looking fields for %s without mutating stored data", (provider) => {
    const connection = {
      provider, apiKey: "top-key", accessToken: "top-access", refreshToken: "top-refresh", idToken: "top-id",
      providerSpecificData: {
        ...secrets, region: "us-east-1",
        connectionProxyUrl: "socks5://user:pass@proxy.example:1080",
        nested: { clientSecret: "nested-secret", label: "keep" },
      },
    };
    const safe = toProviderConnectionResponse(connection);
    expect(safe).toEqual({
      provider, apiKeyPreview: "t…", providerSpecificData: {
        region: "us-east-1", connectionProxyUrl: "socks5://***@proxy.example:1080", nested: { label: "keep" },
      },
    });
    expect(connection.providerSpecificData.clientSecret).toBe("client-private");
    expect(connection.providerSpecificData.connectionProxyUrl).toBe("socks5://user:pass@proxy.example:1080");
  },
);

let tempDir;
let models;
let routes;
beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-private-provider-"));
  vi.stubEnv("DATA_DIR", tempDir);
  vi.resetModules();
  delete global._dbAdapter;
  models = await import("@/models/index.js");
  routes = await import("@/app/api/providers/[id]/route.js");
});
afterAll(() => {
  global._dbAdapter?.instance?.close?.();
  delete global._dbAdapter;
  vi.unstubAllEnvs();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

it("preserves saved secrets and proxy credentials when a region form round-trips sanitized data", async () => {
  const saved = await models.createProviderConnection({
    provider: "kiro", name: "Private", authType: "oauth",
    providerSpecificData: { ...secrets, region: "us-east-1", connectionProxyUrl: "http://user:pass@proxy.example:8080" },
  });
  const params = { params: Promise.resolve({ id: saved.id }) };
  const detail = await routes.GET(new Request("https://9router.local/api/providers/test"), params);
  const { connection } = await detail.json();
  expect(connection.providerSpecificData).not.toHaveProperty("clientSecret");
  const response = await routes.PUT(new Request("https://9router.local/api/providers/test", {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ providerSpecificData: { ...connection.providerSpecificData, region: "us-west-2" } }),
  }), params);
  expect(response.status).toBe(200);
  const stored = await models.getProviderConnectionById(saved.id);
  expect(stored.providerSpecificData).toMatchObject({
    ...secrets, region: "us-west-2", connectionProxyUrl: "http://user:pass@proxy.example:8080",
  });
  for (const secret of Object.values(secrets)) expect(JSON.stringify(await response.clone().json())).not.toContain(secret);
});
