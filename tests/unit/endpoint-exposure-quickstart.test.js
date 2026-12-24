import { describe, it, expect, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { fetchExposureBlocker, getExposureBlocker } from "@/app/(dashboard)/dashboard/endpoint/exposure";
import { buildQuickStart } from "@/app/(dashboard)/dashboard/endpoint/quickStart";

describe("getExposureBlocker", () => {
  it("blocks exposure until login, password and API key are all in place", () => {
    const ok = { settingsLoaded: true, requireLogin: true, hasPassword: true, requireApiKey: true };
    expect(getExposureBlocker(ok)).toBeNull();
    expect(getExposureBlocker({ ...ok, requireLogin: false })).toMatch(/login/i);
    expect(getExposureBlocker({ ...ok, hasPassword: false })).toMatch(/password/i);
    expect(getExposureBlocker({ ...ok, requireApiKey: false })).toMatch(/Require API key/);
  });

  it("blocks until settings were really loaded", () => {
    const safe = { requireLogin: true, hasPassword: true, requireApiKey: true };
    expect(getExposureBlocker(safe)).toMatch(/still loading/);
    expect(getExposureBlocker({ ...safe, settingsLoaded: false })).toMatch(/still loading/);
    expect(getExposureBlocker({ ...safe, settingsLoaded: false, settingsFailed: true })).toMatch(/could not be loaded/);
  });
});

describe("buildQuickStart", () => {
  it("builds a command the shell reads back unchanged", () => {
    const args = { url: "http://h/v1", apiKey: "sk-a'b$(id)`x`", model: "combo'1" };
    const printed = execFileSync("sh", ["-c", `curl() { printf '%s\\n' "$@"; }\n${buildQuickStart(args)}`], { encoding: "utf8" });
    expect(printed).toContain(`Authorization: Bearer ${args.apiKey}`);
    expect(printed).toContain("http://h/v1/chat/completions");
    const body = printed.slice(printed.indexOf("{"));
    expect(JSON.parse(body).model).toBe(args.model);
  });

  it("uses placeholders when nothing is selected", () => {
    const text = buildQuickStart({ url: "http://h/v1" });
    expect(text).toContain("YOUR_API_KEY");
    expect(text).toContain("YOUR_MODEL");
  });
});

describe("fetchExposureBlocker", () => {
  it("reads the server every time and blocks when it cannot", async () => {
    const safe = { requireLogin: true, hasPassword: true, requireApiKey: true };
    const reply = (body, ok = true) => Promise.resolve({ ok, json: async () => body });
    const fetchMock = vi.fn()
      .mockReturnValueOnce(reply(safe))
      .mockReturnValueOnce(reply({ ...safe, requireLogin: false }))
      .mockReturnValueOnce(reply({ error: "boom" }, false))
      .mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);
    try {
      expect(await fetchExposureBlocker()).toBeNull();
      expect(await fetchExposureBlocker()).toMatch(/login/i);
      expect(await fetchExposureBlocker()).toMatch(/could not be loaded/);
      expect(await fetchExposureBlocker()).toMatch(/could not be loaded/);
      expect(fetchMock).toHaveBeenCalledTimes(4);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
