import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/localDb", () => ({ getSettings: vi.fn(async () => ({})), updateSettings: vi.fn(async (body) => body) }));
vi.mock("open-sse/services/combo.js", () => ({ resetComboRotation: vi.fn() }));
import { PATCH } from "@/app/api/settings/route.js";
import { updateSettings } from "@/lib/localDb";
beforeEach(() => vi.clearAllMocks());
const patch = (body) => PATCH(new Request("http://localhost/api/settings", { method: "PATCH", body: JSON.stringify(body) }));
it("drops removed settings while allowing requireApiKey", async () => {
  expect((await patch({ comboStrategy: "round-robin", rtkEnabled: true, authMode: "sso", requireApiKey: false })).status).toBe(200);
  expect(updateSettings).toHaveBeenCalledExactlyOnceWith({ requireApiKey: false });
});
it.each(["fallbackStrategy", "stickyRoundRobinLimit", "comboStrategy", "comboStickyRoundRobinLimit", "authMode", "ssoType", "rtkEnabled", "headroomUrl", "cavemanEnabled", "ponytailEnabled", "customPromptText", "pxpipeEnabled", "oidcIssuer", "samlMetadata", "outboundProxyUrl", "mitmEnabled", "outboundNoProxy", "dnsToolEnabled", "quotaVisibility", "password"])("drops %s without blocking per-combo strategies", async (key) => {
  await patch({ [key]: "removed", comboStrategies: { test: { fallbackStrategy: "fallback" } } });
  expect(updateSettings).toHaveBeenCalledExactlyOnceWith({ comboStrategies: { test: { fallbackStrategy: "fallback" } } });
});
