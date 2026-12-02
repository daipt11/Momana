import { afterEach, expect, it, vi } from "vitest";
import https from "node:https";
import pkg from "../../package.json" with { type: "json" };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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
  expect(await response.json()).toEqual({ currentVersion: pkg.version });
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(getSpy).not.toHaveBeenCalled();
});
