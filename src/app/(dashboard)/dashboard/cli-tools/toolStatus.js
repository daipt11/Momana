// Derive simple connected/configured/not-installed status from API payload
export function getToolStatus(status, tool) {
  const s = (label, variant = "neutral", primary = false) => ({ label, variant, primary });
  if (tool?.configType === "guide") return s("Guide");
  if (!status) return s("Not scanned");
  if (status.error) return s("Unknown");
  if (!status.installed) return s("Not detected locally");
  if (status.hasMomana) return s("Connected", "success", true);
  return s("Not configured", "warning", true);
}
