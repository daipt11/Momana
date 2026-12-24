const VALID_NAME_REGEX = /^[a-zA-Z0-9_.\-]+$/;

export function validateComboAlias(value) {
  if (!value.trim()) return "Alias is required";
  if (!VALID_NAME_REGEX.test(value)) return "Only letters, numbers, -, _ and . allowed";
  return "";
}

// Returns the message to show, or "" when the combo was created.
export async function createCombo(data) {
  try {
    const res = await fetch("/api/combos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (res.ok) return "";
    return (await res.json()).error || "Failed to create combo";
  } catch {
    return "Failed to create combo";
  }
}

// Throws while the combo still exists; false means it is gone but pruning its strategy failed.
export async function deleteCombo(id, pruneStrategy) {
  const res = await fetch(`/api/combos/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  try {
    await pruneStrategy();
    return true;
  } catch {
    return false;
  }
}
