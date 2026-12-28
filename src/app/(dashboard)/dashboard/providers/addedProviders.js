// Only the kinds this gateway serves.
const KINDS = [{ id: 'llm', label: 'Chat' }, { id: 'embedding', label: 'Embedding' }];

export function getServiceKinds(provider) {
  if (provider.type) return provider.type === 'custom-embedding' ? ['embedding'] : ['llm'];
  return KINDS.map(k => k.id).filter(id => (provider.serviceKinds ?? ['llm']).includes(id));
}

export function getAddedProviders(catalog, connections, nodes) {
  const added = new Set(connections.map(c => c.provider));
  return [...Object.values(catalog).filter(p => added.has(p.id)), ...nodes];
}

export function getCatalogGroups(catalog, connections) {
  const added = new Set(connections.map(c => c.provider));
  return groupByKind(Object.values(catalog).filter(p => !p.hidden && !added.has(p.id)));
}

// One section per service kind; a provider serving several kinds shows in each.
export function groupByKind(providers) {
  return KINDS.map(kind => ({
    ...kind,
    providers: providers.filter(p => getServiceKinds(p).includes(kind.id)),
  })).filter(group => group.providers.length > 0);
}

export function getKindLabels(provider) {
  const kinds = getServiceKinds(provider);
  return KINDS.filter(k => kinds.includes(k.id));
}
