# Quality Control, Metrics, and Exports

## Purpose
Golden task QC, resampling, relevance metrics computation, dashboard health, downstream Bad Query exports, and eval-completion webhooks.

## Scope
Golden task QC, resampling, relevance metrics computation, dashboard health, and CSV/archive exports.

## Current Behavior (Code-Verified)
- **Schema**: `golden_tasks`, `golden_results`, `resample_records`.
- **Routes** (`packages/core/src/routes/`):
  - `qc.ts` (`/v1/rounds/*/qc`), `resample.ts` (`/v1/rounds/*/resample`), `metrics.ts` (`/v1/rounds/*/metrics`), `dashboard.ts`, `performance.ts`, `export.ts` (`/v1/projects/*/export`, `labels.csv`, `performance.csv`).
- **Clients**:
  - `packages/api-client`: Resource-oriented HTTP client.
  - `packages/cli` (`qj` CLI): Baseline, compare, export, and round management.
  - `packages/mcp` & `packages/e2e-mcp`: MCP server and end-to-end MCP verification.
  - `packages/web`: Vue 3 + Pinia + Vue I18n workbench & landing UI.

## Requirements

### Requirement: Low-score Bad Query retrieval endpoint
The system SHALL expose `GET /v1/rounds/:id/low-score-queries` accepting `max_score` (default `1.5`) and `limit` (default `20`), returning queries whose round average relevance score is at or below `max_score` along with `avg_score`, `top_k_items`, and `error_tags`.

#### Scenario: Filter low-score queries for CaseLoop ingestion
- **WHEN** a client requests `GET /v1/rounds/:id/low-score-queries?max_score=1.5&limit=20` for a completed round
- **THEN** the system returns HTTP 200 with `queries[]` ordered by lowest score first and capped at `limit`

### Requirement: Structured round-to-round report diff
The system SHALL expose `GET /v1/projects/:id/rounds/diff` accepting `base_round_id` and `target_round_id` within the same project, returning `ndcg_delta`, `zero_result_rate_delta`, `improved_queries[]`, and `regressed_queries[]`.

#### Scenario: Compare baseline and target evaluation rounds
- **WHEN** an authorized client compares two completed rounds in the same project
- **THEN** the system computes metric deltas and lists queries whose scores improved or regressed between rounds

### Requirement: Optional round-completion webhook notification
The system SHALL allow project admins to configure an optional signed webhook URL that receives a `round.completed` payload (containing `project_id`, `round_id`, and low-score query count) when an evaluation round finishes.

#### Scenario: Webhook fires on round completion
- **WHEN** an evaluation round transitions to `completed` for a project with an active webhook
- **THEN** the system dispatches a signed HTTP POST containing `round_id` and summary metrics without blocking round completion on delivery failure

### Requirement: MCP and CLI exposure for downstream query and diff
The system SHALL expose `get_low_score_queries` and `diff_round_reports` in `packages/mcp` and corresponding subcommands in `packages/cli`.

#### Scenario: MCP tool returns low-score queries
- **WHEN** an MCP client invokes `get_low_score_queries` with `round_id`
- **THEN** `packages/mcp` calls the QueryJudge API and returns structured JSON matching the endpoint output

### Requirement: Judgment reasons and zero-result flag on low-score queries
The system SHALL include `reasons: string[]` (deduplicated non-empty `reason` texts from finalized judgments on the query's Top-K pairs in that round, ordered by rank and capped at 5) and `zero_result: boolean` on each item returned by `GET /v1/rounds/:id/low-score-queries` and `get_low_score_queries` in `packages/mcp`, while preserving `error_tags`.

#### Scenario: Low-score query includes LLM or human judgment reasons
- **WHEN** a round has finalized judgments with non-empty `reason` text on low-scoring pairs for query `"苹果16"`
- **THEN** `GET /v1/rounds/:id/low-score-queries` returns `reasons` containing those deduplicated explanations and `zero_result: false`

#### Scenario: Zero-result query sets zero_result true
- **WHEN** a low-score query has zero `top_k_items` in the round
- **THEN** `GET /v1/rounds/:id/low-score-queries` returns `zero_result: true` and `reasons: []`
