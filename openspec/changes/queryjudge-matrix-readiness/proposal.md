# Proposal

## Why

QueryJudge is the most mature product in the SearchLab matrix, yet two gaps block it from being sold standalone and from closing the matrix loop with RulePilot:

1. **Business-visible symptoms are trapped in free text.** Raters and LLMs already write `judgments.reason`, but the platform has no project-configurable taxonomy, so downstream consumers cannot aggregate "why is this query bad" without brittle NLP.
2. **There is no offline regression gate.** RulePilot can replay a ruleset but cannot obtain a deterministic `pass / fail / inconclusive` verdict from QueryJudge, and several key operations (project configuration, webhook management, low-score/diff export) exist only in the API/CLI, not in the Web UI.

This change closes both gaps in one coherent release while keeping QueryJudge fully standalone and backward compatible.

## What Changes

- **Project-level configurable symptom tags**: add `projects.symptom_tags_config` (enabled flag, optional `require_below_grade`, tag list), preset e-commerce/content templates, per-judgment `symptom_tags` capture and validation, gold-label propagation, LLM prompt injection with schema-validated structured output, and tag distribution/filtering in round reports.
- **Dual-mode offline regression gates**: add the `gate_runs` domain with `fast_llm` (gold-label reuse + calibrated-LLM incremental scoring, minutes) and `hybrid_async` (human/human_llm round, async completion) modes, deterministic `pass / fail / inconclusive` verdicts from caller-supplied thresholds, idempotent creation, and HMAC-signed `gate.completed` callbacks.
- **Contract-complete downstream payloads**: `GET /v1/rounds/:round_id/low-score-queries` gains `query_hash`, `symptom_tags[]`, `top_k_items[].symptom_tags[]`, and cursor pagination, preserving every existing field.
- **Web UI operations parity**: project settings form (grading, fingerprint, QC, dispatch, symptom tags), rating/arbitration tag pickers, round report symptom distribution, webhook management with connectivity test, gate list/detail pages, and one-click low-score / round-diff export buttons.
- **Delivery protocol upgrade**: outbound webhooks carry `x-searchlab-signature`, `x-searchlab-delivery-id` (in addition to the legacy `x-qj-*` headers), support `gate.completed`, and expose a signed test endpoint.

No breaking changes: historical judgments without symptom tags serialize as `[]`, existing low-score fields and legacy webhook headers remain.

## Capabilities

### New Capabilities
- `regression-gates`: Deterministic offline regression gates for ruleset/algorithm releases, including dual execution modes, threshold evaluation, idempotency, signed completion callbacks, CLI/MCP exposure, and gate review pages.

### Modified Capabilities
- `auth-projects-and-sources`: Project configuration gains a validated `symptom_tags_config`; the project settings console can edit grading, fingerprint, QC, dispatch, and symptom-tag configuration.
- `queries-and-rounds`: Human and arbitration submissions accept optional `symptom_tags`, validated against project configuration; rating and arbitration consoles expose tag pickers when a grade is below the project threshold; finalized gold labels aggregate and propagate symptom tags.
- `llm-judge-and-calibration`: Annotation prompts inject the project's symptom-tag vocabulary and accept structured tag output with invalid values silently dropped and audited; the "calibrated LLM available" predicate becomes a shared prerequisite for `fast_llm` gates.
- `quality-metrics-and-exports`: Low-score query responses add `query_hash`, `symptom_tags`, per-item tags, and cursor pagination; round reports expose symptom distribution and filters; project webhooks support event subscriptions, signed test delivery, and standard delivery headers; report pages expose low-score and diff exports.

## Impact

- **Database**: new SQLite/D1 migration and regenerated PostgreSQL migration — `projects.symptom_tags_config`, `judgments.symptom_tags_json`, `gold_labels.symptom_tags_json`, new `gate_runs` table, `project_webhooks.events_json`.
- **API**: new `/v1/projects/:id/gates`, `/v1/gates/:gate_run_id`, `/v1/projects/:id/webhooks/:webhookId/test`; extended low-score-queries, task submit, arbitration submit, and webhook CRUD payloads.
- **Core code**: `packages/core/src/db/schema*.ts`, `judging/fingerprint.ts`, `judging/low-score.ts`, `judging/reuse.ts`, `llm/prompt.ts`, `webhooks/dispatch.ts`, new gate evaluation module and routes.
- **Clients**: `packages/api-client` resources/types, `packages/cli` `qj gate`, `packages/mcp` gate tools, `packages/e2e-mcp`.
- **Web**: `packages/web` project settings, rating/arbitration, round report/compare, webhooks and gate pages, plus router and i18n entries.
- **Compatibility**: standalone operation unchanged — no LLM configured disables only `fast_llm` (explicit `422 llm_calibration_required`); no sister-system link is required for any feature.
