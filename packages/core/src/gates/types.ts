/** Offline regression gate contract types (CONTRACTS §3.4). */

export type GateMode = "fast_llm" | "hybrid_async";
export type GateStatus = "queued" | "running" | "completed" | "failed";
export type GateVerdict = "pass" | "fail" | "inconclusive";
export type GateQueryRole = "target" | "guardrail";

export interface GateSourceRef {
  system: string;
  ruleset_id: string;
  ruleset_version: string;
  cluster_ids?: string[];
}

export interface GateItem {
  rank: number;
  product_id: string;
  title: string;
  category: string | null;
  image_url: string | null;
  price: string | null;
  attrs: string | null;
}

export interface GateQueryInput {
  query: string;
  role: GateQueryRole;
  baseline_items: GateItem[];
  candidate_items: GateItem[];
}

export interface GateThresholds {
  max_ndcg_drop: number;
  max_single_query_drop: number;
  max_zero_result_rate_increase: number;
  min_improved_target_queries_ratio: number;
}

export interface GateCreateInput {
  idempotency_key: string;
  source_ref: GateSourceRef;
  mode: GateMode;
  baseline_round_id?: string;
  thresholds: GateThresholds;
  callback_url?: string;
  queries: GateQueryInput[];
}

export interface GateMetrics {
  k: 10;
  baseline_ndcg: number | null;
  candidate_ndcg: number | null;
  ndcg_delta: number | null;
  zero_result_rate_delta: number;
  target_improved_ratio: number | null;
  regressed_query_count: number;
}

export interface GateRegressedQuery {
  query_id: string;
  query: string;
  role: GateQueryRole;
  base_score: number;
  target_score: number;
  delta: number;
}

export interface GateVerdictResult {
  verdict: GateVerdict;
  metrics: GateMetrics;
  failedChecks: string[];
  regressedQueries: GateRegressedQuery[];
}

/** Persisted role/text mapping on the candidate round's config. */
export interface GateQueryMeta {
  query_id: string;
  query: string;
  role: GateQueryRole;
}

export const GATE_K = 10;

export const DEFAULT_GATE_THRESHOLDS: GateThresholds = {
  max_ndcg_drop: 0,
  max_single_query_drop: 1,
  max_zero_result_rate_increase: 1,
  min_improved_target_queries_ratio: 0,
};
