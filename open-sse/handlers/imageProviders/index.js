// Image provider adapter registry
import createOpenAIAdapter from "./openai.js";
import gemini from "./gemini.js";

const ADAPTERS = {
  openai: createOpenAIAdapter("openai"),

  openrouter: createOpenAIAdapter("openrouter"),

  xai: createOpenAIAdapter("xai"),

  gemini,

};

export function getImageAdapter(provider) {
  return ADAPTERS[provider] || null;
}

export function isImageProvider(provider) {
  return provider in ADAPTERS;
}
