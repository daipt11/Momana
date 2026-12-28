import { OllamaLocalExecutor } from "./ollama-local.js";
import { DefaultExecutor } from "./default.js";

const executors = {
  "ollama-local": new OllamaLocalExecutor(),
};

const defaultCache = new Map();

export function getExecutor(provider) {
  if (Object.hasOwn(executors, provider)) return executors[provider];
  if (!defaultCache.has(provider)) defaultCache.set(provider, new DefaultExecutor(provider));
  return defaultCache.get(provider);
}

export function hasSpecializedExecutor(provider) {
  return Object.hasOwn(executors, provider);
}

export { BaseExecutor } from "./base.js";
export { DefaultExecutor } from "./default.js";
export { OllamaLocalExecutor } from "./ollama-local.js";
