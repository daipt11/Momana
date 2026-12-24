const quote = (value) => `'${String(value).replaceAll("'", "'\\''")}'`;

export function buildQuickStart({ url, apiKey, model }) {
  const body = JSON.stringify(
    { model: model || "YOUR_MODEL", messages: [{ role: "user", content: "Hello" }] },
    null,
    2,
  );
  return [
    `curl ${quote(`${url}/chat/completions`)} \\`,
    `  -H 'Content-Type: application/json' \\`,
    `  -H ${quote(`Authorization: Bearer ${apiKey || "YOUR_API_KEY"}`)} \\`,
    `  -d ${quote(body)}`,
  ].join("\n");
}
