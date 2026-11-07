import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const guardMocks = vi.hoisted(() => ({
  nextResponse: Symbol("next"),
  jsonResponse: vi.fn((body, init) => ({
    status: init?.status || 200,
    body,
  })),
  getSettings: vi.fn(),
  validateApiKey: vi.fn(),
  getConsistentMachineId: vi.fn(),
  verifyDashboardAuthToken: vi.fn(),
}));

describe("API Key Preview and Provider Keys Route", () => {
  describe("previewApiKey", () => {
    it("returns first 6 chars + '…' + last 4 chars for keys with trimmed length > 12", async () => {
      const { previewApiKey } = await import("@/lib/providerConnectionResponse.js");
      const key = "sk-proj-1234567890abcdef";
      const preview = previewApiKey(key);
      expect(preview).toBe("sk-pro…cdef");
      expect(preview).toContain("…");
      // Never contains the middle
      expect(preview).not.toContain("1234567890");
    });

    it("handles trimmed keys with whitespace when length > 12", async () => {
      const { previewApiKey } = await import("@/lib/providerConnectionResponse.js");
      const preview = previewApiKey("  sk-1234567890123  ");
      expect(preview).toBe("sk-123…0123");
    });

    it("returns first char + '…' for keys with trimmed length <= 12 (never whole key)", async () => {
      const { previewApiKey } = await import("@/lib/providerConnectionResponse.js");
      expect(previewApiKey("123456789012")).toBe("1…");
      expect(previewApiKey("sk-short")).toBe("s…");
      expect(previewApiKey("a")).toBe("a…");
      expect(previewApiKey("  short  ")).toBe("s…");
      expect(previewApiKey("sk-short")).not.toContain("short");
    });

    it("returns undefined for absent or empty keys", async () => {
      const { previewApiKey } = await import("@/lib/providerConnectionResponse.js");
      expect(previewApiKey("")).toBeUndefined();
      expect(previewApiKey("   ")).toBeUndefined();
      expect(previewApiKey(null)).toBeUndefined();
      expect(previewApiKey(undefined)).toBeUndefined();
      expect(previewApiKey(12345)).toBeUndefined();
    });
  });

  describe("toProviderConnectionResponse", () => {
    it("includes apiKeyPreview and excludes apiKey for non-empty string", async () => {
      const { toProviderConnectionResponse } = await import("@/lib/providerConnectionResponse.js");
      const connection = {
        id: "conn-1",
        provider: "openai",
        apiKey: "sk-proj-1234567890abcdef",
        name: "My OpenAI",
      };
      const res = toProviderConnectionResponse(connection);
      expect(res.apiKeyPreview).toBe("sk-pro…cdef");
      expect(res.apiKey).toBeUndefined();
    });

    it("does not include apiKeyPreview when apiKey is absent or empty", async () => {
      const { toProviderConnectionResponse } = await import("@/lib/providerConnectionResponse.js");
      const noKeyConn = { id: "conn-2", provider: "openai" };
      const emptyKeyConn = { id: "conn-3", provider: "openai", apiKey: "" };
      const wsKeyConn = { id: "conn-4", provider: "openai", apiKey: "   " };

      expect(toProviderConnectionResponse(noKeyConn).apiKeyPreview).toBeUndefined();
      expect(toProviderConnectionResponse(emptyKeyConn).apiKeyPreview).toBeUndefined();
      expect(toProviderConnectionResponse(wsKeyConn).apiKeyPreview).toBeUndefined();
      expect(toProviderConnectionResponse(noKeyConn).apiKey).toBeUndefined();
    });
  });

  describe("GET /api/providers and GET /api/provider-keys/[id]", () => {
    let tempDir;
    let originalDataDir;

    beforeEach(() => {
      originalDataDir = process.env.DATA_DIR;
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-provider-keys-test-"));
      process.env.DATA_DIR = tempDir;
      vi.resetModules();
      vi.doMock("next/server", () => ({
        NextResponse: {
          json(body, init = {}) {
            return new Response(JSON.stringify(body), {
              status: init.status || 200,
              headers: { "Content-Type": "application/json", ...(init.headers || {}) },
            });
          },
        },
      }));
    });

    afterEach(() => {
      vi.doUnmock("next/server");
      vi.resetModules();
      vi.clearAllMocks();
      if (tempDir) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
      if (originalDataDir === undefined) {
        delete process.env.DATA_DIR;
      } else {
        process.env.DATA_DIR = originalDataDir;
      }
    });

    it("list route GET /api/providers response contains apiKeyPreview and no apiKey", async () => {
      const { createProviderConnection } = await import("@/models/index.js");
      const { GET } = await import("@/app/api/providers/route.js");

      await createProviderConnection({
        provider: "openai",
        name: "Test List Key",
        authType: "apikey",
        apiKey: "sk-proj-9999888877776666",
      });

      const response = await GET();
      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.connections).toBeInstanceOf(Array);
      const conn = data.connections.find((c) => c.name === "Test List Key");
      expect(conn).toBeDefined();
      expect(conn.apiKeyPreview).toBe("sk-pro…6666");
      expect(conn.apiKey).toBeUndefined();
    });

    it("GET /api/provider-keys/[id] returns full key with Cache-Control: no-store for existing connection", async () => {
      const { createProviderConnection } = await import("@/models/index.js");
      const { GET: getProviderKey } = await import("@/app/api/provider-keys/[id]/route.js");

      const created = await createProviderConnection({
        provider: "anthropic",
        name: "Test Detail Key",
        authType: "apikey",
        apiKey: "sk-ant-api03-abcdefghijklmnop",
      });

      const response = await getProviderKey(
        new Request(`https://9router.local/api/provider-keys/${created.id}`),
        { params: Promise.resolve({ id: created.id }) }
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      const data = await response.json();
      expect(data.apiKey).toBe("sk-ant-api03-abcdefghijklmnop");
    });

    it("GET /api/provider-keys/[id] returns 404 for unknown id or connection without apiKey", async () => {
      const { createProviderConnection } = await import("@/models/index.js");
      const { GET: getProviderKey } = await import("@/app/api/provider-keys/[id]/route.js");

      const noKeyConn = await createProviderConnection({
        provider: "ollama",
        name: "No Key Connection",
        authType: "apikey",
      });

      // Unknown id
      const res404 = await getProviderKey(
        new Request("https://9router.local/api/provider-keys/unknown-id"),
        { params: Promise.resolve({ id: "unknown-id" }) }
      );
      expect(res404.status).toBe(404);
      const data404 = await res404.json();
      expect(data404.error).toBeDefined();

      // Connection without key
      const resNoKey = await getProviderKey(
        new Request(`https://9router.local/api/provider-keys/${noKeyConn.id}`),
        { params: Promise.resolve({ id: noKeyConn.id }) }
      );
      expect(resNoKey.status).toBe(404);
      const dataNoKey = await resNoKey.json();
      expect(dataNoKey.error).toBeDefined();
    });
  });

  describe("dashboardGuard protection for /api/provider-keys", () => {
    beforeEach(() => {
      vi.resetModules();
      vi.doMock("next/server", () => ({
        NextResponse: {
          next: vi.fn(() => guardMocks.nextResponse),
          json: guardMocks.jsonResponse,
          redirect: vi.fn((url) => ({ status: 307, url })),
        },
      }));

      vi.doMock("@/lib/localDb", () => ({
        getSettings: guardMocks.getSettings,
        validateApiKey: guardMocks.validateApiKey,
      }));

      vi.doMock("@/shared/utils/machineId", () => ({
        getConsistentMachineId: guardMocks.getConsistentMachineId,
      }));

      vi.doMock("@/lib/auth/dashboardSession", () => ({
        verifyDashboardAuthToken: guardMocks.verifyDashboardAuthToken,
      }));

      guardMocks.getSettings.mockResolvedValue({ requireLogin: false });
      guardMocks.getConsistentMachineId.mockResolvedValue("expected-cli-token");
      guardMocks.verifyDashboardAuthToken.mockResolvedValue(false);
    });

    afterEach(() => {
      vi.doUnmock("next/server");
      vi.doUnmock("@/lib/localDb");
      vi.doUnmock("@/shared/utils/machineId");
      vi.doUnmock("@/lib/auth/dashboardSession");
      vi.resetModules();
      vi.clearAllMocks();
    });

    it("returns 401 for /api/provider-keys/:id without auth even when settings.requireLogin === false", async () => {
      const { proxy } = await import("@/dashboardGuard.js");

      const unauthenticatedReq = {
        nextUrl: { pathname: "/api/provider-keys/conn-123" },
        headers: new Headers(),
        cookies: { get: vi.fn(() => undefined) },
        url: "http://localhost/api/provider-keys/conn-123",
      };

      const res = await proxy(unauthenticatedReq);
      expect(res.status).toBe(401);
      expect(res.body.error).toBe("Unauthorized");

      // With valid JWT cookie, should succeed
      const authenticatedReq = {
        nextUrl: { pathname: "/api/provider-keys/conn-123" },
        headers: new Headers(),
        cookies: { get: vi.fn((name) => (name === "auth_token" ? { value: "valid-token" } : undefined)) },
        url: "http://localhost/api/provider-keys/conn-123",
      };
      guardMocks.verifyDashboardAuthToken.mockResolvedValue(true);

      const authRes = await proxy(authenticatedReq);
      expect(authRes).toBe(guardMocks.nextResponse);

      // With valid CLI token, should succeed
      const cliReq = {
        nextUrl: { pathname: "/api/provider-keys/conn-123" },
        headers: new Headers({ "x-9r-cli-token": "expected-cli-token" }),
        cookies: { get: vi.fn(() => undefined) },
        url: "http://localhost/api/provider-keys/conn-123",
      };
      guardMocks.verifyDashboardAuthToken.mockResolvedValue(false);

      const cliRes = await proxy(cliReq);
      expect(cliRes).toBe(guardMocks.nextResponse);
    });
  });
});
