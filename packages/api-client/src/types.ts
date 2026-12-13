/** Query-string value accepted by the low-level transport methods. */
export type QueryValue = string | number | boolean | undefined;

/** Configuration for {@link createClient}. */
export interface ClientOptions {
  /** Origin of the QueryJudge deployment, for example `https://queryjudge.example.com`. */
  baseUrl: string;
  /** Bearer token used for every request. */
  token: string;
  /** Request timeout in milliseconds. Defaults to 10_000. */
  timeoutMs?: number;
  /** Path prefix mounted by the server. Defaults to `/v1`. */
  apiPrefix?: string;
  /** Fetch implementation override, primarily for tests. */
  fetch?: typeof fetch;
}

/** Options shared by every low-level request method. */
export interface RequestOptions {
  query?: Record<string, QueryValue>;
  body?: unknown;
  /** Overrides the client timeout for this call (ms). */
  timeoutMs?: number;
}

/** Lifecycle state of an evaluation round. */
export type RoundStatus = "collecting" | "draft" | "rating" | "arbitrating" | "done";

/** An evaluation round as returned by `GET /rounds/:id`. */
export interface Round {
  id: string;
  projectId: string;
  name: string;
  status: RoundStatus;
  createdAt: string;
  pairCounts: Record<string, number>;
  judging?: { mode: string; llm_config_ids: string[]; routing?: unknown };
  query_set?: { id: string; name: string } | null;
}

/** Live progress counters for a round. */
export interface RoundProgress {
  status: RoundStatus;
  project_id: string;
  total: number;
  pending: number;
  rating: number;
  arbitration: number;
  invalidated: number;
  finalized: number;
  percent: number;
  reuse: { reused: number; fresh_judged: number; invalidated_pending: number };
  fetch: { total: number; pending: number; success: number; failed: number } | null;
  llm?: { total: number; pending: number; success: number; failed: number } | null;
}

/** One query's NDCG breakdown in a metrics report. */
export interface PerQueryMetric {
  query_id: string;
  query_text: string;
  ndcg: Record<string, number>;
}

/** Metrics report returned by `GET /rounds/:id/metrics`. */
export interface RoundMetrics {
  round_id: string;
  status: RoundStatus;
  graded_pairs: number;
  total_pairs: number;
  ks: number[];
  gain: string;
  weight: string;
  relevance_threshold: number;
  overall: {
    ndcg: Record<string, number | null>;
    precision: Record<string, number | null>;
    mrr: Record<string, number | null>;
  };
  by_category: Record<string, { queries: number; ndcg: Record<string, number | null> }>;
  by_query_type: Record<string, { queries: number; ndcg: Record<string, number | null> }>;
  coverage: Record<string, number>;
  per_query?: PerQueryMetric[];
}

/** Body accepted by `POST /projects/:id/rounds`. */
export interface CreateRoundBody {
  name: string;
  search_source_id?: string;
  query_set_id?: string;
  top_n?: number;
  judging?: unknown;
}

/** Query options for a round metrics report. */
export interface MetricsOptions {
  k?: number[];
  gain?: "exp" | "linear";
  weight?: "frequency" | "none";
  relevanceThreshold?: number;
  perQuery?: boolean;
}

/** Options for the low-score Bad Query endpoint. */
export interface LowScoreOptions {
  maxScore?: number;
  limit?: number;
  /** Opaque `next_cursor` from the previous page. */
  cursor?: string;
  /** Keep only queries whose aggregated symptom tags include this tag. */
  symptomTag?: string;
}

/** One low-scoring query returned by `GET /rounds/:id/low-score-queries`. */
export interface LowScoreQuery {
  query_id: string;
  query: string;
  /** Contract hash: sha256 of the NFKC-normalized query text. */
  query_hash: string;
  avg_score: number;
  top_k_items: Array<{
    rank: number;
    product_id: string;
    title: string;
    grade: number | null;
    symptom_tags?: string[];
  }>;
  /** Deduplicated non-empty judgment reasons from finalized Top-K pairs. */
  reasons: string[];
  /** True when the round has no pairs at all for this query. */
  zero_result: boolean;
  error_tags: string[];
  /** Aggregated project-configured symptom tags. */
  symptom_tags?: string[];
  daily_pv: number | null;
}

/** Low-score report returned by `GET /rounds/:id/low-score-queries`. */
export interface LowScoreQueriesResponse {
  round_id: string;
  max_score: number;
  limit: number;
  total: number;
  queries: LowScoreQuery[];
  /** Present on the extended endpoint; null at the end of the pages. */
  next_cursor?: string | null;
}

/** One improved/regressed query in the structured round diff. */
export interface RoundDiffQueryChange {
  query_id: string;
  query: string;
  base_score: number;
  target_score: number;
  delta: number;
}

/** One side of the structured round diff. */
export interface RoundDiffSide {
  round_id: string;
  name: string;
  overall_ndcg_at_k: number | null;
  zero_result_rate: number;
  zero_result_queries: number;
  queries: number;
}

/** Structured two-round diff returned by `GET /projects/:id/rounds/diff`. */
export interface RoundDiff {
  project_id: string;
  k: number;
  base: RoundDiffSide;
  target: RoundDiffSide;
  ndcg_delta: number | null;
  zero_result_rate_delta: number;
  improved_queries: RoundDiffQueryChange[];
  regressed_queries: RoundDiffQueryChange[];
}

/** A project webhook as returned by the API (secrets only on create/rotate). */
export interface Webhook {
  id: string;
  url: string;
  enabled: boolean;
  /** Events this endpoint subscribes to; defaults to `["round.completed"]`. */
  events?: string[];
  /** Whether an encrypted signing secret is stored (never the value). */
  has_secret?: boolean;
  created_at: string;
  updated_at: string;
  /** Present only in create/secret-rotation responses. */
  secret?: string;
}

/** Project webhook CRUD endpoints. */
export interface WebhooksResource {
  list(projectId: string): Promise<{ items: Webhook[] }>;
  create(
    projectId: string,
    body: {
      url: string;
      secret?: string;
      enabled?: boolean;
      events?: string[];
    },
  ): Promise<Webhook>;
  update(
    projectId: string,
    webhookId: string,
    body: {
      url?: string;
      secret?: string;
      enabled?: boolean;
      events?: string[];
    },
  ): Promise<Webhook>;
  delete(projectId: string, webhookId: string): Promise<void>;
  /** Sends a best-effort signed `webhook.test` delivery. */
  test(
    projectId: string,
    webhookId: string,
  ): Promise<{
    delivered: boolean;
    status: number | null;
    delivery_id: string;
    has_secret: boolean;
  }>;
}

/** Round and metrics endpoints used by the CLI and MCP. */
export interface RoundsResource {
  list(projectId: string, query?: { page?: number; page_size?: number }): Promise<unknown>;
  get(roundId: string): Promise<Round>;
  create(projectId: string, body: CreateRoundBody): Promise<{ round: Round }>;
  start(roundId: string): Promise<{ round: Round }>;
  progress(roundId: string): Promise<RoundProgress>;
  metrics(roundId: string, opts?: MetricsOptions): Promise<RoundMetrics>;
  compare(a: string, b: string, opts?: { k?: number }): Promise<unknown>;
  lowScoreQueries(
    roundId: string,
    opts?: LowScoreOptions,
  ): Promise<LowScoreQueriesResponse>;
  diff(
    projectId: string,
    baseRoundId: string,
    targetRoundId: string,
  ): Promise<RoundDiff>;
  importResults(roundId: string, body: Record<string, unknown>): Promise<unknown>;
  retryFetch(roundId: string): Promise<unknown>;
  retryAnnotate(roundId: string): Promise<unknown>;
  fallbackToHuman(roundId: string): Promise<unknown>;
  invalidations(roundId: string): Promise<unknown>;
  resolveInvalidations(roundId: string, body: Record<string, unknown>): Promise<unknown>;
  resample(roundId: string): Promise<unknown>;
}

/** LLM calibration run endpoints. */
export interface LlmCalibrationsResource {
  run(projectId: string, configId: string): Promise<unknown>;
  list(projectId: string): Promise<unknown>;
  get(projectId: string, runId: string): Promise<unknown>;
  retry(projectId: string, runId: string): Promise<unknown>;
}

/** Project judgment drill-down endpoints. */
export interface JudgmentsResource {
  list(projectId: string, query?: Record<string, QueryValue>): Promise<unknown>;
  byRoundQuery(roundId: string, queryId: string): Promise<unknown>;
}

/** Round quality-control report endpoint. */
export interface QcResource {
  get(roundId: string): Promise<unknown>;
}

/** Project audit-trail endpoint. */
export interface AuditResource {
  list(projectId: string, query?: Record<string, QueryValue>): Promise<unknown>;
}

/** Rater qualification-exam endpoints. */
export interface ExamResource {
  start(projectId: string): Promise<unknown>;
  next(projectId: string): Promise<unknown>;
  submit(assignmentId: string, body: Record<string, unknown>): Promise<unknown>;
}

/** Rater task endpoints. */
export interface TasksResource {
  next(projectId: string): Promise<unknown>;
  submit(assignmentId: string, body: Record<string, unknown>): Promise<unknown>;
  myAssignments(projectId: string, query?: Record<string, QueryValue>): Promise<unknown>;
}

/** Arbitrator endpoints. */
export interface ArbitrationResource {
  next(projectId: string): Promise<unknown>;
  submit(pairId: string, body: Record<string, unknown>): Promise<unknown>;
}

/** Performance report endpoint used by the CLI. */
export interface PerformanceResource {
  get(
    projectId: string,
    query?: { from?: string; to?: string; round_id?: string },
  ): Promise<unknown>;
}

/** Binary export endpoints used by the CLI. */
export interface ExportsResource {
  labelsCsv(projectId: string): Promise<Uint8Array>;
  performanceCsv(
    projectId: string,
    query?: { from?: string; to?: string; round_id?: string },
  ): Promise<Uint8Array>;
  projectArchive(projectId: string): Promise<Uint8Array>;
}

/** Project endpoints. */
export interface ProjectsResource {
  list(query?: Record<string, QueryValue>): Promise<{ projects: ProjectSettings[] }>;
  get(projectId: string): Promise<ProjectSettings>;
}

/** One project-configured symptom tag. */
export interface SymptomTagDefinition {
  key: string;
  label: string;
}

/** Project-level symptom-tag vocabulary (CONTRACTS §3.1). */
export interface SymptomTagsConfig {
  enabled: boolean;
  require_below_grade: number | null;
  tags: SymptomTagDefinition[];
}

/** Project settings returned by the project endpoints. */
export interface ProjectSettings {
  id: string;
  name: string;
  gradingConfig: Record<string, unknown>;
  fingerprintFields: string[];
  dispatchConfig: Record<string, unknown>;
  qcConfig: Record<string, unknown>;
  symptomTagsConfig: SymptomTagsConfig;
  createdAt: string;
}

/** Query-library endpoints. */
export interface QueriesResource {
  list(
    projectId: string,
    query?: Record<string, QueryValue>,
  ): Promise<unknown>;
  import(projectId: string, body: Record<string, unknown>): Promise<unknown>;
}

/** Query-set (sampling draw) endpoints. */
export interface QuerySetsResource {
  list(projectId: string): Promise<unknown>;
  get(
    projectId: string,
    setId: string,
    query?: Record<string, QueryValue>,
  ): Promise<unknown>;
  create(projectId: string, body: Record<string, unknown>): Promise<unknown>;
  preview(projectId: string, body: Record<string, unknown>): Promise<unknown>;
  update(
    projectId: string,
    setId: string,
    body: Record<string, unknown>,
  ): Promise<unknown>;
  delete(projectId: string, setId: string): Promise<unknown>;
}

/** Golden-task bank endpoints. */
export interface GoldenTasksResource {
  list(projectId: string): Promise<unknown>;
  create(projectId: string, body: Record<string, unknown>): Promise<unknown>;
  update(
    projectId: string,
    taskId: string,
    body: Record<string, unknown>,
  ): Promise<unknown>;
}

/** Search-source endpoints. */
export interface SearchSourcesResource {
  list(projectId: string): Promise<unknown>;
  test(
    projectId: string,
    sourceId: string,
    body: Record<string, unknown>,
  ): Promise<unknown>;
  templates(query?: Record<string, QueryValue>): Promise<unknown>;
}

/** LLM judge configuration endpoints. */
export interface LlmConfigsResource {
  list(projectId: string): Promise<unknown>;
  test(
    projectId: string,
    configId: string,
    body: Record<string, unknown>,
  ): Promise<unknown>;
}

/** Offline regression gate mode (CONTRACTS §3.4). */
export type GateMode = "fast_llm" | "hybrid_async";
export type GateStatus = "queued" | "running" | "completed" | "failed";
export type GateVerdict = "pass" | "fail" | "inconclusive";
export type GateQueryRole = "target" | "guardrail";

/** RulePilot release identity echoed by the gate payload. */
export interface GateSourceRef {
  system: string;
  ruleset_id: string;
  ruleset_version: string;
  cluster_ids?: string[];
}

/** One ranked item submitted for a gate side. */
export interface GateItemInput {
  rank: number;
  product_id: string;
  title: string;
  category?: string | null;
  image_url?: string | null;
  price?: string | number | null;
  attrs?: unknown;
}

/** One query with baseline and candidate result lists. */
export interface GateQueryInput {
  query: string;
  role: GateQueryRole;
  baseline_items?: GateItemInput[];
  candidate_items?: GateItemInput[];
}

/** Gate thresholds; every value is a ratio/number in 0..1. */
export interface GateThresholds {
  max_ndcg_drop: number;
  max_single_query_drop: number;
  max_zero_result_rate_increase: number;
  min_improved_target_queries_ratio: number;
}

/** Body accepted by `POST /projects/:id/gates`. */
export interface GateCreateBody {
  idempotency_key: string;
  source_ref: GateSourceRef;
  mode: GateMode;
  baseline_round_id?: string;
  thresholds?: Partial<GateThresholds>;
  callback_url?: string;
  queries: GateQueryInput[];
}

/** Contract metrics computed for a completed gate. */
export interface GateMetrics {
  k: 10;
  baseline_ndcg: number | null;
  candidate_ndcg: number | null;
  ndcg_delta: number | null;
  zero_result_rate_delta: number;
  target_improved_ratio: number | null;
  regressed_query_count: number;
}

/** One regressed query in a gate verdict. */
export interface GateRegressedQuery {
  query_id: string;
  query: string;
  role?: GateQueryRole;
  base_score: number;
  target_score: number;
  delta: number;
}

/** Gate record returned by create/list/detail. */
export interface GateRecord {
  gate_run_id: string;
  project_id: string;
  mode: GateMode;
  status: GateStatus;
  verdict: GateVerdict | null;
  source_ref: GateSourceRef;
  baseline_round_id: string | null;
  candidate_round_id: string | null;
  thresholds: GateThresholds;
  metrics: GateMetrics | null;
  failed_checks: string[];
  regressed_queries: GateRegressedQuery[];
  callback_url?: string | null;
  callback_status?: string | null;
  error_code?: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Paginated gate list. */
export interface GateListResponse {
  items: GateRecord[];
  total: number;
  page: number;
  page_size: number;
}

/** Offline regression gate endpoints. */
export interface GatesResource {
  create(projectId: string, body: GateCreateBody): Promise<GateRecord>;
  list(
    projectId: string,
    query?: { page?: number; page_size?: number },
  ): Promise<GateListResponse>;
  get(gateRunId: string): Promise<GateRecord>;
}

/** The typed HTTP client returned by {@link createClient}. */
export interface QueryJudgeClient {
  /**
   * Low-level escape hatch; not covered by the compatibility promise.
   * Application code should prefer the resource methods once available.
   */
  request<T = unknown>(method: string, path: string, opts?: RequestOptions): Promise<T>;
  /**
   * Low-level escape hatch; not covered by the compatibility promise.
   * Application code should prefer the resource methods once available.
   */
  requestText(method: string, path: string, opts?: RequestOptions): Promise<string>;
  /**
   * Low-level escape hatch; not covered by the compatibility promise.
   * Application code should prefer the resource methods once available.
   */
  requestBytes(method: string, path: string, opts?: RequestOptions): Promise<Uint8Array>;
  /** Evaluation round and metrics endpoints. */
  rounds: RoundsResource;
  /** LLM calibration run endpoints. */
  llmCalibrations: LlmCalibrationsResource;
  /** Project judgment drill-down endpoints. */
  judgments: JudgmentsResource;
  /** Round quality-control report endpoint. */
  qc: QcResource;
  /** Project audit-trail endpoint. */
  audit: AuditResource;
  /** Rater qualification-exam endpoints. */
  exam: ExamResource;
  /** Rater task endpoints. */
  tasks: TasksResource;
  /** Arbitrator endpoints. */
  arbitration: ArbitrationResource;
  /** Real-time performance report endpoint. */
  performance: PerformanceResource;
  /** Streamed binary exports (CSV, project archive). */
  exports: ExportsResource;
  /** Project lookup endpoints. */
  projects: ProjectsResource;
  /** Query-library endpoints. */
  queries: QueriesResource;
  /** Query-set (sampling draw) endpoints. */
  querySets: QuerySetsResource;
  /** Golden-task bank endpoints. */
  goldenTasks: GoldenTasksResource;
  /** Search-source endpoints. */
  searchSources: SearchSourcesResource;
  /** LLM judge configuration endpoints. */
  llmConfigs: LlmConfigsResource;
  /** Project webhook CRUD endpoints. */
  webhooks: WebhooksResource;
  /** Offline regression gate endpoints. */
  gates: GatesResource;
}
