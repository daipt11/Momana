import { describe, expect, it } from "vitest";
import { validateComboAlias } from "../../src/app/(dashboard)/dashboard/combos/comboRowHelpers.js";

describe("inline combo alias validation", () => {
  it.each(["combo", "Combo_2.1-backup", "123"])("accepts a routable alias: %s", (alias) => {
    expect(validateComboAlias(alias)).toBe("");
  });

  it.each(["", "   "])("requires an alias: %j", (alias) => {
    expect(validateComboAlias(alias)).toBe("Alias is required");
  });

  it.each(["my combo", "provider/model", " combo ", "cómbo"])("rejects an invalid route alias: %s", (alias) => {
    expect(validateComboAlias(alias)).toBe("Only letters, numbers, -, _ and . allowed");
  });
});
