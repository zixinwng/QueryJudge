import { and, desc, eq, inArray } from "drizzle-orm";
import type { QueryDb } from "../db/database";
import { llmCalibrationRuns, llmConfigs } from "../db/schema";
import { GATE_K, type GateMetrics, type GateQueryMeta, type GateThresholds, type GateVerdictResult } from "./types";

export interface GateCalibrationRun {
  kappa: number | null;
  promptVersion: number;
}

export interface GateCalibrationConfig {
  id: string;
  enabled: number;
  promptVersion: number;
}

/** CONTRACTS/design predicate: the latest completed calibration run must
 *  match the config's current prompt version and have kappa >= threshold. */
export function isCalibrationPassed(
  config: GateCalibrationConfig,
  run: GateCalibrationRun | null | undefined,
  kappaThreshold: number,
): boolean {
  if (config.enabled !== 1 || !run) return false;
  return (
    run.promptVersion === config.promptVersion &&
    run.kappa !== null &&
    run.kappa >= kappaThreshold
  );
}

export interface CalibratedJudging {
  mode: "llm_cascade";
  llm_config_ids: string[];
}

export interface EligibleCalibration {
  configId: string;
  kappa: number;
}

/**
 * Picks the calibrated config ids for `fast_llm`. Cascade is preferred: with
 * two eligible configs both are used, with one the cascade primary degrades to
 * single-vote finalization (existing routing semantics).
 */
export function pickCalibratedJudging(
  eligible: EligibleCalibration[],
): CalibratedJudging | null {
  if (eligible.length === 0) return null;
  const sorted = [...eligible].sort(
    (a, b) => b.kappa - a.kappa || (a.configId < b.configId ? -1 : 1),
  );
  return {
    mode: "llm_cascade",
    llm_config_ids: sorted.slice(0, 2).map((entry) => entry.configId),
  };
}

/** Loads calibration-passed LLM configs for a project, newest runs first. */
export async function findCalibratedJudging(
  db: QueryDb,
  projectId: string,
  kappaThreshold: number,
): Promise<CalibratedJudging | null> {
  const configs = await db
    .select({
      id: llmConfigs.id,
      enabled: llmConfigs.enabled,
      promptVersion: llmConfigs.promptVersion,
    })
    .from(llmConfigs)
    .where(
      and(eq(llmConfigs.projectId, projectId), eq(llmConfigs.enabled, 1)),
    );
  if (configs.length === 0) return null;

  const configIds = configs.map((config) => config.id);
  const runs = await db
    .select({
      llmConfigId: llmCalibrationRuns.llmConfigId,
      kappa: llmCalibrationRuns.kappa,
      promptVersion: llmCalibrationRuns.promptVersion,
      createdAt: llmCalibrationRuns.createdAt,
      id: llmCalibrationRuns.id,
    })
    .from(llmCalibrationRuns)
    .where(
      and(
        inArray(llmCalibrationRuns.llmConfigId, configIds),
        eq(llmCalibrationRuns.status, "done"),
      ),
    )
    .orderBy(desc(llmCalibrationRuns.createdAt), desc(llmCalibrationRuns.id));

  const latestByConfig = new Map<string, (typeof runs)[number]>();
  for (const run of runs) {
    if (!latestByConfig.has(run.llmConfigId)) {
      latestByConfig.set(run.llmConfigId, run);
    }
  }

  const eligible: EligibleCalibration[] = [];
  const byId = new Map(configs.map((config) => [config.id, config]));
  for (const [configId, run] of latestByConfig) {
    const config = byId.get(configId);
    if (!config || !isCalibrationPassed(config, run, kappaThreshold)) continue;
    eligible.push({ configId, kappa: run.kappa ?? 0 });
  }
  return pickCalibratedJudging(eligible);
}

export interface GateSideData {
  /** Weighted overall NDCG@10, null when no query contributes. */
  overallNdcg: number | null;
  /** Per-query NDCG@10 for graded queries only. */
  perQuery: Map<string, number>;
  /** Every pair count per query (graded or not) — a zero means zero-result. */
  pairCountByQuery: Map<string, number>;
}

export interface GateVerdictInput {
  queries: GateQueryMeta[];
  baseline: GateSideData;
  candidate: GateSideData;
  thresholds: GateThresholds;
}

/**
 * Deterministic threshold evaluation (CONTRACTS §3.4, design §7).
 * Maximum thresholds are inclusive (`>=` for delta, `<=` for drops/increase);
 * the minimum improved ratio is inclusive; missing denominator data yields
 * `inconclusive`, never a silent pass.
 */
export function evaluateGateVerdict(input: GateVerdictInput): GateVerdictResult {
  const { queries, baseline, candidate, thresholds } = input;

  const zeroRate = (side: GateSideData): number => {
    if (queries.length === 0) return 0;
    const zero = queries.filter(
      (query) => (side.pairCountByQuery.get(query.query_id) ?? 0) === 0,
    ).length;
    return zero / queries.length;
  };

  const baselineNdcg = baseline.overallNdcg;
  const candidateNdcg = candidate.overallNdcg;
  const ndcgDelta =
    baselineNdcg === null || candidateNdcg === null
      ? null
      : candidateNdcg - baselineNdcg;
  const zeroResultRateDelta = zeroRate(candidate) - zeroRate(baseline);

  const targetQueries = queries.filter((query) => query.role === "target");
  let targetBoth = 0;
  let targetImproved = 0;

  interface QueryDelta {
    query: GateQueryMeta;
    base: number;
    target: number;
    delta: number;
  }
  const deltas: QueryDelta[] = [];
  for (const query of queries) {
    const base = baseline.perQuery.get(query.query_id);
    const target = candidate.perQuery.get(query.query_id);
    if (base === undefined || target === undefined) continue;
    deltas.push({ query, base, target, delta: target - base });
    if (query.role === "target") {
      targetBoth += 1;
      if (target - base > 0) targetImproved += 1;
    }
  }

  const targetImprovedRatio =
    targetBoth === 0 ? null : targetImproved / targetBoth;

  const regressedQueries = deltas
    .filter((entry) => entry.delta < 0)
    .sort(
      (a, b) =>
        a.delta - b.delta ||
        (a.query.query < b.query.query ? -1 : a.query.query > b.query.query ? 1 : 0),
    )
    .map((entry) => ({
      query_id: entry.query.query_id,
      query: entry.query.query,
      role: entry.query.role,
      base_score: entry.base,
      target_score: entry.target,
      delta: entry.delta,
    }));

  const failedChecks: string[] = [];
  const EPSILON = 1e-12;
  if (targetBoth === 0) {
    failedChecks.push("insufficient_data");
  } else {
    if (
      ndcgDelta !== null &&
      ndcgDelta < -thresholds.max_ndcg_drop - EPSILON
    ) {
      failedChecks.push("max_ndcg_drop");
    }
    if (
      deltas.some(
        (entry) => entry.delta < -thresholds.max_single_query_drop - EPSILON,
      )
    ) {
      failedChecks.push("max_single_query_drop");
    }
    if (
      zeroResultRateDelta >
      thresholds.max_zero_result_rate_increase + EPSILON
    ) {
      failedChecks.push("max_zero_result_rate_increase");
    }
    if (
      targetImprovedRatio !== null &&
      targetImprovedRatio <
        thresholds.min_improved_target_queries_ratio - EPSILON
    ) {
      failedChecks.push("min_improved_target_queries_ratio");
    }
  }

  const metrics: GateMetrics = {
    k: GATE_K,
    baseline_ndcg: baselineNdcg,
    candidate_ndcg: candidateNdcg,
    ndcg_delta: ndcgDelta,
    zero_result_rate_delta: zeroResultRateDelta,
    target_improved_ratio: targetImprovedRatio,
    regressed_query_count: regressedQueries.length,
  };

  const verdict =
    targetBoth === 0
      ? "inconclusive"
      : failedChecks.length === 0
        ? "pass"
        : "fail";

  return { verdict, metrics, failedChecks, regressedQueries };
}
