import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  GateCreateBody,
  GateRecord,
  GatesResource,
  QueryJudgeClient,
} from "@queryjudge/api-client";
import { ApiError } from "@queryjudge/api-client";
import { describe, expect, it } from "vitest";
import {
  EXIT_OK,
  EXIT_RUNTIME,
  EXIT_USAGE,
  main,
  type CliDeps,
} from "../src/main";

const EXIT_FAIL = 1;
const EXIT_INCONCLUSIVE = 2;

function gate(id: string, overrides: Partial<GateRecord> = {}): GateRecord {
  return {
    gate_run_id: id,
    project_id: "p1",
    mode: "fast_llm",
    status: "running",
    verdict: null,
    source_ref: {
      system: "rulepilot",
      ruleset_id: "rs_main",
      ruleset_version: "rp-main-v13",
    },
    baseline_round_id: null,
    candidate_round_id: null,
    thresholds: {
      max_ndcg_drop: 0.01,
      max_single_query_drop: 0.15,
      max_zero_result_rate_increase: 0.005,
      min_improved_target_queries_ratio: 0.5,
    },
    metrics: null,
    failed_checks: [],
    regressed_queries: [],
    completed_at: null,
    created_at: "2026-12-13T00:00:00.000Z",
    updated_at: "2026-12-13T00:00:00.000Z",
    ...overrides,
  };
}

interface FakeGates {
  create?: (projectId: string, body: GateCreateBody) => Promise<GateRecord>;
  get?: (gateRunId: string) => Promise<GateRecord>;
}

function fakeClient(overrides: FakeGates): QueryJudgeClient {
  const unexpected = (name: string) => async () => {
    throw new Error(`unexpected gates.${name} call`);
  };
  const gates = {
    create: overrides.create ?? unexpected("create"),
    get: overrides.get ?? unexpected("get"),
  } as unknown as GatesResource;
  return { gates } as unknown as QueryJudgeClient;
}

function virtualClock() {
  let current = 0;
  return {
    now: () => current,
    sleep: async (ms: number) => {
      current += ms;
    },
  };
}

function harness(client: QueryJudgeClient) {
  const out: string[] = [];
  const err: string[] = [];
  const clock = virtualClock();
  const deps: Partial<CliDeps> = {
    env: {},
    home: "/nonexistent/qj-cli-test",
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
    now: clock.now,
    sleep: clock.sleep,
    client,
  };
  return {
    run: (argv: string[]) => main(argv, deps),
    out,
    err,
  };
}

function replayFile(body: unknown): string {
  const dir = mkdtempSync(join(tmpdir(), "qj-gate-"));
  const path = join(dir, "replay.json");
  writeFileSync(path, JSON.stringify(body));
  return path;
}

const REPLAY = {
  idempotency_key: "rp-main-v13-gate-01",
  source_ref: {
    system: "rulepilot",
    ruleset_id: "rs_main",
    ruleset_version: "rp-main-v13",
  },
  thresholds: {
    max_ndcg_drop: 0.01,
    max_single_query_drop: 0.15,
    max_zero_result_rate_increase: 0.005,
    min_improved_target_queries_ratio: 0.5,
  },
  queries: [
    {
      query: "iphone16pro",
      role: "target",
      baseline_items: [],
      candidate_items: [],
    },
  ],
};

describe("qj gate run", () => {
  it("creates a hybrid gate without waiting and prints its status", async () => {
    let received: GateCreateBody | undefined;
    const client = fakeClient({
      create: async (projectId, body) => {
        received = body;
        return gate("gate_1", {
          mode: "hybrid_async",
          status: "running",
        });
      },
    });
    const h = harness(client);

    const code = await h.run([
      "gate",
      "run",
      "--project",
      "p1",
      "--file",
      replayFile(REPLAY),
      "--mode",
      "hybrid_async",
    ]);

    expect(code).toBe(EXIT_OK);
    expect(received?.mode).toBe("hybrid_async");
    expect(received?.idempotency_key).toBe("rp-main-v13-gate-01");
    expect(received?.queries).toHaveLength(1);
    expect(h.out.join("")).toBe("gate gate_1 running\n");
  });

  it("polls --wait and maps pass to exit 0", async () => {
    let reads = 0;
    const client = fakeClient({
      create: async () => gate("gate_1"),
      get: async () => {
        reads += 1;
        return reads === 1
          ? gate("gate_1", { status: "running" })
          : gate("gate_1", {
              status: "completed",
              verdict: "pass",
              completed_at: "2026-12-13T00:05:00.000Z",
              metrics: {
                k: 10,
                baseline_ndcg: 0.7,
                candidate_ndcg: 0.8,
                ndcg_delta: 0.1,
                zero_result_rate_delta: 0,
                target_improved_ratio: 1,
                regressed_query_count: 0,
              },
            });
      },
    });
    const h = harness(client);

    const code = await h.run([
      "gate",
      "run",
      "--project",
      "p1",
      "--file",
      replayFile(REPLAY),
      "--mode",
      "fast_llm",
      "--wait",
      "--timeout",
      "60",
      "--interval",
      "5",
    ]);

    expect(code).toBe(EXIT_OK);
    expect(h.out.join("")).toBe("gate gate_1 completed verdict=pass\n");
  });

  it("maps fail to exit 1 and inconclusive to exit 2", async () => {
    for (const [verdict, expected] of [
      ["fail", EXIT_FAIL],
      ["inconclusive", EXIT_INCONCLUSIVE],
    ] as const) {
      const client = fakeClient({
        create: async () =>
          gate("gate_1", {
            status: "completed",
            verdict,
            completed_at: "2026-12-13T00:05:00.000Z",
          }),
      });
      const h = harness(client);
      const code = await h.run([
        "gate",
        "run",
        "--project",
        "p1",
        "--file",
        replayFile(REPLAY),
        "--mode",
        "hybrid_async",
        "--wait",
      ]);
      expect(code).toBe(expected);
      expect(h.out.join("")).toContain(`verdict=${verdict}`);
    }
  });

  it("emits machine-readable JSON on --json", async () => {
    const client = fakeClient({
      create: async () => gate("gate_1", { mode: "hybrid_async" }),
    });
    const h = harness(client);

    const code = await h.run([
      "gate",
      "run",
      "--project",
      "p1",
      "--file",
      replayFile(REPLAY),
      "--mode",
      "hybrid_async",
      "--json",
    ]);

    expect(code).toBe(EXIT_OK);
    expect(JSON.parse(h.out.join(""))).toEqual({
      gate_run_id: "gate_1",
      status: "running",
      verdict: null,
    });
  });

  it("requires --project, --file, and --mode", async () => {
    const client = fakeClient({});
    const h = harness(client);

    expect(await h.run(["gate", "run"])).toBe(EXIT_USAGE);
    expect(await h.run(["gate", "run", "--project", "p1"])).toBe(EXIT_USAGE);
    expect(
      await h.run([
        "gate",
        "run",
        "--project",
        "p1",
        "--file",
        replayFile(REPLAY),
      ]),
    ).toBe(EXIT_USAGE);
    expect(h.err.join("")).toContain("--mode");
  });

  it("maps an API error to a runtime exit code without leaking the token", async () => {
    const client = fakeClient({
      create: async () => {
        throw new ApiError(422, "llm_calibration_required");
      },
    });
    const h = harness(client);

    const code = await h.run([
      "gate",
      "run",
      "--project",
      "p1",
      "--file",
      replayFile(REPLAY),
      "--mode",
      "fast_llm",
    ]);

    expect(code).toBe(EXIT_RUNTIME);
    expect(h.err.join("")).toContain("llm_calibration_required");
  });
});

describe("qj gate status", () => {
  it("prints a detail line and supports --json", async () => {
    const client = fakeClient({
      get: async () =>
        gate("gate_1", {
          status: "completed",
          verdict: "fail",
          source_ref: {
            system: "rulepilot",
            ruleset_id: "rs_main",
            ruleset_version: "rp-main-v13",
          },
          failed_checks: ["max_ndcg_drop"],
        }),
    });
    const h = harness(client);

    expect(await h.run(["gate", "status", "gate_1"])).toBe(EXIT_OK);
    const output = h.out.join("");
    expect(output).toContain("gate gate_1 completed");
    expect(output).toContain("verdict=fail");
    expect(output).toContain("ruleset=rp-main-v13");

    const jsonHarness = harness(client);
    expect(
      await jsonHarness.run(["gate", "status", "gate_1", "--json"]),
    ).toBe(EXIT_OK);
    expect(JSON.parse(jsonHarness.out.join(""))).toMatchObject({
      gate_run_id: "gate_1",
      status: "completed",
      verdict: "fail",
      failed_checks: ["max_ndcg_drop"],
    });
  });

  it("requires a gate run id", async () => {
    const h = harness(fakeClient({}));
    expect(await h.run(["gate", "status"])).toBe(EXIT_USAGE);
    expect(h.err.join("")).toContain("<gate-run-id>");
  });
});
