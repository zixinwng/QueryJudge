# Auth, Projects, and Search Sources

## Scope
Multi-tenant auth, project management, RBAC memberships, API tokens, search source connectors, and product snapshot fetching.

## Current Behavior (Code-Verified)
- **Routes** (`packages/core/src/routes/`):
  - `auth.ts`: `/v1/auth/register`, `/v1/auth/login`, `/v1/auth/me`, `/v1/setup/status`.
  - `projects.ts`, `members.ts`, `tokens.ts`, `audit.ts`, `demo.ts`.
  - `search-sources.ts`: Search source configuration, `fetch_jobs`, and `product_snapshots` ingestion.
- **Dual Database Dialect**:
  - SQLite / D1 migrations in `packages/core/drizzle/` (hosted on `packages/worker` and `packages/server`).
  - PostgreSQL migrations in `packages/core/drizzle-pg/` generated via `scripts/build-pg.mjs` and `scripts/fix-pg-migrations.mjs` (hosted on `packages/server`).
