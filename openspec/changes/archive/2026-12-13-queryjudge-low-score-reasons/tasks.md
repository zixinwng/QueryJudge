# Tasks

## 1. Core & API Client
- [x] 1.1 Update `LowScoreQuery` in `packages/core/src/judging/low-score.ts` to add `reasons: string[]` and `zero_result: boolean`, querying chunked `judgments.reason` for finalized Top-K pairs of `selected` queries (deduplicated, max 5).
- [x] 1.2 Update `LowScoreQuery` type in `packages/api-client/src/types.ts` and ensure `packages/mcp/src/tools/analysis.ts` (`get_low_score_queries`) forwards `reasons` and `zero_result`.

## 2. Verification
- [x] 2.1 Add test coverage in `packages/core/test/downstream-export-api.test.ts` (and `packages/mcp/test/tools-analysis.test.ts`) verifying `reasons` deduplication/cap and `zero_result` flag.
- [x] 2.2 Run `pnpm -r test`, `pnpm check:client-boundary`, and `pnpm e2e:mcp`.
