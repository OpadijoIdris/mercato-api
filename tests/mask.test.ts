import { describe, expect, it } from 'vitest';
import { maskSecrets } from '../src/util/mask.js';

describe('maskSecrets', () => {
  it('fully redacts secrets at any depth, in any key style', () => {
    const body = {
      status: 'success',
      data: { accessToken: 'abc', items: [{ refresh_token: 'def', 'Secret-Key': 'ghi', id: 1 }] },
    };
    expect(maskSecrets(body)).toEqual({
      status: 'success',
      data: {
        accessToken: '[REDACTED]',
        items: [{ refresh_token: '[REDACTED]', 'Secret-Key': '[REDACTED]', id: 1 }],
      },
    });
    expect(body.data.accessToken).toBe('abc');
  });

  it('leaves everything else alone', () => {
    const body = { password: null, createdAt: new Date(), pinned: true, n: 0 };
    expect(maskSecrets(body)).toEqual(body);
    expect(maskSecrets(undefined)).toBeUndefined();
  });
});
