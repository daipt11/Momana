// Custom provider "API Type" choices -> provider-node type/apiType sent to /api/provider-nodes.
const VARIANT_CONFIG = {
  openai: {
    type: "openai-compatible",
    defaultBaseUrl: "https://api.openai.com/v1",
    namePlaceholder: "OpenAI Compatible (Prod)",
    prefixPlaceholder: "oc-prod",
    baseUrlHint: "Use the base URL (ending in /v1) for your OpenAI-compatible API.",
    modelIdPlaceholder: "e.g. gpt-4, claude-3-opus",
    errorLabel: "OpenAI Compatible",
  },
  anthropic: {
    type: "anthropic-compatible",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    namePlaceholder: "Anthropic Compatible (Prod)",
    prefixPlaceholder: "ac-prod",
    baseUrlHint: "Use the base URL (ending in /v1) for your Anthropic-compatible API. The system will append /messages.",
    modelIdPlaceholder: "e.g. claude-3-opus",
    errorLabel: "Anthropic Compatible",
  },
};

export const API_TYPE_OPTIONS = [
  { value: "openai-chat", label: "OpenAI – Chat Completions" },
  { value: "openai-responses", label: "OpenAI – Responses API" },
  { value: "anthropic", label: "Anthropic – Messages" },
];

export function resolveApiType(value) {
  if (value === "anthropic") return VARIANT_CONFIG.anthropic;
  return { ...VARIANT_CONFIG.openai, apiType: value === "openai-responses" ? "responses" : "chat" };
}
