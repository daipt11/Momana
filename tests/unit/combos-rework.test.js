// Dashboard trim: combo ordering/metadata, alias rename keeps strategy, Check all.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renameComboStrategy } from "@/shared/utils/comboStrategies.js";
import { checkAll } from "@/app/(dashboard)/dashboard/combos/checkAll.js";

let tempDir;
const originalDataDir = process.env.DATA_DIR;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-combos-"));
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

describe("combos repo", () => {
  it("createCombo stores displayName/notes and appends sortOrder", async () => {
    const repo = await import("@/lib/db/repos/combosRepo.js");
    const a = await repo.createCombo({ name: "a", models: ["x/y"], displayName: "Alpha", notes: "n1" });
    const b = await repo.createCombo({ name: "b", models: [] });
    expect(a).toMatchObject({ displayName: "Alpha", notes: "n1", sortOrder: 0 });
    expect(b.sortOrder).toBe(1);
    const updated = await repo.updateCombo(b.id, { displayName: "Beta", notes: "n2" });
    expect(updated).toMatchObject({ displayName: "Beta", notes: "n2" });
    expect(await repo.getComboById(b.id)).toMatchObject({ displayName: "Beta", notes: "n2" });
  });

  it("getCombos orders by sortOrder / reorderCombos persists order", async () => {
    const repo = await import("@/lib/db/repos/combosRepo.js");
    const a = await repo.createCombo({ name: "a", models: [] });
    const b = await repo.createCombo({ name: "b", models: [] });
    const c = await repo.createCombo({ name: "c", models: [] });
    await repo.reorderCombos([c.id, a.id, b.id]);
    expect((await repo.getCombos()).map((x) => x.name)).toEqual(["c", "a", "b"]);
  });
});

describe("comboStrategies", () => {
  it("renaming alias moves comboStrategies key", () => {
    const before = { old: { fallbackStrategy: "round-robin" }, other: { fallbackStrategy: "fusion" } };
    const after = renameComboStrategy(before, "old", "new");
    expect(after).toEqual({ new: { fallbackStrategy: "round-robin" }, other: { fallbackStrategy: "fusion" } });
    expect(before).toHaveProperty("old"); // input not mutated
  });

  it("renaming alias without a strategy is a no-op", () => {
    const s = { other: { fallbackStrategy: "fusion" } };
    expect(renameComboStrategy(s, "old", "new")).toEqual(s);
    expect(renameComboStrategy(undefined, "old", "new")).toEqual({});
  });
});

describe("checkAll", () => {
  it("checkAll reports error for unknown model", async () => {
    const ping = async (model) => (model === "gone/model"
      ? { ok: false, latencyMs: 3, error: "Unknown provider" }
      : { ok: true, latencyMs: 42 });
    const res = await checkAll(["a/b", "gone/model", "c/d"], "llm", ping);
    expect(res).toEqual([
      { model: "a/b", ok: true, latencyMs: 42 },
      { model: "gone/model", ok: false, latencyMs: 3, error: "Unknown provider" },
      { model: "c/d", ok: true, latencyMs: 42 },
    ]);
  });

  it("checkAll turns a thrown ping into an error row", async () => {
    const res = await checkAll(["a/b"], "llm", async () => { throw new Error("network down"); });
    expect(res).toEqual([{ model: "a/b", ok: false, latencyMs: null, error: "network down" }]);
  });

  it("checkAll limits concurrency to 4", async () => {
    let inFlight = 0;
    let max = 0;
    const ping = async () => {
      inFlight++; max = Math.max(max, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return { ok: true, latencyMs: 5 };
    };
    const res = await checkAll(Array.from({ length: 10 }, (_, i) => `p/m${i}`), "llm", ping);
    expect(res).toHaveLength(10);
    expect(max).toBeLessThanOrEqual(4);
    expect(max).toBeGreaterThan(1);
  });
});

describe("localDb shim", () => {
  it("re-exports reorderCombos for the order route", async () => {
    const localDb = await import("@/lib/localDb");
    expect(typeof localDb.reorderCombos).toBe("function");
  });
});
