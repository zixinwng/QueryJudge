# Tasks

## 1. Batch 1 — Schema, Contract Utilities, Symptom Tags, Gate Core

- [x] 1.1 Add failing contract tests for `queryHash` in `packages/core/test/fingerprint.test.ts` covering the CONTRACTS §1 vector: full-width/case/whitespace variants collapse to one 64-lowercase-hex hash, and record the current non-NFKC failure. — verify: `pnpm --filter @queryjudge/core exec vitest run test/fingerprint.test.ts` fails for the NFKC case before implementation.
- [x] 1.2 Implement NFKC normalization in `packages/core/src/judging/fingerprint.ts` (`normalize("NFKC")` before trim/collapse/lowercase) and keep the pure-JS SHA-256 output compatible with WebCrypto. — verify: the 1.1 test suite passes and existing fingerprint tests stay green.
- [x] 1.3 Add failing schema tests in `packages/core/test/schema-matrix-readiness.test.ts` asserting the new columns/defaults and `gate_runs` unique index `(project_id, idempotency_key)` on the SQLite schema. — verify: the new test fails before the schema change.
- [x] 1.4 Extend `packages/core/src/db/schema.ts` and `schema-judging.ts` with `projects.symptomTagsConfig`, `judgments.symptomTagsJson`, `goldLabels.symptomTagsJson`, `projectWebhooks.eventsJson`, and the `gateRuns` table (fields per `design.md` §1), then generate `packages/core/drizzle/0018_*.sql` with `pnpm --filter @queryjudge/core exec drizzle-kit generate` and regenerate PG via `pnpm --filter @queryjudge/core db:generate:pg`. — verify: 1.3 tests pass, `pnpm build:pg` succeeds, and both SQLite and PG migrations contain the same columns/table/indexes.
- [x] 1.5 Add failing unit tests for a new `packages/core/src/judging/symptom-tags.ts` module: preset lists, snake-case/unique validation, `require_below_grade` bounds, strict human validation codes, and lenient LLM filtering. — verify: `pnpm --filter @queryjudge/core exec vitest run test/symptom-tags.test.ts` fails.
- [x] 1.6 Implement `symptom-tags.ts` with `parseSymptomTagsConfig`, `validateSymptomTagsConfig`, `validateHumanSymptomTags`, `filterLlmSymptomTags`, and preset constants; export from `packages/core/src/index.ts` where other judging helpers are exported. — verify: the 1.5 suite passes.
- [x] 1.7 Add failing API tests for project symptom-tag configuration in `packages/core/test/projects.test.ts`: create defaults, PATCH round-trip, duplicate/invalid key `400 invalid_request`, and `require_below_grade` out of range. — verify: the new cases fail.
- [x] 1.8 Wire `symptom_tags_config` into `packages/core/src/routes/projects.ts` create/get/patch serialization and validation using the 1.6 module. — verify: 1.7 tests pass and existing project tests remain green.
- [x] 1.9 Add failing submission tests in `packages/core/test/judgments.test.ts` and `packages/core/test/arbitration.test.ts`: valid tags persist, unknown tag `400 invalid_symptom_tag`, requirement threshold `400 symptom_tag_required`, disabled config `400 symptom_tags_disabled`, arbitration reason still required, and historical rows read as `[]`. — verify: the new cases fail.
- [x] 1.10 Implement `symptom_tags` parsing/validation in `packages/core/src/routes/judgments.ts` (task submit) and `routes/arbitration.ts`, persist `symptom_tags_json`, and serialize tags as `[]` when null on all judgment read paths. — verify: 1.9 tests pass.
- [x] 1.11 Add failing gold-label tests in `packages/core/test/finalize.test.ts` and `packages/core/test/reuse.test.ts`: finalized judgments union tags in first-seen order, deduplicate, and reused judgments inherit the label's tags. — verify: the new cases fail.
- [x] 1.12 Implement tag aggregation in `packages/core/src/judging/finalize.ts` and propagation in `judging/reuse.ts` / `db/dialect.ts` (`buildInsertReuseJudgment`) so SQLite and PG reuse writes carry tags. — verify: 1.11 tests pass and existing reuse/finalize tests stay green.
- [x] 1.13 Add failing LLM tests in `packages/core/test/llm-prompt.test.ts` and `packages/core/test/llm-annotate.test.ts`: enabled projects render only configured keys, disabled projects render the legacy prompt, unknown/malformed `symptom_tags` are dropped, valid tags persist, and drops create `audit_logs` entries. — verify: the new cases fail.
- [x] 1.14 Implement prompt injection in `packages/core/src/llm/prompt.ts` (`buildAnnotateVars`/default template) and lenient parsing in `llm/provider.ts` + `llm/annotate-consumer.ts` using `filterLlmSymptomTags`, including audit logging. — verify: 1.13 tests pass.
- [x] 1.15 Add failing low-score tests in `packages/core/test/downstream-export-api.test.ts`: `query_hash` matches the contract formula, query/query-item tags, `symptom_tag` filtering, stable cursor pagination across pages, `next_cursor: null` at the end, and legacy-empty arrays. — verify: the new cases fail.
- [x] 1.16 Implement `query_hash`, `symptom_tags` aggregation, `top_k_items[].symptom_tags`, `symptom_tag` filter, and base64url cursor pagination in `packages/core/src/judging/low-score.ts` + `routes/metrics.ts`, preserving every existing field. — verify: 1.15 tests pass and existing metrics/export tests stay green.
- [x] 1.17 Add failing gate-engine tests in `packages/core/test/gates.test.ts`: calibrated-LLM predicate, threshold boundary pass/fail, `inconclusive` on zero evaluable target queries, regressed query detail, and guardrail role handling. — verify: the suite fails before the module exists.
- [x] 1.18 Implement `packages/core/src/gates/` (request schema/validation, query/product/pair materialization, `detectReuse`, gold-hit counting, metric computation, threshold verdict, and calibrated config selection `llm_cascade` → `llm_panel`). — verify: 1.17 tests pass.
- [x] 1.19 Add failing fast/hybrid lifecycle tests in `packages/core/test/gates-lifecycle.test.ts`: gate+two-round creation, `baseline_round_id` authority, all-cached pairs enqueue no LLM job, only cache-miss pairs get jobs, hybrid stays `running` until finalization, and no calibrated LLM returns `422 llm_calibration_required` with no persisted rows. — verify: the new cases fail.
- [x] 1.20 Implement gate creation/lifecycle orchestration (`createGateRun`, fast path, hybrid round setup, `maybeCompleteGateForRound`) and hook it into `packages/core/src/judging/round-status.ts` so a gate round completing triggers verdict computation while `round.completed` is suppressed for rounds carrying `config.gate_run_id`. — verify: 1.19 tests pass and existing round-status/webhook tests stay green.
- [x] 1.21 Add failing webhook-protocol tests in `packages/core/test/webhooks.test.ts`: event filtering, standard + legacy signature headers, unique delivery id, gate payload shape (`gate_run_id`, `round_id`, `verdict`, `metrics`, `failed_checks`, `regressed_queries`), and 5s failure isolation. — verify: the new cases fail.
- [x] 1.22 Implement shared `deliverWebhook` in `packages/core/src/webhooks/dispatch.ts`, `events_json` filtering, `dispatchGateCompletedWebhooks`, and audit logging on failure/timeout. — verify: 1.21 tests pass.

## 2. Batch 2 — HTTP API, API Client, CLI, MCP, Contract Tests

- [ ] 2.1 Add failing route tests in `packages/core/test/gates-api.test.ts`: POST validation, idempotent replay returns the same id, different payload `409 idempotency_conflict`, tenant isolation `404`, list pagination, detail fields, and `422 llm_calibration_required`. — verify: the new cases fail.
- [ ] 2.2 Implement `packages/core/src/routes/gates.ts` and mount it in `runtime/app.ts` for `/v1/projects/:id/gates`, `/v1/projects/:id/gates` (GET), and `/v1/gates/:gate_run_id`, using the 1.18/1.20 domain and existing auth/tenant middleware. — verify: 2.1 tests pass.
- [ ] 2.3 Add failing webhook-route tests in `packages/core/test/webhooks-api.test.ts`: `events` create/patch/read, default `["round.completed"]`, invalid event `400`, secret never returned, and test endpoint success/failure plus `has_secret`. — verify: the new cases fail.
- [ ] 2.4 Implement `events` handling and `POST /:wid/test` in `packages/core/src/routes/webhooks.ts` using the 1.22 helper, returning non-secret delivery results and never mutating configuration on failure. — verify: 2.3 tests pass.
- [ ] 2.5 Add failing API-client tests in `packages/api-client/test/gates.test.ts` (or the repo's resource-test convention) for gate create/get/list and the new `events`/`test`/low-score fields. — verify: the new tests fail.
- [ ] 2.6 Implement `packages/api-client/src/resources/gates.ts`, resource wiring, and `types.ts` additions for gates, low-score cursor/tags, webhook events, and symptom-tag project config. — verify: 2.5 tests pass and `pnpm --filter @queryjudge/api-client test` stays green.
- [ ] 2.7 Add failing CLI tests in `packages/cli/test/gate.test.ts`: `qj gate run --wait` exit codes `0/1/2`, `qj gate status` formatting, `--mode hybrid_async` without wait, and API error mapping. — verify: the new tests fail.
- [ ] 2.8 Implement `packages/cli/src/commands/gate.ts`, argument parsing in `args.ts`, and dispatch/help in `main.ts`. — verify: 2.7 tests pass.
- [ ] 2.9 Add failing MCP tests in `packages/mcp/test/tools-gates.test.ts` for `create_regression_gate` / `get_regression_gate` input schemas and result passthrough. — verify: the new tests fail.
- [ ] 2.10 Implement `packages/mcp/src/tools/gates.ts`, register the tools in `server.ts` with catalog descriptions, and extend `packages/e2e-mcp` coverage. — verify: MCP tests and `pnpm e2e:mcp` pass.
- [ ] 2.11 Add cross-cutting contract tests in `packages/core/test/matrix-contracts.test.ts`: idempotent replay, gold-label hit skips LLM, uncalibrated `422`, all four verdict boundaries, HMAC `x-searchlab-signature` verification, `x-searchlab-delivery-id` uniqueness, and `query_hash` equality with the documented vector. — verify: the suite passes.
- [ ] 2.12 Update `AGENTS.md` project map for the new `gates` domain/route, `qj gate` command, migration `0018`, and verification commands; verify every documented command runs or exists in the relevant `package.json`. — verify: `git diff --stat AGENTS.md` shows only the intended map/command edits and each listed command resolves.

## 3. Batch 3 — Web Console

- [ ] 3.1 Add failing router/page tests in `packages/web/src/router.test.ts` and new page tests: `/settings/projects/:id`, `/projects/:id/webhooks`, `/projects/:id/gates`, `/projects/:id/gates/:gateId`, role metadata, and i18n keys exist. — verify: the new tests fail.
- [ ] 3.2 Add the routes, lazy/static imports, and `packages/web/src/locales/zh-CN.ts` copy; implement `ProjectSettingsPage.vue` at `/settings/projects/:id` covering grading levels, fingerprint fields, QC kappa/golden/resample, dispatch JSON, and symptom-tag presets/custom rows with server-error preservation. — verify: 3.1 route/page tests pass and `pnpm --filter web test` stays green.
- [ ] 3.3 Add failing tests for tag chips on `packages/web/src/pages/RatingPage.vue` and `ArbitrationPage.vue`: chips appear only below the configured threshold, multi-select payloads include `symptom_tags`, high grades omit tags, and free-text reason remains. — verify: the new tests fail.
- [ ] 3.4 Implement the shared tag-chip selector and wire both pages to project `symptomTagsConfig` and submission payloads. — verify: 3.3 tests pass.
- [ ] 3.5 Add failing tests for `packages/web/src/components/RoundReport.vue` and `RoundCompare.vue`: symptom distribution counts/shares, tag filter, JSON/CSV low-score download content, and round-diff JSON download. — verify: the new tests fail.
- [ ] 3.6 Implement the distribution card, filter, and download actions using the extended API payloads. — verify: 3.5 tests pass.
- [ ] 3.7 Add failing tests for `WebhooksPage.vue`: CRUD, event checkboxes, test button, `has_secret` masking, and one-time secret display. — verify: the new tests fail.
- [ ] 3.8 Implement `WebhooksPage.vue` and its API wiring. — verify: 3.7 tests pass.
- [ ] 3.9 Add failing tests for `GatesPage.vue` / `GateDetailPage.vue`: verdict badges, ruleset version, threshold table, regressed query list, empty/error states, and approval note separated from `verdict`. — verify: the new tests fail.
- [ ] 3.10 Implement the gate list/detail pages and API wiring. — verify: 3.9 tests pass.
- [ ] 3.11 Add responsive/accessibility coverage for the new pages following `adminPagesResponsive.test.ts` conventions. — verify: the new responsive tests pass with the existing viewport matrix.

## 4. Final Verification (Integration)

- [ ] 4.1 Run `pnpm -r test` and confirm every package passes, including the new core/API/CLI/MCP/web suites. — verify: command exits 0 with no failing tests.
- [ ] 4.2 Run `pnpm --filter @queryjudge/core typecheck`, `pnpm --filter @queryjudge/server typecheck`, and `pnpm --filter worker typecheck`. — verify: all exit 0; the web package has no typecheck script, so it is covered by the `vite build` in 4.3.
- [ ] 4.3 Run `pnpm --filter web build` and `pnpm build:pg`. — verify: both builds succeed and the PG bundle/migrations include `gate_runs` and the new columns.
- [ ] 4.4 Run `pnpm check:client-boundary` and `pnpm e2e:mcp`. — verify: boundary check and MCP end-to-end pass, including the two gate tools.
- [ ] 4.5 Run `openspec validate queryjudge-matrix-readiness --strict`. — verify: change is valid with no strict warnings.
- [ ] 4.6 Manually smoke the standalone path: project with no LLM/webhook creates a `hybrid_async` gate and sees it in the UI; same project gets `422 llm_calibration_required` for `fast_llm`; a configured project completes a cached `fast_llm` gate and receives a verifiable `gate.completed` signature. — verify: observable behavior matches the specs and callback HMAC verifies.
- [ ] 4.7 Produce the final receipt declaring `契约一致性：已对齐 CONTRACTS.md v2.0 第 1、2、3.1、3.4 节` with real command output attached. — verify: receipt lists each command and result.

## Workflow follow-up

- Review the OpenSpec artifacts with the orchestrator before starting apply.
- Archive the change with `openspec archive queryjudge-matrix-readiness` only after implementation and verification are complete.
- Sync delta specs into `openspec/specs/` during archive, then re-run `openspec validate --all`.
