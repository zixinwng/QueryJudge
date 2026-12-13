# Proposal

## Why

`GET /v1/rounds/:id/low-score-queries` currently only derives generic `error_tags` (`zero_result`, `no_relevant_top_k`, `low_relevance`) from item counts and grades, because `judgments` has no structured `error_tag` column. However, `judgments.reason` already captures rich human/LLM explanations of *why* a result is irrelevant, which CaseLoop and AI Agents need for accurate clustering and root-cause attribution.

## What Changes

- Extend `findLowScoreQueries` and `GET /v1/rounds/:id/low-score-queries` to include `reasons: string[]` (deduplicated non-empty `judgments.reason` strings from finalized Top-K pair judgments in the round, capped at 5) and `zero_result: boolean` on each `LowScoreQuery` item, while preserving `error_tags` for backward compatibility.
- Propagate `reasons` and `zero_result` through `packages/api-client` types and `packages/mcp` (`get_low_score_queries`) output.

## Capabilities

### New Capabilities
<!-- None -->

### Modified Capabilities
- `quality-metrics-and-exports`: Enrich low-score query responses with `reasons` from `judgments.reason` and an explicit `zero_result` boolean.

## Impact

- **Code**: `packages/core/src/judging/low-score.ts`, `packages/core/src/judging/metrics.ts` (or judgment reason reader), `packages/api-client/src/types.ts`, `packages/mcp/src/tools/analysis.ts`, and `packages/core/test/downstream-export-api.test.ts`.
- **Database**: No schema or migration changes required (`judgments.reason` already exists).
