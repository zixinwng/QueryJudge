import { beforeAll, describe, expect, it } from "vitest";
import { createSession } from "../src/auth/session";
import {
  gateRuns,
  llmCalibrationRuns,
  llmConfigs,
  memberships,
  projects,
  tenants,
  users,
  type MembershipRole,
} from "../src/db/schema";
import { SELF, applyD1Migrations, createDb, env } from "./helpers";
import type { Database, Env } from "./helpers";

const BASE = "http://example.com";

let db: Database;
let tenantId = "";
let otherTenantId = "";
let projectId = "";
let pmCookie = "";
let outsiderCookie = "";

const THRESHOLDS = {
  max_ndcg_drop: 0.01,
  max_single_query_drop: 0.15,
  max_zero_result_rate_increase: 0.005,
  min_improved_target_queries_ratio: 0.5,
};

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

function requestBody(overrides: Record<string, unknown> = {}) {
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
        baseline_items: [],
        candidate_items: [],
      },
    ],
    ...overrides,
  };
}

function postGate(
  body: unknown,
  cookie: string,
  project = projectId,
): Promise<Response> {
  return SELF.fetch(`${BASE}/api/projects/${project}/gates`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}

async function makeCalibratedConfig(forProject: string): Promise<void> {
  const configId = crypto.randomUUID();
  await db.insert(llmConfigs).values({
    id: configId,
    projectId: forProject,
    name: "gate judge",
    provider: "openai_compatible",
    endpoint: "https://llm.example.com/v1",
    model: "gpt-test",
    promptTemplate: "查询：{{query}} 商品：{{title}}",
    promptVersion: 1,
  });
  await db.insert(llmCalibrationRuns).values({
    id: crypto.randomUUID(),
    projectId: forProject,
    llmConfigId: configId,
    status: "done",
    promptVersion: 1,
    model: "gpt-test",
    promptTemplate: "查询：{{query}} 商品：{{title}}",
    kappa: 0.8,
  });
}

async function seedGate(
  overrides: Partial<typeof gateRuns.$inferInsert> = {},
): Promise<string> {
  const now = new Date();
  const id = `gate_${crypto.randomUUID()}`;
  await db.insert(gateRuns).values({
    id,
    tenantId,
    projectId,
    idempotencyKey: `seed-${id}`,
    mode: "fast_llm",
    status: "completed",
    verdict: "fail",
    sourceRefJson: JSON.stringify({
      system: "rulepilot",
      ruleset_id: "rs_main",
      ruleset_version: "rp-main-v13",
    }),
    thresholdsJson: JSON.stringify(THRESHOLDS),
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
        role: "target",
        base_score: 0.7,
        target_score: 0.6,
        delta: -0.1,
      },
    ]),
    completedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  });
  return id;
}

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  db = createDb(env as unknown as Env);
  tenantId = crypto.randomUUID();
  await db.insert(tenants).values({ id: tenantId, name: "Gate API Tenant" });
  otherTenantId = crypto.randomUUID();
  await db.insert(tenants).values({ id: otherTenantId, name: "Gate API Other" });

  pmCookie = await makeUser("pm@gates-api.test", "project_manager", tenantId);
  outsiderCookie = await makeUser(
    "pm@gates-api-other.test",
    "project_manager",
    otherTenantId,
  );

  projectId = crypto.randomUUID();
  await db.insert(projects).values({ id: projectId, tenantId, name: "gates api" });
});

describe("POST /projects/:id/gates", () => {
  it("creates a gate and replays the same idempotency key without a second run", async () => {
    const body = requestBody();
    const first = await postGate(body, pmCookie);
    expect(first.status).toBe(201);
    const created = (await first.json()) as {
      gate_run_id: string;
      status: string;
      mode: string;
      source_ref: { ruleset_version: string };
      thresholds: typeof THRESHOLDS;
    };
    expect(created.gate_run_id).toMatch(/^gate_/);
    expect(created.mode).toBe("hybrid_async");
    expect(created.source_ref.ruleset_version).toBe("rp-main-v13");
    expect(created.thresholds).toEqual(THRESHOLDS);

    const replay = await postGate(body, pmCookie);
    expect(replay.status).toBe(200);
    const replayed = (await replay.json()) as { gate_run_id: string };
    expect(replayed.gate_run_id).toBe(created.gate_run_id);

    const rows = await db.select({ id: gateRuns.id }).from(gateRuns);
    expect(rows.filter((row) => row.id === created.gate_run_id)).toHaveLength(1);
  });

  it("rejects a materially different payload for the same key with 409", async () => {
    const body = requestBody();
    const first = await postGate(body, pmCookie);
    expect(first.status).toBe(201);

    const conflict = await postGate(
      { ...body, callback_url: "https://rulepilot.example.com/hook" },
      pmCookie,
    );
    expect(conflict.status).toBe(409);
    expect(((await conflict.json()) as { error: string }).error).toBe(
      "idempotency_conflict",
    );
  });

  it("validates the request body and hides cross-tenant projects", async () => {
    const invalid = await postGate({ mode: "fast_llm" }, pmCookie);
    expect(invalid.status).toBe(400);
    expect(((await invalid.json()) as { error: string }).error).toBe(
      "invalid_request",
    );

    expect((await postGate(requestBody(), outsiderCookie)).status).toBe(404);
  });

  it("returns 422 llm_calibration_required without persisting a gate", async () => {
    const bareProject = crypto.randomUUID();
    await db
      .insert(projects)
      .values({ id: bareProject, tenantId, name: "uncalibrated gates" });
    const before = await db.select({ id: gateRuns.id }).from(gateRuns);

    const response = await postGate(
      requestBody({ mode: "fast_llm" }),
      pmCookie,
      bareProject,
    );
    expect(response.status).toBe(422);
    expect(((await response.json()) as { error: string }).error).toBe(
      "llm_calibration_required",
    );
    const after = await db.select({ id: gateRuns.id }).from(gateRuns);
    expect(after).toHaveLength(before.length);
  });

  it("accepts fast_llm when the project has a calibrated configuration", async () => {
    const calibratedProject = crypto.randomUUID();
    await db
      .insert(projects)
      .values({ id: calibratedProject, tenantId, name: "calibrated gates" });
    await makeCalibratedConfig(calibratedProject);

    const response = await postGate(
      requestBody({ mode: "fast_llm" }),
      pmCookie,
      calibratedProject,
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { gate_run_id: string; mode: string };
    expect(body.mode).toBe("fast_llm");
    expect(body.gate_run_id).toMatch(/^gate_/);
  });
});

describe("GET /projects/:id/gates", () => {
  it("paginates the project's gates newest first", async () => {
    const listProject = crypto.randomUUID();
    await db
      .insert(projects)
      .values({ id: listProject, tenantId, name: "gate list" });
    const first = await seedGate({
      projectId: listProject,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    });
    const second = await seedGate({
      projectId: listProject,
      createdAt: new Date("2026-01-02T00:00:00Z"),
    });
    const third = await seedGate({
      projectId: listProject,
      createdAt: new Date("2026-01-03T00:00:00Z"),
    });

    const page = await SELF.fetch(
      `${BASE}/api/projects/${listProject}/gates?page=2&page_size=2`,
      { headers: { cookie: pmCookie } },
    );
    expect(page.status).toBe(200);
    const body = (await page.json()) as {
      items: Array<{ gate_run_id: string }>;
      total: number;
      page: number;
      page_size: number;
    };
    expect(body.total).toBe(3);
    expect(body.page).toBe(2);
    expect(body.page_size).toBe(2);
    expect(body.items.map((item) => item.gate_run_id)).toEqual([first]);

    const firstPage = await SELF.fetch(
      `${BASE}/api/projects/${listProject}/gates?page=1&page_size=2`,
      { headers: { cookie: pmCookie } },
    );
    const firstBody = (await firstPage.json()) as {
      items: Array<{ gate_run_id: string }>;
    };
    expect(firstBody.items.map((item) => item.gate_run_id)).toEqual([
      third,
      second,
    ]);
  });

  it("hides another tenant's project", async () => {
    const response = await SELF.fetch(
      `${BASE}/api/projects/${projectId}/gates`,
      { headers: { cookie: outsiderCookie } },
    );
    expect(response.status).toBe(404);
  });
});

describe("GET /gates/:gate_run_id", () => {
  it("returns every contract detail field", async () => {
    const gateRunId = await seedGate({ projectId });
    const response = await SELF.fetch(`${BASE}/api/gates/${gateRunId}`, {
      headers: { cookie: pmCookie },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      gate_run_id: gateRunId,
      project_id: projectId,
      mode: "fast_llm",
      status: "completed",
      verdict: "fail",
      source_ref: {
        system: "rulepilot",
        ruleset_id: "rs_main",
        ruleset_version: "rp-main-v13",
      },
      thresholds: THRESHOLDS,
      failed_checks: ["max_ndcg_drop"],
      metrics: expect.objectContaining({
        k: 10,
        ndcg_delta: -0.1,
      }),
      regressed_queries: expect.arrayContaining([
        expect.objectContaining({ query_id: "q1", delta: -0.1 }),
      ]),
    });
    expect(typeof body.completed_at).toBe("string");
    expect(body).toHaveProperty("baseline_round_id");
    expect(body).toHaveProperty("candidate_round_id");
  });

  it("returns 404 for a gate belonging to another tenant", async () => {
    const gateRunId = await seedGate({ projectId });
    const response = await SELF.fetch(`${BASE}/api/gates/${gateRunId}`, {
      headers: { cookie: outsiderCookie },
    });
    expect(response.status).toBe(404);
    expect(((await response.json()) as { error: string }).error).toBe("not_found");
  });

  it("requires authentication", async () => {
    const gateRunId = await seedGate({ projectId });
    const response = await SELF.fetch(`${BASE}/api/gates/${gateRunId}`);
    expect(response.status).toBe(401);
  });
});
