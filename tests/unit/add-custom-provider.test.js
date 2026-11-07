import { describe, it, expect } from 'vitest';
import { resolveApiType } from '../../src/app/(dashboard)/dashboard/providers/components/customApiTypes.js';

describe('custom provider API types', () => {
  it.each([
    ['openai-chat', 'openai-compatible', 'chat', 'https://api.openai.com/v1'],
    ['openai-responses', 'openai-compatible', 'responses', 'https://api.openai.com/v1'],
    ['anthropic', 'anthropic-compatible', undefined, 'https://api.anthropic.com/v1'],
  ])('resolves %s to its backend type and defaults', (value, type, apiType, defaultBaseUrl) => {
    const config = resolveApiType(value);
    expect(config).toMatchObject({ type, defaultBaseUrl });
    expect(config.apiType).toBe(apiType);
    if (value === 'anthropic') expect(config).not.toHaveProperty('apiType');
  });
});
