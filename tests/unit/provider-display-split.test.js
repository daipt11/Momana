// Guards E1: display fields live in providersDisplay.js, merged back into AI_PROVIDERS (shape unchanged).
import { describe, it, expect } from "vitest";

const DISPLAY_FIELDS = ["name", "icon", "color"];

describe("provider display split (E1)", () => {
  it("AI_PROVIDERS entries still carry merged display + transport", async () => {
    const { AI_PROVIDERS } = await import("../../src/shared/constants/providers.js");
    const anthropic = AI_PROVIDERS.anthropic;
    // display merged
    expect(anthropic.name).toBe("Anthropic");
    expect(anthropic.icon).toBe("smart_toy");
    // transport kept
    expect(anthropic.id).toBe("anthropic");
    expect(anthropic.alias).toBe("anthropic");
    // transport-heavy provider keeps its config
    expect(AI_PROVIDERS.gemini.serviceKinds).toContain("embedding");
    expect(AI_PROVIDERS.gemini.embeddingConfig).toBeTruthy();
  });

  it("display fields source from providersDisplay.js", async () => {
    const { PROVIDER_DISPLAY } = await import("../../src/shared/constants/providersDisplay.js");
    const { AI_PROVIDERS } = await import("../../src/shared/constants/providers.js");
    for (const f of DISPLAY_FIELDS) {
      expect(PROVIDER_DISPLAY.anthropic[f]).toBe(AI_PROVIDERS.anthropic[f]);
    }
  });

  it("helpers still work after split", async () => {
    const m = await import("../../src/shared/constants/providers.js");
    expect(m.ALIAS_TO_ID.anthropic).toBe("anthropic");
    expect(m.getProvidersByKind("embedding").length).toBeGreaterThan(0);
  });

});
