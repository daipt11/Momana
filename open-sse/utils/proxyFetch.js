const originalFetch = globalThis.fetch;
let insecureDispatcher = null;

const TLS_CERT_ERRORS = new Set([
  "SELF_SIGNED_CERT_IN_CHAIN",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "CERT_HAS_EXPIRED",
  "ERR_TLS_CERT_ALTNAME_INVALID",
]);

function isTlsCertError(err) {
  const code = err?.cause?.code || err?.code;
  return TLS_CERT_ERRORS.has(code);
}

async function getInsecureDispatcher() {
  if (!insecureDispatcher) {
    const { Agent } = await import("undici");
    insecureDispatcher = new Agent({ connect: { rejectUnauthorized: false } });
  }
  return insecureDispatcher;
}

/**
 * Direct fetch with a TLS fallback for self-signed certificates (STRICT_SSL=true disables it).
 */
export async function proxyAwareFetch(url, options = {}) {
  try {
    return await originalFetch(url, options);
  } catch (err) {
    const isStrictSsl = process.env.STRICT_SSL === "true" || process.env.STRICT_SSL === "1";
    if (!isStrictSsl && isTlsCertError(err)) {
      if (options.body && typeof options.body.getReader === "function" && options.body.locked) {
        throw err;
      }
      // ponytail: in-memory insecure agent fallback for self-signed MITM corporate/antivirus certs
      console.warn(`[ProxyFetch] TLS cert verification failed (${err.cause?.code || err.code}), retrying with insecure TLS: ${url}`);
      return await originalFetch(url, { ...options, dispatcher: await getInsecureDispatcher() });
    }
    throw err;
  }
}

/**
 * Patched global fetch with the TLS fallback
 */
async function patchedFetch(url, options = {}) {
  return proxyAwareFetch(url, options);
}

// Idempotency guard — only patch once to avoid wrapping multiple times
if (globalThis.fetch !== patchedFetch) {
  globalThis.fetch = patchedFetch;
}

export default patchedFetch;
