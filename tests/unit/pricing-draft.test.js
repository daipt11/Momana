import { describe, it, expect } from "vitest";
import { toDraft, parseDraft } from "@/app/(dashboard)/dashboard/settings/pricing/pricingDraft.js";

describe("pricing draft", () => {
  it("keeps blank and zero apart", () => {
    expect(toDraft({ input: 0, output: 2.5 })).toEqual({ input: "0", output: "2.5", cached: "", reasoning: "", cache_creation: "" });
    expect(parseDraft({ input: "0", output: "2.5", cached: "", reasoning: "0", cache_creation: "" }))
      .toEqual({ pricing: { input: 0, output: 2.5, reasoning: 0 }, errors: {} });
  });

  it("rejects missing, negative and partial numbers", () => {
    expect(Object.keys(parseDraft({ input: "", output: "-1", cached: "1abc", reasoning: "", cache_creation: "" }).errors).sort())
      .toEqual(["cached", "input", "output"]);
  });

  it("accepts decimals in progress and rejects other number spellings", () => {
    const { pricing, errors } = parseDraft({ input: "0.", output: " .5 ", cached: "NaN", reasoning: "Infinity", cache_creation: "0x10" });
    expect(pricing).toEqual({ input: 0, output: 0.5 });
    expect(Object.keys(errors).sort()).toEqual(["cache_creation", "cached", "reasoning"]);
  });
});
