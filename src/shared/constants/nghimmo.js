// Nghimmo: OpenAI-compatible preset whose keys can be topped up by stacking "redeem" keys onto them.
export const NGHIMMO_PRESET = {
  name: "Nghimmo",
  prefix: "nghimmo",
  apiType: "openai-chat",
  baseUrl: "https://api.nghimmo.com/v1",
};

export const NGHIMMO_REDEEM_APPLY_URL = "https://api.nghimmo.com/redeem/api/apply";

export const MAX_REDEEM_KEYS_PER_REQUEST = 50;

const REDEEM_KEY_PATTERN = /sk-[A-Za-z0-9]{16,}/g;

export function isNghimmoBaseUrl(baseUrl) {
  try {
    return new URL(baseUrl).hostname === "api.nghimmo.com";
  } catch {
    return false;
  }
}

// Accepts free-form text (one key per line, bullets, commas...) and returns unique keys in input order.
export function parseRedeemKeys(input) {
  const text = Array.isArray(input) ? input.join("\n") : String(input || "");
  return [...new Set(text.match(REDEEM_KEY_PATTERN) || [])];
}

export function maskKey(key) {
  return key.length > 12 ? `${key.slice(0, 6)}…${key.slice(-4)}` : "sk-…";
}
