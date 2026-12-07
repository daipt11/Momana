// Teamsoclo: OpenAI-compatible preset whose API keys are obtained by redeeming CDK codes.
export const TEAMSOCLO_PRESET = {
  name: "Teamsoclo",
  prefix: "tsl",
  apiType: "openai-chat",
  baseUrl: "https://gpt.teamsoclo.site/v1",
  defaultModel: "gpt-5.6-sol",
};

export const TEAMSOCLO_REDEEM_URL = "https://redeem.teamsoclo.site/api/redeem";

export const MAX_CDK_CODES_PER_REQUEST = 50;

const CDK_PATTERN = /TSL-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/gi;

export function isTeamsocloBaseUrl(baseUrl) {
  try {
    return new URL(baseUrl).hostname === "gpt.teamsoclo.site";
  } catch {
    return false;
  }
}

// Accepts free-form text (one code per line, bullets, commas...) and returns unique upper-cased codes.
export function parseCdkCodes(input) {
  const text = Array.isArray(input) ? input.join("\n") : String(input || "");
  const matches = text.match(CDK_PATTERN) || [];
  return [...new Set(matches.map((c) => c.toUpperCase()))];
}
