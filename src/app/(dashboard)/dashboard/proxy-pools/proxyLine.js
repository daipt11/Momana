export function parseProxyLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return null;

  if (trimmed.includes("://")) {
    const parsed = new URL(trimmed);
    const hostLabel = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
    return {
      proxyUrl: parsed.toString(),
      name: `Imported ${hostLabel}`,
    };
  }

  const parts = trimmed.split(":");
  if (parts.length === 4) {
    const [host, port, username, password] = parts;
    if (!host || !port || !username || !password) {
      throw new Error("Invalid host:port:user:pass format");
    }

    const proxyUrl = `http://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${host}:${port}`;
    const parsed = new URL(proxyUrl);
    return {
      proxyUrl: parsed.toString(),
      name: `Imported ${host}:${port}`,
    };
  }

  throw new Error("Unsupported format");
}

export function parseProxyList(text) {
  const entries = [];
  const errors = [];
  text.split(/\r?\n/).forEach((line, index) => {
    try {
      const parsed = parseProxyLine(line);
      if (parsed) entries.push({ ...parsed, lineNumber: index + 1 });
    } catch (error) {
      // URL parser messages can quote the input, credentials included.
      errors.push(`Line ${index + 1}: ${error instanceof TypeError ? "Invalid proxy URL" : error.message}`);
    }
  });
  return { entries, errors };
}

export function resolveProxyUrl(input) {
  const trimmed = input.trim();
  if (trimmed.includes("://")) {
    new URL(trimmed);
    return trimmed;
  }
  const parsed = parseProxyLine(trimmed);
  if (!parsed) throw new Error("Unsupported format");
  return parsed.proxyUrl;
}

// What the list may show: never credentials, and never raw text that failed to parse.
export function maskProxyUrl(value) {
  const trimmed = (value || "").trim();
  if (trimmed.includes("://")) {
    try {
      const { protocol, host, pathname, search, hash } = new URL(trimmed);
      // An "@" after the host means an unescaped "/", "?" or "#" split the password.
      if (host && !`${pathname}${search}${hash}`.includes("@")) {
        return `${protocol}//${host}${pathname === "/" ? "" : pathname}`;
      }
    } catch { /* fall through */ }
    return "Invalid URL";
  }
  const [host, port] = trimmed.split(":");
  return /^[^\s@/]+$/.test(host) && /^\d{1,5}$/.test(port) ? `${host}:${port}` : "Invalid URL";
}
