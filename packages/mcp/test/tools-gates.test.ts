import { describe, expect, it } from "vitest";
import { z } from "zod";
import { gatesTools } from "../src/tools/gates.js";
import type { ToolDef } from "../src/tools/types.js";
import { fakeClient, totalCalls } from "./fake-client.js";

const shape = { gates: ["create", "get"] } as const;

function findTool(name: string): ToolDef {
  const tool = gatesTools.find((candidate) => candidate.name === name);
  if (!tool) {
    throw new Error(`missing tool: ${name}`);
  }
  return tool;
}

const SOURCE_REF = {
  system: "rulepilot",
  ruleset_id: "rs_main",
  ruleset_version: "rp-main-v13",
};

const THRESHOLDS = {
  max_ndcg_drop: 0.01,
  max_single_query_drop: 0.15,
  max_zero_result_rate_increase: 0.005,
  min_improved_target_queries_ratio: 0.5,
};

const QUERIES = [
  {
    query: "iphone16pro",
    role: "target",
    baseline_items: [
      { rank: 1, product_id: "sku_991", title: "手机壳", category: "配件" },
    ],
    candidate_items: [
      { rank: 1, product_id: "sku_16p", title: "Apple iPhone 16 Pro 256G" },
    ],
  },
];

describe("gatesTools resource calls", () => {
  it("create_regression_gate passes the replay payload through", async () => {
    const { client, mocks } = fakeClient(shape);
    const args = {
      project_id: "p1",
      idempotency_key: "rp-main-v13-gate-01",
      source_ref: SOURCE_REF,
      mode: "fast_llm",
      thresholds: THRESHOLDS,
      callback_url: "https://rulepilot.example.com/hook",
      queries: QUERIES,
    };

    const result = await findTool("create_regression_gate").handler(client, args);

    expect(mocks.gates!.create).toHaveBeenCalledTimes(1);
    expect(mocks.gates!.create).toHaveBeenCalledWith("p1", {
      idempotency_key: "rp-main-v13-gate-01",
      source_ref: SOURCE_REF,
      mode: "fast_llm",
      thresholds: THRESHOLDS,
      callback_url: "https://rulepilot.example.com/hook",
      queries: QUERIES,
    });
    expect(totalCalls(mocks)).toBe(1);
    expect(result).toEqual({ ok: true });
  });

  it("get_regression_gate forwards the gate run id raw", async () => {
    const { client, mocks } = fakeClient(shape);
    const result = await findTool("get_regression_gate").handler(client, {
      gate_run_id: "gate/1?#",
    });

    expect(mocks.gates!.get).toHaveBeenCalledWith("gate/1?#");
    expect(totalCalls(mocks)).toBe(1);
    expect(result).toEqual({ ok: true });
  });

  it("exports exactly the two gate tools in table order", () => {
    expect(gatesTools.map((tool) => tool.name)).toEqual([
      "create_regression_gate",
      "get_regression_gate",
    ]);
  });
});

describe("gatesTools schemas", () => {
  it("accepts a full contract payload and optional baseline round", () => {
    const schema = z.object(findTool("create_regression_gate").schema);
    expect(
      schema.safeParse({
        project_id: "p1",
        idempotency_key: "k1",
        source_ref: SOURCE_REF,
        mode: "fast_llm",
        thresholds: THRESHOLDS,
        queries: QUERIES,
      }).success,
    ).toBe(true);
    expect(
      schema.safeParse({
        project_id: "p1",
        idempotency_key: "k1",
        source_ref: SOURCE_REF,
        mode: "hybrid_async",
        baseline_round_id: "r1",
        queries: QUERIES,
      }).success,
    ).toBe(true);
  });

  it("requires project, key, source_ref, mode, and a non-empty query list", () => {
    const schema = z.object(findTool("create_regression_gate").schema);
    expect(schema.safeParse({}).success).toBe(false);
    expect(
      schema.safeParse({
        project_id: "p1",
        idempotency_key: "k1",
        source_ref: SOURCE_REF,
        mode: "fast_llm",
        queries: [],
      }).success,
    ).toBe(false);
    expect(
      schema.safeParse({
        project_id: "p1",
        idempotency_key: "k1",
        source_ref: { system: "rulepilot" },
        mode: "fast_llm",
        queries: QUERIES,
      }).success,
    ).toBe(false);
  });

  it("rejects unknown mode/role and out-of-range thresholds", () => {
    const schema = z.object(findTool("create_regression_gate").schema);
    const base = {
      project_id: "p1",
      idempotency_key: "k1",
      source_ref: SOURCE_REF,
      queries: QUERIES,
    };
    expect(schema.safeParse({ ...base, mode: "manual" }).success).toBe(false);
    expect(
      schema.safeParse({
        ...base,
        mode: "fast_llm",
        queries: [{ ...QUERIES[0], role: "control" }],
      }).success,
    ).toBe(false);
    expect(
      schema.safeParse({
        ...base,
        mode: "fast_llm",
        thresholds: { ...THRESHOLDS, max_ndcg_drop: 1.5 },
      }).success,
    ).toBe(false);
    expect(
      schema.safeParse({
        ...base,
        mode: "fast_llm",
        queries: [{ ...QUERIES[0], baseline_items: [{ rank: 0, product_id: "x", title: "x" }] }],
      }).success,
    ).toBe(false);
  });

  it("get_regression_gate requires a non-empty gate_run_id", () => {
    const schema = z.object(findTool("get_regression_gate").schema);
    expect(schema.safeParse({ gate_run_id: "g1" }).success).toBe(true);
    expect(schema.safeParse({ gate_run_id: "" }).success).toBe(false);
    expect(schema.safeParse({}).success).toBe(false);
  });
});

describe("gatesTools descriptions", () => {
  it("states role requirements and the verdict/error contract", () => {
    const create = findTool("create_regression_gate").description;
    expect(create).toMatch(/tenant_admin or project_manager/i);
    expect(create).toMatch(/idempotent/i);
    expect(create).toMatch(/llm_calibration_required/);
    expect(create).toMatch(/pass|fail|inconclusive/);

    const get = findTool("get_regression_gate").description;
    expect(get).toMatch(/tenant_admin or project_manager/i);
    expect(get).toMatch(/404/);
  });
});
