# Design

## Context

See `proposal.md` for motivation. QueryJudge maintains dual database dialects (SQLite/D1 in `packages/core/drizzle/` and PostgreSQL in `packages/core/drizzle-pg/` generated via `pnpm build:pg`), exposes routes under `/v1` (with `/api` compatibility alias), and includes `packages/api-client`, `packages/cli`, `packages/mcp`, and `packages/e2e-mcp`.

## Goals / Non-Goals

**Goals:**
- Provide clean, queryable low-score Bad Query and round-diff REST endpoints without altering existing judging/calibration pipelines.
- Maintain SQLite + PostgreSQL schema parity (`pnpm build:pg`).
- Dispatch round-completion webhooks asynchronously (best-effort with bounded timeout) so evaluation round state transitions never fail due to downstream availability.

**Non-Goals:**
- QueryJudge does NOT cluster Bad Cases or manage remediation tickets (owned by CaseLoop).
- No breaking changes to existing `/v1/rounds/*/metrics` or `/v1/projects/*/export` endpoints.

## Decisions

- **Query & Score Aggregation**: Aggregate `judgments` / `gold_labels` per query within `round_id` in SQL/TypeScript using existing `packages/core/src/judging/` helpers, joining `pairs` and `product_snapshots` (when present) to populate `top_k_items`.
- **Webhook Secret Storage**: Encrypt webhook signing secret using the existing credential encryption pattern (matching CaseLoop/TrafficLab) or project-level secret env fallback, and sign payloads with HMAC-SHA256 (`X-QJ-Signature`).
- **Dual Dialect Migration**: Author SQLite schema/migration first, then run `pnpm build:pg` to generate and verify PostgreSQL migrations.

## Risks / Trade-offs

- **Downstream webhook endpoint unreachable** → Use 5s request timeout and log delivery failure without failing round completion; CaseLoop/Agents can always pull via `GET /v1/rounds/:id/low-score-queries`.
