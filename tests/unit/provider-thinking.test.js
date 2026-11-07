import { describe, expect, it } from "vitest";
import { resolveProviderThinking } from "../../src/sse/utils/providerThinking.js";

describe("resolveProviderThinking", () => {
  const settings = { codex: { mode: "low", models: { "gpt-6": "high" } } };

  it("prefers the requested model's level over the legacy mode", () => {
    expect(resolveProviderThinking(settings, "codex", "gpt-6")).toEqual({ mode: "high" });
  });

  it("strips a thinking suffix before looking up the model", () => {
    expect(resolveProviderThinking(settings, "codex", "gpt-6(max)")).toEqual({ mode: "high" });
  });

  it("falls back to the legacy provider configuration", () => {
    expect(resolveProviderThinking(settings, "codex", "other")).toEqual(settings.codex);
  });

  it("returns null for unknown providers or models without a legacy mode", () => {
    expect(resolveProviderThinking(settings, "unknown", "gpt-6")).toBeNull();
    expect(resolveProviderThinking({ codex: { models: { "gpt-6": "high" } } }, "codex", "other")).toBeNull();
    expect(resolveProviderThinking(undefined, "codex", "gpt-6")).toBeNull();
  });
});
