# Quality Control, Metrics, and Exports

## Scope
Golden task QC, resampling, relevance metrics computation, dashboard health, and CSV/archive exports.

## Current Behavior (Code-Verified)
- **Schema**: `golden_tasks`, `golden_results`, `resample_records`.
- **Routes** (`packages/core/src/routes/`):
  - `qc.ts` (`/v1/rounds/*/qc`), `resample.ts` (`/v1/rounds/*/resample`), `metrics.ts` (`/v1/rounds/*/metrics`), `dashboard.ts`, `performance.ts`, `export.ts` (`/v1/projects/*/export`, `labels.csv`, `performance.csv`).
- **Clients**:
  - `packages/api-client`: Resource-oriented HTTP client.
  - `packages/cli` (`qj` CLI): Baseline, compare, export, and round management.
  - `packages/mcp` & `packages/e2e-mcp`: MCP server and end-to-end MCP verification.
  - `packages/web`: Vue 3 + Pinia + Vue I18n workbench & landing UI.
