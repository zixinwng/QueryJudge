import { eq, inArray } from "drizzle-orm";
import type { QueryDb } from "../db/database";
import { fetchJobs, pairs, queries, querySetMembers } from "../db/schema";
import {
  computeMetrics,
  resolveRoundGrades,
  type QueryMeta,
} from "./metrics";

/** Round fields the structured diff needs. */
export interface DiffRound {
  id: string;
  name: string;
  querySetId: string | null;
}

export interface DiffQueryChange {
  query_id: string;
  query: string;
  base_score: number;
  target_score: number;
  delta: number;
}

export interface DiffSide {
  round_id: string;
  name: string;
  overall_ndcg_at_k: number | null;
  zero_result_rate: number;
  zero_result_queries: number;
  queries: number;
}

export interface RoundDiff {
  k: number;
  base: DiffSide;
  target: DiffSide;
  ndcg_delta: number | null;
  zero_result_rate_delta: number;
  improved_queries: DiffQueryChange[];
  regressed_queries: DiffQueryChange[];
}

const ID_CHUNK_SIZE = 90;

async function chunked<T, R>(
  ids: string[],
  run: (chunk: string[]) => Promise<R[]>,
): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK_SIZE) {
    out.push(...(await run(ids.slice(i, i + ID_CHUNK_SIZE))));
  }
  return out;
}

async function loadQueryMeta(
  db: QueryDb,
  queryIds: string[],
): Promise<Map<string, QueryMeta>> {
  const meta = new Map<string, QueryMeta>();
  if (queryIds.length === 0) return meta;
  const rows = await chunked(queryIds, (chunk) =>
    db
      .select({
        id: queries.id,
        text: queries.text,
        category: queries.category,
        queryType: queries.queryType,
        frequency: queries.frequency,
      })
      .from(queries)
      .where(inArray(queries.id, chunk)),
  );
  for (const row of rows) {
    meta.set(row.id, {
      text: row.text,
      category: row.category,
      queryType: row.queryType,
      frequency: row.frequency,
    });
  }
  return meta;
}

async function roundNdcg(
  db: QueryDb,
  roundId: string,
  k: number,
  relevanceThreshold: number,
) {
  const grades = await resolveRoundGrades(db, roundId);
  const queryMeta = await loadQueryMeta(db, [
    ...new Set(grades.map((grade) => grade.queryId)),
  ]);
  return computeMetrics(grades, queryMeta, {
    ks: [k],
    gain: "exp",
    weight: "frequency",
    relevanceThreshold,
  });
}

/** Zero-result rate: queries with no pairs divided by the round's query
 *  universe (pair queries ∪ fetch jobs ∪ query-set members). */
async function zeroResultStats(
  db: QueryDb,
  round: DiffRound,
): Promise<{ queries: number; zeroResultQueries: number; zeroResultRate: number }> {
  const pairRows = await db
    .selectDistinct({ queryId: pairs.queryId })
    .from(pairs)
    .where(eq(pairs.roundId, round.id));
  const withPairs = new Set(pairRows.map((row) => row.queryId));
  const universe = new Set(withPairs);

  if (round.querySetId !== null) {
    const members = await db
      .select({ queryId: querySetMembers.queryId })
      .from(querySetMembers)
      .where(eq(querySetMembers.querySetId, round.querySetId));
    for (const member of members) universe.add(member.queryId);
  }

  const jobs = await db
    .select({ queryId: fetchJobs.queryId })
    .from(fetchJobs)
    .where(eq(fetchJobs.roundId, round.id));
  for (const job of jobs) universe.add(job.queryId);

  const zeroResultQueries = [...universe].filter(
    (queryId) => !withPairs.has(queryId),
  ).length;
  return {
    queries: universe.size,
    zeroResultQueries,
    zeroResultRate:
      universe.size === 0 ? 0 : zeroResultQueries / universe.size,
  };
}

/**
 * Structured comparison of two completed rounds in one project.
 *
 * The metric basis is fixed (NDCG@k, gain=exp, weight=frequency, default
 * relevance threshold) so rounds stay comparable; k defaults to 10, matching
 * the existing round compare endpoint. `improved_queries` / `regressed_queries`
 * only include queries graded in BOTH rounds — a query present on one side has
 * no delta to report, and is already visible in the counts.
 */
export async function diffRoundReports(
  db: QueryDb,
  base: DiffRound,
  target: DiffRound,
  relevanceThreshold: number,
  k = 10,
): Promise<RoundDiff> {
  const [baseMetrics, targetMetrics, baseZero, targetZero] = await Promise.all([
    roundNdcg(db, base.id, k, relevanceThreshold),
    roundNdcg(db, target.id, k, relevanceThreshold),
    zeroResultStats(db, base),
    zeroResultStats(db, target),
  ]);

  const baseNdcg = baseMetrics.overall.ndcg[k] ?? null;
  const targetNdcg = targetMetrics.overall.ndcg[k] ?? null;

  const byBase = new Map(baseMetrics.perQuery.map((q) => [q.queryId, q]));
  const byTarget = new Map(targetMetrics.perQuery.map((q) => [q.queryId, q]));
  const shared = [...byBase.keys()].filter((queryId) => byTarget.has(queryId));

  const changes: DiffQueryChange[] = [];
  for (const queryId of shared) {
    const a = byBase.get(queryId)!;
    const b = byTarget.get(queryId)!;
    const baseScore = a.ndcg[k] ?? 0;
    const targetScore = b.ndcg[k] ?? 0;
    const delta = targetScore - baseScore;
    if (delta === 0) continue;
    changes.push({
      query_id: queryId,
      query: a.queryText || b.queryText,
      base_score: baseScore,
      target_score: targetScore,
      delta,
    });
  }

  const improved = changes
    .filter((change) => change.delta > 0)
    .sort((a, b) => b.delta - a.delta);
  const regressed = changes
    .filter((change) => change.delta < 0)
    .sort((a, b) => a.delta - b.delta);

  return {
    k,
    base: {
      round_id: base.id,
      name: base.name,
      overall_ndcg_at_k: baseNdcg,
      zero_result_rate: baseZero.zeroResultRate,
      zero_result_queries: baseZero.zeroResultQueries,
      queries: baseZero.queries,
    },
    target: {
      round_id: target.id,
      name: target.name,
      overall_ndcg_at_k: targetNdcg,
      zero_result_rate: targetZero.zeroResultRate,
      zero_result_queries: targetZero.zeroResultQueries,
      queries: targetZero.queries,
    },
    ndcg_delta:
      baseNdcg === null || targetNdcg === null
        ? null
        : targetNdcg - baseNdcg,
    zero_result_rate_delta: targetZero.zeroResultRate - baseZero.zeroResultRate,
    improved_queries: improved,
    regressed_queries: regressed,
  };
}
