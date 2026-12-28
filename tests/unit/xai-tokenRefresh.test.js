import { describe, it, expect, vi } from "vitest";

// We can't easily import the open-sse switch logic without real PROVIDERS config,
// so verify the wrapper function shape directly via dynamic import.

describe("xai/token-refresh wrapper", () => {
  it("refreshXaiToken module loads without throwing", async () => {
    // Just verify the file imports cleanly. The actual wrapper is internal.
    const mod = await import("../../open-sse/services/tokenRefresh.js");
    expect(typeof mod.refreshTokenByProvider).toBe("function");
    expect(typeof mod.formatProviderCredentials).toBe("function");
  });

  it("formatProviderCredentials returns Bearer-shape for xai", async () => {
    const mod = await import("../../open-sse/services/tokenRefresh.js");
    const out = mod.formatProviderCredentials(
      "xai",
      { apiKey: "k", accessToken: "t", refreshToken: "r" },
      null
    );
    expect(out).toEqual({ apiKey: "k", accessToken: "t" });
  });

  it("refreshTokenByProvider returns null when refreshToken missing", async () => {
    const mod = await import("../../open-sse/services/tokenRefresh.js");
    const out = await mod.refreshTokenByProvider("xai", { refreshToken: "" }, null);
    expect(out).toBeNull();
  });

  it("refreshTokenByProvider returns expiresIn for refreshed xai tokens", async () => {
    const fetchMock = vi.fn(async () => Response.json({
      access_token: "new-access", refresh_token: "old-refresh-rotated", expires_in: 900, id_token: "id-token",
    }));
    vi.stubGlobal("fetch", fetchMock);

    const mod = await import("../../open-sse/services/tokenRefresh.js");
    const out = await mod.refreshTokenByProvider(
      "xai",
      { refreshToken: "old-refresh" },
      null
    );

    expect(out).toEqual({
      accessToken: "new-access",
      refreshToken: "old-refresh-rotated",
      expiresIn: 900,
      idToken: "id-token",
    });
    expect(out).not.toHaveProperty("expiresAt");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://auth.x.ai/oauth2/token");
    expect(Object.fromEntries(init.body)).toMatchObject({ grant_type: "refresh_token", refresh_token: "old-refresh" });
    vi.unstubAllGlobals();
  });
});
