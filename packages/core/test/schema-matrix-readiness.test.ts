import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  gateRuns,
  projectWebhooks,
  projects,
} from "../src/db/schema";
import type { Database } from "../src/db/database";
import { isUniqueViolation } from "../src/db/dialect";
import { DEFAULT_SYMPTOM_TAGS_CONFIG } from "../src/judging/symptom-tags";
import { applyD1Migrations, createDb, env } from "./helpers";
import type { Env } from "./helpers";

interface ColumnInfo {
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
}

async function columnsOf(db: Database, table: string): Promise<ColumnInfo[]> {
  return db.allSql<ColumnInfo>(sql.raw(`PRAGMA table_info("${table}")`));
}

describe("matrix-readiness schema", () => {
  it("adds the symptom/events columns with contract defaults", async () => {
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
    const db = createDb(env as unknown as Env);

    expect((await columnsOf(db, "projects")).map((c) => c.name)).toContain(
      "symptom_tags_config",
    );
    expect((await columnsOf(db, "judgments")).map((c) => c.name)).toContain(
      "symptom_tags_json",
    );
    expect((await columnsOf(db, "gold_labels")).map((c) => c.name)).toContain(
      "symptom_tags_json",
    );
    expect((await columnsOf(db, "project_webhooks")).map((c) => c.name)).toContain(
      "events_json",
    );

    const tenantId = crypto.randomUUID();
    const projectId = crypto.randomUUID();
    await db.insert(projects).values({ id: projectId, tenantId, name: "schema" });
    const [project] = await db
      .select()
      .from(projects)
      .where(sql`${projects.id} = ${projectId}`);
    expect(JSON.parse(project.symptomTagsConfig)).toEqual(
      DEFAULT_SYMPTOM_TAGS_CONFIG,
    );

    await db.insert(projectWebhooks).values({
      id: crypto.randomUUID(),
      projectId,
      url: "https://example.com/hook",
      secret: "enc:v1:x:y",
    });
    const hooks = await db.select().from(projectWebhooks);
    expect(JSON.parse(hooks[0].eventsJson)).toEqual(["round.completed"]);
  });

  it("stores gate_runs with the contract fields and scoped unique index", async () => {
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
    const db = createDb(env as unknown as Env);

    const columnNames = (await columnsOf(db, "gate_runs")).map((c) => c.name);
    for (const name of [
      "id",
      "tenant_id",
      "project_id",
      "idempotency_key",
      "mode",
      "status",
      "verdict",
      "source_ref_json",
      "baseline_round_id",
      "candidate_round_id",
      "thresholds_json",
      "metrics_json",
      "failed_checks_json",
      "regressed_queries_json",
      "callback_url",
      "callback_status",
      "error_code",
      "created_at",
      "updated_at",
      "completed_at",
    ]) {
      expect(columnNames).toContain(name);
    }

    const tenantId = crypto.randomUUID();
    const projectId = crypto.randomUUID();
    await db.insert(projects).values({ id: projectId, tenantId, name: "gates" });
    const base = {
      tenantId,
      projectId,
      idempotencyKey: "rp-main-v13-gate-01",
      mode: "fast_llm" as const,
      sourceRefJson: "{}",
      thresholdsJson: "{}",
    };
    await db.insert(gateRuns).values({ id: "gate_1", ...base });
    let duplicate: unknown;
    try {
      await db.insert(gateRuns).values({ id: "gate_2", ...base });
    } catch (error) {
      duplicate = error;
    }
    expect(isUniqueViolation(duplicate, "gate_runs.idempotency")).toBe(true);

    // The same idempotency key is reusable in another project.
    const otherProjectId = crypto.randomUUID();
    await db
      .insert(projects)
      .values({ id: otherProjectId, tenantId, name: "gates other" });
    await db
      .insert(gateRuns)
      .values({ id: "gate_3", ...base, projectId: otherProjectId });

    const [row] = await db
      .select()
      .from(gateRuns)
      .where(sql`${gateRuns.id} = 'gate_1'`);
    expect(row).toMatchObject({
      id: "gate_1",
      status: "queued",
      verdict: null,
      failedChecksJson: "[]",
      regressedQueriesJson: "[]",
    });
    expect(row.createdAt).toBeInstanceOf(Date);
    expect(row.updatedAt).toBeInstanceOf(Date);
  });
});
