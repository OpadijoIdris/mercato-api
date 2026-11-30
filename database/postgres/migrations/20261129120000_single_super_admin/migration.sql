-- At most one SUPER_ADMIN, guaranteed by the database. Every matching row has the same key (true),
-- so a second one violates uniqueness. Prisma's schema can't express this index; it is an
-- expression index, which Prisma ignores when it looks for drift.
CREATE UNIQUE INDEX "users_single_super_admin" ON "users" ((role = 'SUPER_ADMIN')) WHERE role = 'SUPER_ADMIN';
