import { and, eq } from "drizzle-orm";
import { auditLog } from "../audit/log";
import {
  CredentialError,
  decryptCredential,
  loadCredentialKey,
} from "../crypto/credentials";
import type { QueryDb } from "../db/database";
import { evalRounds, gateRuns, projects, projectWebhooks } from "../db/schema";
import { findLowScoreQueries } from "../judging/low-score";
import type { CoreConfig } from "../runtime/services";

/**
 * Best-effort signed webhook delivery (CONTRACTS §2/§3.1/§3.4).
 *
 * Every request carries the standard `x-searchlab-*` headers plus the legacy
 * `x-qj-*` set, each delivery gets a fresh delivery id, and the timeout is
 * 5s. Failures are audited and never thrown into the producer: a committed
 * round/gate is never rolled back because a consumer was unreachable.
 */
const DELIVERY_TIMEOUT_MS = 5_000;
const LOW_SCORE_MAX = 1.5;

let fetchImpl: typeof fetch = fetch;

/** Test-only seam: replaces the fetch used by the dispatcher. Pass null to
 *  restore the global fetch. */
export function setWebhookFetchImpl(impl: typeof fetch | null): void {
  fetchImpl = impl ?? fetch;
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function signature(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(body),
  );
  return `sha256=${hex(new Uint8Array(digest))}`;
}

/** Parses a webhook's `events_json`. Empty/malformed values fall back to the
 *  historical `["round.completed"]` subscription. */
export function webhookEvents(eventsJson: string | null | undefined): string[] {
  if (!eventsJson) return ["round.completed"];
  try {
    const parsed: unknown = JSON.parse(eventsJson);
    if (!Array.isArray(parsed)) return ["round.completed"];
    const events = parsed.filter(
      (value): value is string => typeof value === "string" && value !== "",
    );
    return events.length > 0 ? events : ["round.completed"];
  } catch {
    return ["round.completed"];
  }
}

export function webhookSubscribesTo(
  eventsJson: string | null | undefined,
  event: string,
): boolean {
  return webhookEvents(eventsJson).includes(event);
}

export interface WebhookEndpoint {
  id: string;
  projectId: string;
  url: string;
  secret: string;
  eventsJson: string;
}

export interface WebhookDeliveryOutcome {
  delivered: boolean;
  status: number | null;
  delivery_id: string;
  error?: string;
}

async function credentialKey(
  config: Pick<CoreConfig, "credentialKey">,
): Promise<CryptoKey | null> {
  try {
    return await loadCredentialKey({ CREDENTIAL_KEY: config.credentialKey });
  } catch {
    return null;
  }
}

async function recordFailure(
  db: QueryDb,
  tenantId: string,
  hook: WebhookEndpoint,
  event: string,
  deliveryId: string,
  detail: Record<string, unknown>,
): Promise<void> {
  await auditLog(db, {
    tenantId,
    projectId: hook.projectId,
    action: "webhook.delivery_failed",
    entity: "project_webhook",
    entityId: hook.id,
    detail: { event, delivery_id: deliveryId, ...detail },
  });
}

/**
 * Sends one event to one endpoint. Never throws; a failure is audited and
 * returned in the outcome so callers can report test-endpoint results.
 */
export async function deliverWebhook(
  db: QueryDb,
  config: Pick<CoreConfig, "credentialKey">,
  tenantId: string,
  hook: WebhookEndpoint,
  event: string,
  payload: unknown,
): Promise<WebhookDeliveryOutcome> {
  const deliveryId = crypto.randomUUID();
  const key = await credentialKey(config);
  if (!key) {
    await recordFailure(db, tenantId, hook, event, deliveryId, {
      error: "encryption_not_configured",
    });
    return {
      delivered: false,
      status: null,
      delivery_id: deliveryId,
      error: "encryption_not_configured",
    };
  }

  let secret: string;
  try {
    secret = await decryptCredential(key, hook.secret);
  } catch (error) {
    const message =
      error instanceof CredentialError ? "secret_decryption_failed" : "secret_decryption_failed";
    await recordFailure(db, tenantId, hook, event, deliveryId, {
      error: message,
    });
    return {
      delivered: false,
      status: null,
      delivery_id: deliveryId,
      error: message,
    };
  }

  const body = JSON.stringify(payload);
  const signatureValue = await signature(secret, body);
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-searchlab-event": event,
    "x-searchlab-signature": signatureValue,
    "x-searchlab-delivery-id": deliveryId,
    // Legacy QueryJudge consumer compatibility: the same body and HMAC.
    "x-qj-event": event,
    "x-qj-signature": signatureValue,
    "x-qj-delivery-id": deliveryId,
  };

  try {
    const response = await fetchImpl(hook.url, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
    });
    if (!response.ok) {
      await recordFailure(db, tenantId, hook, event, deliveryId, {
        status: response.status,
      });
      return {
        delivered: false,
        status: response.status,
        delivery_id: deliveryId,
      };
    }
    return { delivered: true, status: response.status, delivery_id: deliveryId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await recordFailure(db, tenantId, hook, event, deliveryId, {
      error: message.slice(0, 500),
    });
    return {
      delivered: false,
      status: null,
      delivery_id: deliveryId,
      error: message.slice(0, 500),
    };
  }
}

export async function dispatchRoundCompletedWebhooks(
  db: QueryDb,
  config: Pick<CoreConfig, "credentialKey">,
  roundId: string,
): Promise<void> {
  const roundRows = await db
    .select({
      id: evalRounds.id,
      projectId: evalRounds.projectId,
      querySetId: evalRounds.querySetId,
      tenantId: projects.tenantId,
    })
    .from(evalRounds)
    .innerJoin(projects, eq(evalRounds.projectId, projects.id))
    .where(eq(evalRounds.id, roundId))
    .limit(1);
  const round = roundRows[0];
  if (!round) return;

  const hooks = await db
    .select()
    .from(projectWebhooks)
    .where(
      and(
        eq(projectWebhooks.projectId, round.projectId),
        eq(projectWebhooks.enabled, 1),
      ),
    );
  const subscribed = hooks.filter((hook) =>
    webhookSubscribesTo(hook.eventsJson, "round.completed"),
  );
  if (subscribed.length === 0) return;

  const lowScore = await findLowScoreQueries(db, round, {
    maxScore: LOW_SCORE_MAX,
    limit: 0,
    topK: 0,
    relevanceThreshold: 1,
  });

  const payload = {
    event: "round.completed",
    project_id: round.projectId,
    round_id: round.id,
    completed_at: new Date().toISOString(),
    low_score_max_score: LOW_SCORE_MAX,
    low_score_query_count: lowScore.total,
  };

  await Promise.allSettled(
    subscribed.map((hook) =>
      deliverWebhook(
        db,
        config,
        round.tenantId,
        hook,
        "round.completed",
        payload,
      ),
    ),
  );
}

export interface GateDispatchOutcome {
  attempted: number;
  delivered: number;
  failed: number;
  outcomes: WebhookDeliveryOutcome[];
}

function parseJson<T>(raw: string | null, fallback: T): T {
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function dispatchGateCompletedWebhooks(
  db: QueryDb,
  config: Pick<CoreConfig, "credentialKey">,
  gateRunId: string,
): Promise<GateDispatchOutcome> {
  const gateRows = await db
    .select()
    .from(gateRuns)
    .where(eq(gateRuns.id, gateRunId))
    .limit(1);
  const gate = gateRows[0];
  if (!gate) return { attempted: 0, delivered: 0, failed: 0, outcomes: [] };

  const hooks = await db
    .select()
    .from(projectWebhooks)
    .where(
      and(
        eq(projectWebhooks.projectId, gate.projectId),
        eq(projectWebhooks.enabled, 1),
      ),
    );
  const subscribed = hooks.filter((hook) =>
    webhookSubscribesTo(hook.eventsJson, "gate.completed"),
  );
  if (subscribed.length === 0) {
    return { attempted: 0, delivered: 0, failed: 0, outcomes: [] };
  }

  const payload = {
    event: "gate.completed",
    gate_run_id: gate.id,
    round_id: gate.candidateRoundId,
    status: gate.status,
    mode: gate.mode,
    verdict: gate.verdict,
    source_ref: parseJson(gate.sourceRefJson, {}),
    metrics: parseJson(gate.metricsJson, null),
    failed_checks: parseJson(gate.failedChecksJson, []),
    regressed_queries: parseJson(gate.regressedQueriesJson, []),
    completed_at: gate.completedAt ? gate.completedAt.toISOString() : null,
  };

  const outcomes = await Promise.all(
    subscribed.map((hook) =>
      deliverWebhook(
        db,
        config,
        gate.tenantId,
        hook,
        "gate.completed",
        payload,
      ),
    ),
  );
  return {
    attempted: outcomes.length,
    delivered: outcomes.filter((outcome) => outcome.delivered).length,
    failed: outcomes.filter((outcome) => !outcome.delivered).length,
    outcomes,
  };
}
