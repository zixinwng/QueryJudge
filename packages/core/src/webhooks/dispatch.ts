import { and, eq } from "drizzle-orm";
import {
  CredentialError,
  decryptCredential,
  loadCredentialKey,
} from "../crypto/credentials";
import type { QueryDb } from "../db/database";
import { evalRounds, projectWebhooks } from "../db/schema";
import { findLowScoreQueries } from "../judging/low-score";
import type { CoreConfig } from "../runtime/services";

/**
 * Best-effort round.completed webhook delivery (downstream-export change).
 *
 * Payload: `{ event, project_id, round_id, completed_at,
 * low_score_query_count }` where a low-score query is one whose round-average
 * relevance grade is <= 1.5 (the low-score endpoint's default). The body is
 * signed with HMAC-SHA256 over the exact bytes sent (`X-QJ-Signature:
 * sha256=<hex>`), and the version is announced via `X-QJ-Event`.
 *
 * Delivery never throws into the round transition: every failure (missing
 * CREDENTIAL_KEY, undecryptable secret, timeout, non-2xx) is logged and
 * swallowed. Timeout is 5s per webhook.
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
    })
    .from(evalRounds)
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
  if (hooks.length === 0) return;

  let credentialKey: CryptoKey | null;
  try {
    credentialKey = await loadCredentialKey({
      CREDENTIAL_KEY: config.credentialKey,
    });
  } catch {
    credentialKey = null;
  }
  if (!credentialKey) {
    console.error(
      `webhook dispatch skipped for round ${roundId}: CREDENTIAL_KEY is not configured`,
    );
    return;
  }

  const lowScore = await findLowScoreQueries(
    db,
    round,
    {
      maxScore: LOW_SCORE_MAX,
      limit: 0,
      topK: 0,
      relevanceThreshold: 1,
    },
  );

  const body = JSON.stringify({
    event: "round.completed",
    project_id: round.projectId,
    round_id: round.id,
    completed_at: new Date().toISOString(),
    low_score_max_score: LOW_SCORE_MAX,
    low_score_query_count: lowScore.total,
  });

  await Promise.allSettled(
    hooks.map(async (hook) => {
      try {
        const secret = await decryptCredential(credentialKey, hook.secret);
        const response = await fetchImpl(hook.url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-qj-event": "round.completed",
            "x-qj-signature": await signature(secret, body),
          },
          body,
          signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
        });
        if (!response.ok) {
          console.error(
            `webhook delivery failed (round=${roundId}, hook=${hook.id}): HTTP ${response.status}`,
          );
        }
      } catch (error) {
        if (error instanceof CredentialError) {
          console.error(
            `webhook delivery failed (round=${roundId}, hook=${hook.id}): stored secret could not be decrypted`,
          );
        } else {
          console.error(
            `webhook delivery failed (round=${roundId}, hook=${hook.id}):`,
            error,
          );
        }
      }
    }),
  );
}
