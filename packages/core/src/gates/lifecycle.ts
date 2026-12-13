import { and, eq } from "drizzle-orm";
import { isUniqueViolation } from "../db/dialect";
import type { Database } from "../db/database";
import { evalRounds, gateRuns, pairs, projects, queries } from "../db/schema";
import { parseQcConfig } from "../judging/breaker";
import { legacyQueryHash, queryHash } from "../judging/fingerprint";
import { persistQueryResults, type PersistItem } from "../judging/persist-pairs";
import { detectReuse } from "../judging/reuse";
import { syncRoundStatus } from "../judging/round-status";
import { DEFAULT_CASCADE_ROUTING, enqueueLlmJobs, type RoundJudging } from "../llm/enqueue";
import type { Services } from "../runtime/services";
import { maybeCompleteGateForRound } from "./completion";
import { findCalibratedJudging } from "./engine";
import { validateGateRequest } from "./request";
import type {
  GateCreateInput,
  GateQueryMeta,
  GateStatus,
  GateVerdict,
} from "./types";

export type GateCreateResult =
  | {
      ok: true;
      created: boolean;
      gateRunId: string;
      status: GateStatus;
      verdict: GateVerdict | null;
    }
  | {
      ok: false;
      status: 400 | 404 | 409 | 422;
      error: string;
      detail?: string;
    };

interface ProjectRow {
  id: string;
  tenantId: string;
  gradingConfig: string;
  fingerprintFields: string;
  qcConfig: string;
}

async function ensureGateQuery(
  db: Database,
  projectId: string,
  text: string,
): Promise<string> {
  const contractHash = queryHash(text);
  const existing = await db
    .select({ id: queries.id })
    .from(queries)
    .where(and(eq(queries.projectId, projectId), eq(queries.hash, contractHash)))
    .limit(1);
  if (existing[0]) return existing[0].id;

  const legacyHash = legacyQueryHash(text);
  if (legacyHash !== contractHash) {
    const legacy = await db
      .select({ id: queries.id })
      .from(queries)
      .where(and(eq(queries.projectId, projectId), eq(queries.hash, legacyHash)))
      .limit(1);
    if (legacy[0]) return legacy[0].id;
  }

  const id = crypto.randomUUID();
  try {
    await db.insert(queries).values({
      id,
      projectId,
      text,
      hash: contractHash,
    });
    return id;
  } catch (error) {
    // A concurrent writer may have created the same contract hash first.
    const raced = await db
      .select({ id: queries.id })
      .from(queries)
      .where(and(eq(queries.projectId, projectId), eq(queries.hash, contractHash)))
      .limit(1);
    if (raced[0]) return raced[0].id;
    throw error;
  }
}

function roundConfig(
  gateRunId: string,
  judging: RoundJudging,
  gateQueries?: GateQueryMeta[],
): string {
  return JSON.stringify({
    gate_run_id: gateRunId,
    ...(gateQueries === undefined ? {} : { gate_queries: gateQueries }),
    judging,
  });
}

async function createSyntheticRound(
  db: Database,
  projectId: string,
  gateRunId: string,
  name: string,
  judging: RoundJudging,
  gateQueries?: GateQueryMeta[],
): Promise<string> {
  const roundId = crypto.randomUUID();
  await db.insert(evalRounds).values({
    id: roundId,
    projectId,
    name,
    status: "rating",
    config: roundConfig(gateRunId, judging, gateQueries),
  });
  return roundId;
}

async function materializeSide(
  db: Database,
  input: GateCreateInput,
  project: ProjectRow,
  roundId: string,
  side: "baseline_items" | "candidate_items",
  queryIds: string[],
  humanVotesRequired: number,
): Promise<void> {
  const fingerprintFields = JSON.parse(project.fingerprintFields) as string[];
  for (const [index, queryId] of queryIds.entries()) {
    const query = input.queries[index];
    const items: PersistItem[] = query[side].map((item) => ({
      product_id: item.product_id,
      title: item.title,
      category: item.category,
      image_url: item.image_url,
      price: item.price,
      attrs: item.attrs,
      rank: item.rank,
    }));
    await persistQueryResults(
      db,
      { id: roundId, projectId: project.id },
      { id: queryId },
      items,
      fingerprintFields,
      humanVotesRequired,
    );
  }
}

async function countPairs(db: Database, roundId: string): Promise<number> {
  const rows = await db
    .select({ id: pairs.id })
    .from(pairs)
    .where(eq(pairs.roundId, roundId));
  return rows.length;
}

async function pendingPairs(db: Database, roundId: string): Promise<number> {
  const rows = await db
    .select({ id: pairs.id })
    .from(pairs)
    .where(and(eq(pairs.roundId, roundId), eq(pairs.status, "pending")));
  return rows.length;
}

async function loadGate(
  db: Database,
  gateRunId: string,
): Promise<typeof gateRuns.$inferSelect | null> {
  const rows = await db
    .select()
    .from(gateRuns)
    .where(eq(gateRuns.id, gateRunId))
    .limit(1);
  return rows[0] ?? null;
}

async function resultFor(
  db: Database,
  gateRunId: string,
  created: boolean,
): Promise<GateCreateResult> {
  const gate = await loadGate(db, gateRunId);
  if (!gate) {
    return { ok: false, status: 404, error: "not_found" };
  }
  return {
    ok: true,
    created,
    gateRunId: gate.id,
    status: gate.status,
    verdict: gate.verdict,
  };
}

/**
 * Creates a regression gate and its synthetic round(s).
 *
 * fast_llm: rejects with `llm_calibration_required` before any row is written
 * when no calibration-passed config exists. Synthetic pairs are finalized by
 * gold-label reuse first; only cache misses get LLM jobs.
 * hybrid_async: creates human round(s) and stays running until finalization.
 */
export async function createGateRun(
  db: Database,
  services: Pick<Services, "config" | "background" | "queues">,
  scope: { tenantId: string; projectId: string },
  raw: unknown,
): Promise<GateCreateResult> {
  const validated = validateGateRequest(raw);
  if (!validated.ok) {
    return {
      ok: false,
      status: 400,
      error: validated.error,
      detail: validated.detail,
    };
  }
  const input = validated.input;

  const projectRows = await db
    .select({
      id: projects.id,
      tenantId: projects.tenantId,
      gradingConfig: projects.gradingConfig,
      fingerprintFields: projects.fingerprintFields,
      qcConfig: projects.qcConfig,
    })
    .from(projects)
    .where(
      and(eq(projects.id, scope.projectId), eq(projects.tenantId, scope.tenantId)),
    )
    .limit(1);
  const project = projectRows[0];
  if (!project) return { ok: false, status: 404, error: "not_found" };

  const existing = await db
    .select({
      id: gateRuns.id,
      requestFingerprint: gateRuns.requestFingerprint,
    })
    .from(gateRuns)
    .where(
      and(
        eq(gateRuns.projectId, project.id),
        eq(gateRuns.idempotencyKey, input.idempotency_key),
      ),
    )
    .limit(1);
  if (existing[0]) {
    if (existing[0].requestFingerprint !== validated.fingerprint) {
      return { ok: false, status: 409, error: "idempotency_conflict" };
    }
    return resultFor(db, existing[0].id, false);
  }

  let baselineRoundId: string | null = null;
  if (input.baseline_round_id !== undefined) {
    const baseline = await db
      .select({ id: evalRounds.id })
      .from(evalRounds)
      .where(
        and(
          eq(evalRounds.id, input.baseline_round_id),
          eq(evalRounds.projectId, project.id),
        ),
      )
      .limit(1);
    if (!baseline[0]) return { ok: false, status: 404, error: "not_found" };
    baselineRoundId = baseline[0].id;
  }

  let judging: RoundJudging;
  if (input.mode === "fast_llm") {
    const calibrationThreshold = parseQcConfig(project.qcConfig).kappaThreshold;
    const calibrated = await findCalibratedJudging(
      db,
      project.id,
      calibrationThreshold,
    );
    if (calibrated === null) {
      // No gate/round/job row may be left behind.
      return {
        ok: false,
        status: 422,
        error: "llm_calibration_required",
      };
    }
    judging = {
      mode: calibrated.mode,
      llm_config_ids: calibrated.llm_config_ids,
      routing: { ...DEFAULT_CASCADE_ROUTING, new_category_ratio: 0 },
    };
  } else {
    judging = {
      mode: "human",
      llm_config_ids: [],
      routing: { ...DEFAULT_CASCADE_ROUTING },
    };
  }

  const gateRunId = `gate_${crypto.randomUUID()}`;
  const now = new Date();
  try {
    await db.insert(gateRuns).values({
      id: gateRunId,
      tenantId: project.tenantId,
      projectId: project.id,
      idempotencyKey: input.idempotency_key,
      requestFingerprint: validated.fingerprint,
      mode: input.mode,
      status: "queued",
      sourceRefJson: JSON.stringify(input.source_ref),
      baselineRoundId,
      thresholdsJson: JSON.stringify(input.thresholds),
      callbackUrl: input.callback_url ?? null,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    if (isUniqueViolation(error, "gate_runs.idempotency")) {
      const raced = await db
        .select({
          id: gateRuns.id,
          requestFingerprint: gateRuns.requestFingerprint,
        })
        .from(gateRuns)
        .where(
          and(
            eq(gateRuns.projectId, project.id),
            eq(gateRuns.idempotencyKey, input.idempotency_key),
          ),
        )
        .limit(1);
      if (!raced[0]) throw error;
      if (raced[0].requestFingerprint !== validated.fingerprint) {
        return { ok: false, status: 409, error: "idempotency_conflict" };
      }
      return resultFor(db, raced[0].id, false);
    }
    throw error;
  }

  try {
    // Resolve query ids up front so both sides share the same rows.
    const queryIds: string[] = [];
    for (const query of input.queries) {
      queryIds.push(await ensureGateQuery(db, project.id, query.query));
    }
    const gateQueries: GateQueryMeta[] = input.queries.map((query, index) => ({
      query_id: queryIds[index],
      query: query.query,
      role: query.role,
    }));

    if (baselineRoundId === null) {
      baselineRoundId = await createSyntheticRound(
        db,
        project.id,
        gateRunId,
        `Gate ${gateRunId} baseline`,
        judging,
      );
    }
    const candidateRoundId = await createSyntheticRound(
      db,
      project.id,
      gateRunId,
      `Gate ${gateRunId} candidate`,
      judging,
      gateQueries,
    );

    const humanVotesRequired = judging.mode === "human" ? 2 : 0;
    if (input.baseline_round_id === undefined) {
      await materializeSide(
        db,
        input,
        project,
        baselineRoundId,
        "baseline_items",
        queryIds,
        humanVotesRequired,
      );
    }
    await materializeSide(
      db,
      input,
      project,
      candidateRoundId,
      "candidate_items",
      queryIds,
      humanVotesRequired,
    );

    await db
      .update(gateRuns)
      .set({
        status: "running",
        baselineRoundId,
        candidateRoundId,
        updatedAt: new Date(),
      })
      .where(eq(gateRuns.id, gateRunId));

    const baselineRoundForWrite = baselineRoundId;
    if (baselineRoundForWrite === null) {
      throw new Error("baseline round id missing after creation");
    }
    const roundsToProcess: string[] =
      input.baseline_round_id === undefined
        ? [baselineRoundForWrite, candidateRoundId]
        : [candidateRoundId];

    for (const roundId of roundsToProcess) {
      await detectReuse(db, roundId);
      if (input.mode === "fast_llm") {
        await enqueueLlmJobs(
          db,
          services.queues.llmAnnotate,
          roundId,
        );
      }
      if (await countPairs(db, roundId) === 0) {
        await db
          .update(evalRounds)
          .set({ status: "done" })
          .where(
            and(
              eq(evalRounds.id, roundId),
              eq(evalRounds.status, "rating"),
            ),
          );
      }
    }

    if (
      input.mode === "fast_llm" &&
      services.queues.llmAnnotate === undefined
    ) {
      let pending = 0;
      for (const roundId of roundsToProcess) {
        pending += await pendingPairs(db, roundId);
      }
      if (pending > 0) {
        await db
          .update(gateRuns)
          .set({
            status: "failed",
            errorCode: "queue_not_configured",
            updatedAt: new Date(),
          })
          .where(eq(gateRuns.id, gateRunId));
        return resultFor(db, gateRunId, true);
      }
    }

    // Converge completed rounds through the single round-status path; it
    // triggers gate completion when the last side is done.
    for (const roundId of roundsToProcess) {
      await syncRoundStatus(db, roundId, services);
    }
    await maybeCompleteGateForRound(db, candidateRoundId, services);

    return resultFor(db, gateRunId, true);
  } catch (error) {
    await db
      .update(gateRuns)
      .set({
        status: "failed",
        errorCode: "gate_setup_failed",
        updatedAt: new Date(),
      })
      .where(eq(gateRuns.id, gateRunId));
    throw error;
  }
}
