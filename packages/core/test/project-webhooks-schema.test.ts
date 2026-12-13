import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { projectWebhooks, projects, tenants } from "../src/db/schema";
import { applyD1Migrations, createDb, env } from "./helpers";
import type { Env } from "./helpers";

/** The downstream-export change adds a project-scoped webhook table. The
 *  migration must create it with enabled=1 / timestamps by default so the
 *  create route can insert the minimum shape. */
beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

describe("project_webhooks schema", () => {
  it("stores a webhook with defaults and reads it back", async () => {
    const db = createDb(env as unknown as Env);
    const tenantId = crypto.randomUUID();
    await db.insert(tenants).values({ id: tenantId, name: "webhook schema" });
    const projectId = crypto.randomUUID();
    await db.insert(projects).values({
      id: projectId,
      tenantId,
      name: "webhook project",
    });

    const id = crypto.randomUUID();
    await db.insert(projectWebhooks).values({
      id,
      projectId,
      url: "https://caseloop.example.com/hooks/queryjudge",
      secret: "enc:v1:iv:ciphertext",
    });

    const [row] = await db
      .select()
      .from(projectWebhooks)
      .where(eq(projectWebhooks.id, id));
    expect(row).toBeDefined();
    expect(row.projectId).toBe(projectId);
    expect(row.enabled).toBe(1);
    expect(row.createdAt).toBeInstanceOf(Date);
    expect(row.updatedAt).toBeInstanceOf(Date);
  });
});
