# Queries, Query Sets, and Evaluation Rounds

## Scope
Query inventory, query-set sampling, evaluation round lifecycle, pair assignment, human judging, exams, and arbitration.

## Current Behavior (Code-Verified)
- **Schema**: `queries`, `query_sets`, `query_set_members`, `eval_rounds`, `pairs`, `assignments`, `judgments`, `gold_labels`, `rater_qualifications`, `arbitrations`.
- **Routes** (`packages/core/src/routes/`):
  - `queries.ts`, `query-sets.ts`, `rounds.ts`, `invalidations.ts`.
  - `tasks.ts` (`/v1/projects/*/tasks/next`), `judgments.ts`, `exam.ts` (`/v1/projects/*/exam/*`), `arbitration.ts` (`/v1/arbitration/*/submit`).
- **Core Logic** (`packages/core/src/judging/`): Query fingerprinting (`queryHash`), grading level parsing (`parseLevels`), and incremental reuse across rounds.
