import { describe, it, expect } from 'vitest';
import { getAddedProviders, getCatalogGroups, getServiceKinds, getMediaHref, groupByKind } from '../../src/app/(dashboard)/dashboard/providers/addedProviders.js';

const catalog = {
  chat: { id: 'chat', name: 'Chat' },
  multi: { id: 'multi', name: 'Multi', serviceKinds: ['llm', 'tts', 'webSearch'] },
  hidden: { id: 'hidden', name: 'Hidden', hidden: true },
};

describe('added providers', () => {
  it('includes only connected catalog entries and every node, without duplicates', () => {
    expect(getAddedProviders(catalog, [{ provider: 'multi', authType: 'cookie' }, { provider: 'multi' }, { provider: 'unknown' }], [{ id: 'custom', name: 'Custom', type: 'anthropic-compatible' }]).map(p => p.id)).toEqual(['multi', 'custom']);
    expect(getAddedProviders(catalog, [], [])).toEqual([]);
  });
  it('groups only available visible catalog providers by every supported kind', () => {
    const groups = getCatalogGroups(catalog, [{ provider: 'chat' }]);
    expect(groups.find(g => g.id === 'llm').providers.map(p => p.id)).toEqual(['multi']);
    expect(groups.find(g => g.id === 'tts').providers.map(p => p.id)).toEqual(['multi']);
    expect(groups.flatMap(g => g.providers).some(p => p.id === 'hidden')).toBe(false);
  });
  it('keeps compatible nodes chat-only and maps media links', () => {
    expect(getServiceKinds({ type: 'openai-compatible', serviceKinds: ['tts'] })).toEqual(['llm']);
    expect(getServiceKinds({})).toEqual(['llm']);
    expect(getMediaHref('webFetch', 'multi')).toBe('/dashboard/media-providers/web');
    expect(getMediaHref('tts', 'multi')).toBe('/dashboard/media-providers/tts/multi');
  });
  it('groups added providers into one section per kind', () => {
    const groups = groupByKind([catalog.chat, catalog.multi, { id: 'node', type: 'openai-compatible' }]);
    expect(groups.map(g => [g.id, g.providers.map(p => p.id)])).toEqual([
      ['llm', ['chat', 'multi', 'node']], ['tts', ['multi']], ['webSearch', ['multi']],
    ]);
  });
});
