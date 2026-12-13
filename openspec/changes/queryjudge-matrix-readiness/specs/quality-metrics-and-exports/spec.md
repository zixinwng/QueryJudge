# Spec Delta

## MODIFIED Requirements

### Requirement: Low-score Bad Query retrieval endpoint
The system SHALL expose `GET /v1/rounds/:id/low-score-queries` accepting `max_score` (default `1.5`), `limit` (default `20`), optional `symptom_tag`, and optional `cursor`, returning queries whose round average relevance score is at or below `max_score` along with `query_hash`, `avg_score`, `top_k_items`, `error_tags`, `symptom_tags`, and `top_k_items[].symptom_tags`.

#### Scenario: Filter low-score queries for CaseLoop ingestion
- **WHEN** a client requests `GET /v1/rounds/:id/low-score-queries?max_score=1.5&limit=20` for a completed round
- **THEN** the system returns HTTP 200 with `queries[]` ordered by lowest score first and capped at `limit`

#### Scenario: Symptom tags are exposed on queries and items
- **WHEN** a low-score query has finalized judgments tagged `category_mismatch` and its top item is tagged `price_mismatch`
- **THEN** the query item returns `symptom_tags: ["category_mismatch"]` and that top item returns `symptom_tags: ["price_mismatch"]`, while `error_tags` is unchanged

#### Scenario: Query hash matches the contract
- **WHEN** the response contains query `"  iPhone16  Pro "`
- **THEN** `query_hash` equals `sha256` of the NFKC-normalized, whitespace-collapsed, lowercased text and contains 64 lowercase hex characters

#### Scenario: Symptom-tag filter narrows results
- **WHEN** the client adds `symptom_tag=category_mismatch`
- **THEN** only queries whose aggregated tags include that key are returned, and `total` reflects the filtered set

#### Scenario: Cursor pagination is stable
- **WHEN** the client follows `next_cursor` across pages while data is unchanged
- **THEN** every matching query appears exactly once, and `next_cursor` is `null` on the final page

#### Scenario: Historical queries without tags serialize as empty arrays
- **WHEN** no judgment or gold label carries tags for a returned query
- **THEN** `symptom_tags` and each `top_k_items[].symptom_tags` are `[]`

#### Scenario: Existing fields remain backward compatible
- **WHEN** an existing consumer reads the response without changes
- **THEN** `query_id`, `query`, `avg_score`, `error_tags`, `reasons`, `zero_result`, `daily_pv`, and `top_k_items[]` keep their previous meaning and types

### Requirement: Optional round-completion webhook notification
The system SHALL allow project admins to configure optional signed webhook endpoints that receive subscribed events, including `round.completed` and `gate.completed`; each endpoint stores an `events` subscription list defaulting to `["round.completed"]`, and delivery failure MUST NOT block or roll back the producing operation.

#### Scenario: Webhook fires on round completion
- **WHEN** an evaluation round transitions to `completed` for a project with an active webhook subscribed to `round.completed`
- **THEN** the system dispatches a signed HTTP POST containing `round_id` and summary metrics without blocking round completion on delivery failure

#### Scenario: Gate event requires an explicit subscription
- **WHEN** a webhook subscribes only to `round.completed` and a gate completes
- **THEN** no `gate.completed` request is sent to that webhook

#### Scenario: Multiple events dispatch independently
- **WHEN** a webhook subscribes to both events and both a round and a gate complete
- **THEN** two separately signed deliveries are produced, each with its own delivery id

## ADDED Requirements

### Requirement: Standard webhook delivery protocol
Every outbound webhook SHALL include `x-searchlab-signature: sha256=<hex(HMAC_SHA256(secret, raw_body))>` and a unique `x-searchlab-delivery-id`, retain the legacy `x-qj-event`, `x-qj-signature`, and `x-qj-delivery-id` headers, use a `5000 ms` timeout, and record failures in `audit_logs` without reverting local transactions.

#### Scenario: Signature covers the exact body
- **WHEN** a consumer recomputes HMAC-SHA256 over the raw request body with the shared secret
- **THEN** the resulting `sha256=<hex>` equals `x-searchlab-signature`

#### Scenario: Legacy consumer keeps working
- **WHEN** an existing CaseLoop consumer verifies only `x-qj-signature`
- **THEN** the same request carries both headers and the legacy signature remains valid

#### Scenario: Delivery failure never rolls back the round
- **WHEN** every webhook endpoint is unreachable
- **THEN** the round or gate remains completed, the failure is audited, and the request that triggered it succeeds

### Requirement: Webhook test endpoint
The system SHALL expose `POST /v1/projects/:id/webhooks/:webhookId/test` that sends a signed test event to the configured URL, using the same signature and delivery-id protocol, and returns a non-secret delivery result without leaking the stored secret.

#### Scenario: Manager tests a webhook
- **WHEN** a project manager invokes the test endpoint
- **THEN** the system posts a signed test event and returns the HTTP outcome, while the response contains only `has_secret: true` and never the secret value

#### Scenario: Test failure is reported without breaking configuration
- **WHEN** the target URL times out
- **THEN** the endpoint reports the failure and the webhook configuration remains unchanged

### Requirement: Webhook management console
The Web UI SHALL provide `/projects/:id/webhooks` with list, create, edit, delete, event subscription (`round.completed`, `gate.completed`), connectivity test, and masked `has_secret` display, and SHALL show a newly generated secret exactly once.

#### Scenario: PM subscribes a webhook to gates
- **WHEN** a project manager enables `gate.completed` for an existing webhook
- **THEN** the updated subscription is persisted and later gate completions are delivered to that URL

#### Scenario: Secret is shown once
- **WHEN** a webhook is created or its secret rotated
- **THEN** the plaintext secret is displayed once in the UI and only `has_secret` is shown on subsequent reads

### Requirement: Symptom distribution and report exports
The round report SHALL show a low-score symptom distribution with counts and shares per tag, let the viewer filter low-score queries by tag, and expose one-click exports of low-score queries as JSON and CSV plus a round-diff JSON report.

#### Scenario: Distribution reflects tagged low scores
- **WHEN** a completed round has low-score queries tagged `category_mismatch` and `price_mismatch`
- **THEN** the report card shows each tag's count and share of tagged low-score queries

#### Scenario: Export downloads the filtered set
- **WHEN** the viewer filters by `category_mismatch` and clicks JSON or CSV export
- **THEN** the downloaded file contains the same filtered low-score queries returned by the API, including `query_hash` and symptom tags

#### Scenario: Diff export is available from compare
- **WHEN** the viewer compares two rounds and clicks the diff export
- **THEN** the downloaded JSON contains the round-diff payload with metric deltas and improved/regressed queries

### Requirement: Standalone reporting and webhooks
Symptom reporting, low-score export, webhook management, and test delivery MUST work without any sister-system link. With no webhook configured, reporting and exports remain fully functional.

#### Scenario: No webhook configured
- **WHEN** a project with no webhook opens the round report
- **THEN** symptom distribution and both exports work and no delivery is attempted

#### Scenario: No sister system linked
- **WHEN** a standalone tenant manages webhooks only for its own consumers
- **THEN** create, test, rotate, and delete all succeed without requiring RulePilot or CaseLoop configuration
