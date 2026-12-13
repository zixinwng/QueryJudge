import { describe, expect, it } from "vitest";
import {
  evaluateGateVerdict,
  isCalibrationPassed,
  pickCalibratedJudging,
  type GateSideData,
} from "../src/gates/engine";
import type { GateQueryMeta, GateThresholds } from "../src/gates/types";

const thresholds: GateThresholds = {
  max_ndcg_drop: 0.01,
  max_single_query_drop: 0.15,
  max_zero_result_rate_increase: 0.005,
  min_improved_target_queries_ratio: 0.5,
};

function side(
  perQuery: Record<string, number>,
  pairs: Record<string, number>,
  overall: number | null,
): GateSideData {
  return {
    overallNdcg: overall,
    perQuery: new Map(Object.entries(perQuery)),
    pairCountByQuery: new Map(Object.entries(pairs)),
  };
}

const queries: GateQueryMeta[] = [
  { query_id: "q1", query: "iphone16pro", role: "target" },
  { query_id: "q2", query: "iphone case", role: "target" },
  { query_id: "q3", query: "guardrail", role: "guardrail" },
];

describe("evaluateGateVerdict", () => {
  it("passes when every threshold is satisfied at the inclusive boundary", () => {
    const result = evaluateGateVerdict({
      queries,
      baseline: side(
        { q1: 0.5, q2: 0.6, q3: 0.8 },
        { q1: 1, q2: 1, q3: 1 },
        0.7,
      ),
      // delta exactly -0.01 (inclusive), improved q1 by 0.1, q2 equal,
      // guardrail drops exactly 0.15 (inclusive).
      candidate: side(
        { q1: 0.6, q2: 0.6, q3: 0.65 },
        { q1: 1, q2: 1, q3: 1 },
        0.69,
      ),
      thresholds,
    });
    expect(result.verdict).toBe("pass");
    expect(result.failedChecks).toEqual([]);
    expect(result.metrics.ndcg_delta).toBeCloseTo(-0.01, 10);
    // Only q1 improved; q2 is not improved.
    expect(result.metrics.target_improved_ratio).toBeCloseTo(0.5, 10);
    expect(result.metrics.regressed_query_count).toBe(1);
    expect(result.regressedQueries[0]).toMatchObject({
      query_id: "q3",
      role: "guardrail",
    });
  });

  it("fails when one target query drops beyond max_single_query_drop", () => {
    const result = evaluateGateVerdict({
      queries,
      baseline: side(
        { q1: 0.5, q2: 0.9, q3: 1 },
        { q1: 1, q2: 1, q3: 1 },
        0.8,
      ),
      candidate: side(
        { q1: 0.7, q2: 0.7, q3: 1 },
        { q1: 1, q2: 1, q3: 1 },
        0.8,
      ),
      thresholds,
    });
    expect(result.verdict).toBe("fail");
    expect(result.failedChecks).toContain("max_single_query_drop");
    expect(result.regressedQueries).toHaveLength(1);
    const regressed = result.regressedQueries[0];
    expect(regressed).toMatchObject({
      query_id: "q2",
      query: "iphone case",
      role: "target",
      base_score: 0.9,
      target_score: 0.7,
    });
    expect(regressed.delta).toBeCloseTo(-0.2, 10);
  });

  it("fails the ratio check when too few target queries improve", () => {
    const result = evaluateGateVerdict({
      queries: queries.filter((query) => query.role === "target"),
      baseline: side({ q1: 0.5, q2: 0.5 }, { q1: 1, q2: 1 }, 0.5),
      candidate: side({ q1: 0.6, q2: 0.5 }, { q1: 1, q2: 1 }, 0.55),
      thresholds: { ...thresholds, min_improved_target_queries_ratio: 0.75 },
    });
    expect(result.verdict).toBe("fail");
    expect(result.failedChecks).toEqual(["min_improved_target_queries_ratio"]);
    expect(result.metrics.target_improved_ratio).toBeCloseTo(0.5, 10);
  });

  it("is inconclusive when no target query is evaluable", () => {
    const result = evaluateGateVerdict({
      queries: [
        { query_id: "q3", query: "guardrail", role: "guardrail" },
      ],
      baseline: side({ q3: 1 }, { q3: 1 }, 1),
      candidate: side({ q3: 1 }, { q3: 1 }, 1),
      thresholds,
    });
    expect(result.verdict).toBe("inconclusive");
    expect(result.failedChecks).toContain("insufficient_data");
    expect(result.metrics.target_improved_ratio).toBeNull();
  });

  it("computes the zero-result rate delta over the gate query universe", () => {
    const result = evaluateGateVerdict({
      queries,
      baseline: side({ q1: 0.5, q2: 0.5, q3: 1 }, { q1: 1, q2: 1, q3: 1 }, 0.7),
      candidate: side({ q1: 0.5, q2: 0.5 }, { q1: 1, q2: 1 }, 0.5),
      thresholds: { ...thresholds, min_improved_target_queries_ratio: 0 },
    });
    expect(result.metrics.zero_result_rate_delta).toBeCloseTo(1 / 3, 10);
    expect(result.failedChecks).toContain("max_zero_result_rate_increase");
  });
});

describe("calibrated LLM predicate", () => {
  const config = { id: "c1", enabled: 1, promptVersion: 3 };

  it("requires a done run at the current prompt version with kappa >= threshold", () => {
    expect(
      isCalibrationPassed(config, { kappa: 0.6, promptVersion: 3 }, 0.6),
    ).toBe(true);
    expect(
      isCalibrationPassed(config, { kappa: 0.59, promptVersion: 3 }, 0.6),
    ).toBe(false);
    expect(
      isCalibrationPassed(config, { kappa: 0.9, promptVersion: 2 }, 0.6),
    ).toBe(false);
    expect(isCalibrationPassed(config, null, 0.6)).toBe(false);
    expect(
      isCalibrationPassed(
        { ...config, enabled: 0 },
        { kappa: 0.9, promptVersion: 3 },
        0.6,
      ),
    ).toBe(false);
  });

  it("prefers cascade and caps at two configs ordered by kappa", () => {
    expect(pickCalibratedJudging([])).toBeNull();
    expect(
      pickCalibratedJudging([
        { configId: "low", kappa: 0.61 },
        { configId: "high", kappa: 0.9 },
        { configId: "mid", kappa: 0.7 },
      ]),
    ).toEqual({ mode: "llm_cascade", llm_config_ids: ["high", "mid"] });
    expect(
      pickCalibratedJudging([{ configId: "only", kappa: 0.7 }]),
    ).toEqual({ mode: "llm_cascade", llm_config_ids: ["only"] });
  });
});
