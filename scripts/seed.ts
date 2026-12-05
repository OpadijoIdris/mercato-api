import prisma from '../src/database/prisma.js';
import SuperAdminService from '../src/staff/services/SuperAdminService.js';
import { createUserSchema } from '../src/user/schemas/UserSchema.js';
import AppError from '../src/util/AppError.js';
import { validate } from '../src/util/validate.js';

// `npm run seed`: creates the one SUPER_ADMIN from the environment. Safe to run repeatedly.
// Prints outcomes only, never the credentials.
try {
  const input = validate(createUserSchema, {
    email: process.env.SUPER_ADMIN_EMAIL,
    password: process.env.SUPER_ADMIN_PASSWORD,
    firstName: process.env.SUPER_ADMIN_FIRST_NAME,
    lastName: process.env.SUPER_ADMIN_LAST_NAME,
  });
  const outcome = await SuperAdminService.ensure(input);
  console.log(
    outcome === 'created' ? 'Super admin created.' : 'A super admin already exists: no changes.',
  );
} catch (e) {
  console.error('Seed failed:', e instanceof AppError ? e.message : e);
  console.error('Check the SUPER_ADMIN_* variables in .env.');
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
