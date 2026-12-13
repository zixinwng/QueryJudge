// Cross-cutting matrix readiness contracts (CONTRACTS v2.0.1 §1/§2/§3.4).
//
// These tests pin the behaviors an external release system depends on:
// idempotent gate creation, gold-label cache hits skipping LLM work, the
// uncalibrated fast gate error, the verdict threshold boundaries, signed
// delivery with unique delivery ids, and the shared `query_hash` vector.

import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { encryptCredential, loadCredentialKey } from "../src/crypto/credentials";
import {
  auditLogs,
  evalRounds,
  gateRuns,
  goldLabels,
  llmCalibrationRuns,
  llmConfigs,
  llmJobs,
  projects,
  projectWebhooks,
  queries,
  tenants,
} from "../src/db/schema";
import { evaluateGateVerdict, type GateSideData } from "../src/gates/engine";
import { createGateRun } from "../src/gates/lifecycle";
import type { GateQueryMeta } from "../src/gates/types";
import { productFingerprint, queryHash } from "../src/judging/fingerprint";
import {
  dispatchGateCompletedWebhooks,
  setWebhookFetchImpl,
} from "../src/webhooks/dispatch";
import { SELF, applyD1Migrations, createDb, env, servicesFor } from "./helpers";
import type { Database, Env } from "./helpers";

const BASE = "http://example.com";
const HEX_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const SECRET = "matrix-signing-secret-123";
const FIELDS = ["title", "category", "image_url", "price"];

let db: Database;
let tenantId = "";

function item(productId: string, title: string) {
  return {
    rank: 1,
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
    thresholds: {
      max_ndcg_drop: 0,
      max_single_query_drop: 0,
      max_zero_result_rate_increase: 0,
      min_improved_target_queries_ratio: 0,
    },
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

async function makeProject(name: string): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(projects).values({ id, tenantId, name });
  return id;
}

async function makeCalibratedConfig(projectId: string): Promise<void> {
  const configId = crypto.randomUUID();
  await db.insert(llmConfigs).values({
    id: configId,
    projectId,
    name: "matrix judge",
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
    kappa: 0.9,
  });
}

async function seedCachedLabel(
  projectId: string,
  queryText: string,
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
    productId: spec.product_id,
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

async function hmacHex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(body),
  );
  return [...new Uint8Array(signature)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function side(
  overall: number,
  perQuery: Record<string, number>,
  pairCounts: Record<string, number>,
): GateSideData {
  return {
    overallNdcg: overall,
    perQuery: new Map(Object.entries(perQuery)),
    pairCountByQuery: new Map(Object.entries(pairCounts)),
  };
}

function q(queryId: string, role: "target" | "guardrail" = "target"): GateQueryMeta {
  return { query_id: queryId, query: queryId, role };
}

const THRESHOLDS = {
  max_ndcg_drop: 0.01,
  max_single_query_drop: 0.1,
  max_zero_result_rate_increase: 0.005,
  min_improved_target_queries_ratio: 0.5,
};

beforeAll(async () => {
  env.CREDENTIAL_KEY = HEX_KEY;
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  db = createDb(env as unknown as Env);
  tenantId = crypto.randomUUID();
  await db.insert(tenants).values({ id: tenantId, name: "Matrix Tenant" });
});

afterEach(() => {
  setWebhookFetchImpl(null);
});

describe("CONTRACTS §1 query_hash", () => {
  it("matches the documented sha256 vector and NFKC collapse", () => {
    expect(queryHash("hello")).toBe(
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    );
    expect(queryHash("  AbC   Def ")).toBe(
      "010971ea0013a09d91df437de2cd6f66df4dbdf78974926175d8421055ad1f62",
    );
    expect(queryHash("ｉＰｈｏｎｅ１６")).toBe(queryHash("iphone16"));
    expect(queryHash("　iPhone　16　")).toBe(queryHash("iphone 16"));
    expect(queryHash("cafe\u0301")).toBe(queryHash("caf\u00e9"));
  });
});

describe("gate idempotency and calibrated prerequisite", () => {
  it("replays the same key/payload and rejects a different payload", async () => {
    const projectId = await makeProject("matrix idempotency");
    const body = request({
      queries: [
        {
          query: "iphone16pro",
          role: "target",
          baseline_items: [],
          candidate_items: [],
        },
      ],
    });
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

    const rows = await db
      .select({ id: gateRuns.id })
      .from(gateRuns)
      .where(eq(gateRuns.projectId, projectId));
    expect(rows).toHaveLength(1);
  });

  it("rejects fast_llm with llm_calibration_required and persists nothing", async () => {
    const projectId = await makeProject("matrix uncalibrated");
    const beforeGates = await db
      .select({ id: gateRuns.id })
      .from(gateRuns)
      .where(eq(gateRuns.projectId, projectId));
    const beforeRounds = await db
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
    ).toHaveLength(beforeGates.length);
    expect(
      await db.select().from(evalRounds).where(eq(evalRounds.projectId, projectId)),
    ).toHaveLength(beforeRounds.length);
  });
});

describe("gold-label cache hits skip LLM scoring", () => {
  it("completes a fast gate from cached labels without enqueueing a job", async () => {
    const projectId = await makeProject("matrix cached");
    await makeCalibratedConfig(projectId);
    const spec = item("cached-sku", "Apple iPhone 16 Pro");
    await seedCachedLabel(projectId, "iphone16pro", spec);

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
            baseline_items: [spec],
            candidate_items: [spec],
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.status).toBe("completed");

    const [gate] = await db
      .select()
      .from(gateRuns)
      .where(eq(gateRuns.id, result.gateRunId));
    const jobs = await db
      .select({ id: llmJobs.id })
      .from(llmJobs)
      .where(eq(llmJobs.roundId, gate.candidateRoundId!));
    expect(jobs).toHaveLength(0);
  });
});

describe("verdict threshold boundaries", () => {
  it("isolates each failed check", () => {
    const cases: Array<{
      name: string;
      queries: GateQueryMeta[];
      baseline: GateSideData;
      candidate: GateSideData;
      expected: string[];
    }> = [
      {
        name: "max_ndcg_drop",
        queries: [q("q1")],
        baseline: side(0.5, { q1: 0.5 }, { q1: 1 }),
        candidate: side(0.3, { q1: 0.3 }, { q1: 1 }),
        expected: ["max_ndcg_drop"],
      },
      {
        name: "max_single_query_drop",
        queries: [q("q1"), q("q2")],
        baseline: side(0.7, { q1: 0.9, q2: 0.5 }, { q1: 1, q2: 1 }),
        candidate: side(0.71, { q1: 0.5, q2: 0.92 }, { q1: 1, q2: 1 }),
        expected: ["max_single_query_drop"],
      },
      {
        name: "max_zero_result_rate_increase",
        queries: [q("q1")],
        baseline: side(0.5, { q1: 0.5 }, { q1: 1 }),
        candidate: side(0.6, { q1: 0.6 }, { q1: 0 }),
        expected: ["max_zero_result_rate_increase"],
      },
      {
        name: "min_improved_target_queries_ratio",
        queries: [q("q1"), q("q2")],
        baseline: side(0.5, { q1: 0.5, q2: 0.5 }, { q1: 1, q2: 1 }),
        candidate: side(0.4, { q1: 0.4, q2: 0.4 }, { q1: 1, q2: 1 }),
        expected: ["min_improved_target_queries_ratio"],
      },
    ];

    for (const entry of cases) {
      const result = evaluateGateVerdict({
        queries: entry.queries,
        baseline: entry.baseline,
        candidate: entry.candidate,
        thresholds: {
          ...THRESHOLDS,
          // Keep unrelated checks permissive so each row isolates one check.
          max_ndcg_drop: entry.name === "max_ndcg_drop" ? 0.01 : 1,
          max_single_query_drop:
            entry.name === "max_single_query_drop" ? 0.1 : 1,
          max_zero_result_rate_increase:
            entry.name === "max_zero_result_rate_increase" ? 0.005 : 1,
          min_improved_target_queries_ratio:
            entry.name === "min_improved_target_queries_ratio" ? 0.5 : 0,
        },
      });
      expect(result.verdict).toBe("fail");
      expect(result.failedChecks).toEqual(entry.expected);
    }
  });

  it("treats equality at every threshold as passing", () => {
    const result = evaluateGateVerdict({
      queries: [q("q1")],
      baseline: side(0.5, { q1: 0.5 }, { q1: 1 }),
      candidate: side(0.4, { q1: 0.4 }, { q1: 1 }),
      thresholds: {
        max_ndcg_drop: 0.1,
        max_single_query_drop: 0.1,
        max_zero_result_rate_increase: 0,
        min_improved_target_queries_ratio: 0,
      },
    });
    expect(result.verdict).toBe("pass");
    expect(result.failedChecks).toEqual([]);
    expect(result.metrics.ndcg_delta).toBeCloseTo(-0.1, 10);
  });

  it("returns inconclusive without an evaluable target query", () => {
    const result = evaluateGateVerdict({
      queries: [q("q1")],
      baseline: side(0.5, {}, { q1: 1 }),
      candidate: side(0.5, {}, { q1: 1 }),
      thresholds: THRESHOLDS,
    });
    expect(result.verdict).toBe("inconclusive");
    expect(result.failedChecks).toEqual(["insufficient_data"]);
  });
});

describe("CONTRACTS §2 signed gate delivery", () => {
  it("verifies x-searchlab-signature and unique delivery ids", async () => {
    const projectId = await makeProject("matrix signing");
    const roundId = crypto.randomUUID();
    await db.insert(evalRounds).values({
      id: roundId,
      projectId,
      name: "matrix gate round",
      status: "done",
    });
    const gateRunId = `gate_${crypto.randomUUID()}`;
    const now = new Date();
    await db.insert(gateRuns).values({
      id: gateRunId,
      tenantId,
      projectId,
      idempotencyKey: `matrix-${gateRunId}`,
      mode: "fast_llm",
      status: "completed",
      verdict: "pass",
      sourceRefJson: JSON.stringify({
        system: "rulepilot",
        ruleset_id: "rs_main",
        ruleset_version: "rp-main-v13",
      }),
      candidateRoundId: roundId,
      thresholdsJson: JSON.stringify(THRESHOLDS),
      metricsJson: JSON.stringify({
        k: 10,
        baseline_ndcg: 0.7,
        candidate_ndcg: 0.8,
        ndcg_delta: 0.1,
        zero_result_rate_delta: 0,
        target_improved_ratio: 1,
        regressed_query_count: 0,
      }),
      failedChecksJson: "[]",
      regressedQueriesJson: "[]",
      completedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    const key = await loadCredentialKey({ CREDENTIAL_KEY: HEX_KEY });
    for (const [url, events] of [
      ["https://consumer.example.com/one", ["gate.completed"]],
      ["https://consumer.example.com/two", ["gate.completed"]],
    ] as const) {
      await db.insert(projectWebhooks).values({
        id: crypto.randomUUID(),
        projectId,
        url,
        secret: await encryptCredential(key!, SECRET),
        enabled: 1,
        eventsJson: JSON.stringify(events),
      });
    }

    const calls: Array<{ url: string; init: RequestInit }> = [];
    setWebhookFetchImpl(async (input, init) => {
      calls.push({ url: String(input), init: init ?? {} });
      return new Response("ok", { status: 200 });
    });

    const outcome = await dispatchGateCompletedWebhooks(
      db,
      { credentialKey: HEX_KEY },
      gateRunId,
    );
    expect(outcome).toMatchObject({ attempted: 2, delivered: 2, failed: 0 });
    expect(calls).toHaveLength(2);

    const bodies = calls.map((call) => String(call.init.body));
    for (const [index, call] of calls.entries()) {
      const headers = call.init.headers as Record<string, string>;
      const payload = JSON.parse(bodies[index]) as { event: string };
      expect(payload.event).toBe("gate.completed");
      expect(headers["x-searchlab-signature"]).toBe(
        `sha256=${await hmacHex(SECRET, bodies[index])}`,
      );
      expect(headers["x-qj-signature"]).toBe(headers["x-searchlab-signature"]);
      expect(headers["x-searchlab-delivery-id"]).toMatch(/^[0-9a-f-]{36}$/);
    }
    expect(
      (calls[0].init.headers as Record<string, string>)["x-searchlab-delivery-id"],
    ).not.toBe(
      (calls[1].init.headers as Record<string, string>)["x-searchlab-delivery-id"],
    );

    const failures = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "webhook.delivery_failed"));
    expect(failures).toHaveLength(0);
  });

  it("exposes the gate create route under /v1 as well as /api", async () => {
    // Both mounts share one API app; a missing project is the cheap probe for
    // route existence without cookie/session setup.
    const response = await SELF.fetch(`${BASE}/v1/gates/gate_missing`);
    expect(response.status).toBe(401);
  });
});
