import { describe, it, expect } from 'vitest';
import { getAddedProviders, getCatalogGroups, getServiceKinds, getKindLabels, groupByKind } from '../../src/app/(dashboard)/dashboard/providers/addedProviders.js';

const catalog = {
  chat: { id: 'chat', name: 'Chat' },
  multi: { id: 'multi', name: 'Multi', serviceKinds: ['llm', 'tts', 'embedding'] },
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
    expect(groups.find(g => g.id === 'embedding').providers.map(p => p.id)).toEqual(['multi']);
    expect(groups.flatMap(g => g.providers).some(p => p.id === 'hidden')).toBe(false);
  });
  it('keeps compatible nodes to their one kind and drops kinds the gateway does not serve', () => {
    expect(getServiceKinds({ type: 'openai-compatible', serviceKinds: ['embedding'] })).toEqual(['llm']);
    expect(getServiceKinds({ type: 'custom-embedding' })).toEqual(['embedding']);
    expect(getServiceKinds({})).toEqual(['llm']);
    expect(getKindLabels(catalog.multi).map(k => k.label)).toEqual(['Chat', 'Embedding']);
  });
  it('groups added providers into one section per kind', () => {
    const groups = groupByKind([catalog.chat, catalog.multi, { id: 'node', type: 'openai-compatible' }]);
    expect(groups.map(g => [g.id, g.providers.map(p => p.id)])).toEqual([
      ['llm', ['chat', 'multi', 'node']], ['embedding', ['multi']],
    ]);
  });
});
