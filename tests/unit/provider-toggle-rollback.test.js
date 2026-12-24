import { describe, expect, it } from "vitest";
import { restoreFailed } from "@/app/(dashboard)/dashboard/providers/toggleConnections.js";

const previous = [{ id: "a", isActive: true }, { id: "b", isActive: false }, { id: "c", isActive: true }];
const optimistic = previous.map((c) => ({ ...c, isActive: false }));

describe("restoreFailed", () => {
  it("restores only the failed connections to their own previous state", () => {
    expect(restoreFailed(optimistic, previous, ["a"]).map((c) => c.isActive)).toEqual([true, false, false]);
  });
  it("keeps newer data and connections added meanwhile", () => {
    const now = [{ id: "a", isActive: false, name: "new" }, { id: "z", isActive: true }];
    expect(restoreFailed(now, previous, ["a", "z"])).toEqual([{ id: "a", isActive: true, name: "new" }, { id: "z", isActive: true }]);
  });
});
