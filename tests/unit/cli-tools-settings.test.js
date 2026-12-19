import { afterEach, expect, it, vi } from "vitest";
import { loadToolSettings, saveAddedTools, fetchToolStatuses, resetTool } from "@/app/(dashboard)/dashboard/cli-tools/toolSettings.js";

afterEach(() => vi.unstubAllGlobals());
it("seeds missing settings once and preserves an explicitly empty list", async () => {
  let settings = {};
  const writes = [];
  vi.stubGlobal("fetch", async (url, options) => {
    if (options?.method === "PATCH") {
      settings = JSON.parse(options.body);
      writes.push(settings);
      return Response.json(settings);
    }
    return Response.json(url.endsWith("all-statuses") ? { claude: { hasMomana: true }, droid: { hasMomana: true } } : settings);
  });
  expect((await loadToolSettings()).added).toEqual(["claude"]);
  await loadToolSettings();
  expect(writes).toEqual([{ cliToolsAdded: ["claude"] }]);
  settings = { cliToolsAdded: [] };
  expect((await loadToolSettings()).added).toEqual([]);
  expect(writes).toHaveLength(1);
});
it("propagates API failures without treating unknown status as safe to remove", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ error: "Permission denied" }, { status: 500 }));
  await expect(fetchToolStatuses()).rejects.toThrow("Permission denied");
  await expect(resetTool("claude")).rejects.toThrow("Permission denied");
  await expect(saveAddedTools([])).rejects.toThrow("Permission denied");
});
it("shows the message from nested route errors", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ error: { message: "Cannot reset Hermes" } }, { status: 500 }));
  await expect(resetTool("hermes")).rejects.toThrow("Cannot reset Hermes");
});
it("shares concurrent first-run initialization", async () => {
  let writes = 0;
  vi.stubGlobal("fetch", async (url, options) => {
    if (options?.method === "PATCH") writes++;
    return Response.json(url.endsWith("all-statuses") ? { codex: { hasMomana: true } } : {});
  });
  const results = await Promise.all([loadToolSettings(), loadToolSettings()]);
  expect(results.map((result) => result.added)).toEqual([["codex"], ["codex"]]);
  expect(writes).toBe(1);
});
