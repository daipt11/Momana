async function defaultPing(model, kind) {
  const response = await fetch("/api/models/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, kind }),
  });
  return response.json();
}

export async function checkAll(models, kind, ping = defaultPing) {
  const results = new Array(models.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, models.length) }, async () => {
    while (next < models.length) {
      const index = next++;
      const model = models[index];
      try {
        const { ok, latencyMs, error } = await ping(model, kind);
        results[index] = { model, ok, latencyMs, ...(error !== undefined ? { error } : {}) };
      } catch (err) {
        results[index] = { model, ok: false, latencyMs: null, error: err.message };
      }
    }
  }));
  return results;
}
