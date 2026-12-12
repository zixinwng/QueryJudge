# Spec Delta

## ADDED Requirements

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
