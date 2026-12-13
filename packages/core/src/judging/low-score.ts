import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import type { QueryDb } from "../db/database";
import {
  fetchJobs,
  goldLabels,
  judgments,
  pairs,
  productSnapshots,
  queries,
  querySetMembers,
} from "../db/schema";
import { queryHash } from "./fingerprint";
import { resolveRoundGrades } from "./metrics";
import { parseSymptomTagList } from "./symptom-tags";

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
  symptom_tags: string[];
}

export interface LowScoreQuery {
  query_id: string;
  query: string;
  query_hash: string;
  avg_score: number;
  top_k_items: LowScoreTopItem[];
  /** Deduplicated non-empty judgment reasons from finalized Top-K pairs,
   *  ordered by pair rank (max 5). */
  reasons: string[];
  /** True when the round has no pairs at all for this query. */
  zero_result: boolean;
  error_tags: string[];
  /** Union of the finalized Top-K judgments' / active label's symptom tags. */
  symptom_tags: string[];
  daily_pv: number | null;
}

/** Stable cursor over the `(avg_score, text, id)` sort tuple. */
export interface LowScoreCursor {
  avgScore: number;
  text: string;
  id: string;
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
  /** Optional symptom-tag filter (matches the query's aggregated tags). */
  symptomTag?: string;
  /** Decoded next-page cursor from {@link decodeLowScoreCursor}. */
  cursor?: LowScoreCursor | null;
}

export interface LowScoreResult {
  total: number;
  queries: LowScoreQuery[];
  nextCursor: string | null;
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export function encodeLowScoreCursor(cursor: LowScoreCursor): string {
  return toBase64Url(
    JSON.stringify({
      avgScore: cursor.avgScore,
      text: cursor.text,
      id: cursor.id,
    }),
  );
}

/** Decodes a base64url cursor; null when malformed or out of shape. */
export function decodeLowScoreCursor(raw: string): LowScoreCursor | null {
  const decoded = fromBase64Url(raw);
  if (decoded === null) return null;
  try {
    const parsed: unknown = JSON.parse(decoded);
    if (parsed === null || typeof parsed !== "object") return null;
    const value = parsed as Record<string, unknown>;
    if (
      typeof value.avgScore !== "number" ||
      !Number.isFinite(value.avgScore) ||
      typeof value.text !== "string" ||
      typeof value.id !== "string"
    ) {
      return null;
    }
    return { avgScore: value.avgScore, text: value.text, id: value.id };
  } catch {
    return null;
  }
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
    return { total: 0, queries: [], nextCursor: null };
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
  let candidates: Candidate[] = [];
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

  const cursor = options.cursor ?? null;
  const topK = options.topK ?? 5;

  interface TopKInfo {
    itemsByQuery: Map<string, LowScoreTopItem[]>;
    finalizedPairIdsByQuery: Map<string, string[]>;
    reasonsByPair: Map<string, string[]>;
    tagsByPair: Map<string, string[]>;
    labelTagsByPair: Map<string, string[]>;
    pairByKey: Map<string, string>;
  }

  function dedupe(values: string[]): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const value of values) {
      if (seen.has(value)) continue;
      seen.add(value);
      out.push(value);
    }
    return out;
  }

  async function loadTopKInfo(queryIds: string[]): Promise<TopKInfo> {
    const empty: TopKInfo = {
      itemsByQuery: new Map(),
      finalizedPairIdsByQuery: new Map(),
      reasonsByPair: new Map(),
      tagsByPair: new Map(),
      labelTagsByPair: new Map(),
      pairByKey: new Map(),
    };
    if (queryIds.length === 0) return empty;

    const pairRows = await chunked(queryIds, (chunk) =>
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
          and(eq(pairs.roundId, round.id), inArray(pairs.queryId, chunk)),
        )
        .orderBy(asc(pairs.rank), asc(pairs.id)),
    );

    const itemsByQuery = empty.itemsByQuery;
    const finalizedPairIdsByQuery = empty.finalizedPairIdsByQuery;
    const productIdsByQuery = new Map<string, string[]>();
    for (const row of pairRows) {
      if (row.rank > topK) continue;
      const item: LowScoreTopItem = {
        rank: row.rank,
        product_id: row.productId,
        title: row.title,
        grade: finalizedByPair.get(row.pairId) ?? null,
        symptom_tags: [],
      };
      const list = itemsByQuery.get(row.queryId);
      if (list) list.push(item);
      else itemsByQuery.set(row.queryId, [item]);
      empty.pairByKey.set(`${row.queryId}|${row.productId}`, row.pairId);
      const products = productIdsByQuery.get(row.queryId);
      if (products) products.push(row.productId);
      else productIdsByQuery.set(row.queryId, [row.productId]);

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

    // Re-query tags without the reason filter: a tag-only judgment must still
    // contribute to the item's symptom tags.
    const tagRows =
      reasonPairIds.length === 0
        ? []
        : await chunked(reasonPairIds, (chunk) =>
            db
              .select({
                pairId: judgments.pairId,
                symptomTagsJson: judgments.symptomTagsJson,
                createdAt: judgments.createdAt,
                id: judgments.id,
              })
              .from(judgments)
              .where(
                and(
                  inArray(judgments.pairId, chunk),
                  isNotNull(judgments.symptomTagsJson),
                ),
              )
              .orderBy(asc(judgments.createdAt), asc(judgments.id)),
          );

    const reasonsByPair = empty.reasonsByPair;
    for (const row of reasonRows) {
      const reason = row.reason?.trim();
      if (!reason) continue;
      const list = reasonsByPair.get(row.pairId);
      if (list) list.push(reason);
      else reasonsByPair.set(row.pairId, [reason]);
    }

    const tagsByPair = empty.tagsByPair;
    for (const row of tagRows) {
      const tags = parseSymptomTagList(row.symptomTagsJson);
      if (tags.length === 0) continue;
      const list = tagsByPair.get(row.pairId);
      if (list) list.push(...tags);
      else tagsByPair.set(row.pairId, [...tags]);
    }

    const queryIdsWithProducts = [...productIdsByQuery.keys()];
    if (queryIdsWithProducts.length > 0) {
      const labelRows = await chunked(queryIdsWithProducts, (chunk) =>
        db
          .select({
            queryId: goldLabels.queryId,
            productId: goldLabels.productId,
            symptomTagsJson: goldLabels.symptomTagsJson,
          })
          .from(goldLabels)
          .where(
            and(
              eq(goldLabels.projectId, round.projectId),
              eq(goldLabels.active, 1),
              inArray(goldLabels.queryId, chunk),
            ),
          ),
      );
      for (const row of labelRows) {
        const tags = parseSymptomTagList(row.symptomTagsJson);
        if (tags.length === 0) continue;
        const key = `${row.queryId}|${row.productId}`;
        empty.labelTagsByPair.set(key, tags);
      }
    }

    return empty;
  }

  // The pair's final judgment tags are keyed by pair id; map them onto items
  // after the pair rows are loaded.
  const attachItemTags = (info: TopKInfo): void => {
    for (const [queryId, items] of info.itemsByQuery) {
      for (const item of items) {
        const pairKey = `${queryId}|${item.product_id}`;
        const pairId = info.pairByKey.get(pairKey);
        const pairTags = pairId ? (info.tagsByPair.get(pairId) ?? []) : [];
        item.symptom_tags = dedupe([
          ...pairTags,
          ...(info.labelTagsByPair.get(pairKey) ?? []),
        ]);
      }
    }
  };

  let tagScopeIds: string[] = [];
  if (options.symptomTag !== undefined) {
    tagScopeIds = candidates.map((candidate) => candidate.id);
  }
  let info =
    tagScopeIds.length > 0
      ? await loadTopKInfo(tagScopeIds)
      : null;
  if (info !== null) {
    attachItemTags(info);
    candidates = candidates.filter((candidate) =>
      (info!.itemsByQuery.get(candidate.id) ?? []).some((item) =>
        item.symptom_tags.includes(options.symptomTag!),
      ),
    );
  }

  const total = candidates.length;
  const afterCursor =
    cursor === null
      ? candidates
      : candidates.filter((candidate) => {
          if (candidate.avgScore !== cursor.avgScore) {
            return candidate.avgScore > cursor.avgScore;
          }
          if (candidate.text !== cursor.text) {
            return candidate.text > cursor.text;
          }
          return candidate.id > cursor.id;
        });
  const selected =
    options.limit > 0 ? afterCursor.slice(0, options.limit) : [];
  const nextCursor =
    selected.length > 0 && afterCursor.length > selected.length
      ? encodeLowScoreCursor({
          avgScore: selected[selected.length - 1].avgScore,
          text: selected[selected.length - 1].text,
          id: selected[selected.length - 1].id,
        })
      : null;

  if (info === null) {
    info = await loadTopKInfo(selected.map((candidate) => candidate.id));
    attachItemTags(info);
  }

  const result: LowScoreQuery[] = selected.map((candidate) => {
    const topItems = info!.itemsByQuery.get(candidate.id) ?? [];
    const reasons: string[] = [];
    const seenReasons = new Set<string>();
    for (const pairId of info!.finalizedPairIdsByQuery.get(candidate.id) ?? []) {
      for (const reason of info!.reasonsByPair.get(pairId) ?? []) {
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
    const symptomTags: string[] = [];
    const seenTags = new Set<string>();
    for (const item of topItems) {
      for (const tag of item.symptom_tags) {
        if (seenTags.has(tag)) continue;
        seenTags.add(tag);
        symptomTags.push(tag);
      }
    }
    return {
      query_id: candidate.id,
      query: candidate.text,
      query_hash: queryHash(candidate.text),
      avg_score: candidate.avgScore,
      top_k_items: topItems,
      reasons,
      zero_result: zeroResult,
      error_tags: tags,
      symptom_tags: symptomTags,
      daily_pv: candidate.frequency,
    };
  });

  return { total, queries: result, nextCursor };
}
