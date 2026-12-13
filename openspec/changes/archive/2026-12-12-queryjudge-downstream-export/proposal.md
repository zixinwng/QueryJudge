# Proposal

## Why

QueryJudge is already mature as the offline relevance evaluation layer ("眼睛"), but currently lacks a dedicated downstream Bad Query query endpoint, structured two-round report diff endpoint, and optional eval-completion webhook needed to feed CaseLoop (`case.syncAndCluster`) and the planned `search-ops-mcp` facade (`queryjudge_get_low_score_queries`, `queryjudge_diff_reports`).

## What Changes

- Add `GET /v1/rounds/:id/low-score-queries` (with `max_score` and `limit` filters) returning low-scoring queries with `avg_score`, `top_k_items`, `error_tags`, and optional `daily_pv` metadata.
- Add `GET /v1/projects/:id/rounds/diff` (`base_round_id`, `target_round_id`) returning `ndcg_delta`, `zero_result_rate_delta`, `improved_queries[]`, and `regressed_queries[]`.
- Add optional per-project eval-completion webhook configuration (`project_webhooks`) to notify CaseLoop when a round reaches `completed` with low-score summary payload.
- Expose corresponding tools in `packages/mcp` (`get_low_score_queries`, `diff_round_reports`) and `packages/api-client` / `packages/cli`.

## Capabilities

### New Capabilities
<!-- None: extends existing export and metrics capabilities -->

### Modified Capabilities
- `quality-metrics-and-exports`: Add low-score query retrieval, structured round-to-round diff summary, optional round-completion webhook delivery, and MCP/CLI exposure.

## Impact

- **Database**: New Drizzle migration (both SQLite `drizzle/` and PostgreSQL `drizzle-pg/` via `pnpm build:pg`) for `project_webhooks`.
- **Code**: `packages/core/src/routes/`, `packages/api-client/`, `packages/cli/`, `packages/mcp/`, `packages/worker/`, `packages/server/`.
- **Sister Projects**: Directly feeds `CaseLoop` (`case.syncAndCluster`) and `search-ops-mcp` (`queryjudge_get_low_score_queries`, `queryjudge_diff_reports`).
