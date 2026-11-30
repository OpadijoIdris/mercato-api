import { z } from 'zod';
import { createUserSchema } from '../../user/schemas/UserSchema.js';

// createUserSchema has no `role`, and unknown keys are stripped, so
// self-registration always creates a CUSTOMER.
export const registerSchema = createUserSchema;
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: createUserSchema.shape.email,
  // No length policy here: a too-short password is simply a wrong one.
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({ refreshToken: z.string().min(1).max(200) });
export type RefreshInput = z.infer<typeof refreshSchema>;
