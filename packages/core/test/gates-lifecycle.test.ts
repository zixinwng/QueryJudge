import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import {
  evalRounds,
  gateRuns,
  goldLabels,
  judgments,
  llmCalibrationRuns,
  llmConfigs,
  llmJobs,
  pairs,
  productSnapshots,
  projects,
  queries,
  tenants,
} from "../src/db/schema";
import { productFingerprint, queryHash } from "../src/judging/fingerprint";
import { syncRoundStatus } from "../src/judging/round-status";
import type { LlmMessageBody } from "../src/llm/annotate-consumer";
import { createGateRun } from "../src/gates/lifecycle";
import { servicesFor, applyD1Migrations, createDb, env } from "./helpers";
import type { Database, Env } from "./helpers";
import type { JobQueue } from "../src/runtime/services";

let db: Database;
let tenantId = "";

const FIELDS = ["title", "category", "image_url", "price"];
const THRESHOLDS = {
  max_ndcg_drop: 0,
  max_single_query_drop: 0,
  max_zero_result_rate_increase: 0,
  min_improved_target_queries_ratio: 0,
};

function item(
  productId: string,
  title: string,
  rank = 1,
): {
  rank: number;
  product_id: string;
  title: string;
  category: string;
  image_url: null;
  price: string;
} {
  return {
    rank,
    product_id: productId,
    title,
    category: "手机",
    image_url: null,
    price: "7999",
  };
}

function request(overrides: Record<string, unknown> = {}) {
  return {
    idempotency_key: `key-${crypto.randomUUID()}`,
    source_ref: {
      system: "rulepilot",
      ruleset_id: "rs_main",
      ruleset_version: "rp-main-v13",
    },
    mode: "hybrid_async",
    thresholds: THRESHOLDS,
    queries: [
      {
        query: "iphone16pro",
        role: "target",
        baseline_items: [item("base-sku", "Apple iPhone 16 Pro")],
        candidate_items: [item("cand-sku", "Apple iPhone 16 Pro 256G")],
      },
    ],
    ...overrides,
  };
}

async function makeProject(): Promise<string> {
  const projectId = crypto.randomUUID();
  await db.insert(projects).values({ id: projectId, tenantId, name: "gate project" });
  return projectId;
}

async function makeCalibratedConfig(projectId: string): Promise<string> {
  const configId = crypto.randomUUID();
  await db.insert(llmConfigs).values({
    id: configId,
    projectId,
    name: "gate judge",
    provider: "openai_compatible",
    endpoint: "https://llm.example.com/v1",
    model: "gpt-test",
    promptTemplate: "查询：{{query}} 商品：{{title}}",
    promptVersion: 1,
  });
  await db.insert(llmCalibrationRuns).values({
    id: crypto.randomUUID(),
    projectId,
    llmConfigId: configId,
    status: "done",
    promptVersion: 1,
    model: "gpt-test",
    promptTemplate: "查询：{{query}} 商品：{{title}}",
    kappa: 0.8,
  });
  return configId;
}

async function makeDoneBaseline(
  projectId: string,
  queryText: string,
  productId = "baseline-product",
): Promise<{ roundId: string; queryId: string }> {
  const queryId = crypto.randomUUID();
  const existingQuery = (
    await db
      .select({ id: queries.id })
      .from(queries)
      .where(
        and(
          eq(queries.projectId, projectId),
          eq(queries.hash, queryHash(queryText)),
        ),
      )
      .limit(1)
  )[0];
  if (existingQuery) {
    // Reuse the row the cached-label helper created for the same contract hash.
  } else {
    await db.insert(queries).values({
      id: queryId,
      projectId,
      text: queryText,
      hash: queryHash(queryText),
    });
  }
  const resolvedQueryId = existingQuery?.id ?? queryId;
  const roundId = crypto.randomUUID();
  await db.insert(evalRounds).values({
    id: roundId,
    projectId,
    name: "baseline",
    status: "done",
  });
  const snapshotId = crypto.randomUUID();
  await db.insert(productSnapshots).values({
    id: snapshotId,
    projectId,
    productId,
    title: "Apple iPhone 16 Pro",
    category: "手机",
    price: "7999",
    fingerprint: "baseline-fp",
    roundId,
  });
  const pairId = crypto.randomUUID();
  await db.insert(pairs).values({
    id: pairId,
    roundId,
    queryId: resolvedQueryId,
    productId,
    snapshotId,
    rank: 1,
    status: "finalized",
  });
  await db.insert(judgments).values({
    id: crypto.randomUUID(),
    pairId,
    source: "human",
    grade: 3,
  });
  return { roundId, queryId: resolvedQueryId };
}

async function seedCachedLabel(
  projectId: string,
  queryText: string,
  productId: string,
  spec: ReturnType<typeof item>,
): Promise<void> {
  let queryId = (
    await db
      .select({ id: queries.id })
      .from(queries)
      .where(
        and(
          eq(queries.projectId, projectId),
          eq(queries.hash, queryHash(queryText)),
        ),
      )
      .limit(1)
  )[0]?.id;
  if (!queryId) {
    queryId = crypto.randomUUID();
    await db.insert(queries).values({
      id: queryId,
      projectId,
      text: queryText,
      hash: queryHash(queryText),
    });
  }
  await db.insert(goldLabels).values({
    id: crypto.randomUUID(),
    projectId,
    queryId,
    productId,
    grade: 2,
    fingerprint: await productFingerprint(FIELDS, {
      title: spec.title,
      category: spec.category,
      image_url: spec.image_url,
      price: spec.price,
    }),
    version: 1,
    source: "human",
    active: 1,
    updatedAt: new Date(),
  });
}

function collectingQueue(): {
  queue: JobQueue<LlmMessageBody>;
  bodies: LlmMessageBody[];
} {
  const bodies: LlmMessageBody[] = [];
  return {
    bodies,
    queue: {
      async send(body: LlmMessageBody) {
        bodies.push(body);
      },
      async sendBatch(messages: { body: LlmMessageBody }[]) {
        bodies.push(...messages.map((message) => message.body));
      },
    },
  };
}

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  db = createDb(env as unknown as Env);
  tenantId = crypto.randomUUID();
  await db.insert(tenants).values({ id: tenantId, name: "Gate Tenant" });
});

describe("createGateRun fast_llm lifecycle", () => {
  it("creates a gate plus two rounds and completes from cached labels without LLM jobs", async () => {
    const projectId = await makeProject();
    await makeCalibratedConfig(projectId);
    const spec = item("cached-sku", "Apple iPhone 16 Pro");
    await seedCachedLabel(projectId, "iphone16pro", "cached-sku", spec);

    const roundsBefore = await db
      .select({ id: evalRounds.id })
      .from(evalRounds)
      .where(eq(evalRounds.projectId, projectId));
    const result = await createGateRun(
      db,
      servicesFor(env),
      { tenantId, projectId },
      request({
        mode: "fast_llm",
        queries: [
          {
            query: "iphone16pro",
            role: "target",
            baseline_items: [item("cached-sku", "Apple iPhone 16 Pro")],
            candidate_items: [item("cached-sku", "Apple iPhone 16 Pro")],
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.status).toBe("completed");
    expect(result.verdict).toBe("pass");

    const [gate] = await db
      .select()
      .from(gateRuns)
      .where(eq(gateRuns.id, result.gateRunId));
    expect(gate.baselineRoundId).not.toBeNull();
    expect(gate.candidateRoundId).not.toBeNull();
    expect(gate.errorCode).toBeNull();

    const roundsAfter = await db
      .select({ id: evalRounds.id })
      .from(evalRounds)
      .where(eq(evalRounds.projectId, projectId));
    expect(roundsAfter.length - roundsBefore.length).toBe(2);

    const jobs = await db
      .select({ id: llmJobs.id })
      .from(llmJobs)
      .where(eq(llmJobs.roundId, gate.candidateRoundId!));
    expect(jobs).toHaveLength(0);
  });

  it("reuses a supplied baseline round and scores only cache-miss pairs", async () => {
    const projectId = await makeProject();
    await makeCalibratedConfig(projectId);
    const cached = item("cached-sku", "Apple iPhone 16 Pro");
    const fresh = item("new-sku", "Brand New Phone", 2);
    await seedCachedLabel(projectId, "iphone16pro", "cached-sku", cached);
    const baseline = await makeDoneBaseline(projectId, "iphone16pro");

    const roundsBefore = await db
      .select({ id: evalRounds.id })
      .from(evalRounds)
      .where(eq(evalRounds.projectId, projectId));
    const { queue, bodies } = collectingQueue();
    const services = {
      ...servicesFor(env),
      queues: { ...servicesFor(env).queues, llmAnnotate: queue },
    };

    const result = await createGateRun(
      db,
      services,
      { tenantId, projectId },
      request({
        mode: "fast_llm",
        baseline_round_id: baseline.roundId,
        queries: [
          {
            query: "iphone16pro",
            role: "target",
            baseline_items: [item("ignored", "Ignored Inline Baseline")],
            candidate_items: [cached, fresh],
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.status).toBe("running");

    const [gate] = await db
      .select()
      .from(gateRuns)
      .where(eq(gateRuns.id, result.gateRunId));
    expect(gate.baselineRoundId).toBe(baseline.roundId);
    const roundsAfter = await db
      .select({ id: evalRounds.id })
      .from(evalRounds)
      .where(eq(evalRounds.projectId, projectId));
    expect(roundsAfter.length - roundsBefore.length).toBe(1);

    expect(bodies).toHaveLength(1);
    const jobs = await db
      .select()
      .from(llmJobs)
      .where(eq(llmJobs.roundId, gate.candidateRoundId!));
    expect(jobs).toHaveLength(1);
    expect(jobs[0].pairId).toBe(bodies[0].kind === "pair" ? bodies[0].pair_id : "");

    // The cached pair finalized immediately; only the new pair is pending.
    const candidatePairs = await db
      .select({ productId: pairs.productId, status: pairs.status })
      .from(pairs)
      .where(eq(pairs.roundId, gate.candidateRoundId!));
    expect(
      candidatePairs.find((pair) => pair.productId === "cached-sku")?.status,
    ).toBe("finalized");
    expect(
      candidatePairs.find((pair) => pair.productId === "new-sku")?.status,
    ).toBe("pending");
  });

  it("rejects fast_llm without a calibrated config and persists nothing", async () => {
    const projectId = await makeProject();
    const gatesBefore = await db
      .select({ id: gateRuns.id })
      .from(gateRuns)
      .where(eq(gateRuns.projectId, projectId));
    const roundsBefore = await db
      .select({ id: evalRounds.id })
      .from(evalRounds)
      .where(eq(evalRounds.projectId, projectId));

    const result = await createGateRun(
      db,
      servicesFor(env),
      { tenantId, projectId },
      request({ mode: "fast_llm" }),
    );
    expect(result).toEqual({
      ok: false,
      status: 422,
      error: "llm_calibration_required",
    });

    expect(
      await db.select().from(gateRuns).where(eq(gateRuns.projectId, projectId)),
    ).toHaveLength(gatesBefore.length);
    expect(
      await db.select().from(evalRounds).where(eq(evalRounds.projectId, projectId)),
    ).toHaveLength(roundsBefore.length);
  });
});

describe("hybrid_async lifecycle", () => {
  it("stays running until the human round finalizes, then completes with a verdict", async () => {
    const projectId = await makeProject();
    const baseline = await makeDoneBaseline(projectId, "iphone16pro");
    const result = await createGateRun(
      db,
      servicesFor(env),
      { tenantId, projectId },
      request({ baseline_round_id: baseline.roundId }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.status).toBe("running");
    expect(result.verdict).toBeNull();

    const [gate] = await db
      .select()
      .from(gateRuns)
      .where(eq(gateRuns.id, result.gateRunId));
    const candidateRoundId = gate.candidateRoundId!;
    const candidatePairs = await db
      .select()
      .from(pairs)
      .where(eq(pairs.roundId, candidateRoundId));
    expect(candidatePairs).toHaveLength(1);
    expect(candidatePairs[0].status).toBe("pending");
    expect(candidatePairs[0].humanVotesRequired).toBe(2);

    const jobs = await db
      .select({ id: llmJobs.id })
      .from(llmJobs)
      .where(eq(llmJobs.roundId, candidateRoundId));
    expect(jobs).toHaveLength(0);

    await db.insert(judgments).values({
      id: crypto.randomUUID(),
      pairId: candidatePairs[0].id,
      source: "human",
      grade: 3,
    });
    await db
      .update(pairs)
      .set({ status: "finalized" })
      .where(eq(pairs.id, candidatePairs[0].id));
    await syncRoundStatus(db, candidateRoundId, servicesFor(env));

    const [completed] = await db
      .select()
      .from(gateRuns)
      .where(eq(gateRuns.id, result.gateRunId));
    expect(completed.status).toBe("completed");
    expect(completed.verdict).toBe("pass");
    expect(completed.completedAt).toBeInstanceOf(Date);
    const metrics = JSON.parse(completed.metricsJson ?? "{}") as {
      k: number;
      baseline_ndcg: number;
      candidate_ndcg: number;
      ndcg_delta: number;
    };
    expect(metrics.k).toBe(10);
    expect(metrics.baseline_ndcg).toBeCloseTo(1, 10);
    expect(metrics.candidate_ndcg).toBeCloseTo(1, 10);
    expect(metrics.ndcg_delta).toBeCloseTo(0, 10);
  });

  it("completes an empty gate as inconclusive instead of waiting forever", async () => {
    const projectId = await makeProject();
    const result = await createGateRun(
      db,
      servicesFor(env),
      { tenantId, projectId },
      request({
        queries: [
          {
            query: "iphone16pro",
            role: "target",
            baseline_items: [],
            candidate_items: [],
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.status).toBe("completed");
    expect(result.verdict).toBe("inconclusive");
  });
});

describe("gate idempotency", () => {
  it("returns the original gate for the same key and rejects a conflicting payload", async () => {
    const projectId = await makeProject();
    const body = request({ queries: [
      {
        query: "iphone16pro",
        role: "target",
        baseline_items: [],
        candidate_items: [],
      },
    ] });
    const first = await createGateRun(
      db,
      servicesFor(env),
      { tenantId, projectId },
      body,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const replay = await createGateRun(
      db,
      servicesFor(env),
      { tenantId, projectId },
      body,
    );
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.gateRunId).toBe(first.gateRunId);
    expect(replay.created).toBe(false);

    const conflict = await createGateRun(
      db,
      servicesFor(env),
      { tenantId, projectId },
      { ...body, callback_url: "https://rulepilot.example.com/hook" },
    );
    expect(conflict).toEqual({
      ok: false,
      status: 409,
      error: "idempotency_conflict",
    });
  });
});
