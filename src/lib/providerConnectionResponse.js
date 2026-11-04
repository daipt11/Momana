import { AI_PROVIDERS } from "@/shared/constants/providers";

export function usesAwsCredentialForm(provider) {
  return AI_PROVIDERS[provider]?.credentialForm === "aws";
}

function redactProviderSpecificData(value) {
  if (Array.isArray(value)) return value.map(redactProviderSpecificData);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !/token|secret|password/i.test(key))
    .map(([key, entry]) => [key, key === "connectionProxyUrl" && typeof entry === "string"
      ? entry.replace(/(\/\/)[^/]*@/, "$1***@")
      : redactProviderSpecificData(entry)]));
}

export function toProviderConnectionResponse(connection) {
  const { apiKey, accessToken, refreshToken, idToken, ...safe } = connection;
  if (connection.providerSpecificData) {
    safe.providerSpecificData = redactProviderSpecificData(connection.providerSpecificData);
  }
  return safe;
}
