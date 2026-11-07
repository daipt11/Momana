import { MEDIA_PROVIDER_KINDS } from '@/shared/constants/providers';

export function getServiceKinds(provider) {
  return provider.type ? ['llm'] : provider.serviceKinds ?? ['llm'];
}

export function getAddedProviders(catalog, connections, nodes) {
  const added = new Set(connections.map(c => c.provider));
  return [...Object.values(catalog).filter(p => added.has(p.id)), ...nodes];
}

export function getCatalogGroups(catalog, connections) {
  const added = new Set(connections.map(c => c.provider));
  const available = Object.values(catalog).filter(p => !p.hidden && !added.has(p.id));
  return [{ id: 'llm', label: 'Chat' }, ...MEDIA_PROVIDER_KINDS].map(kind => ({
    ...kind,
    providers: available.filter(p => getServiceKinds(p).includes(kind.id)),
  })).filter(group => group.providers.length > 0);
}

export function getMediaHref(kind, providerId) {
  return kind === 'webSearch' || kind === 'webFetch'
    ? '/dashboard/media-providers/web'
    : `/dashboard/media-providers/${kind}/${providerId}`;
}

// One section per service kind; a provider serving several kinds shows in each.
export function groupByKind(providers) {
  return [{ id: 'llm', label: 'Chat' }, ...MEDIA_PROVIDER_KINDS].map(kind => ({
    ...kind,
    providers: providers.filter(p => getServiceKinds(p).includes(kind.id)),
  })).filter(group => group.providers.length > 0);
}
