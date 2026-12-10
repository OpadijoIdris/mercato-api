# Mercato API — AI Conventions

## Project Overview

Mercato is a TypeScript REST API for an e-commerce store, built as a portfolio project. The
roadmap: product catalogue, cart, orders, checkout with Paystack and Flutterwave, automated
order-status updates, an admin dashboard API, and later an AI customer-support agent that can
read order statuses (with restrictions) and answer guests as well as signed-in customers.

Git workflow: `main` is for fixes only. All feature work branches off `develop` and lands via a
PR into `develop` that the project owner reviews. Never push feature work straight to `develop`
or `main`.

Architecture, folder layout and
conventions follow `branda-core-api` (sibling folder in `BACKEND/`); the differences are listed
under **Deviations from Branda** below.

## Tech Stack

- **Runtime:** Node.js 22, TypeScript 7 (native compiler, strict mode), ESM (`"type": "module"`)
- **Framework:** Express 5
- **Database:** PostgreSQL 16 with Prisma 7 (`@prisma/adapter-pg`)
- **Validation:** Zod 4 — schemas are the single source of truth; input types are `z.infer`red
- **Logging:** winston (`src/util/appLogger.ts`) — request/response/error events joined by `tag`
- **API Docs:** Scalar (`@scalar/express-api-reference`) at `/docs`
- **Testing:** Vitest + supertest (test files run serially against a separate test DB)
- **Lint/format:** oxlint + Prettier

## Architecture

**Controller → Service → Repository → Model** layered architecture:

```
routes/ → middleware/ → controllers/ → services/ → repository/ → database/
```

### Folder Layout

All application code lives in `src/`; the root `database/` folder holds only database assets.

```
src/
  app.ts                  Express app: middleware, /docs, routes, 404, error handler
  server.ts               Starts the HTTP server, graceful shutdown
  config/env.ts           All env vars, read once
  database/
    prisma.ts             Shared PrismaClient
    errors.ts             DB error translation (UniqueConstraintError, withUniqueGuard)
    generated/            Generated client (gitignored — `npm run db:generate`)
  middleware/             error.ts, log.ts (cross-cutting Express middleware)
  routes/                 index.ts mounts each router; one file per mount path
  <domain>/               One folder per domain, e.g. src/product/
    controllers/          Validate (Zod) → call service → ResponseService
    services/             Business logic, throws AppError
    repository/           Thin Prisma wrapper
    models/               Row + input types for the domain
    schemas/              Zod schemas + the input types inferred from them
    constants/            (when needed) enums / fixed values
  util/                   AppError, response (ResponseService), validate, appLogger
  docs/openapi.ts         OpenAPI 3.1 spec served at /docs
database/
  postgres/schema.prisma  Table definitions
  postgres/migrations/    Prisma migrations
  init/                   Docker Postgres init scripts
docs/                     Insomnia collection, specs
tests/                    *.test.ts (unit) and *.e2e.test.ts (supertest), helpers/
```

### Layer Rules

| Layer      | Responsibility                                                        | Must NOT               |
| ---------- | --------------------------------------------------------------------- | ---------------------- |
| Route      | Mount path (+ future auth/role gates, rate limiter)                   | Business logic         |
| Controller | Validate input (Zod), call service, format response (ResponseService) | Query DB, domain rules |
| Service    | Business logic, transactions, throw AppError                          | Touch req/res          |
| Repository | Thin wrapper over `prisma.<model>`                                    | Business rules, HTTP   |
| Model      | Row types; re-exports the input types inferred in `schemas/`          | Logic                  |
| Schema     | Zod schema + `z.infer` input type                                     | Anything else          |

Only repositories (and `src/database/`) import Prisma. Services and controllers import types from
`src/<domain>/models/`.

### Validation (Zod)

- Never hand-write an input type: `export type CreateXInput = z.infer<typeof createXSchema>` next
  to the schema, and re-export it from `models/`.
- Body numbers are not coerced (`z.number()`), so `"100"` is rejected. Query params coerce
  (`z.coerce.number()`), because query strings are always strings.
- Optional text uses `optionalText()` (`src/util/validate.ts`): blank means absent, `null` clears.
- Repositories pass inputs through `omitUndefined()` before a Prisma write, since Zod's
  `field?: T | undefined` doesn't satisfy Prisma's types under `exactOptionalPropertyTypes`.
- Request-body docs are generated from the schemas (`requestSchema()` in `src/docs/openapi.ts`).
  Add `.meta({ example, description })` on a field to enrich the docs.
- Integers stored in Postgres `INTEGER` columns need `.max(2_147_483_647)`.

### Response Envelope

```ts
{ status: 'success' | 'failed', message: string, data: any }
```

Always use `ResponseService.json()` for success responses. Never `res.json()` directly.

### Pagination

Every list endpoint is paginated and returns `data: { items, pagination: { page, limit, total,
totalPages } }`. Use `src/util/pagination.ts`: spread `pageQueryShape` into the Zod query schema,
extend `PageQuery` for the query type, use `toSkipTake()` in the repository (with a stable
`orderBy`, e.g. `createdAt desc, id asc`), and `paginate()` in the service. Never return a bare,
unbounded array from a list endpoint.

### Error Handling

```ts
throw new AppError(404, 'Product not found');
```

**Controllers don't catch.** Express 5 forwards a rejected async handler to the error middleware,
so controllers are just validate → call service → `ResponseService.json()`. Don't add
`try/catch` to a controller unless it needs to handle a specific error itself.

The error middleware (`src/middleware/error.ts` → `ResponseService.resolveError`) maps:

- `AppError` → its status code and message
- Express/body-parser 4xx errors (invalid JSON, payload too large) → their status
- anything else → a generic 500 (never the internal message)

`errorLogger` (`src/middleware/log.ts`) logs only 5xx errors, with request context. Expected 4xx
outcomes already appear in the response log.

## Code Conventions

- **One responsibility per file** — split controllers, services, repositories
- **Depend inward, never outward** — lower layers never import upper layers
- **Validate at the edge, trust inside** — Zod validation only in controllers
- **No secrets in responses** — `password` stripped by ResponseService
- **TypeScript strict** — no `any`, no `@ts-ignore`
- **Modules:** controllers/services/repositories export a default object of functions
  (`export default { list, getOne, create }`)
- **File naming:** PascalCase (`ProductService.ts`); schemas named `<Domain>Schema.ts`
- **Imports:** relative paths, with the `.js` extension (required by ESM/`nodenext`)
- **Money:** integers in the smallest currency unit (kobo, cents)
- **Strings:** single quotes, 2-space indent, 100 cols (Prettier-enforced)

## Commands

```bash
npm run docker:up     # Local Postgres on :5434 (creates ecommerce + ecommerce_test DBs)
npm run dev           # Hot-reload dev server (tsx watch)
npm run build         # prisma generate + tsc
npm start             # Run compiled JS (dist/server.js)
npm run typecheck     # tsc --noEmit
npm run lint          # oxlint --fix
npm run format        # prettier --write
npm test              # Vitest; applies migrations to TEST_DATABASE_URL first
npm run migrate:dev   # Create a migration after editing schema.prisma
npm run migrate       # Apply migrations (prisma migrate deploy)
```

### Before Committing

All must pass: `typecheck`, `lint`, `format:check`, `test`, `build`.

## Feature Workflow (AI or Human)

1. **Design spec** first — `docs/specs/YYYY-MM-DD-<feature-name>.md` covering purpose,
   endpoints, data model, auth requirements
2. **Branch** from `develop`: `feature/<ticket>-<short-name>`
3. **Implement** outside-in:
   - Schema change in `database/postgres/schema.prisma` + `npm run migrate:dev`
   - Model types (`src/<domain>/models/`)
   - Zod schema (+ `export type X = z.infer<typeof xSchema>`)
   - Service (business logic) — write test first
   - Repository
   - Controller (validate → call service → respond)
   - Route (wire under `src/routes/`, mount in `src/routes/index.ts`)
   - E2E test (supertest against `app`)
4. **Update OpenAPI spec** in `src/docs/openapi.ts` (and `docs/insomnia.json`)
5. **Verify** — `npm run typecheck && npm run lint && npm test && npm run build`
6. **Open PR** into `develop` — description covers what, why, how verified

## Where to Look When Adding Code

| Need                    | Reference                                               |
| ----------------------- | ------------------------------------------------------- |
| Existing domain to copy | `src/product/`                                          |
| Route mounting          | `src/routes/index.ts`, `src/routes/product.ts`          |
| DB client               | `src/database/prisma.ts`                                |
| DB error translation    | `src/database/errors.ts`                                |
| Response formatting     | `src/util/response.ts`                                  |
| Error class             | `src/util/AppError.ts`                                  |
| Validation helper       | `src/util/validate.ts`                                  |
| Pagination (list APIs)  | `src/util/pagination.ts`                                |
| Logger                  | `src/util/appLogger.ts`, `src/middleware/log.ts`        |
| Config                  | `src/config/env.ts`                                     |
| OpenAPI spec            | `src/docs/openapi.ts`                                   |
| Tests to follow         | `tests/` (`helpers/db.ts` resets the test DB)           |
| Staff test users        | `signInAs(role, permissions)` (`tests/helpers/auth.ts`) |

## Endpoints Reference

- `GET /`, `GET /health` — Health check
- `GET /products` (paginated: `page`, `limit`, `search`), `POST /products`, `GET /products/:id`
- `POST /auth/register|login|refresh|logout`, `GET /auth/me` (Bearer)
- `POST /auth/admin/activate` — admin sets their password with a one-time secret key
- `GET /admin/customers` (paginated: `page`, `limit`, `search`), `GET|PATCH /admin/customers/:id`
- Super admin: `GET /admin/permissions`; `/admin/jobs` (+ `/:id`); `/admin/admins` (+ `/:id`,
  `/:id/jobs`, `/:id/deactivate`, `/:id/reactivate`, `/:id/reset-key`)
- `GET /docs` — API reference

Everything under `/admin` is staff only (ADMIN or SUPER_ADMIN): `routes/admin.ts` applies
`authenticate` + `requireStaff` to the whole router. On top of that, each route needs either
`requireSuperAdmin` (job and admin management) or `requirePermission('<resource>:<action>')`
(customers, products). Guards live in `src/middleware/auth.ts`. Permissions are a fixed list in
`src/auth/constants/Permissions.ts`: add one in the same PR as the endpoint it guards. An admin's
permissions are the union of their **jobs** (1–5, managed by the super admin, `src/staff/`); the
super admin passes every check. "Role" always means `User.role`; staff assignments are "jobs".
`npm run seed` creates the one SUPER_ADMIN (`src/staff/`). Passwords are bcrypt-hashed and omitted
from every Prisma query by default (`src/database/prisma.ts`). Anything that changes a user's
sessions or status runs inside `withUserLock` (`src/database/transaction.ts`).

## Deviations from Branda

- **Prisma instead of Knex** — no generic `knexRepository`; repositories call `prisma.<model>`
  directly, and models hold types instead of `{ tableName, attributes }`.
- **Vitest instead of Jest, oxlint instead of ESLint** — TypeScript 7 is the native compiler with
  no JS API, which `ts-jest` and `typescript-eslint` need; Prisma 7's client is ESM-only.
- **ESM** — imports carry `.js` extensions.
- **Zod instead of Joi** — one schema gives runtime validation, the TypeScript type and the API
  docs, so the three can't drift apart.
- **All application code in `src/`** — Branda keeps `app.ts`, `routes/`, `middleware/` and
  `config/` at the repo root; here they live in `src/` so the build compiles one folder.
- **No Redis, ever** — Postgres holds anything stateful; rate-limit counters are in memory.
- **No OpenTelemetry yet** — follow Branda's `tracing.ts` when needed.
