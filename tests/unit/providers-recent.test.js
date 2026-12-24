import { describe, it, expect, vi, afterEach } from 'vitest';
import { getLastViewed, markProviderViewed, sortByRecent } from '../../src/app/(dashboard)/dashboard/providers/recentProviders.js';

afterEach(() => vi.unstubAllGlobals());

describe('recent providers', () => {
  it('sorts by the last view, falls back to the date added, and keeps undated ones last', () => {
    const providers = [{ id: 'undated' }, { id: 'added' }, { id: 'viewed' }, { id: 'node', createdAt: '2026-03-01T00:00:00.000Z' }];
    const connections = [
      { provider: 'viewed', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
      { provider: 'added', createdAt: '2026-02-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' },
      { provider: 'added', createdAt: '2026-01-15T00:00:00.000Z' },
    ];
    const sorted = sortByRecent(providers, connections, { viewed: '2026-04-01T00:00:00.000Z' });
    expect(sorted.map(({ provider, recentAt, wasViewed }) => [provider.id, recentAt.slice(0, 10), wasViewed])).toEqual([
      ['viewed', '2026-04-01', true], ['node', '2026-03-01', false], ['added', '2026-02-01', false], ['undated', '', false],
    ]);
  });

  it('stores views per provider and survives corrupt or blocked storage', () => {
    let value = '{broken';
    vi.stubGlobal('localStorage', { getItem: () => value, setItem: (_, next) => { value = next; } });
    expect(getLastViewed()).toEqual({});
    markProviderViewed('a');
    markProviderViewed('b');
    expect(Object.keys(getLastViewed())).toEqual(['a', 'b']);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(() => markProviderViewed('a')).not.toThrow();
  });
});
