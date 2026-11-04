import { afterEach, expect, it, vi } from "vitest";
import https from "node:https";
import pkg from "../../package.json" with { type: "json" };

vi.mock("@/lib/appUpdater", () => ({
  killAppProcesses: vi.fn(),
  spawnUpdaterAndExit: vi.fn(),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("returns only the installed version without fetching an update", async () => {
  const fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  // The old implementation uses https.get rather than fetch.
  const getSpy = vi.spyOn(https, "get").mockImplementation(() => {
    throw new Error("Unexpected registry lookup");
  });
  const { GET } = await import("@/app/api/version/route.js");
  const response = await GET();
  expect(await response.json()).toEqual({
    currentVersion: pkg.version, latestVersion: pkg.version, hasUpdate: false,
  });
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(getSpy).not.toHaveBeenCalled();
});

it.each(["development", "production"])("refuses self-update in %s", async (mode) => {
  vi.stubEnv("NODE_ENV", mode);
  const { POST } = await import("@/app/api/version/update/route.js");
  const { killAppProcesses, spawnUpdaterAndExit } = await import("@/lib/appUpdater");
  const response = await POST();
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ error: "Self-update disabled" });
  expect(killAppProcesses).not.toHaveBeenCalled();
  expect(spawnUpdaterAndExit).not.toHaveBeenCalled();
});
