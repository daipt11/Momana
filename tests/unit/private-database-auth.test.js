import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/localDb", () => ({
  exportDb: vi.fn(async () => ({ exported: true })),
  importDb: vi.fn(), getSettings: vi.fn(async () => ({})), validateApiKey: vi.fn(),
}));
vi.mock("@/shared/utils/machineId", () => ({ getConsistentMachineId: async () => "valid-test-cli-token" }));
vi.mock("@/lib/auth/dashboardSession", () => ({
  verifyDashboardPassword: vi.fn(async (password) => password === "test-password"),
  verifyDashboardAuthToken: vi.fn(),
}));
vi.mock("@/lib/network/outboundProxy", () => ({ applyOutboundProxyEnv: vi.fn() }));

import { GET, POST } from "@/app/api/settings/database/route.js";
import { exportDb, importDb } from "@/lib/localDb";

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

function request(method, token, password) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (token !== null) headers.set("x-9r-cli-token", token);
  if (password) headers.set("x-9r-password", password);
  return new Request("https://9router.local/api/settings/database", {
    method, headers, ...(method === "POST" ? { body: JSON.stringify({ password, settings: {} }) } : {}),
  });
}

it.each([null, "", "1", "incorrect"])("requires password reconfirmation with CLI header %s", async (token) => {
  expect((await GET(request("GET", token))).status).toBe(401);
  expect((await POST(request("POST", token))).status).toBe(401);
  expect(exportDb).not.toHaveBeenCalled();
  expect(importDb).not.toHaveBeenCalled();
});

it("allows a valid CLI token without a password", async () => {
  expect((await GET(request("GET", "valid-test-cli-token"))).status).toBe(200);
  expect((await POST(request("POST", "valid-test-cli-token"))).status).toBe(200);
  expect(exportDb).toHaveBeenCalledOnce();
  expect(importDb).toHaveBeenCalledOnce();
});

it("allows password reconfirmation without a valid CLI token", async () => {
  expect((await GET(request("GET", "1", "test-password"))).status).toBe(200);
  expect((await POST(request("POST", null, "test-password"))).status).toBe(200);
});
