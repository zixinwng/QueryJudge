# Spec Delta

## ADDED Requirements

### Requirement: Judgment reasons and zero-result flag on low-score queries
The system SHALL include `reasons: string[]` (deduplicated non-empty `reason` texts from finalized judgments on the query's Top-K pairs in that round, ordered by rank and capped at 5) and `zero_result: boolean` on each item returned by `GET /v1/rounds/:id/low-score-queries` and `get_low_score_queries` in `packages/mcp`, while preserving `error_tags`.

#### Scenario: Low-score query includes LLM or human judgment reasons
- **WHEN** a round has finalized judgments with non-empty `reason` text on low-scoring pairs for query `"苹果16"`
- **THEN** `GET /v1/rounds/:id/low-score-queries` returns `reasons` containing those deduplicated explanations and `zero_result: false`

#### Scenario: Zero-result query sets zero_result true
- **WHEN** a low-score query has zero `top_k_items` in the round
- **THEN** `GET /v1/rounds/:id/low-score-queries` returns `zero_result: true` and `reasons: []`
