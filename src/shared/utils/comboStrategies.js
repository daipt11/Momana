export function renameComboStrategy(comboStrategies, oldName, newName) {
  const result = { ...comboStrategies };
  if (Object.hasOwn(result, oldName)) {
    const strategy = result[oldName];
    delete result[oldName];
    Object.defineProperty(result, newName, { value: strategy, enumerable: true, writable: true, configurable: true });
  }
  return result;
}
