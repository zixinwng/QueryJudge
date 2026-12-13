import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createSession } from "../src/auth/session";
import { encryptCredential, loadCredentialKey } from "../src/crypto/credentials";
import {
  auditLogs,
  evalRounds,
  gateRuns,
  judgments,
  memberships,
  pairs,
  productSnapshots,
  projects,
  projectWebhooks,
  queries,
  tenants,
  users,
  type MembershipRole,
} from "../src/db/schema";
import { syncRoundStatus } from "../src/judging/round-status";
import {
  dispatchGateCompletedWebhooks,
  dispatchRoundCompletedWebhooks,
  setWebhookFetchImpl,
} from "../src/webhooks/dispatch";
import { SELF, applyD1Migrations, createDb, env } from "./helpers";
import type { Database, Env } from "./helpers";

const BASE = "http://example.com";
const HEX_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const SIGNING_SECRET = "case-loop-signing-secret-123";

let db: Database;
let tenantId = "";
let otherTenantId = "";
let projectId = "";
let pmCookie = "";
let raterCookie = "";
let outsiderCookie = "";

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

async function makeEncryptedWebhook(
  project: string,
  opts: {
    url?: string;
    enabled?: 0 | 1;
    secret?: string;
    events?: string[];
  } = {},
): Promise<string> {
  const key = await loadCredentialKey({ CREDENTIAL_KEY: HEX_KEY });
  const secret = opts.secret ?? SIGNING_SECRET;
  const id = crypto.randomUUID();
  await db.insert(projectWebhooks).values({
    id,
    projectId: project,
    url: opts.url ?? "https://caseloop.example.com/hooks/queryjudge",
    secret: await encryptCredential(key!, secret),
    enabled: opts.enabled ?? 1,
    eventsJson: JSON.stringify(opts.events ?? ["round.completed"]),
  });
  return id;
}

async function makeProject(name: string): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(projects).values({ id, tenantId, name });
  return id;
}

async function makeRoundWithLowScoreQuery(project: string): Promise<string> {
  const roundId = crypto.randomUUID();
  await db.insert(evalRounds).values({
    id: roundId,
    projectId: project,
    name: "webhook round",
    status: "rating",
  });
  const queryId = crypto.randomUUID();
  await db.insert(queries).values({
    id: queryId,
    projectId: project,
    text: "bad query",
    hash: `hash-${queryId}`,
    frequency: 1,
  });
  const snapshotId = crypto.randomUUID();
  await db.insert(productSnapshots).values({
    id: snapshotId,
    projectId: project,
    productId: "webhook-product",
    title: "Webhook Product",
    fingerprint: "fp-webhook",
    roundId,
  });
  const pairId = crypto.randomUUID();
  await db.insert(pairs).values({
    id: pairId,
    roundId,
    queryId,
    productId: "webhook-product",
    snapshotId,
    rank: 1,
    status: "finalized",
  });
  await db.insert(judgments).values({
    id: crypto.randomUUID(),
    pairId,
    source: "human",
    grade: 0,
  });
  return roundId;
}

async function makeCompletedGate(
  project: string,
  candidateRoundId: string,
): Promise<string> {
  const id = `gate_${crypto.randomUUID()}`;
  const now = new Date();
  await db.insert(gateRuns).values({
    id,
    tenantId,
    projectId: project,
    idempotencyKey: `key-${id}`,
    mode: "fast_llm",
    status: "completed",
    verdict: "fail",
    sourceRefJson: JSON.stringify({
      system: "rulepilot",
      ruleset_id: "rs_main",
      ruleset_version: "rp-main-v13",
    }),
    candidateRoundId,
    thresholdsJson: "{}",
    metricsJson: JSON.stringify({
      k: 10,
      baseline_ndcg: 0.7,
      candidate_ndcg: 0.6,
      ndcg_delta: -0.1,
      zero_result_rate_delta: 0,
      target_improved_ratio: 0,
      regressed_query_count: 1,
    }),
    failedChecksJson: JSON.stringify(["max_ndcg_drop"]),
    regressedQueriesJson: JSON.stringify([
      {
        query_id: "q1",
        query: "iphone",
        base_score: 0.7,
        target_score: 0.6,
        delta: -0.1,
      },
    ]),
    completedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

function postWebhook(body: unknown, cookie?: string): Promise<Response> {
  return SELF.fetch(`${BASE}/api/projects/${projectId}/webhooks`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

function fetchWebhooks(cookie?: string): Promise<Response> {
  return SELF.fetch(`${BASE}/api/projects/${projectId}/webhooks`, {
    headers: cookie ? { cookie } : {},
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

beforeAll(async () => {
  env.CREDENTIAL_KEY = HEX_KEY;
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  db = createDb(env as unknown as Env);
  tenantId = crypto.randomUUID();
  await db.insert(tenants).values({ id: tenantId, name: "Webhook Tenant" });
  otherTenantId = crypto.randomUUID();
  await db.insert(tenants).values({ id: otherTenantId, name: "Webhook Other" });

  pmCookie = (await makeUser("pm@webhook.test", "project_manager", tenantId)).cookie;
  raterCookie = (await makeUser("rater@webhook.test", "rater", tenantId)).cookie;
  outsiderCookie = (
    await makeUser("pm@webhook-other.test", "project_manager", otherTenantId)
  ).cookie;

  projectId = crypto.randomUUID();
  await db.insert(projects).values({ id: projectId, tenantId, name: "webhooks" });
});

afterEach(() => {
  vi.unstubAllGlobals();
  setWebhookFetchImpl(null);
});

describe("webhook CRUD", () => {
  it("creates a webhook, returns the generated secret once, and stores it encrypted", async () => {
    const res = await postWebhook(
      { url: "https://caseloop.example.com/hooks/queryjudge" },
      pmCookie,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      id: string;
      url: string;
      enabled: boolean;
      secret: string;
    };
    expect(body.url).toBe("https://caseloop.example.com/hooks/queryjudge");
    expect(body.enabled).toBe(true);
    expect(body.secret).toMatch(/^[0-9a-f]{64}$/);

    const [row] = await db
      .select()
      .from(projectWebhooks)
      .where(eq(projectWebhooks.id, body.id));
    expect(row.secret.startsWith("enc:v1:")).toBe(true);
    expect(row.secret).not.toContain(body.secret);
  });

  it("lists webhooks without secrets and updates url/enabled", async () => {
    const id = await makeEncryptedWebhook(projectId);
    const list = await fetchWebhooks(pmCookie);
    expect(list.status).toBe(200);
    const body = (await list.json()) as {
      items: Array<Record<string, unknown>>;
    };
    const item = body.items.find((candidate) => candidate.id === id);
    expect(item).toBeDefined();
    expect(item).not.toHaveProperty("secret");
    expect(item?.enabled).toBe(true);

    const patch = await SELF.fetch(
      `${BASE}/api/projects/${projectId}/webhooks/${id}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: pmCookie },
        body: JSON.stringify({
          url: "https://caseloop.example.com/hooks/v2",
          enabled: false,
        }),
      },
    );
    expect(patch.status).toBe(200);
    const updated = (await patch.json()) as {
      url: string;
      enabled: boolean;
    };
    expect(updated.url).toBe("https://caseloop.example.com/hooks/v2");
    expect(updated.enabled).toBe(false);
    expect(updated).not.toHaveProperty("secret");
  });

  it("rotates the secret on PATCH and deletes the webhook", async () => {
    const id = await makeEncryptedWebhook(projectId);
    const patch = await SELF.fetch(
      `${BASE}/api/projects/${projectId}/webhooks/${id}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: pmCookie },
        body: JSON.stringify({ secret: "rotated-secret-value-456" }),
      },
    );
    expect(patch.status).toBe(200);
    const rotated = (await patch.json()) as { secret: string };
    expect(rotated.secret).toBe("rotated-secret-value-456");

    const del = await SELF.fetch(
      `${BASE}/api/projects/${projectId}/webhooks/${id}`,
      { method: "DELETE", headers: { cookie: pmCookie } },
    );
    expect(del.status).toBe(204);
    const rows = await db
      .select()
      .from(projectWebhooks)
      .where(eq(projectWebhooks.id, id));
    expect(rows).toHaveLength(0);
  });

  it("validates URLs, roles, tenant scope, and missing encryption", async () => {
    expect((await postWebhook({ url: "ftp://example.com/x" }, pmCookie)).status).toBe(400);
    expect((await postWebhook({ url: "not a url" }, pmCookie)).status).toBe(400);
    expect(
      (await postWebhook({ url: "https://x.example/hook" }, raterCookie)).status,
    ).toBe(403);
    expect(
      (await postWebhook({ url: "https://x.example/hook" }, outsiderCookie)).status,
    ).toBe(404);
    expect((await fetchWebhooks()).status).toBe(401);

    const key = env.CREDENTIAL_KEY;
    env.CREDENTIAL_KEY = undefined;
    try {
      const res = await postWebhook(
        { url: "https://x.example/hook" },
        pmCookie,
      );
      expect(res.status).toBe(503);
      expect(((await res.json()) as { error: string }).error).toBe(
        "encryption_not_configured",
      );
    } finally {
      env.CREDENTIAL_KEY = key;
    }
  });
});

describe("round.completed webhook dispatch", () => {
  it("signs and delivers the low-score summary to every enabled webhook", async () => {
    const dispatchProjectId = await makeProject("dispatch one");
    const roundId = await makeRoundWithLowScoreQuery(dispatchProjectId);
    const firstId = await makeEncryptedWebhook(dispatchProjectId, {
      url: "https://caseloop.example.com/hooks/one",
    });
    const secondId = await makeEncryptedWebhook(dispatchProjectId, {
      url: "https://caseloop.example.com/hooks/two",
    });
    await makeEncryptedWebhook(dispatchProjectId, {
      url: "https://caseloop.example.com/hooks/disabled",
      enabled: 0,
    });

    const calls: Array<{ url: string; init: RequestInit }> = [];
    setWebhookFetchImpl(async (input, init) => {
      calls.push({ url: String(input), init: init ?? {} });
      return new Response("ok", { status: 200 });
    });

    await dispatchRoundCompletedWebhooks(
      db,
      { credentialKey: HEX_KEY },
      roundId,
    );

    expect(calls.map((call) => call.url).sort()).toEqual([
      "https://caseloop.example.com/hooks/one",
      "https://caseloop.example.com/hooks/two",
    ]);

    const first = calls.find((call) =>
      call.url.endsWith("/hooks/one"),
    )!;
    const body = String(first.init.body);
    const payload = JSON.parse(body) as {
      event: string;
      project_id: string;
      round_id: string;
      low_score_query_count: number;
    };
    expect(payload.event).toBe("round.completed");
    expect(payload.project_id).toBe(dispatchProjectId);
    expect(payload.round_id).toBe(roundId);
    expect(payload.low_score_query_count).toBe(1);

    const headers = first.init.headers as Record<string, string>;
    expect(headers["x-qj-event"]).toBe("round.completed");
    expect(headers["x-searchlab-event"]).toBe("round.completed");
    expect(headers["x-qj-signature"]).toBe(
      `sha256=${await hmacHex(SIGNING_SECRET, body)}`,
    );
    expect(headers["x-searchlab-signature"]).toBe(
      `sha256=${await hmacHex(SIGNING_SECRET, body)}`,
    );
    expect(headers["x-searchlab-delivery-id"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(headers["x-qj-delivery-id"]).toBe(
      headers["x-searchlab-delivery-id"],
    );
    const second = calls.find((call) => call.url.endsWith("/hooks/two"))!;
    const secondHeaders = second.init.headers as Record<string, string>;
    expect(secondHeaders["x-searchlab-delivery-id"]).not.toBe(
      headers["x-searchlab-delivery-id"],
    );
    expect(firstId).not.toBe(secondId);
  });

  it("does not throw when delivery fails", async () => {
    const failureProjectId = await makeProject("dispatch failure");
    const roundId = await makeRoundWithLowScoreQuery(failureProjectId);
    await makeEncryptedWebhook(failureProjectId);
    setWebhookFetchImpl(async () => {
      throw new Error("connect ECONNREFUSED");
    });

    await expect(
      dispatchRoundCompletedWebhooks(
        db,
        { credentialKey: HEX_KEY },
        roundId,
      ),
    ).resolves.toBeUndefined();
  });

  it("fires when syncRoundStatus completes a round", async () => {
    const syncProjectId = await makeProject("dispatch sync");
    await makeEncryptedWebhook(syncProjectId, {
      url: "https://caseloop.example.com/hooks/sync",
    });
    const roundId = await makeRoundWithLowScoreQuery(syncProjectId);
    const tasks: Promise<unknown>[] = [];
    const calls: string[] = [];
    setWebhookFetchImpl(async (input) => {
      calls.push(String(input));
      return new Response("ok", { status: 200 });
    });

    await syncRoundStatus(db, roundId, {
      config: { masterKey: "test-master", credentialKey: HEX_KEY, demoMode: false },
      background: {
        waitUntil(promise) {
          tasks.push(promise);
        },
      },
    });

    const [round] = await db
      .select({ status: evalRounds.status })
      .from(evalRounds)
      .where(eq(evalRounds.id, roundId));
    expect(round.status).toBe("done");
    expect(tasks).toHaveLength(1);
    await Promise.all(tasks);
    expect(calls).toEqual(["https://caseloop.example.com/hooks/sync"]);
  });
});

describe("webhook event subscriptions and gate payload", () => {
  it("filters events and gate rounds never emit round.completed", async () => {
    const project = await makeProject("event filtering");
    const roundId = await makeRoundWithLowScoreQuery(project);
    await makeEncryptedWebhook(project, {
      url: "https://consumer.example.com/round",
      events: ["gate.completed"],
    });
    const calls: string[] = [];
    setWebhookFetchImpl(async (input) => {
      calls.push(String(input));
      return new Response("ok", { status: 200 });
    });

    await dispatchRoundCompletedWebhooks(db, { credentialKey: HEX_KEY }, roundId);
    expect(calls).toEqual([]);
  });

  it("suppresses round.completed for completed gate rounds", async () => {
    const project = await makeProject("gate round suppression");
    const roundId = await makeRoundWithLowScoreQuery(project);
    await makeEncryptedWebhook(project, {
      url: "https://consumer.example.com/round",
      events: ["round.completed"],
    });
    await db
      .update(evalRounds)
      .set({ config: JSON.stringify({ gate_run_id: "gate_missing" }) })
      .where(eq(evalRounds.id, roundId));

    const calls: string[] = [];
    setWebhookFetchImpl(async (input) => {
      calls.push(String(input));
      return new Response("ok", { status: 200 });
    });
    await syncRoundStatus(db, roundId, {
      config: { masterKey: "test-master", credentialKey: HEX_KEY, demoMode: false },
    });
    expect(calls).toEqual([]);
  });

  it("delivers the contract gate payload with standard and legacy headers", async () => {
    const project = await makeProject("gate payload");
    const roundId = await makeRoundWithLowScoreQuery(project);
    const gateRunId = await makeCompletedGate(project, roundId);
    const firstId = await makeEncryptedWebhook(project, {
      url: "https://consumer.example.com/gate-one",
      events: ["gate.completed"],
    });
    const secondId = await makeEncryptedWebhook(project, {
      url: "https://consumer.example.com/gate-two",
      events: ["gate.completed"],
    });
    await makeEncryptedWebhook(project, {
      url: "https://consumer.example.com/round-only",
      events: ["round.completed"],
    });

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
    expect(calls.map((call) => call.url).sort()).toEqual([
      "https://consumer.example.com/gate-one",
      "https://consumer.example.com/gate-two",
    ]);

    const call = calls.find((entry) => entry.url.endsWith("gate-one"))!;
    const body = String(call.init.body);
    const payload = JSON.parse(body) as Record<string, unknown>;
    expect(payload).toMatchObject({
      event: "gate.completed",
      gate_run_id: gateRunId,
      round_id: roundId,
      status: "completed",
      mode: "fast_llm",
      verdict: "fail",
      failed_checks: ["max_ndcg_drop"],
      source_ref: {
        system: "rulepilot",
        ruleset_id: "rs_main",
        ruleset_version: "rp-main-v13",
      },
    });
    expect(payload.metrics).toMatchObject({
      k: 10,
      baseline_ndcg: 0.7,
      candidate_ndcg: 0.6,
      ndcg_delta: -0.1,
    });
    expect(payload.regressed_queries).toEqual([
      {
        query_id: "q1",
        query: "iphone",
        base_score: 0.7,
        target_score: 0.6,
        delta: -0.1,
      },
    ]);

    const headers = call.init.headers as Record<string, string>;
    expect(headers["x-searchlab-event"]).toBe("gate.completed");
    expect(headers["x-searchlab-signature"]).toBe(
      `sha256=${await hmacHex(SIGNING_SECRET, body)}`,
    );
    expect(headers["x-qj-signature"]).toBe(headers["x-searchlab-signature"]);
    expect(headers["x-searchlab-delivery-id"]).toMatch(/^[0-9a-f-]{36}$/);
    const other = calls.find((entry) => entry.url.endsWith("gate-two"))!;
    expect(
      (other.init.headers as Record<string, string>)["x-searchlab-delivery-id"],
    ).not.toBe(headers["x-searchlab-delivery-id"]);
    expect(firstId).not.toBe(secondId);
  });

  it("isolates delivery failures and records them in audit_logs", async () => {
    const project = await makeProject("gate failure");
    const roundId = await makeRoundWithLowScoreQuery(project);
    const gateRunId = await makeCompletedGate(project, roundId);
    const hookId = await makeEncryptedWebhook(project, {
      url: "https://consumer.example.com/gate-fail",
      events: ["gate.completed"],
    });
    setWebhookFetchImpl(async () => {
      throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    });

    await expect(
      dispatchGateCompletedWebhooks(db, { credentialKey: HEX_KEY }, gateRunId),
    ).resolves.toMatchObject({ attempted: 1, delivered: 0, failed: 1 });

    const [gate] = await db
      .select({ status: gateRuns.status, verdict: gateRuns.verdict })
      .from(gateRuns)
      .where(eq(gateRuns.id, gateRunId));
    expect(gate).toEqual({ status: "completed", verdict: "fail" });
    const audits = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "webhook.delivery_failed"));
    expect(
      audits.some(
        (row) => row.entityId === hookId && row.projectId === project,
      ),
    ).toBe(true);
  });
});
