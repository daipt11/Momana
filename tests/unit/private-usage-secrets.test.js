import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

let db;
let adapter;
let tempDir;
const keys = ["sk-shared-aaaaaa-same", "sk-shared-bbbbbb-same"];
const timestamp = new Date(Date.now() - 1000).toISOString();

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-private-usage-"));
  vi.stubEnv("DATA_DIR", tempDir);
  vi.resetModules();
  delete global._dbAdapter;
  db = await import("@/lib/db/index.js");
  await db.initDb();
  adapter = await (await import("@/lib/db/driver.js")).getAdapter();
  for (const [index, apiKey] of keys.entries()) {
    await db.saveRequestUsage({
      timestamp, apiKey, provider: "openai", model: "gpt-4", cost: 0,
      tokens: { prompt_tokens: (index + 1) * 10, completion_tokens: 5 },
    });
  }
});

afterAll(() => {
  global._dbAdapter?.instance?.close?.();
  delete global._dbAdapter;
  vi.unstubAllEnvs();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

it.each(["24h", "today", "7d", "all"])("keeps %s stats secret-free without merging keys with identical masks", async (period) => {
  const stats = await db.getUsageStats(period);
  const entries = Object.values(stats.byApiKey);
  expect(entries).toHaveLength(2);
  expect(entries.map((entry) => entry.promptTokens).sort((a, b) => a - b)).toEqual([10, 20]);
  expect(entries.every((entry) => entry.apiKeyMasked === "sk-share***same")).toBe(true);
  expect(entries.every((entry) => entry.keyName && entry.lastUsed === timestamp)).toBe(true);
  for (const key of keys) expect(JSON.stringify(stats)).not.toContain(key);
});

it("does not expose raw keys from legacy daily buckets", async () => {
  // Existing databases already have raw-key bucket names. Keep them readable.
  const row = adapter.get("SELECT dateKey, data FROM usageDaily LIMIT 1");
  const day = JSON.parse(row.data);
  const legacy = {};
  for (const entry of Object.values(day.byApiKey)) {
    legacy[`${entry.apiKey}|gpt-4|openai`] = entry;
  }
  day.byApiKey = legacy;
  adapter.run("UPDATE usageDaily SET data = ? WHERE dateKey = ?", [JSON.stringify(day), row.dateKey]);
  const stats = await db.getUsageStats("7d");
  expect(Object.keys(stats.byApiKey)).toHaveLength(2);
  for (const key of keys) expect(JSON.stringify(stats)).not.toContain(key);
});
