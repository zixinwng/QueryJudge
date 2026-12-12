# LLM Judge and Cascade Calibration

## Scope
LLM provider configuration, automated pre-annotation jobs, calibration runs against gold labels, and cascade routing.

## Current Behavior (Code-Verified)
- **Schema**: `llm_configs`, `llm_jobs`, `llm_calibration_runs`, `llm_calibration_items`, `llm_cascade_routings`.
- **Routes** (`packages/core/src/routes/`):
  - `llm-configs.ts`, `llm-calibrations.ts`, `routing-report.ts`.
- **Execution**: Async LLM annotation & cascade vote routing (`routeCascadePrimaryVote`) across Worker queues (`packages/worker`) and Node server (`packages/server`).
