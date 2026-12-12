# Tasks

## 1. Core Routes & Dual-Dialect Schema
- [ ] 1.1 Add `project_webhooks` table to `packages/core/src/db/schema.ts`, generate SQLite migration, and run `pnpm build:pg` to update `drizzle-pg/`.
- [ ] 1.2 Implement `GET /v1/rounds/:id/low-score-queries` in `packages/core/src/routes/metrics.ts` (or `export.ts`) with `max_score` and `limit` validation.
- [ ] 1.3 Implement `GET /v1/projects/:id/rounds/diff` returning `ndcg_delta`, `zero_result_rate_delta`, `improved_queries[]`, and `regressed_queries[]`.
- [ ] 1.4 Implement webhook CRUD routes and best-effort HMAC-signed `round.completed` dispatcher in `packages/worker` and `packages/server`.

## 2. Client, CLI & MCP Exposure
- [ ] 2.1 Add `getLowScoreQueries`, `diffRounds`, and webhook methods to `packages/api-client`.
- [ ] 2.2 Add `get_low_score_queries` and `diff_round_reports` tools to `packages/mcp` and expose CLI commands in `packages/cli`.

## 3. Verification
- [ ] 3.1 Add unit/integration tests for low-score filtering, round diffing, and webhook dispatch in `packages/core` and `packages/mcp`.
- [ ] 3.2 Run `pnpm -r test`, `pnpm build:pg`, `pnpm check:client-boundary`, and `pnpm e2e:mcp`.
