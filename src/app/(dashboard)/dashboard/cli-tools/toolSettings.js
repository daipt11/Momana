import { CLI_TOOL_WHITELIST, seedAddedTools } from "./addedTools";

async function request(url, options) {
  const res = await fetch(url, { cache: "no-store", ...options });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || data.error || `Request failed (${res.status})`);
  return data;
}

export const fetchToolStatuses = () => request("/api/cli-tools/all-statuses");
export const resetTool = (id) => request(`/api/cli-tools/${id}-settings`, { method: "DELETE" });
export const saveAddedTools = (list) => request("/api/settings", {
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ cliToolsAdded: list }),
});

// Share initialization across Strict Mode effect replays so migration writes once.
let pendingLoad;
export function loadToolSettings() {
  if (!pendingLoad) {
    pendingLoad = (async () => {
      const [settings, statuses] = await Promise.all([
        request("/api/settings"), fetchToolStatuses(),
      ]);
      const added = settings.cliToolsAdded === undefined
        ? seedAddedTools(statuses)
        : settings.cliToolsAdded.filter((id) => CLI_TOOL_WHITELIST.includes(id));
      if (settings.cliToolsAdded === undefined) await saveAddedTools(added);
      return { added, statuses };
    })().finally(() => { pendingLoad = null; });
  }
  return pendingLoad;
}
