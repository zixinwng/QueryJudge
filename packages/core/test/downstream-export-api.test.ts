import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createSession } from "../src/auth/session";
import {
  evalRounds,
  fetchJobs,
  judgments,
  memberships,
  pairs,
  productSnapshots,
  projects,
  queries,
  querySetMembers,
  querySets,
  tenants,
  users,
  type MembershipRole,
} from "../src/db/schema";
import { SELF, applyD1Migrations, createDb, env } from "./helpers";
import type { Database, Env } from "./helpers";
import { queryHash } from "../src/judging/fingerprint";

const BASE = "http://example.com";

interface LowScoreBody {
  round_id: string;
  max_score: number;
  limit: number;
  total: number;
  next_cursor: string | null;
  queries: Array<{
    query_id: string;
    query: string;
    query_hash: string;
    avg_score: number;
    top_k_items: Array<{
      rank: number;
      product_id: string;
      title: string;
      grade: number | null;
      symptom_tags: string[];
    }>;
    reasons: string[];
    zero_result: boolean;
    error_tags: string[];
    symptom_tags: string[];
    daily_pv: number | null;
  }>;
}

let db: Database;
let tenantId = "";
let otherTenantId = "";
let projectId = "";
let roundId = "";
let pmCookie = "";
let raterCookie = "";
let outsiderCookie = "";

let lowQ1Id = "";
let highQ2Id = "";
let midQ3Id = "";
let zeroQ4Id = "";

let baseRoundId = "";
let targetRoundId = "";
let foreignRoundId = "";
let dImprovedId = "";
let dRegressedId = "";
let dSameId = "";

async function makeUser(
  email: string,
  role: MembershipRole,
  forTenant: string,
): Promise<{ userId: string; cookie: string }> {
  const userId = crypto.randomUUID();
  await db.insert(users).values({
    id: userId,
    tenantId: forTenant,
    email,
    name: email,
    passwordHash: "unused",
  });
  await db.insert(memberships).values({
    id: crypto.randomUUID(),
    userId,
    tenantId: forTenant,
    role,
  });
  const token = await createSession(env.SESSIONS, { userId, tenantId: forTenant });
  return { userId, cookie: `re_session=${token}` };
}

async function makeQuery(
  project: string,
  text: string,
  frequency: number | null = null,
): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(queries).values({
    id,
    projectId: project,
    text,
    hash: `hash-${id}`,
    frequency,
  });
  return id;
}

async function makePair(
  round: string,
  queryId: string,
  productId: string,
  rank: number,
  grades: number[],
  status: "pending" | "rating" | "finalized" = "finalized",
  reasons: Array<string | null> = [],
  symptomTags: Array<string[] | null> = [],
): Promise<void> {
  const snapshotId = crypto.randomUUID();
  await db.insert(productSnapshots).values({
    id: snapshotId,
    projectId,
    productId,
    title: `Product ${productId}`,
    fingerprint: `fp-${productId}`,
    roundId: round,
  });
  const pairId = crypto.randomUUID();
  await db.insert(pairs).values({
    id: pairId,
    roundId: round,
    queryId,
    productId,
    snapshotId,
    rank,
    status,
  });
  for (const [index, grade] of grades.entries()) {
    await db.insert(judgments).values({
      id: crypto.randomUUID(),
      pairId,
      source: "human",
      grade,
      reason: reasons[index] ?? null,
      symptomTagsJson: symptomTags[index]
        ? JSON.stringify(symptomTags[index])
        : null,
      // Deterministic per-pair ordering for the reason cap/order test.
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)),
    });
  }
}

function fetchLowScore(
  round: string,
  cookie?: string,
  query = "",
): Promise<Response> {
  return SELF.fetch(`${BASE}/api/rounds/${round}/low-score-queries${query}`, {
    headers: cookie ? { cookie } : {},
  });
}

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  db = createDb(env as unknown as Env);
  tenantId = crypto.randomUUID();
  await db.insert(tenants).values({ id: tenantId, name: "Downstream Tenant" });
  otherTenantId = crypto.randomUUID();
  await db.insert(tenants).values({ id: otherTenantId, name: "Other Tenant" });

  pmCookie = (await makeUser("pm@downstream.test", "project_manager", tenantId)).cookie;
  raterCookie = (await makeUser("rater@downstream.test", "rater", tenantId)).cookie;
  outsiderCookie = (
    await makeUser("pm@other.test", "project_manager", otherTenantId)
  ).cookie;

  projectId = crypto.randomUUID();
  await db.insert(projects).values({
    id: projectId,
    tenantId,
    name: "downstream",
  });

  lowQ1Id = await makeQuery(projectId, "iphone 15 pro max", 1200);
  highQ2Id = await makeQuery(projectId, "running shoes", 50);
  midQ3Id = await makeQuery(projectId, "winter jacket", 80);
  zeroQ4Id = await makeQuery(projectId, "no results query", 10);

  roundId = crypto.randomUUID();
  await db.insert(evalRounds).values({
    id: roundId,
    projectId,
    name: "low-score round",
    status: "done",
  });

  // q1: ranks 1..6 with grades 0,1,2,1,1,1 -> avg 1.0; Top-K (5) reasons
  // exercise dedupe, rank order, the cap, and exclusion beyond Top-K.
  await makePair(roundId, lowQ1Id, "q1-p1", 1, [0, 0], "finalized", [
    "标题不相关",
    "标题不相关",
  ], [
    ["category_mismatch"],
    ["category_mismatch", "price_mismatch"],
  ]);
  await makePair(roundId, lowQ1Id, "q1-p2", 2, [1, 1], "finalized", [
    "价格过高",
    "价格过高",
  ], [
    ["price_mismatch"],
    null,
  ]);
  await makePair(roundId, lowQ1Id, "q1-p3", 3, [2, 2], "finalized", [
    "排序靠后",
    "规格缺失",
  ]);
  await makePair(roundId, lowQ1Id, "q1-p4", 4, [1, 1], "finalized", [
    "类目错误",
  ]);
  await makePair(roundId, lowQ1Id, "q1-p5", 5, [1, 1], "finalized", [
    "品牌不符",
  ]);
  await makePair(roundId, lowQ1Id, "q1-p6", 6, [1, 1], "finalized", [
    "不应出现的关键词堆砌",
  ]);
  // q2: healthy -> avg 3.0
  await makePair(roundId, highQ2Id, "q2-p1", 1, [3, 3]);
  // q3: avg 1.4, included at the default 1.5 threshold
  await makePair(roundId, midQ3Id, "q3-p1", 1, [1, 1]);
  await makePair(roundId, midQ3Id, "q3-p2", 2, [2, 2]);
  // q4: in the round's query set, but no pairs at all (zero result)
  const setId = crypto.randomUUID();
  await db.insert(querySets).values({
    id: setId,
    projectId,
    name: "low-score set",
    method: "random",
    spec: "{}",
    createdBy: "test",
  });
  for (const queryId of [lowQ1Id, highQ2Id, midQ3Id, zeroQ4Id]) {
    await db.insert(querySetMembers).values({
      querySetId: setId,
      queryId,
      inclusionProb: 1,
    });
  }
  await db
    .update(evalRounds)
    .set({ querySetId: setId })
    .where(eq(evalRounds.id, roundId));

  // --- Two comparable rounds for the structured diff ---------------------
  dImprovedId = await makeQuery(projectId, "improved query", 1);
  dRegressedId = await makeQuery(projectId, "regressed query", 1);
  dSameId = await makeQuery(projectId, "same query", 1);
  const dBaseOnlyId = await makeQuery(projectId, "base only", 1);
  const dTargetOnlyId = await makeQuery(projectId, "target only", 1);
  const dZeroTargetId = await makeQuery(projectId, "zero result target", 1);

  baseRoundId = crypto.randomUUID();
  targetRoundId = crypto.randomUUID();
  await db.insert(evalRounds).values([
    { id: baseRoundId, projectId, name: "base", status: "done" },
    { id: targetRoundId, projectId, name: "target", status: "done" },
  ]);

  // NDCG@10 (exp): [0,3] = 1/log2(3) / 7 ≈ 0.09013; [3,0] = 1; [2,2] = 1;
  // [0,0] = 0. Overall base = (0.09013 + 1 + 1 + 1) / 4;
  // overall target = (1 + 0.09013 + 1 + 0) / 4 → ndcg_delta = -0.25.
  await makePair(baseRoundId, dImprovedId, "d-imp-base-1", 1, [0, 0]);
  await makePair(baseRoundId, dImprovedId, "d-imp-base-2", 2, [3, 3]);
  await makePair(baseRoundId, dRegressedId, "d-reg-base-1", 1, [3, 3]);
  await makePair(baseRoundId, dRegressedId, "d-reg-base-2", 2, [0, 0]);
  await makePair(baseRoundId, dSameId, "d-same-base-1", 1, [2, 2]);
  await makePair(baseRoundId, dSameId, "d-same-base-2", 2, [2, 2]);
  await makePair(baseRoundId, dBaseOnlyId, "d-only-base-1", 1, [3, 3]);
  await makePair(baseRoundId, dBaseOnlyId, "d-only-base-2", 2, [0, 0]);

  await makePair(targetRoundId, dImprovedId, "d-imp-target-1", 1, [3, 3]);
  await makePair(targetRoundId, dImprovedId, "d-imp-target-2", 2, [0, 0]);
  await makePair(targetRoundId, dRegressedId, "d-reg-target-1", 1, [0, 0]);
  await makePair(targetRoundId, dRegressedId, "d-reg-target-2", 2, [3, 3]);
  await makePair(targetRoundId, dSameId, "d-same-target-1", 1, [2, 2]);
  await makePair(targetRoundId, dSameId, "d-same-target-2", 2, [2, 2]);
  await makePair(targetRoundId, dTargetOnlyId, "d-only-target-1", 1, [0, 0]);
  await makePair(targetRoundId, dTargetOnlyId, "d-only-target-2", 2, [0, 0]);
  // The zero-result query belongs to the target round via its fetch job; it
  // has no pairs, so only the fetch-job universe can see it.
  await db.insert(fetchJobs).values({
    id: crypto.randomUUID(),
    roundId: targetRoundId,
    queryId: dZeroTargetId,
    status: "success",
  });

  // A round of another project must be invisible to this project's diff.
  const otherProjectId = crypto.randomUUID();
  await db.insert(projects).values({
    id: otherProjectId,
    tenantId,
    name: "downstream other project",
  });
  const foreignQueryId = await makeQuery(otherProjectId, "foreign query", 1);
  foreignRoundId = crypto.randomUUID();
  await db.insert(evalRounds).values({
    id: foreignRoundId,
    projectId: otherProjectId,
    name: "foreign",
    status: "done",
  });
  const snapshotId = crypto.randomUUID();
  await db.insert(productSnapshots).values({
    id: snapshotId,
    projectId: otherProjectId,
    productId: "foreign-product",
    title: "Foreign",
    fingerprint: "fp-foreign",
    roundId: foreignRoundId,
  });
  await db.insert(pairs).values({
    id: crypto.randomUUID(),
    roundId: foreignRoundId,
    queryId: foreignQueryId,
    productId: "foreign-product",
    snapshotId,
    rank: 1,
    status: "finalized",
  });
});

describe("GET /rounds/:id/low-score-queries", () => {
  it("returns queries at or below max_score ordered lowest first", async () => {
    const res = await fetchLowScore(roundId, pmCookie, "?max_score=1.5&limit=20");
    expect(res.status).toBe(200);
    const body = (await res.json()) as LowScoreBody;

    expect(body.round_id).toBe(roundId);
    expect(body.max_score).toBe(1.5);
    expect(body.limit).toBe(20);
    expect(body.total).toBe(3);
    expect(body.queries.map((q) => q.query_id)).toEqual([
      zeroQ4Id,
      lowQ1Id,
      midQ3Id,
    ]);
    expect(body.queries.map((q) => q.avg_score)).toEqual([0, 1, 1.5]);
  });

  it("caps queries at limit and reports the untruncated total", async () => {
    const res = await fetchLowScore(roundId, pmCookie, "?limit=1");
    expect(res.status).toBe(200);
    const body = (await res.json()) as LowScoreBody;
    expect(body.total).toBe(3);
    expect(body.queries).toHaveLength(1);
    expect(body.queries[0].query_id).toBe(zeroQ4Id);
  });

  it("includes top items with final grades and query metadata", async () => {
    const res = await fetchLowScore(roundId, pmCookie, "?max_score=1");
    expect(res.status).toBe(200);
    const body = (await res.json()) as LowScoreBody;
    const q1 = body.queries.find((q) => q.query_id === lowQ1Id);
    expect(q1).toBeDefined();
    expect(q1?.query).toBe("iphone 15 pro max");
    expect(q1?.daily_pv).toBe(1200);
    expect(q1?.top_k_items).toEqual([
      {
        rank: 1,
        product_id: "q1-p1",
        title: "Product q1-p1",
        grade: 0,
        symptom_tags: ["category_mismatch", "price_mismatch"],
      },
      {
        rank: 2,
        product_id: "q1-p2",
        title: "Product q1-p2",
        grade: 1,
        symptom_tags: ["price_mismatch"],
      },
      {
        rank: 3,
        product_id: "q1-p3",
        title: "Product q1-p3",
        grade: 2,
        symptom_tags: [],
      },
      {
        rank: 4,
        product_id: "q1-p4",
        title: "Product q1-p4",
        grade: 1,
        symptom_tags: [],
      },
      {
        rank: 5,
        product_id: "q1-p5",
        title: "Product q1-p5",
        grade: 1,
        symptom_tags: [],
      },
    ]);
  });

  it("includes deduplicated reasons from finalized Top-K pairs and a zero_result flag", async () => {
    const res = await fetchLowScore(roundId, pmCookie, "?max_score=1");
    expect(res.status).toBe(200);
    const body = (await res.json()) as LowScoreBody;

    const q1 = body.queries.find((q) => q.query_id === lowQ1Id);
    expect(q1?.zero_result).toBe(false);
    expect(q1?.reasons).toEqual([
      "标题不相关",
      "价格过高",
      "排序靠后",
      "规格缺失",
      "类目错误",
    ]);
    expect(q1?.reasons).not.toContain("品牌不符");
    expect(q1?.reasons).not.toContain("不应出现的关键词堆砌");

    const zero = body.queries.find((q) => q.query_id === zeroQ4Id);
    expect(zero?.zero_result).toBe(true);
    expect(zero?.reasons).toEqual([]);
  });

  it("tags zero-result queries and low-relevance queries", async () => {
    const res = await fetchLowScore(roundId, pmCookie);
    const body = (await res.json()) as LowScoreBody;
    const zero = body.queries.find((q) => q.query_id === zeroQ4Id);
    expect(zero?.avg_score).toBe(0);
    expect(zero?.top_k_items).toEqual([]);
    expect(zero?.error_tags).toContain("zero_result");
    const q1 = body.queries.find((q) => q.query_id === lowQ1Id);
    expect(q1?.error_tags).toContain("low_relevance");
    expect(q1?.error_tags).not.toContain("zero_result");
  });

  it("rejects invalid max_score and limit", async () => {
    for (const query of [
      "?max_score=abc",
      "?max_score=-1",
      "?max_score=",
      "?limit=0",
      "?limit=1.5",
      "?limit=201",
      "?limit=abc",
    ]) {
      const res = await fetchLowScore(roundId, pmCookie, query);
      expect(res.status, query).toBe(400);
      const body = (await res.json()) as { error: string };
      expect(body.error).toBe("invalid_params");
    }
  });

  it("exposes query_hash using the contract formula", async () => {
    const res = await fetchLowScore(roundId, pmCookie, "?max_score=1");
    const body = (await res.json()) as LowScoreBody;
    const q1 = body.queries.find((q) => q.query_id === lowQ1Id);
    expect(q1?.query_hash).toBe(queryHash("iphone 15 pro max"));
    expect(q1?.query_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("aggregates symptom tags per query and per top item", async () => {
    const res = await fetchLowScore(roundId, pmCookie, "?max_score=1");
    const body = (await res.json()) as LowScoreBody;
    const q1 = body.queries.find((q) => q.query_id === lowQ1Id);
    expect(q1?.symptom_tags).toEqual([
      "category_mismatch",
      "price_mismatch",
    ]);
    expect(q1?.top_k_items[0].symptom_tags).toEqual([
      "category_mismatch",
      "price_mismatch",
    ]);

    const zero = body.queries.find((q) => q.query_id === zeroQ4Id);
    expect(zero?.symptom_tags).toEqual([]);
    expect(zero?.top_k_items).toEqual([]);
  });

  it("filters by symptom_tag and reports the filtered total", async () => {
    const res = await fetchLowScore(
      roundId,
      pmCookie,
      "?max_score=2&symptom_tag=price_mismatch",
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as LowScoreBody;
    expect(body.total).toBe(1);
    expect(body.queries.map((q) => q.query_id)).toEqual([lowQ1Id]);

    const none = await fetchLowScore(
      roundId,
      pmCookie,
      "?symptom_tag=off_topic",
    );
    expect(((await none.json()) as LowScoreBody).total).toBe(0);
  });

  it("paginates stably with next_cursor until the final page", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 10; page++) {
      const query = `?max_score=1.5&limit=1${
        cursor === null ? "" : `&cursor=${encodeURIComponent(cursor)}`
      }`;
      const res = await fetchLowScore(roundId, pmCookie, query);
      expect(res.status).toBe(200);
      const body = (await res.json()) as LowScoreBody;
      expect(body.queries).toHaveLength(1);
      seen.push(body.queries[0].query_id);
      cursor = body.next_cursor;
      if (cursor === null) break;
    }
    expect(seen).toEqual([zeroQ4Id, lowQ1Id, midQ3Id]);
    expect(cursor).toBeNull();
  });

  it("rejects a malformed cursor", async () => {
    const res = await fetchLowScore(roundId, pmCookie, "?cursor=not-a-cursor");
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe(
      "invalid_params",
    );
  });

  it("enforces tenant scope and management roles", async () => {
    expect((await fetchLowScore(roundId, outsiderCookie)).status).toBe(404);
    expect((await fetchLowScore(roundId, raterCookie)).status).toBe(403);
    expect((await fetchLowScore(roundId)).status).toBe(401);
  });
});

interface RoundDiffBody {
  project_id: string;
  k: number;
  base: {
    round_id: string;
    name: string;
    overall_ndcg_at_k: number | null;
    zero_result_rate: number;
    zero_result_queries: number;
    queries: number;
  };
  target: RoundDiffBody["base"];
  ndcg_delta: number | null;
  zero_result_rate_delta: number;
  improved_queries: Array<{
    query_id: string;
    query: string;
    base_score: number;
    target_score: number;
    delta: number;
  }>;
  regressed_queries: RoundDiffBody["improved_queries"];
}

function fetchDiff(
  project: string,
  base: string,
  target: string,
  cookie?: string,
): Promise<Response> {
  const query = new URLSearchParams({
    base_round_id: base,
    target_round_id: target,
  });
  return SELF.fetch(`${BASE}/api/projects/${project}/rounds/diff?${query}`, {
    headers: cookie ? { cookie } : {},
  });
}

describe("GET /projects/:id/rounds/diff", () => {
  it("reports metric deltas and improved/regressed shared queries", async () => {
    const res = await fetchDiff(projectId, baseRoundId, targetRoundId, pmCookie);
    expect(res.status).toBe(200);
    const body = (await res.json()) as RoundDiffBody;

    expect(body.project_id).toBe(projectId);
    expect(body.k).toBe(10);
    expect(body.base.round_id).toBe(baseRoundId);
    expect(body.target.round_id).toBe(targetRoundId);
    expect(body.base.queries).toBe(4);
    expect(body.target.queries).toBe(5);
    expect(body.base.zero_result_queries).toBe(0);
    expect(body.target.zero_result_queries).toBe(1);
    expect(body.base.zero_result_rate).toBe(0);
    expect(body.target.zero_result_rate).toBeCloseTo(0.2, 10);
    expect(body.zero_result_rate_delta).toBeCloseTo(0.2, 10);

    expect(body.base.overall_ndcg_at_k).toBeCloseTo(0.9077324384, 8);
    expect(body.target.overall_ndcg_at_k).toBeCloseTo(0.6577324384, 8);
    expect(body.ndcg_delta).toBeCloseTo(-0.25, 10);

    expect(body.improved_queries).toHaveLength(1);
    expect(body.improved_queries[0].query_id).toBe(dImprovedId);
    expect(body.improved_queries[0].query).toBe("improved query");
    expect(body.improved_queries[0].base_score).toBeCloseTo(0.6309297536, 8);
    expect(body.improved_queries[0].target_score).toBe(1);
    expect(body.improved_queries[0].delta).toBeCloseTo(0.3690702464, 8);

    expect(body.regressed_queries).toHaveLength(1);
    expect(body.regressed_queries[0].query_id).toBe(dRegressedId);
    expect(body.regressed_queries[0].delta).toBeCloseTo(-0.3690702464, 8);
  });

  it("rejects missing, identical, and cross-project round references", async () => {
    for (const query of [
      `target_round_id=${targetRoundId}`,
      `base_round_id=${baseRoundId}`,
      `base_round_id=${baseRoundId}&target_round_id=${baseRoundId}`,
    ]) {
      const res = await SELF.fetch(
        `${BASE}/api/projects/${projectId}/rounds/diff?${query}`,
        { headers: { cookie: pmCookie } },
      );
      expect(res.status, query).toBe(400);
      expect(((await res.json()) as { error: string }).error).toBe(
        "invalid_params",
      );
    }

    const foreign = await fetchDiff(
      projectId,
      baseRoundId,
      foreignRoundId,
      pmCookie,
    );
    expect(foreign.status).toBe(404);

    const unknown = await fetchDiff(
      crypto.randomUUID(),
      baseRoundId,
      targetRoundId,
      pmCookie,
    );
    expect(unknown.status).toBe(404);
  });

  it("enforces tenant scope and management roles", async () => {
    expect(
      (await fetchDiff(projectId, baseRoundId, targetRoundId, outsiderCookie))
        .status,
    ).toBe(404);
    expect(
      (await fetchDiff(projectId, baseRoundId, targetRoundId, raterCookie))
        .status,
    ).toBe(403);
    expect(
      (await fetchDiff(projectId, baseRoundId, targetRoundId)).status,
    ).toBe(401);
  });
});
