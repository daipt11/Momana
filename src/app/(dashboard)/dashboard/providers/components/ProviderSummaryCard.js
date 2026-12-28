import { WEB_COOKIE_PROVIDERS } from "@/shared/constants/providers";

export const PROVIDER_AUTH_LABELS = { oauth: "OAuth", apikey: "API key", cookie: "Cookie", none: "No auth" };

export function getProviderAuthModes(provider) {
  if (provider.noAuth) return ["none"];
  if (provider.authType === "cookie" || WEB_COOKIE_PROVIDERS[provider.id]) return ["cookie"];
  return ["apikey"];
}
