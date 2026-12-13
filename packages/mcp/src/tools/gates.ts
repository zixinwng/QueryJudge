import { z } from "zod";
import type { ApiClient } from "../client.js";
import type { ToolDef } from "./types.js";

/** Path parameters arrive snake_cased; the api-client resource encodes them. */
function argId(args: Record<string, unknown>, key: string): string {
  return String(args[key]);
}

/** Same-name body pass-through; undefined optional fields stay omitted. */
function pickBody(
  args: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const key of keys) {
    if (args[key] !== undefined) {
      body[key] = args[key];
    }
  }
  return body;
}

const projectId = z.string().min(1).describe("Project id.");
const gateRunId = z.string().min(1).describe("Gate run id (`gate_…`).");

const sourceRefSchema = z
  .object({
    system: z.string().min(1).describe("Calling system, for example rulepilot."),
    ruleset_id: z.string().min(1).describe("Ruleset logical id."),
    ruleset_version: z
      .string()
      .min(1)
      .describe("Immutable ruleset version, for example rp-main-v13."),
    cluster_ids: z.array(z.string().min(1)).optional().describe("Optional cluster ids."),
  })
  .strict();

const thresholdSchema = z
  .object({
    max_ndcg_drop: z.number().min(0).max(1).optional(),
    max_single_query_drop: z.number().min(0).max(1).optional(),
    max_zero_result_rate_increase: z.number().min(0).max(1).optional(),
    min_improved_target_queries_ratio: z.number().min(0).max(1).optional(),
  })
  .strict();

const gateItemSchema = z
  .object({
    rank: z.number().int().min(1).describe("1-based rank on this side."),
    product_id: z.string().min(1),
    title: z.string().min(1),
    category: z.string().nullable().optional(),
    image_url: z.string().nullable().optional(),
    price: z.union([z.string(), z.number()]).nullable().optional(),
    attrs: z.unknown().optional(),
  })
  .strict();

const gateQuerySchema = z
  .object({
    query: z.string().min(1).describe("Raw query text."),
    role: z.enum(["target", "guardrail"]).describe("Target or guardrail query."),
    baseline_items: z.array(gateItemSchema).optional(),
    candidate_items: z.array(gateItemSchema).optional(),
  })
  .strict();

export const gatesTools: ToolDef[] = [
  {
    name: "create_regression_gate",
    description:
      "Create an offline regression gate comparing a candidate result set with a baseline round or inline baseline items. Requires tenant_admin or project_manager. Required: project_id, idempotency_key (unique per project), source_ref { system, ruleset_id, ruleset_version, cluster_ids? }, mode (\"fast_llm\" | \"hybrid_async\"), and queries[] (role \"target\" | \"guardrail\", baseline_items?, candidate_items?). Optional: baseline_round_id, thresholds, callback_url. Idempotent: replaying the same key and payload returns the original gate_run_id; a materially different payload is 409 idempotency_conflict. fast_llm needs a calibration-passed llm_cascade/llm_panel config and otherwise returns 422 llm_calibration_required. The verdict is pass, fail, or inconclusive. Returns the gate record with gate_run_id, status, verdict, source_ref, metrics, failed_checks, and regressed_queries.",
    schema: {
      project_id: projectId,
      idempotency_key: z
        .string()
        .min(1)
        .max(200)
        .describe("Caller-generated key, unique per project."),
      source_ref: sourceRefSchema,
      mode: z
        .enum(["fast_llm", "hybrid_async"])
        .describe("fast_llm (calibrated LLM) or hybrid_async (human/LLM review)."),
      baseline_round_id: z
        .string()
        .min(1)
        .optional()
        .describe("Existing done round used as the baseline; inline items are ignored."),
      thresholds: thresholdSchema.optional(),
      callback_url: z
        .string()
        .url()
        .optional()
        .describe("Optional http(s) callback for gate.completed."),
      queries: z
        .array(gateQuerySchema)
        .min(1)
        .describe("Queries with their baseline/candidate result lists."),
    },
    handler: (client: ApiClient, args) =>
      client.gates.create(
        argId(args, "project_id"),
        pickBody(args, [
          "idempotency_key",
          "source_ref",
          "mode",
          "baseline_round_id",
          "thresholds",
          "callback_url",
          "queries",
        ]) as unknown as Parameters<ApiClient["gates"]["create"]>[1],
      ),
  },
  {
    name: "get_regression_gate",
    description:
      "Fetch one offline regression gate by gate_run_id, including mode, status, verdict, source_ref, baseline_round_id, candidate_round_id, thresholds, metrics, failed_checks, regressed_queries, and completed_at. Requires tenant_admin or project_manager. A gate belonging to another tenant is a 404 not_found.",
    schema: { gate_run_id: gateRunId },
    handler: (client: ApiClient, args) =>
      client.gates.get(argId(args, "gate_run_id")),
  },
];
