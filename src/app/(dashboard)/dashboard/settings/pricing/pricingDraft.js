export const PRICING_FIELDS = ["input", "output", "cached", "reasoning", "cache_creation"];
const REQUIRED = ["input", "output"];
const DECIMAL = /^(\d+(\.\d*)?|\.\d+)$/;

export function toDraft(pricing) {
  return Object.fromEntries(PRICING_FIELDS.map((field) => [field, String(pricing?.[field] ?? "")]));
}

export function parseDraft(draft) {
  const pricing = {};
  const errors = {};
  for (const field of PRICING_FIELDS) {
    const text = draft[field].trim();
    if (!text) {
      if (REQUIRED.includes(field)) errors[field] = "Required";
    } else if (DECIMAL.test(text) && Number.isFinite(Number(text))) {
      pricing[field] = Number(text);
    } else {
      errors[field] = "Enter a number of 0 or more";
    }
  }
  return { pricing, errors };
}
