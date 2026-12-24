// Dashboard trim: the built-in provider catalog is cut to the owner's whitelist.
import { describe, it, expect } from "vitest";
import REGISTRY from "open-sse/providers/registry/index.js";
import { PROVIDERS, PROVIDER_MEDIA } from "open-sse/providers/index.js";
import { AI_PROVIDERS } from "@/shared/constants/providers.js";

const WHITELIST = [
  "gemini", "nvidia", "openrouter", "openai", "anthropic", "deepseek", "xai", "groq",
  "ollama", "ollama-local", "opencode", "claude-code",
  "voyage-ai", "elevenlabs", "edge-tts", "deepgram",
  "brave-search", "exa", "firecrawl", "tavily", "jina-reader",
].sort();

describe("provider whitelist", () => {
  it("registry contains exactly the whitelist", () => {
    expect(REGISTRY.map((e) => e.id).sort()).toEqual(WHITELIST);
  });

  it("dashboard catalog contains exactly the whitelist", () => {
    expect(Object.keys(AI_PROVIDERS).sort()).toEqual(WHITELIST);
  });

  it("kept providers resolve", () => {
    for (const id of ["nvidia", "openrouter", "gemini"]) {
      expect(PROVIDERS[id], id).toBeTruthy();
      expect(PROVIDERS[id].baseUrl || PROVIDERS[id].transports, id).toBeTruthy();
    }
    expect(PROVIDER_MEDIA.gemini.serviceKinds).toContain("embedding");
    expect(PROVIDER_MEDIA.nvidia.serviceKinds).toContain("tts");
    expect(PROVIDER_MEDIA.openrouter.serviceKinds).toContain("embedding");
  });
});
