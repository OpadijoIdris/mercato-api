import { describe, expect, it } from 'vitest';
import { PERMISSIONS, isPermission } from '../src/auth/constants/Permissions.js';

describe('permission catalogue', () => {
  it('has no duplicates', () => {
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length);
  });

  it('names every permission as resource:action', () => {
    for (const p of PERMISSIONS) expect(p).toMatch(/^[a-z]+:[a-z]+$/);
  });

  it('recognises catalogue permissions only', () => {
    expect(isPermission('customers:read')).toBe(true);
    expect(isPermission('orders:delete')).toBe(false);
    expect(isPermission('')).toBe(false);
  });
});
