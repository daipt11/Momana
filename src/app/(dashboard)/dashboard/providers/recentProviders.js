// The DB's updatedAt is not usable here: routing, errors and token refresh bump it on every request.
// shortcut: the history is per browser, move it to the settings DB if it must follow the user across devices.
const STORAGE_KEY = 'momana:provider-last-viewed';

export function getLastViewed() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

export function markProviderViewed(providerId) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...getLastViewed(), [providerId]: new Date().toISOString() }));
  } catch {
    // Storage blocked or full: the list falls back to the date added.
  }
}

// Newest first by last view/edit; a provider never opened here counts from when it was last added to.
export function sortByRecent(providers, connections, lastViewed) {
  const addedAt = {};
  for (const { provider, createdAt } of connections) {
    if (createdAt > (addedAt[provider] || '')) addedAt[provider] = createdAt;
  }
  return providers
    .map(provider => {
      const added = [provider.createdAt, addedAt[provider.id]].filter(Boolean).sort().at(-1) || '';
      const viewed = lastViewed[provider.id] || '';
      return { provider, recentAt: viewed > added ? viewed : added, wasViewed: viewed > added };
    })
    .sort((a, b) => b.recentAt.localeCompare(a.recentAt));
}
