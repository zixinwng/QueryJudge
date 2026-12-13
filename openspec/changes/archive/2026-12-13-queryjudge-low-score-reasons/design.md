# Design

## Context

See `proposal.md`. `packages/core/src/judging/low-score.ts` currently calls `resolveRoundGrades`, which resolves finalized numeric grades per pair but discards `judgments.reason`.

## Goals / Non-Goals

**Goals:**
- Surface `judgments.reason` on `LowScoreQuery` without adding database migrations or breaking existing `error_tags` consumers.

**Non-Goals:**
- Do not add a new `error_tag` annotation UI or schema column in QueryJudge.

## Decisions

- **Reason Resolution**: Query `judgments` for the selected low-score `pairIds` (chunked at `ID_CHUNK_SIZE = 90` for D1 compatibility), filter `reason IS NOT NULL AND trim(reason) != ''`, deduplicate per query preserving rank order, and cap at 5 entries.

## Risks / Trade-offs

- **Extra query on `judgments`** → Scoped strictly to the already-paginated `selected` queries' Top-K pairs (`limit * topK`), keeping D1 query volume small.
