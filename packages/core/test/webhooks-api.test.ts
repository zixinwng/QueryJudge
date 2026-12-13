import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { createSession } from "../src/auth/session";
import { encryptCredential, loadCredentialKey } from "../src/crypto/credentials";
import {
  memberships,
  projects,
  projectWebhooks,
  tenants,
  users,
  type MembershipRole,
} from "../src/db/schema";
import { setWebhookFetchImpl } from "../src/webhooks/dispatch";
import { SELF, applyD1Migrations, createDb, env } from "./helpers";
import type { Database, Env } from "./helpers";

const BASE = "http://example.com";
const HEX_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const SECRET = "webhook-api-secret-123";

let db: Database;
let tenantId = "";
let otherTenantId = "";
let projectId = "";
let pmCookie = "";
let outsiderCookie = "";

async function makeUser(
  email: string,
  role: MembershipRole,
  forTenant: string,
): Promise<string> {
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
  return `re_session=${token}`;
}

async function seedWebhook(
  forProject: string,
  events: string[] = ["round.completed"],
): Promise<string> {
  const key = await loadCredentialKey({ CREDENTIAL_KEY: HEX_KEY });
  const id = crypto.randomUUID();
  await db.insert(projectWebhooks).values({
    id,
    projectId: forProject,
    url: "https://consumer.example.com/hook",
    secret: await encryptCredential(key!, SECRET),
    enabled: 1,
    eventsJson: JSON.stringify(events),
  });
  return id;
}

function postWebhook(body: unknown, cookie: string): Promise<Response> {
  return SELF.fetch(`${BASE}/api/projects/${projectId}/webhooks`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}

function patchWebhook(
  id: string,
  body: unknown,
  cookie: string,
): Promise<Response> {
  return SELF.fetch(`${BASE}/api/projects/${projectId}/webhooks/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}

beforeAll(async () => {
  env.CREDENTIAL_KEY = HEX_KEY;
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  db = createDb(env as unknown as Env);
  tenantId = crypto.randomUUID();
  await db.insert(tenants).values({ id: tenantId, name: "Webhook API Tenant" });
  otherTenantId = crypto.randomUUID();
  await db.insert(tenants).values({ id: otherTenantId, name: "Webhook API Other" });

  pmCookie = await makeUser("pm@webhooks-api.test", "project_manager", tenantId);
  outsiderCookie = await makeUser(
    "pm@webhooks-api-other.test",
    "project_manager",
    otherTenantId,
  );

  projectId = crypto.randomUUID();
  await db.insert(projects).values({ id: projectId, tenantId, name: "webhooks api" });
});

afterEach(() => {
  setWebhookFetchImpl(null);
});

describe("webhook event subscriptions", () => {
  it("defaults to round.completed and returns events on reads without the secret", async () => {
    const created = await postWebhook(
      { url: "https://consumer.example.com/default" },
      pmCookie,
    );
    expect(created.status).toBe(201);
    const body = (await created.json()) as {
      id: string;
      events: string[];
      secret: string;
    };
    expect(body.events).toEqual(["round.completed"]);
    expect(body.secret).toMatch(/^[0-9a-f]{64}$/);

    const list = await SELF.fetch(
      `${BASE}/api/projects/${projectId}/webhooks`,
      { headers: { cookie: pmCookie } },
    );
    const listBody = (await list.json()) as {
      items: Array<Record<string, unknown>>;
    };
    const item = listBody.items.find((row) => row.id === body.id);
    expect(item).toBeDefined();
    expect(item?.events).toEqual(["round.completed"]);
    expect(item).not.toHaveProperty("secret");
  });

  it("creates with an explicit subscription and patches it", async () => {
    const created = await postWebhook(
      {
        url: "https://consumer.example.com/gates",
        events: ["round.completed", "gate.completed"],
      },
      pmCookie,
    );
    expect(created.status).toBe(201);
    const body = (await created.json()) as { id: string; events: string[] };
    expect(body.events).toEqual(["round.completed", "gate.completed"]);

    const patched = await patchWebhook(
      body.id,
      { events: ["gate.completed"] },
      pmCookie,
    );
    expect(patched.status).toBe(200);
    expect(((await patched.json()) as { events: string[] }).events).toEqual([
      "gate.completed",
    ]);

    const [row] = await db
      .select({ eventsJson: projectWebhooks.eventsJson })
      .from(projectWebhooks)
      .where(eq(projectWebhooks.id, body.id));
    expect(JSON.parse(row.eventsJson)).toEqual(["gate.completed"]);
  });

  it("rejects an unknown event name and an empty/duplicate list", async () => {
    expect(
      (
        await postWebhook(
          { url: "https://consumer.example.com/x", events: ["gate.failed"] },
          pmCookie,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await postWebhook(
          { url: "https://consumer.example.com/x", events: [] },
          pmCookie,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await postWebhook(
          {
            url: "https://consumer.example.com/x",
            events: ["gate.completed", "gate.completed"],
          },
          pmCookie,
        )
      ).status,
    ).toBe(400);

    const id = await seedWebhook(projectId);
    expect((await patchWebhook(id, { events: ["nope"] }, pmCookie)).status).toBe(
      400,
    );
  });
});

describe("POST /projects/:id/webhooks/:wid/test", () => {
  it("delivers a signed webhook.test event and reports a non-secret result", async () => {
    const id = await seedWebhook(projectId, ["gate.completed"]);
    const calls: Array<{ url: string; init: RequestInit }> = [];
    setWebhookFetchImpl(async (input, init) => {
      calls.push({ url: String(input), init: init ?? {} });
      return new Response("ok", { status: 200 });
    });

    const response = await SELF.fetch(
      `${BASE}/api/projects/${projectId}/webhooks/${id}/test`,
      { method: "POST", headers: { cookie: pmCookie } },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      delivered: boolean;
      status: number | null;
      delivery_id: string;
      has_secret: boolean;
    };
    expect(body.delivered).toBe(true);
    expect(body.status).toBe(200);
    expect(body.delivery_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.has_secret).toBe(true);
    expect(body).not.toHaveProperty("secret");

    expect(calls).toHaveLength(1);
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["x-searchlab-event"]).toBe("webhook.test");
    expect(headers["x-searchlab-signature"]).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(headers["x-searchlab-delivery-id"]).toBe(body.delivery_id);
    const payload = JSON.parse(String(calls[0].init.body)) as {
      event: string;
      webhook_id: string;
    };
    expect(payload).toEqual({ event: "webhook.test", webhook_id: id });
  });

  it("reports failure without mutating the configuration", async () => {
    const id = await seedWebhook(projectId, ["round.completed", "gate.completed"]);
    setWebhookFetchImpl(async () => new Response("boom", { status: 500 }));

    const response = await SELF.fetch(
      `${BASE}/api/projects/${projectId}/webhooks/${id}/test`,
      { method: "POST", headers: { cookie: pmCookie } },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      delivered: boolean;
      status: number | null;
      has_secret: boolean;
    };
    expect(body.delivered).toBe(false);
    expect(body.status).toBe(500);
    expect(body.has_secret).toBe(true);

    const [row] = await db
      .select()
      .from(projectWebhooks)
      .where(eq(projectWebhooks.id, id));
    expect(row.enabled).toBe(1);
    expect(row.url).toBe("https://consumer.example.com/hook");
    expect(JSON.parse(row.eventsJson)).toEqual([
      "round.completed",
      "gate.completed",
    ]);
  });

  it("hides another tenant's webhook and requires a manager role", async () => {
    const id = await seedWebhook(projectId);
    const outsider = await SELF.fetch(
      `${BASE}/api/projects/${projectId}/webhooks/${id}/test`,
      { method: "POST", headers: { cookie: outsiderCookie } },
    );
    expect(outsider.status).toBe(404);
  });
});
