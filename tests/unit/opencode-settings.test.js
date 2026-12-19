import { afterEach, beforeEach, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { GET, POST, PATCH, DELETE } from "@/app/api/cli-tools/opencode-settings/route.js";

vi.mock("@/lib/db", () => ({ getApiKeys: async () => [], getSettings: async () => ({}) }));

let sandbox;
let configPath;
beforeEach(async () => {
  sandbox = await fs.mkdtemp(path.join(os.tmpdir(), "opencode-settings-"));
  vi.spyOn(os, "homedir").mockReturnValue(sandbox);
  vi.stubEnv("PATH", sandbox);
  configPath = path.join(sandbox, ".config/opencode/opencode.jsonc");
  await fs.mkdir(path.dirname(configPath), { recursive: true });
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await fs.rm(sandbox, { recursive: true, force: true });
});

it.skipIf(process.platform === "win32")("detects the user installation outside the service PATH", async () => {
  const binDir = path.join(sandbox, ".opencode/bin");
  await fs.mkdir(binDir, { recursive: true });
  await fs.writeFile(path.join(binDir, "opencode"), "", { mode: 0o700 });
  expect(await (await GET()).json()).toMatchObject({ installed: true });
});

it("uses the existing JSONC file for status, apply, clear and reset", async () => {
  await fs.writeFile(configPath, '{\n  // local preference\n  "theme": "dark",\n}');
  expect(await (await GET()).json()).toMatchObject({ installed: true, configPath });
  expect((await POST(new Request("http://local", {
    method: "POST", body: JSON.stringify({ model: "demo", baseUrl: "http://local" }),
  }))).status).toBe(200);
  expect(await (await GET()).json()).toMatchObject({ hasMomana: true, opencode: { activeModel: "demo" } });
  expect((await PATCH(new Request("http://local", {
    method: "PATCH", body: JSON.stringify({ clearActiveModel: true }),
  }))).status).toBe(200);
  expect(await (await GET()).json()).toMatchObject({ opencode: { activeModel: null } });
  expect((await DELETE(new Request("http://local"))).status).toBe(200);
  expect(await (await GET()).json()).toMatchObject({ hasMomana: false });
  expect(await fs.readFile(configPath, "utf8")).toContain("// local preference");
  expect(await fs.readFile(configPath, "utf8")).toContain('"theme": "dark"');
  await expect(fs.access(path.join(path.dirname(configPath), "opencode.json"))).rejects.toMatchObject({ code: "ENOENT" });
});

it("refuses to overwrite malformed configuration", async () => {
  const broken = '{ "provider": {';
  await fs.writeFile(configPath, broken);
  expect((await POST(new Request("http://local", {
    method: "POST", body: JSON.stringify({ model: "demo", baseUrl: "http://local" }),
  }))).status).toBe(500);
  expect(await fs.readFile(configPath, "utf8")).toBe(broken);
});
