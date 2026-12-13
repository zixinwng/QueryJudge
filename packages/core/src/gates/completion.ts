import { and, count, eq, inArray } from "drizzle-orm";
import type { QueryDb } from "../db/database";
import { evalRounds, gateRuns, pairs, projects, queries } from "../db/schema";
import { parseLevels } from "../judging/grading";
import { computeMetrics, resolveRoundGrades } from "../judging/metrics";
import type { CoreConfig } from "../runtime/services";
import { dispatchGateCompletedWebhooks } from "../webhooks/dispatch";
import { evaluateGateVerdict, type GateSideData } from "./engine";
import {
  GATE_K,
  type GateQueryMeta,
  type GateThresholds,
} from "./types";

export interface GateCompletionDispatcher {
  config: Pick<CoreConfig, "credentialKey">;
  background?: { waitUntil(promise: Promise<unknown>): void };
}

export function gateRunIdFromRoundConfig(config: string): string | null {
  try {
    const parsed: unknown = JSON.parse(config);
    if (parsed === null || typeof parsed !== "object") return null;
    const value = (parsed as { gate_run_id?: unknown }).gate_run_id;
    return typeof value === "string" && value !== "" ? value : null;
  } catch {
    return null;
  }
}

function gateQueriesFromRoundConfig(config: string): GateQueryMeta[] {
  try {
    const parsed: unknown = JSON.parse(config);
    if (parsed === null || typeof parsed !== "object") return [];
    const raw = (parsed as { gate_queries?: unknown }).gate_queries;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((entry) => {
      if (entry === null || typeof entry !== "object") return [];
      const value = entry as Record<string, unknown>;
      if (
        typeof value.query_id !== "string" ||
        typeof value.query !== "string" ||
        (value.role !== "target" && value.role !== "guardrail")
      ) {
        return [];
      }
      return [
        {
          query_id: value.query_id,
          query: value.query,
          role: value.role,
        },
      ];
    });
  } catch {
    return [];
  }
}

async function loadSide(
  db: QueryDb,
  roundId: string,
  gradingConfig: string,
): Promise<GateSideData> {
  const grades = await resolveRoundGrades(db, roundId);
  const queryIds = [...new Set(grades.map((grade) => grade.queryId))];
  const queryMeta = new Map(
    queryIds.length === 0
      ? []
      : (
          await db
            .select({
              id: queries.id,
              text: queries.text,
              category: queries.category,
              queryType: queries.queryType,
              frequency: queries.frequency,
            })
            .from(queries)
            .where(inArray(queries.id, queryIds))
        ).map((row) => [
          row.id,
          {
            text: row.text,
            category: row.category,
            queryType: row.queryType,
            frequency: row.frequency,
          },
        ]),
  );
  const metrics = computeMetrics(grades, queryMeta, {
    ks: [GATE_K],
    gain: "exp",
    weight: "frequency",
    relevanceThreshold: Math.max(1, parseLevels(gradingConfig) - 2),
  });
  const perQuery = new Map<string, number>();
  for (const row of metrics.perQuery) {
    const value = row.ndcg[GATE_K];
    if (value !== undefined) perQuery.set(row.queryId, value);
  }
  const pairRows = await db
    .select({ queryId: pairs.queryId, n: count() })
    .from(pairs)
    .where(eq(pairs.roundId, roundId))
    .groupBy(pairs.queryId);
  const pairCountByQuery = new Map(
    pairRows.map((row) => [row.queryId, Number(row.n)]),
  );
  return {
    overallNdcg: metrics.overall.ndcg[GATE_K] ?? null,
    perQuery,
    pairCountByQuery,
  };
}

/**
 * Computes and persists a gate verdict once both sides are done. Called from
 * `syncRoundStatus` when a completed round carries `config.gate_run_id`.
 * Idempotent: the guarded UPDATE lets exactly one completion win.
 */
export async function maybeCompleteGateForRound(
  db: QueryDb,
  roundId: string,
  dispatcher?: GateCompletionDispatcher,
): Promise<void> {
  const roundRows = await db
    .select({ id: evalRounds.id, config: evalRounds.config, status: evalRounds.status, projectId: evalRounds.projectId })
    .from(evalRounds)
    .where(eq(evalRounds.id, roundId))
    .limit(1);
  const round = roundRows[0];
  if (!round) return;
  const gateRunId = gateRunIdFromRoundConfig(round.config);
  if (gateRunId === null) return;
  if (round.status !== "done") return;

  const gateRows = await db
    .select()
    .from(gateRuns)
    .where(and(eq(gateRuns.id, gateRunId), eq(gateRuns.candidateRoundId, roundId)))
    .limit(1);
  const gate = gateRows[0];
  if (!gate || (gate.status !== "running" && gate.status !== "queued")) return;

  let baselineRoundId = gate.baselineRoundId;
  if (baselineRoundId !== null) {
    const baselineRows = await db
      .select({ status: evalRounds.status })
      .from(evalRounds)
      .where(eq(evalRounds.id, baselineRoundId))
      .limit(1);
    if (baselineRows[0]?.status !== "done") return;
  }

  const projectRows = await db
    .select({ gradingConfig: projects.gradingConfig })
    .from(projects)
    .where(eq(projects.id, gate.projectId))
    .limit(1);
  const project = projectRows[0];
  if (!project) return;

  const candidateQueries = gateQueriesFromRoundConfig(round.config);
  let queryMeta = candidateQueries;
  if (queryMeta.length === 0) {
    const queryRows = await db
      .select({ queryId: pairs.queryId })
      .from(pairs)
      .where(eq(pairs.roundId, roundId));
    queryMeta = [...new Set(queryRows.map((row) => row.queryId))].map(
      (queryId) => ({
        query_id: queryId,
        query: queryId,
        role: "target" as const,
      }),
    );
  }

  // No baseline round means every baseline side is empty (zero-result).
  const baseline = baselineRoundId
    ? await loadSide(db, baselineRoundId, project.gradingConfig)
    : {
        overallNdcg: null,
        perQuery: new Map<string, number>(),
        pairCountByQuery: new Map<string, number>(),
      };
  const candidate = await loadSide(db, roundId, project.gradingConfig);

  let thresholds: GateThresholds;
  try {
    thresholds = JSON.parse(gate.thresholdsJson) as GateThresholds;
  } catch {
    thresholds = {
      max_ndcg_drop: 0,
      max_single_query_drop: 1,
      max_zero_result_rate_increase: 1,
      min_improved_target_queries_ratio: 0,
    };
  }

  const result = evaluateGateVerdict({
    queries: queryMeta,
    baseline,
    candidate,
    thresholds,
  });
  const now = new Date();
  const updated = await db
    .update(gateRuns)
    .set({
      status: "completed",
      verdict: result.verdict,
      metricsJson: JSON.stringify(result.metrics),
      failedChecksJson: JSON.stringify(result.failedChecks),
      regressedQueriesJson: JSON.stringify(result.regressedQueries),
      completedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(gateRuns.id, gateRunId),
        inArray(gateRuns.status, ["queued", "running"]),
      ),
    )
    .returning({ id: gateRuns.id });
  if (updated.length === 0) return;

  if (dispatcher) {
    const task = dispatchGateCompletedWebhooks(
      db,
      dispatcher.config,
      gateRunId,
    )
      .then(async (outcome) => {
        await db
          .update(gateRuns)
          .set({
            callbackStatus:
              outcome.attempted === 0
                ? "skipped"
                : outcome.failed === 0
                  ? "delivered"
                  : "failed",
            updatedAt: new Date(),
          })
          .where(eq(gateRuns.id, gateRunId));
      })
      .catch((error) => {
        console.error(`gate.completed dispatch failed (gate=${gateRunId}):`, error);
      });
    if (dispatcher.background) {
      dispatcher.background.waitUntil(task);
    } else {
      await task;
    }
  }
}
