import { describe, expect, it } from "vitest";
import { getAddedModelCount } from "@/app/(dashboard)/dashboard/providers/addedModelCount.js";
import { getModelsByProviderId } from "@/shared/constants/models";

describe("added provider model count", () => {
  it("counts the one enabled Gemini model rather than its catalog", () => {
    const disabled = { gemini: getModelsByProviderId("gemini").filter((m) => m.id !== "gemini-3.5-flash-lite").map((m) => m.id) };
    expect(getAddedModelCount({
      providerId: "gemini", disabled,
      customModels: [{ providerAlias: "gemini", id: "gemini-3.5-flash-lite", type: "llm" }],
    })).toBe(1);
    expect(getAddedModelCount({ providerId: "gemini", disabled: { gemini: getModelsByProviderId("gemini").map((m) => m.id) } })).toBe(0);
  });

  it("counts OAuth custom and legacy entries without duplicates", () => {
    const disabled = { xai: getModelsByProviderId("xai").map((m) => m.id) };
    expect(getAddedModelCount({
      providerId: "xai", disabled,
      customModels: [{ providerAlias: "xai", id: "custom", type: "llm" }],
      modelAliases: { a: "xai/custom", b: "xai/legacy", c: "xai/legacy", d: "gemini/other" },
    })).toBe(2);
  });

  it("counts compatible-node models by internal ID, not display prefix", () => {
    expect(getAddedModelCount({
      providerId: "openai-compatible-chat-test",
      customModels: [
        { providerAlias: "openai-compatible-chat-test", id: "org/model", type: "llm" },
        { providerAlias: "display-prefix", id: "wrong-storage-key", type: "llm" },
        { providerAlias: "other-node", id: "org/model", type: "llm" },
      ],
      modelAliases: { legacy: "openai-compatible-chat-test/legacy" },
    })).toBe(2);
  });

  it("uses the storage alias for passthrough models", () => {
    const disabled = { openrouter: getModelsByProviderId("openrouter").map((m) => m.id) };
    expect(getAddedModelCount({ providerId: "openrouter", disabled })).toBe(0);
    expect(getAddedModelCount({
      providerId: "openrouter", disabled,
      customModels: [{ providerAlias: "openrouter", id: "local-model", type: "llm" }],
    })).toBe(1);
  });

  it("counts enabled catalog models once and keeps media kinds separate", () => {
    const catalog = getModelsByProviderId("gemini");
    const llm = catalog.find((m) => !(m.kind || m.type) || (m.kind || m.type) === "llm");
    const disabled = { gemini: catalog.filter((m) => m.id !== llm.id).map((m) => m.id) };
    expect(getAddedModelCount({
      providerId: "gemini", disabled,
      customModels: [
        { providerAlias: "gemini", id: llm.id, type: "llm" },
        { providerAlias: "gemini", id: "media-only", type: "stt" },
      ],
      modelAliases: { renamed: `gemini/${llm.id}` },
    })).toBe(1);
    expect(getAddedModelCount({
      providerId: "custom-embedding-test", kind: "embedding", providerNode: { prefix: "embed", type: "custom-embedding" },
      customModels: [{ providerAlias: "embed", id: "vector-model", type: "embedding" }],
    })).toBe(1);
  });
});
