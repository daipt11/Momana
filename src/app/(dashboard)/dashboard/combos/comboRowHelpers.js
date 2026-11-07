const VALID_NAME_REGEX = /^[a-zA-Z0-9_.\-]+$/;

export function validateComboAlias(value) {
  if (!value.trim()) return "Alias is required";
  if (!VALID_NAME_REGEX.test(value)) return "Only letters, numbers, -, _ and . allowed";
  return "";
}
