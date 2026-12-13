import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createSession } from "../src/auth/session";
import { encryptCredential, loadCredentialKey } from "../src/crypto/credentials";
import {
  evalRounds,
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
  opts: { url?: string; enabled?: 0 | 1; secret?: string } = {},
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
    expect(headers["x-qj-signature"]).toBe(
      `sha256=${await hmacHex(SIGNING_SECRET, body)}`,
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
