import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
it("offers only tunnel controls and password reset, without removed feature status", async () => {
  let menu;
  const menuModule = { exports: {} };
  runInNewContext(readFileSync(new URL("../../cli/src/cli/menus/settings.js", import.meta.url), "utf8"), {
    module: menuModule,
    require: (id) => id.endsWith("menuHelper") ? { showMenuWithBack: async (options) => { menu = options; } } : {},
  });
  await menuModule.exports.showSettingsMenu();
  const data = { settings: { rtkEnabled: true, headroomEnabled: true, authMode: "sso" } };
  expect(menu.items.map((item) => typeof item.label === "function" ? item.label(data) : item.label)).toEqual(["Tunnel ON", "Tunnel OFF", "🔑 Reset Password to Default"]);
  expect(await menu.headerContent(data)).not.toMatch(/RTK|Headroom|Auth:|SSO/);
});
