import { OpenCodeExecutor } from "./opencode.js";
import { OllamaLocalExecutor } from "./ollama-local.js";
import { DefaultExecutor } from "./default.js";
import { ClaudeCodeExecutor } from "./claude-code.js";

const executors = {
  opencode: new OpenCodeExecutor(),
  "ollama-local": new OllamaLocalExecutor(),
  "claude-code": new ClaudeCodeExecutor(),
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
export { OpenCodeExecutor } from "./opencode.js";
export { OllamaLocalExecutor } from "./ollama-local.js";
