// Offline regression gate HTTP surface (CONTRACTS §3.4): create, list, and
// read gates. The domain lives in packages/core/src/gates/; this file only
// handles auth/tenant scoping, pagination, and contract serialization.

import { and, count, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { Database } from "../db/database";
import { gateRuns, projects } from "../db/schema";
import { createGateRun } from "../gates/lifecycle";
import { requireAuth, requireRole } from "../middleware/auth";
import { demoGuard } from "../middleware/demo-guard";
import { tenantScope, type TenantAppEnv } from "../middleware/tenant";
import { dbFor, services } from "../runtime/context";
import { zValidator } from "../validation";

type Db = Database;
type GateRow = typeof gateRuns.$inferSelect;

const MAX_PAGE_SIZE = 100;

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
});

const app = new Hono<TenantAppEnv>();

app.use("*", requireAuth, tenantScope);

function parseJson<T>(raw: string | null, fallback: T): T {
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Contract shape shared by create, list, and detail responses. */
function serialize(row: GateRow) {
  return {
    gate_run_id: row.id,
    project_id: row.projectId,
    mode: row.mode,
    status: row.status,
    verdict: row.verdict,
    source_ref: parseJson(row.sourceRefJson, {}),
    baseline_round_id: row.baselineRoundId,
    candidate_round_id: row.candidateRoundId,
    thresholds: parseJson(row.thresholdsJson, {}),
    metrics: parseJson(row.metricsJson, null),
    failed_checks: parseJson(row.failedChecksJson, []),
    regressed_queries: parseJson(row.regressedQueriesJson, []),
    callback_url: row.callbackUrl,
    callback_status: row.callbackStatus,
    error_code: row.errorCode,
    completed_at: row.completedAt ? row.completedAt.toISOString() : null,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}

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

async function findGate(db: Db, gateRunId: string): Promise<GateRow | null> {
  const rows = await db
    .select()
    .from(gateRuns)
    .where(eq(gateRuns.id, gateRunId))
    .limit(1);
  return rows[0] ?? null;
}

/** POST /projects/:id/gates — idempotent gate creation. */
app.post(
  "/projects/:id/gates",
  requireRole("tenant_admin", "project_manager"),
  demoGuard,
  async (c) => {
    const db = dbFor(c);
    const projectId = c.req.param("id") ?? "";
    const tenantId = c.get("tenantId");

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: "invalid_request", detail: "body must be JSON" }, 400);
    }

    const result = await createGateRun(
      db,
      services(c),
      { tenantId, projectId },
      raw,
    );
    if (!result.ok) {
      return c.json(
        {
          error: result.error,
          ...(result.detail === undefined ? {} : { detail: result.detail }),
        },
        result.status,
      );
    }

    const gate = await findGate(db, result.gateRunId);
    if (!gate) {
      return c.json({ error: "not_found" }, 404);
    }
    return c.json(serialize(gate), result.created ? 201 : 200);
  },
);

/** GET /projects/:id/gates — paginated, newest first. */
app.get(
  "/projects/:id/gates",
  requireRole("tenant_admin", "project_manager"),
  zValidator("query", listQuerySchema),
  async (c) => {
    const db = dbFor(c);
    const projectId = c.req.param("id") ?? "";
    const tenantId = c.get("tenantId");
    const { page, page_size } = c.req.valid("query");

    if (!(await findOwningProject(db, projectId, tenantId))) {
      return c.json({ error: "not_found" }, 404);
    }

    const totalRows = await db
      .select({ n: count() })
      .from(gateRuns)
      .where(
        and(eq(gateRuns.projectId, projectId), eq(gateRuns.tenantId, tenantId)),
      );
    const rows = await db
      .select()
      .from(gateRuns)
      .where(
        and(eq(gateRuns.projectId, projectId), eq(gateRuns.tenantId, tenantId)),
      )
      .orderBy(desc(gateRuns.createdAt), desc(gateRuns.id))
      .limit(page_size)
      .offset((page - 1) * page_size);

    return c.json({
      items: rows.map(serialize),
      total: totalRows[0]?.n ?? 0,
      page,
      page_size,
    });
  },
);

/** GET /gates/:gate_run_id — tenant-scoped detail. */
app.get(
  "/gates/:gate_run_id",
  requireRole("tenant_admin", "project_manager"),
  async (c) => {
    const db = dbFor(c);
    const gateRunId = c.req.param("gate_run_id") ?? "";
    const tenantId = c.get("tenantId");

    const gate = await findGate(db, gateRunId);
    if (!gate || gate.tenantId !== tenantId) {
      return c.json({ error: "not_found" }, 404);
    }
    return c.json(serialize(gate));
  },
);

export default app;
