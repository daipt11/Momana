export function restoreFailed(connections, previous, failedIds) {
  const before = new Map(previous.map((c) => [c.id, c]));
  return connections.map((c) =>
    failedIds.includes(c.id) && before.has(c.id) ? { ...c, isActive: before.get(c.id).isActive } : c,
  );
}
