// CLI tools the owner keeps; the page shows only those listed in settings.cliToolsAdded.
export const CLI_TOOL_WHITELIST = ["claude", "codex", "opencode", "cowork", "openclaw", "hermes", "grok-build", "pi"];

// First run (cliToolsAdded absent): show tools whose config already points at 9Router.
export function seedAddedTools(statuses = {}) {
  return CLI_TOOL_WHITELIST.filter((id) => statuses[id]?.has9Router === true);
}

// Reset the tool's config first if it still points at 9Router; only drop it from the list once reset succeeded.
export async function removeTool(id, added, { getStatus, reset, save }) {
  try {
    const status = await getStatus(id);
    if (status?.has9Router) await reset(id);
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
  await save(added.filter((t) => t !== id));
  return { ok: true };
}
