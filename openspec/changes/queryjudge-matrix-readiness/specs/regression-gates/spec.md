# Spec Delta

## Purpose

Provide a deterministic offline regression gate that turns a baseline-versus-candidate search comparison into an auditable `pass / fail / inconclusive` release decision for RulePilot, CI pipelines, and algorithm teams, with optional human review for high-risk changes.

## ADDED Requirements

### Requirement: Idempotent gate creation
The system SHALL expose `POST /v1/projects/:project_id/gates` accepting `idempotency_key`, `source_ref`, `mode`, `thresholds`, optional `baseline_round_id`, optional `callback_url`, and `queries[]` (each with `role: "target" | "guardrail"`, `baseline_items[]`, `candidate_items[]`). `idempotency_key` MUST be unique per project: replaying the same key with the same payload returns the original `gate_run_id` without creating a second gate or round.

#### Scenario: First request creates a gate
- **WHEN** an authorized caller posts a valid gate request with `idempotency_key: "rp-main-v13-gate-01"` and `mode: "fast_llm"`
- **THEN** the system creates one `gate_runs` row and one internal `eval_rounds` row, returns `gate_run_id` with `status` `queued` or `running`, and never exposes the gate to another tenant

#### Scenario: Replay returns the original gate
- **WHEN** the same project receives the same `idempotency_key` again
- **THEN** the system returns the existing `gate_run_id` and current `status` without creating another gate run, evaluation round, or LLM job

#### Scenario: Concurrent duplicate requests converge
- **WHEN** two identical requests with the same `idempotency_key` arrive concurrently
- **THEN** exactly one `gate_runs` row exists and both responses reference the same `gate_run_id`

#### Scenario: Reuse with a different payload is rejected
- **WHEN** the same `idempotency_key` is reused with materially different `source_ref`, `queries`, `thresholds`, or `mode`
- **THEN** the API returns `409 idempotency_conflict` and the original gate is unchanged

### Requirement: Contract-aligned gate payload
The system SHALL accept and echo `source_ref` as `{ system, ruleset_id, ruleset_version, cluster_ids? }` and SHALL emit the `gate.completed`/status payload with `event`, `gate_run_id`, `round_id`, `status`, `mode`, `verdict`, `source_ref`, `metrics`, `failed_checks`, `regressed_queries`, and `completed_at`. `round_id` MUST be the underlying `eval_rounds.id`.

#### Scenario: RulePilot gate round-trips its release identity
- **WHEN** RulePilot submits `source_ref.ruleset_version: "rp-main-v13"`
- **THEN** `GET /v1/gates/:gate_run_id` and the callback both return `ruleset_version: "rp-main-v13"` verbatim with `round_id` pointing at the internal evaluation round

#### Scenario: Metrics use the fixed contract shape
- **WHEN** a gate completes with evaluable pairs
- **THEN** `metrics` contains `k: 10`, `baseline_ndcg`, `candidate_ndcg`, `ndcg_delta`, `zero_result_rate_delta`, `target_improved_ratio`, and `regressed_query_count` with numeric values or `null` only where data is unavailable

### Requirement: Fast LLM gate execution with gold-label reuse
In `fast_llm` mode the system SHALL resolve every `(query_hash, product_id, fingerprint)` pair against active `gold_labels` first and SHALL dispatch only cache-miss pairs to a calibrated project LLM, preferring `llm_cascade` over `llm_panel`. The gate MUST complete without human assignments.

#### Scenario: Cached pairs skip LLM scoring
- **WHEN** every submitted pair matches an active gold label with an unchanged fingerprint
- **THEN** the gate completes and no LLM annotation job is enqueued

#### Scenario: Only incremental pairs are scored
- **WHEN** a query contains one cached pair and one new pair
- **THEN** the system reuses the cached grade and sends only the new pair to the calibrated LLM

### Requirement: Calibrated LLM prerequisite
The system SHALL reject `fast_llm` gate creation with HTTP `422` and error code `llm_calibration_required` when the project has no calibration-passed LLM configuration, and MUST NOT leave a queued gate run behind.

#### Scenario: Uncalibrated project requests fast gate
- **WHEN** a project with no calibration-passed `llm_cascade` or `llm_panel` configuration submits `mode: "fast_llm"`
- **THEN** the API returns `422` with `error: "llm_calibration_required"` and no `gate_runs` row is persisted

#### Scenario: Calibrated cascade config is eligible
- **WHEN** the project has a calibration-passed `llm_cascade` configuration
- **THEN** `fast_llm` gate creation succeeds and that configuration is used for incremental pairs

### Requirement: Deterministic threshold verdict
The system SHALL compute `verdict` only after all gate pairs are finalized, evaluating every supplied threshold against `k = 10` metrics: `max_ndcg_drop`, `max_single_query_drop`, `max_zero_result_rate_increase`, and `min_improved_target_queries_ratio`. Missing/invalid denominator data MUST yield `inconclusive`, never a silent `pass`.

#### Scenario: All thresholds satisfied
- **WHEN** `ndcg_delta >= -max_ndcg_drop`, no target query drops more than `max_single_query_drop`, `zero_result_rate_delta <= max_zero_result_rate_increase`, and `target_improved_ratio >= min_improved_target_queries_ratio`
- **THEN** `verdict` is `pass` and `failed_checks` is empty

#### Scenario: A threshold is violated
- **WHEN** one target query regresses beyond `max_single_query_drop` while aggregate NDCG improves
- **THEN** `verdict` is `fail`, `failed_checks` names the violated threshold, and `regressed_queries` includes that query

#### Scenario: Boundary values are inclusive
- **WHEN** a metric equals its threshold exactly (for example `ndcg_delta` equals `-max_ndcg_drop`)
- **THEN** the check passes and the verdict is not downgraded

#### Scenario: Insufficient data is inconclusive
- **WHEN** a gate has no evaluable target queries or a metric cannot be computed
- **THEN** `verdict` is `inconclusive` with a machine-readable `failed_checks` reason

### Requirement: Hybrid asynchronous gate
The system SHALL support `mode: "hybrid_async"` by creating a `human` or `human_llm` evaluation round, keeping gate `status` at `running` until the round is fully finalized, then computing `verdict` and emitting `gate.completed`.

#### Scenario: Human review completes a hybrid gate
- **WHEN** every pair of a `hybrid_async` gate round reaches finalization
- **THEN** the gate transitions to `completed`, computes thresholds from finalized grades, and emits `gate.completed`

#### Scenario: Incomplete round keeps the gate running
- **WHEN** any gate pair is still pending, rating, or arbitrating
- **THEN** the gate status remains `running` and no `gate.completed` event is delivered

### Requirement: Signed gate completion callback
The system SHALL deliver `gate.completed` with `x-searchlab-signature: sha256=<hex(HMAC_SHA256(secret, raw_body))>`, `x-searchlab-delivery-id`, and the legacy `x-qj-event` / `x-qj-signature` headers, using a 5000 ms best-effort timeout that never rolls back a committed gate.

#### Scenario: Callback is verifiable by the consumer
- **WHEN** a gate completes for a project with an enabled `gate.completed` webhook
- **THEN** the system posts the documented payload with a valid HMAC-SHA256 signature and a unique delivery id

#### Scenario: Delivery failure is audited, not fatal
- **WHEN** the callback endpoint times out or returns non-2xx
- **THEN** the gate stays `completed` with its verdict, the failure is recorded in `audit_logs`, and no local state is reverted

#### Scenario: Duplicate delivery is safe
- **WHEN** a consumer receives the same `x-searchlab-delivery-id` twice
- **THEN** the consumer can return `200 OK` without repeating state changes, and QueryJudge does not create a second gate run

### Requirement: Gate query and status endpoints
The system SHALL expose `GET /v1/projects/:id/gates` (paginated) and `GET /v1/gates/:gate_run_id`, returning `mode`, `status`, `verdict`, `source_ref`, `baseline_round_id`, `candidate_round_id`, `thresholds`, `metrics`, `failed_checks`, `regressed_queries`, and `completed_at`, scoped by tenant.

#### Scenario: Gate status is pollable
- **WHEN** a caller polls `GET /v1/gates/:gate_run_id` while the gate runs
- **THEN** the response reports `status: "running"` with `verdict: null` and no partial verdict

#### Scenario: Cross-tenant gate is hidden
- **WHEN** a caller requests a gate belonging to another tenant
- **THEN** the API returns `404 not_found`

### Requirement: Gate CLI and MCP exposure
The CLI SHALL provide `qj gate run --project <id> --file <replay.json> --mode <mode> [--wait]` and `qj gate status <gate_run_id>`, and the MCP server SHALL expose `create_regression_gate` and `get_regression_gate`.

#### Scenario: CLI maps verdict to exit code
- **WHEN** `qj gate run --wait` finishes with `pass`, `fail`, or `inconclusive`
- **THEN** the process exits `0`, `1`, or `2` respectively

#### Scenario: MCP creates a gate for an external agent
- **WHEN** an MCP client invokes `create_regression_gate` with a valid replay payload
- **THEN** it receives the same `gate_run_id`, `status`, and verdict fields as the HTTP API

### Requirement: Gate review console
The Web UI SHALL provide `/projects/:id/gates` and `/projects/:id/gates/:gateId` showing pass/fail badges, `source_ref.ruleset_version`, per-threshold check detail, and regressed queries, and SHALL allow an approval note that does not mutate the algorithmic verdict.

#### Scenario: PM reviews a failed gate
- **WHEN** a project manager opens a failed gate detail page
- **THEN** the page lists each threshold result and every regressed query, with an annotation field whose value is stored separately from `verdict`

### Requirement: Standalone degradation
Gate capabilities MUST work with zero dependency on CaseLoop, RulePilot, TrafficLab, or SearchGateway configuration. When no sister system is linked, gate creation, execution, polling, CLI, MCP, and UI review SHALL remain fully functional; only outbound callback delivery is skipped.

#### Scenario: No RulePilot link is configured
- **WHEN** a project submits a gate without any linked RulePilot credentials or URL
- **THEN** the gate executes and returns a verdict normally and no callback is attempted

#### Scenario: No webhook secret is configured
- **WHEN** a project has no `gate.completed` subscription
- **THEN** gate completion succeeds without signing or delivery errors

#### Scenario: No LLM is configured
- **WHEN** any LLM provider is absent and the caller uses `hybrid_async`
- **THEN** human gate review works normally and only `fast_llm` is rejected with `llm_calibration_required`
