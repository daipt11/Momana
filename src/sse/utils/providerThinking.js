import { stripThinkingSuffix } from "open-sse/translator/concerns/thinkingUnified.js";

export function resolveProviderThinking(settingsProviderThinking, provider, model) {
  const entry = settingsProviderThinking?.[provider];
  const level = entry?.models?.[stripThinkingSuffix(model)];
  return level ? { mode: level } : (entry?.mode ? entry : null);
}
