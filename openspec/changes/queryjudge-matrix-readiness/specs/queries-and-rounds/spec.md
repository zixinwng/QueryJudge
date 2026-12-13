# Spec Delta

## ADDED Requirements

### Requirement: Symptom tags on human judgment submission
The system SHALL accept an optional `symptom_tags: string[]` on `POST /v1/tasks/:assignmentId/submit` and persist it as `judgments.symptom_tags_json`. When the project enables symptom tags, keys MUST exist in the project's configured vocabulary; unknown keys are rejected with `400 invalid_symptom_tag`.

#### Scenario: Rater tags a low-grade result
- **WHEN** a rater submits grade `0` with `symptom_tags: ["category_mismatch", "brand_model_mismatch"]` for a project that configures both keys
- **THEN** the judgment stores both keys and returns the normal submission result

#### Scenario: Unknown tag is rejected
- **WHEN** a rater submits a key absent from the project configuration
- **THEN** the API returns `400 invalid_symptom_tag` and writes no judgment

#### Scenario: Tag requirement is enforced when enabled
- **WHEN** a project sets `require_below_grade: 2`, a rater submits grade `< 2`, and `symptom_tags` is empty
- **THEN** the API returns `400 symptom_tag_required` and the assignment remains submittable

#### Scenario: Required tags do not replace the reason rule
- **WHEN** a project requires symptom tags below grade `2` and the rater submits a low grade with tags but no reason
- **THEN** the existing `400 reason_required` behavior still applies

#### Scenario: Disabled configuration accepts no tags
- **WHEN** a project has symptom tags disabled and a client submits a non-empty `symptom_tags`
- **THEN** the API returns `400 symptom_tags_disabled` rather than silently storing an unusable taxonomy

#### Scenario: Historical judgments remain readable
- **WHEN** a judgment predates the `symptom_tags_json` column
- **THEN** every read path serializes its tags as `[]`

### Requirement: Symptom tags on arbitration submission
The system SHALL accept optional `symptom_tags: string[]` on `POST /v1/arbitration/:pairId/submit`, apply the same project-vocabulary validation as human submissions, and persist the tags on the arbitration judgment. Arbitration `reason` remains mandatory.

#### Scenario: Arbitrator tags an overridden pair
- **WHEN** an arbitrator overrides a pair with a grade and valid symptom tags
- **THEN** the resulting arbitration judgment stores the tags and the arbitration response succeeds

#### Scenario: Arbitration still requires a reason
- **WHEN** an arbitrator submits valid tags without a reason
- **THEN** the API returns `400 reason_required`

### Requirement: Symptom tags in rating and arbitration consoles
The Web UI SHALL display selectable symptom-tag chips above the reason field whenever the chosen grade is below the project's `require_below_grade` (or below `2` when tags are enabled without a threshold), allow multiple selection, and keep free-text `reason` available as supplementary detail.

#### Scenario: Chips appear for a low grade
- **WHEN** a rater selects grade `1` in a project with tags enabled
- **THEN** the configured tag chips appear, are multi-selectable, and the submit action sends the selected keys

#### Scenario: Chips are hidden for a high grade
- **WHEN** a rater selects a grade at or above the threshold
- **THEN** tag chips are hidden and submissions omit symptom tags

### Requirement: Gold-label symptom aggregation and reuse
When a pair is finalized, the system SHALL set the active gold label's `symptom_tags_json` to the deduplicated union of the finalized judgment tags in first-seen order, and automatic label reuse SHALL copy those tags onto the reused judgment.

#### Scenario: Finalized judgments seed the gold label
- **WHEN** two finalized judgments carry `["attribute_mismatch"]` and `["attribute_mismatch","price_mismatch"]`
- **THEN** the active gold label stores `["attribute_mismatch","price_mismatch"]`

#### Scenario: Reuse propagates tags
- **WHEN** a later round reuses a gold label that carries symptom tags
- **THEN** the auto-created `source='reused'` judgment exposes the same tags through read and export APIs

### Requirement: Contract query hash
All query hashing SHALL use `sha256(lowercase(collapseWhitespace(trim(NFKC(raw_query)))))` and produce 64 lowercase hex characters, shared by query ingestion, low-score export, and gate resolution. Externally exposed `query_hash` values MUST match the SearchLab contract formula exactly.

#### Scenario: Unicode-equivalent queries hash identically
- **WHEN** two queries differ only by NFKC-equivalent characters, surrounding whitespace, internal whitespace runs, or case
- **THEN** both resolve to the same `query_hash`

#### Scenario: Gate queries resolve to existing query rows
- **WHEN** a gate submits a query whose normalized hash matches an existing project query
- **THEN** the gate reuses that `queries.id` instead of creating a duplicate query

### Requirement: Standalone symptom-tag operation
Symptom-tag configuration, capture, aggregation, and reuse MUST work without any sister-system link, webhook, or LLM configuration.

#### Scenario: Standalone human-only project uses tags
- **WHEN** a project has no LLM and no webhook configured and enables symptom tags
- **THEN** raters and arbitrators can capture tags, gold labels aggregate them, and low-score exports include them
