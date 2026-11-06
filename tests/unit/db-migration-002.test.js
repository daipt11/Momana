// Migration 002 (dashboard trim): combo metadata columns + removal of hidden settings.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

let tempDir;
const originalDataDir = process.env.DATA_DIR;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-mig002-"));
  process.env.DATA_DIR = tempDir;
  delete global._dbAdapter;
  vi.resetModules();
});

afterEach(() => {
  try { global._dbAdapter?.instance?.close?.(); } catch {}
  delete global._dbAdapter;
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  if (originalDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDataDir;
});

// Boot, rewind DB to the pre-002 state (migration version 1) with the given data, then reboot so 002 runs.
async function bootFromV2({ combos = [], settings = {} }) {
  const { getAdapter } = await import("@/lib/db/driver.js");
  const db = await getAdapter();
  const cols = db.all(`PRAGMA table_info(combos)`).map((c) => c.name);
  for (const c of ["displayName", "notes", "sortOrder"]) {
    if (cols.includes(c)) db.exec(`ALTER TABLE combos DROP COLUMN ${c}`);
  }
  for (const c of combos) {
    db.run(`INSERT INTO combos(id, name, kind, models, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, ?)`,
      [c.id, c.name, null, JSON.stringify(c.models || []), c.createdAt, c.createdAt]);
  }
  db.run(`INSERT INTO settings(id, data) VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data`, [JSON.stringify(settings)]);
  db.run(`UPDATE _meta SET value = '1' WHERE key = 'schemaVersion'`);
  db.close?.();

  delete global._dbAdapter;
  vi.resetModules();
  const { getAdapter: getAdapter2 } = await import("@/lib/db/driver.js");
  return getAdapter2();
}

describe("migration 002", () => {
  it("migration 002 backfills sortOrder by createdAt", async () => {
    const db = await bootFromV2({
      combos: [
        { id: "c3", name: "three", createdAt: "2026-01-03T00:00:00.000Z" },
        { id: "c1", name: "one", createdAt: "2026-01-01T00:00:00.000Z" },
        { id: "c2", name: "two", createdAt: "2026-01-02T00:00:00.000Z" },
      ],
    });
    const rows = db.all(`SELECT id, sortOrder, displayName, notes FROM combos ORDER BY sortOrder`);
    expect(rows.map((r) => [r.id, r.sortOrder])).toEqual([["c1", 0], ["c2", 1], ["c3", 2]]);
    expect(rows.every((r) => r.displayName === null && r.notes === null)).toBe(true);
  });

  it("migration 002 preserves existing combos and providerStrategies", async () => {
    const models = ["nvidia/z-ai/glm-5.3-flash", "openrouter/x:free"];
    const providerStrategies = { nvidia: { fallbackStrategy: "round-robin", stickyRoundRobinLimit: 1 } };
    const comboStrategies = { "glm-5.3-flash": { fallbackStrategy: "round-robin" } };
    const db = await bootFromV2({
      combos: [{ id: "c1", name: "glm-5.3-flash", models, createdAt: "2026-01-01T00:00:00.000Z" }],
      settings: { providerStrategies, comboStrategies },
    });
    const combo = db.get(`SELECT name, models FROM combos WHERE id='c1'`);
    expect(combo.name).toBe("glm-5.3-flash");
    expect(JSON.parse(combo.models)).toEqual(models);
    const s = JSON.parse(db.get(`SELECT data FROM settings WHERE id=1`).data);
    expect(s.providerStrategies).toEqual(providerStrategies);
    expect(s.comboStrategies).toEqual(comboStrategies);
  });

  it("migration 002 resets hidden settings", async () => {
    const db = await bootFromV2({
      settings: {
        fallbackStrategy: "round-robin",
        stickyRoundRobinLimit: 7,
        comboStrategy: "round-robin",
        comboStickyRoundRobinLimit: 5,
        rtkEnabled: true,
        customPromptEnabled: true,
        customPrompt: "x",
        headroomEnabled: true,
        pxpipeEnabled: true,
        outboundProxyEnabled: true,
        outboundProxyUrl: "http://proxy:3128",
        dnsToolEnabled: { antigravity: true },
        authMode: "sso",
        ssoType: "saml",
        samlCert: "abc",
        oidcClientSecret: "secret",
        requireApiKey: true,
      },
    });
    const s = JSON.parse(db.get(`SELECT data FROM settings WHERE id=1`).data);
    for (const k of [
      "fallbackStrategy", "stickyRoundRobinLimit", "comboStrategy", "comboStickyRoundRobinLimit",
      "rtkEnabled", "customPromptEnabled", "customPrompt", "headroomEnabled", "pxpipeEnabled",
      "outboundProxyEnabled", "outboundProxyUrl", "dnsToolEnabled", "ssoType", "samlCert", "oidcClientSecret",
    ]) {
      expect(s, k).not.toHaveProperty(k);
    }
    expect(s.authMode).toBe("password");
    expect(s.requireApiKey).toBe(true);
  });
});
