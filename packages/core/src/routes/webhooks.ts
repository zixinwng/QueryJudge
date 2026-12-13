// Project webhook management (downstream-export change): CRUD for the
// optional signed `round.completed` endpoints consumed by CaseLoop.
//
// Credential handling mirrors routes/search-sources.ts:
// - the signing secret is generated server-side when omitted, AES-256-GCM
//   encrypted before it touches D1 (fail-closed 503
//   encryption_not_configured without CREDENTIAL_KEY), and only ever returned
//   once — on create or an explicit rotation;
// - every read response omits the secret entirely.

import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { auditLog } from "../audit/log";
import {
  encryptCredential,
  loadCredentialKey,
} from "../crypto/credentials";
import type { Database } from "../db/database";
import { projects, projectWebhooks } from "../db/schema";
import { requireAuth, requireRole } from "../middleware/auth";
import { demoGuard } from "../middleware/demo-guard";
import { tenantScope, type TenantAppEnv } from "../middleware/tenant";
import { dbFor, services } from "../runtime/context";
import type { CoreConfig } from "../runtime/services";
import { deliverWebhook, webhookEvents } from "../webhooks/dispatch";
import { zValidator } from "../validation";

type Db = Database;
type ProjectWebhook = typeof projectWebhooks.$inferSelect;

const app = new Hono<TenantAppEnv>();

app.use("*", requireAuth, tenantScope);

/** Confirms the project belongs to the caller's tenant; cross-tenant ids are
 *  indistinguishable from missing rows (404). */
async function findOwningProject(
  db: Db,
  id: string,
  tenantId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, id), eq(projects.tenantId, tenantId)))
    .limit(1);
  return rows.length > 0;
}

async function findWebhook(
  db: Db,
  id: string,
  projectId: string,
): Promise<ProjectWebhook | null> {
  const rows = await db
    .select()
    .from(projectWebhooks)
    .where(
      and(
        eq(projectWebhooks.id, id),
        eq(projectWebhooks.projectId, projectId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

/** Read shape: the secret is never included. */
function serialize(row: ProjectWebhook, secret?: string) {
  return {
    id: row.id,
    url: row.url,
    enabled: row.enabled === 1,
    events: webhookEvents(row.eventsJson),
    has_secret: row.secret !== "",
    created_at: row.createdAt,
    updated_at: row.updatedAt,
    ...(secret === undefined ? {} : { secret }),
  };
}

async function credentialKey(config: CoreConfig): Promise<CryptoKey | null> {
  try {
    return await loadCredentialKey({ CREDENTIAL_KEY: config.credentialKey });
  } catch (error) {
    console.error("credential key rejected:", error);
    return null;
  }
}

function generateSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }, "Must be an http(s) URL");

const WEBHOOK_EVENTS = ["round.completed", "gate.completed"] as const;
const eventSchema = z.enum(WEBHOOK_EVENTS);
const eventsSchema = z
  .array(eventSchema)
  .min(1)
  .max(WEBHOOK_EVENTS.length)
  .refine((events) => new Set(events).size === events.length, {
    message: "events must be unique",
  });

const createSchema = z
  .object({
    url: httpUrl,
    secret: z.string().min(16).max(200).optional(),
    enabled: z.boolean().optional(),
    events: eventsSchema.optional(),
  })
  .strict();

const patchSchema = z
  .object({
    url: httpUrl.optional(),
    secret: z.string().min(16).max(200).optional(),
    enabled: z.boolean().optional(),
    events: eventsSchema.optional(),
  })
  .strict();

/** GET / — list the project's webhooks (secrets omitted). */
app.get("/", requireRole("tenant_admin", "project_manager"), async (c) => {
  const db = dbFor(c);
  const projectId = c.req.param("id") ?? "";
  const tenantId = c.get("tenantId");

  if (!(await findOwningProject(db, projectId, tenantId))) {
    return c.json({ error: "not_found" }, 404);
  }

  const rows = await db
    .select()
    .from(projectWebhooks)
    .where(eq(projectWebhooks.projectId, projectId))
    .orderBy(asc(projectWebhooks.createdAt), asc(projectWebhooks.id));
  return c.json({ items: rows.map((row) => serialize(row)) });
});

/** POST / — create a webhook. The plaintext secret is returned exactly once;
 *  a 16+ character caller-supplied secret is accepted, otherwise one is
 *  generated. */
app.post(
  "/",
  requireRole("tenant_admin", "project_manager"),
  demoGuard,
  zValidator("json", createSchema),
  async (c) => {
    const db = dbFor(c);
    const projectId = c.req.param("id") ?? "";
    const tenantId = c.get("tenantId");

    if (!(await findOwningProject(db, projectId, tenantId))) {
      return c.json({ error: "not_found" }, 404);
    }

    const body = c.req.valid("json");
    const key = await credentialKey(services(c).config);
    if (!key) {
      return c.json({ error: "encryption_not_configured" }, 503);
    }

    const plaintext = body.secret ?? generateSecret();
    const now = new Date();
    const row: ProjectWebhook = {
      id: crypto.randomUUID(),
      projectId,
      url: body.url,
      secret: await encryptCredential(key, plaintext),
      enabled: body.enabled === false ? 0 : 1,
      eventsJson: JSON.stringify(body.events ?? ["round.completed"]),
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(projectWebhooks).values(row);

    await auditLog(db, {
      tenantId,
      projectId,
      userId: c.get("session").userId,
      action: "webhook.create",
      entity: "project_webhook",
      entityId: row.id,
      detail: { url: row.url, enabled: row.enabled === 1 },
    });
    return c.json(serialize(row, plaintext), 201);
  },
);

/** PATCH /:wid — update URL/enabled and optionally rotate the signing secret. */
app.patch(
  "/:wid",
  requireRole("tenant_admin", "project_manager"),
  demoGuard,
  zValidator("json", patchSchema),
  async (c) => {
    const db = dbFor(c);
    const projectId = c.req.param("id") ?? "";
    const wid = c.req.param("wid") ?? "";
    const tenantId = c.get("tenantId");

    if (!(await findOwningProject(db, projectId, tenantId))) {
      return c.json({ error: "not_found" }, 404);
    }
    const existing = await findWebhook(db, wid, projectId);
    if (!existing) {
      return c.json({ error: "not_found" }, 404);
    }

    const body = c.req.valid("json");
    if (Object.keys(body).length === 0) {
      return c.json({ error: "invalid_request" }, 400);
    }

    const patch: Partial<ProjectWebhook> = { updatedAt: new Date() };
    if (body.url !== undefined) patch.url = body.url;
    if (body.enabled !== undefined) patch.enabled = body.enabled ? 1 : 0;
    if (body.events !== undefined) patch.eventsJson = JSON.stringify(body.events);
    let rotatedSecret: string | undefined;
    if (body.secret !== undefined) {
      const key = await credentialKey(services(c).config);
      if (!key) {
        return c.json({ error: "encryption_not_configured" }, 503);
      }
      rotatedSecret = body.secret;
      patch.secret = await encryptCredential(key, body.secret);
    }

    await db.update(projectWebhooks).set(patch).where(eq(projectWebhooks.id, wid));
    const updated = await findWebhook(db, wid, projectId);
    await auditLog(db, {
      tenantId,
      projectId,
      userId: c.get("session").userId,
      action: "webhook.update",
      entity: "project_webhook",
      entityId: wid,
      detail: { fields: Object.keys(body) },
    });
    return c.json(serialize(updated!, rotatedSecret));
  },
);

/** POST /:wid/test — best-effort signed test delivery. Reports the outcome
 *  without changing the configuration or ever echoing the secret. */
app.post(
  "/:wid/test",
  requireRole("tenant_admin", "project_manager"),
  demoGuard,
  async (c) => {
    const db = dbFor(c);
    const projectId = c.req.param("id") ?? "";
    const wid = c.req.param("wid") ?? "";
    const tenantId = c.get("tenantId");

    if (!(await findOwningProject(db, projectId, tenantId))) {
      return c.json({ error: "not_found" }, 404);
    }
    const hook = await findWebhook(db, wid, projectId);
    if (!hook) {
      return c.json({ error: "not_found" }, 404);
    }

    const outcome = await deliverWebhook(
      db,
      services(c).config,
      tenantId,
      hook,
      "webhook.test",
      { event: "webhook.test", webhook_id: hook.id },
    );
    await auditLog(db, {
      tenantId,
      projectId,
      userId: c.get("session").userId,
      action: "webhook.test",
      entity: "project_webhook",
      entityId: hook.id,
      detail: {
        delivered: outcome.delivered,
        status: outcome.status,
        delivery_id: outcome.delivery_id,
      },
    });
    return c.json({
      delivered: outcome.delivered,
      status: outcome.status,
      delivery_id: outcome.delivery_id,
      has_secret: hook.secret !== "",
    });
  },
);

/** DELETE /:wid */
app.delete(
  "/:wid",
  requireRole("tenant_admin", "project_manager"),
  demoGuard,
  async (c) => {
    const db = dbFor(c);
    const projectId = c.req.param("id") ?? "";
    const wid = c.req.param("wid") ?? "";
    const tenantId = c.get("tenantId");

    if (!(await findOwningProject(db, projectId, tenantId))) {
      return c.json({ error: "not_found" }, 404);
    }
    const existing = await findWebhook(db, wid, projectId);
    if (!existing) {
      return c.json({ error: "not_found" }, 404);
    }

    await db.delete(projectWebhooks).where(eq(projectWebhooks.id, wid));
    await auditLog(db, {
      tenantId,
      projectId,
      userId: c.get("session").userId,
      action: "webhook.delete",
      entity: "project_webhook",
      entityId: wid,
      detail: { url: existing.url },
    });
    return c.body(null, 204);
  },
);

export default app;
