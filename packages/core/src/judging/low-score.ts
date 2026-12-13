import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import type { QueryDb } from "../db/database";
import {
  fetchJobs,
  judgments,
  pairs,
  productSnapshots,
  queries,
  querySetMembers,
} from "../db/schema";
import { resolveRoundGrades } from "./metrics";

/** Minimal round shape the low-score reader needs. */
export interface LowScoreRound {
  id: string;
  projectId: string;
  querySetId: string | null;
}

export interface LowScoreTopItem {
  rank: number;
  product_id: string;
  title: string;
  grade: number | null;
}

export interface LowScoreQuery {
  query_id: string;
  query: string;
  avg_score: number;
  top_k_items: LowScoreTopItem[];
  /** Deduplicated non-empty judgment reasons from finalized Top-K pairs,
   *  ordered by pair rank (max 5). */
  reasons: string[];
  /** True when the round has no pairs at all for this query. */
  zero_result: boolean;
  error_tags: string[];
  daily_pv: number | null;
}

export interface LowScoreOptions {
  /** Queries at or below this round-average relevance score are returned. */
  maxScore: number;
  /** Maximum returned queries (0 returns only the total). */
  limit: number;
  /** Number of ranked items mounted per query (default 5). */
  topK?: number;
  /** Grade at/above which a top item counts as relevant. */
  relevanceThreshold: number;
}

export interface LowScoreResult {
  total: number;
  queries: LowScoreQuery[];
}

// Pair-id IN-lists stay under D1's 100-bound-variable cap (same convention as
// routes/metrics.ts).
const ID_CHUNK_SIZE = 90;
/** Maximum judgment reasons mounted per low-score query. */
const MAX_REASONS = 5;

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

/**
 * Round-level Bad Query reader for downstream CaseLoop ingestion.
 *
 * The round-average relevance score is the mean final grade over the round's
 * finalized pairs for that query (resolveRoundGrades — the same resolution the
 * metrics endpoints use). Queries with no finalized pair score 0, so a true
 * zero-result query is always included and sorts first.
 *
 * The query universe is the union of the round's pair queries, its fetch jobs,
 * and (when the round draws from a named query set) that set's members. This is
 * what makes zero-result queries visible: they have no pairs, so their only
 * record is the fetch job / query-set membership.
 *
 * error_tags currently carries deterministic diagnostics:
 * - `zero_result`: the round has no pairs at all for the query;
 * - `no_relevant_top_k`: no mounted top item has a final grade at or above the
 *   relevance threshold;
 * - `low_relevance`: the query has pairs and its average is at/below maxScore.
 *
 * `reasons` surfaces the deduplicated non-empty `judgments.reason` texts from
 * the query's finalized Top-K pairs, ordered by pair rank and capped at 5, so
 * downstream clustering sees the actual human/LLM explanation. `zero_result` is
 * the explicit boolean form of the no-pairs case.
 */
export async function findLowScoreQueries(
  db: QueryDb,
  round: LowScoreRound,
  options: LowScoreOptions,
): Promise<LowScoreResult> {
  const grades = await resolveRoundGrades(db, round.id);
  const finalizedByPair = new Map(grades.map((g) => [g.pairId, g.grade]));
  const gradesByQuery = new Map<string, number[]>();
  for (const grade of grades) {
    const list = gradesByQuery.get(grade.queryId);
    if (list) list.push(grade.grade);
    else gradesByQuery.set(grade.queryId, [grade.grade]);
  }

  const pairQueryRows = await db
    .selectDistinct({ queryId: pairs.queryId })
    .from(pairs)
    .where(eq(pairs.roundId, round.id));
  const universe = new Set(pairQueryRows.map((row) => row.queryId));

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

  if (universe.size === 0) {
    return { total: 0, queries: [] };
  }

  const metaRows = await chunked([...universe], (chunk) =>
    db
      .select({
        id: queries.id,
        text: queries.text,
        frequency: queries.frequency,
      })
      .from(queries)
      .where(inArray(queries.id, chunk)),
  );
  const metaById = new Map(metaRows.map((row) => [row.id, row]));

  interface Candidate {
    id: string;
    text: string;
    frequency: number | null;
    avgScore: number;
  }
  const candidates: Candidate[] = [];
  for (const queryId of universe) {
    const meta = metaById.get(queryId);
    if (!meta) continue;
    const values = gradesByQuery.get(queryId) ?? [];
    const avgScore =
      values.length === 0
        ? 0
        : values.reduce((sum, value) => sum + value, 0) / values.length;
    if (avgScore > options.maxScore) continue;
    candidates.push({
      id: queryId,
      text: meta.text,
      frequency: meta.frequency,
      avgScore,
    });
  }

  candidates.sort(
    (a, b) =>
      a.avgScore - b.avgScore ||
      (a.text < b.text ? -1 : a.text > b.text ? 1 : 0) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

  const total = candidates.length;
  const selected = options.limit > 0 ? candidates.slice(0, options.limit) : [];
  const selectedIds = selected.map((candidate) => candidate.id);
  const topK = options.topK ?? 5;

  const pairRows =
    selectedIds.length === 0
      ? []
      : await chunked(selectedIds, (chunk) =>
          db
            .select({
              queryId: pairs.queryId,
              rank: pairs.rank,
              productId: pairs.productId,
              title: productSnapshots.title,
              pairId: pairs.id,
            })
            .from(pairs)
            .innerJoin(
              productSnapshots,
              eq(pairs.snapshotId, productSnapshots.id),
            )
            .where(
              and(
                eq(pairs.roundId, round.id),
                inArray(pairs.queryId, chunk),
              ),
            )
            .orderBy(asc(pairs.rank), asc(pairs.id)),
        );

  const itemsByQuery = new Map<string, LowScoreTopItem[]>();
  // Finalized pair ids per query in rank order; reasons come only from these
  // Top-K pairs (the same pairs that contribute a final grade).
  const finalizedPairIdsByQuery = new Map<string, string[]>();
  for (const row of pairRows) {
    if (row.rank > topK) continue;
    const item: LowScoreTopItem = {
      rank: row.rank,
      product_id: row.productId,
      title: row.title,
      grade: finalizedByPair.get(row.pairId) ?? null,
    };
    const list = itemsByQuery.get(row.queryId);
    if (list) list.push(item);
    else itemsByQuery.set(row.queryId, [item]);

    if (finalizedByPair.has(row.pairId)) {
      const pairIds = finalizedPairIdsByQuery.get(row.queryId);
      if (pairIds) pairIds.push(row.pairId);
      else finalizedPairIdsByQuery.set(row.queryId, [row.pairId]);
    }
  }

  const reasonPairIds = [...finalizedPairIdsByQuery.values()].flat();
  const reasonRows =
    reasonPairIds.length === 0
      ? []
      : await chunked(reasonPairIds, (chunk) =>
          db
            .select({
              pairId: judgments.pairId,
              reason: judgments.reason,
              createdAt: judgments.createdAt,
              id: judgments.id,
            })
            .from(judgments)
            .where(
              and(
                inArray(judgments.pairId, chunk),
                isNotNull(judgments.reason),
              ),
            )
            .orderBy(asc(judgments.createdAt), asc(judgments.id)),
        );

  const reasonsByPair = new Map<string, string[]>();
  for (const row of reasonRows) {
    const reason = row.reason?.trim();
    if (!reason) continue;
    const list = reasonsByPair.get(row.pairId);
    if (list) list.push(reason);
    else reasonsByPair.set(row.pairId, [reason]);
  }

  const result: LowScoreQuery[] = selected.map((candidate) => {
    const topItems = itemsByQuery.get(candidate.id) ?? [];
    const reasons: string[] = [];
    const seenReasons = new Set<string>();
    for (const pairId of finalizedPairIdsByQuery.get(candidate.id) ?? []) {
      for (const reason of reasonsByPair.get(pairId) ?? []) {
        if (seenReasons.has(reason)) continue;
        seenReasons.add(reason);
        reasons.push(reason);
        if (reasons.length >= MAX_REASONS) break;
      }
      if (reasons.length >= MAX_REASONS) break;
    }

    const zeroResult = topItems.length === 0;
    const tags: string[] = [];
    if (zeroResult) {
      tags.push("zero_result");
    } else {
      const hasRelevant = topItems.some(
        (item) =>
          item.grade !== null && item.grade >= options.relevanceThreshold,
      );
      if (!hasRelevant) tags.push("no_relevant_top_k");
      tags.push("low_relevance");
    }
    return {
      query_id: candidate.id,
      query: candidate.text,
      avg_score: candidate.avgScore,
      top_k_items: topItems,
      reasons,
      zero_result: zeroResult,
      error_tags: tags,
      daily_pv: candidate.frequency,
    };
  });

  return { total, queries: result };
}
