import type { Request, Response } from 'express';
import { describe, expect, it } from 'vitest';
import { requireStaff, requireSuperAdmin } from '../src/middleware/auth.js';

// 200 = the guard called next().
function outcome(guard: typeof requireStaff, role?: string): number {
  let passed = false;
  try {
    const req = { user: role ? { role } : undefined } as unknown as Request;
    guard(req, {} as Response, () => (passed = true));
  } catch (e) {
    return passed ? -1 : (e as { statusCode: number }).statusCode;
  }
  return passed ? 200 : -1;
}

describe('role guards', () => {
  it.each([
    [undefined, 401, 401],
    ['CUSTOMER', 403, 403],
    ['ADMIN', 200, 403],
    ['SUPER_ADMIN', 200, 200],
  ])('%s: staff %i, super admin %i', (role, staff, superAdmin) => {
    expect(outcome(requireStaff, role)).toBe(staff);
    expect(outcome(requireSuperAdmin, role)).toBe(superAdmin);
  });
});
