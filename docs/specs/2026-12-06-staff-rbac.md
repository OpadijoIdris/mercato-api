# Staff RBAC (PR B)

Status: Implemented · Date: 2026-12-06 · Extends [Authentication & Staff RBAC](2026-11-25-auth-rbac.md)

The parent spec defines the model (roles, permissions, jobs), the endpoints and the onboarding
flow. This spec covers what PR A left open: the permission catalogue, validation rules, error
responses, and how the work is split into reviewable PRs.

## Permission catalogue

A fixed list in code (`src/auth/constants/Permissions.ts`). It starts with only the permissions
that guard existing endpoints:

| Permission        | Grants                                             |
| ----------------- | -------------------------------------------------- |
| `customers:read`  | `GET /admin/customers`, `GET /admin/customers/:id` |
| `customers:write` | `PATCH /admin/customers/:id`                       |
| `products:write`  | `POST /products` (later: product update/delete)    |

Each later feature adds its own permissions (`orders:read`, `reports:view`, `support:reply`, ...)
in the same PR as the endpoints they guard. A permission that guards nothing is not added.

Job permissions are validated with `z.enum(PERMISSIONS)`. If a permission is ever removed from
the catalogue, jobs still holding it simply grant nothing for it; reads filter unknown values out.

## Jobs

- `name`: trimmed, 2–50 characters, **unique case-insensitively** (a unique index on
  `lower(name)`), so "Sales" and "sales" can't both exist. A duplicate returns 409.
- `description`: optional text, up to 200 characters.
- `permissions`: at least one, duplicates removed, all from the catalogue.
- Editing a job's permissions takes effect on the next request of every admin holding it, since
  `authenticate` loads permissions from the database on every request.
- `DELETE /admin/jobs/:id` returns **409 while any admin holds the job** (`user_jobs.job_id` is
  `ON DELETE RESTRICT`), so deleting a job can never leave an admin with zero jobs.
- `GET /admin/jobs` is paginated (`page`, `limit`, `search` on name), ordered by name.

## Admins

- `/admin/admins/:id` only ever matches a user whose role is `ADMIN`. A customer's id or the super
  admin's id returns **404 Admin not found**, so these endpoints can't touch either.
- **Create:** `firstName`, `lastName`, `email`, `jobIds` (1–5, no duplicates, all existing).
  An unknown job id returns 400. An email already in use returns 409.
- **Change jobs:** `PATCH /admin/admins/:id/jobs` replaces the whole set (1–5). It runs in one
  transaction that locks the admin's row first, so concurrent changes can't leave 0 or 6 jobs.
- **Status changes** are conditional transitions; an invalid one returns 409:

  | Action       | From                           | To                   | Side effect                                                                  |
  | ------------ | ------------------------------ | -------------------- | ---------------------------------------------------------------------------- |
  | `deactivate` | `ACTIVE`, `PENDING_ACTIVATION` | `DEACTIVATED`        | Revokes sessions and unused keys                                             |
  | `reactivate` | `DEACTIVATED`                  | previous state*      | —                                                                            |
  | `reset-key`  | `ACTIVE`, `PENDING_ACTIVATION` | `PENDING_ACTIVATION` | Clears password, revokes sessions, invalidates older keys, returns a new key |

  \* `ACTIVE` if the admin has a password, otherwise `PENDING_ACTIVATION` (they still need a key).
  `reset-key` on a pending admin is how a lost or expired key is replaced.

- **Delete:** a hard delete; sessions, keys and job links cascade. Once orders and audit records
  reference staff, this will change to a soft delete.
- `GET /admin/admins` is paginated (`page`, `limit`, `search` on name/email, optional `status`)
  and returns each admin's jobs.

## Activation

`POST /auth/admin/activate` with `{ email, secretKey, password }`:

- Any failure (unknown email, wrong key, expired key, already-used key, account not pending)
  returns the same **401 Invalid or expired activation key**, so the endpoint can't be used to
  learn which emails belong to admins.
- The key is consumed with a conditional update (`WHERE used_at IS NULL AND expires_at > now()`,
  exactly one row), in the same transaction that sets the password and status. Two concurrent
  activations with one key can't both succeed.
- On success: `ACTIVE`, logged straight in (user + tokens, like login). Rate-limited per IP.

## `/auth/me`

Staff responses gain `jobs` (`id`, `name`) and `permissions` (the deduplicated union). The super
admin gets the full catalogue as `permissions` and an empty `jobs` list.

## Guards

`requirePermission(p)` runs after `authenticate` + `requireStaff`; the super admin always passes.
Super-admin endpoints use `requireSuperAdmin`. The customer and product admin routes switch from
`requireStaff` to their permissions in the last code PR, once admins with jobs can exist.

## Delivery

Small stacked PRs into `develop`, each reviewable on its own:

1. This spec
2. Permission catalogue (constant + unit test)
3. `jobs` and `user_jobs` tables (migration)
4. `GET /admin/permissions`
5. Job CRUD
6. Create admin + secret key (`activation_keys` table)
7. Activation endpoint
8. Change an admin's jobs
9. Deactivate, reactivate, reset key
10. Delete admin, list admins
11. `requirePermission` on customer and product routes; `/auth/me` jobs + permissions
12. OpenAPI, Insomnia, README, CLAUDE.md
