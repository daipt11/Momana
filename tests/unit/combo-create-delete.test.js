import { afterEach, describe, expect, it, vi } from "vitest";
import { createCombo, deleteCombo } from "@/app/(dashboard)/dashboard/combos/comboRowHelpers";

const reply = (ok, body = {}) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok, status: ok ? 200 : 400, json: async () => body })));
const offline = () => vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
afterEach(() => vi.unstubAllGlobals());

describe("createCombo", () => {
  it("returns the message to show, or nothing on success", async () => {
    reply(true);
    expect(await createCombo({ name: "a" })).toBe("");
    reply(false, { error: "Combo name already exists" });
    expect(await createCombo({ name: "a" })).toBe("Combo name already exists");
    offline();
    expect(await createCombo({ name: "a" })).toBe("Failed to create combo");
  });
});

describe("deleteCombo", () => {
  it("throws without pruning while the combo still exists", async () => {
    const prune = vi.fn();
    reply(false);
    await expect(deleteCombo("1", prune)).rejects.toThrow();
    offline();
    await expect(deleteCombo("1", prune)).rejects.toThrow();
    expect(prune).not.toHaveBeenCalled();
  });

  it("reports a failed prune without failing the delete", async () => {
    reply(true);
    expect(await deleteCombo("1", async () => {})).toBe(true);
    expect(await deleteCombo("1", async () => { throw new Error("x"); })).toBe(false);
  });
});
