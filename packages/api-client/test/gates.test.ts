import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "../src/index";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function mockClient() {
  const fetchMock = vi.fn().mockImplementation(() => jsonResponse({}));
  const client = createClient({
    baseUrl: "https://qj.example",
    token: "t",
    fetch: fetchMock,
  });
  return { client, fetchMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("gates resource", () => {
  it("creates a gate, lists the project's gates, and reads one", async () => {
    const { client, fetchMock } = mockClient();
    const body = {
      idempotency_key: "rp-main-v13-gate-01",
      source_ref: {
        system: "rulepilot",
        ruleset_id: "rs_main",
        ruleset_version: "rp-main-v13",
      },
      mode: "fast_llm",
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
    } as const;

    await client.gates.create("p1", body);
    await client.gates.list("p1", { page: 2, page_size: 10 });
    await client.gates.get("gate_1");

    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "https://qj.example/v1/projects/p1/gates",
      "https://qj.example/v1/projects/p1/gates?page=2&page_size=10",
      "https://qj.example/v1/gates/gate_1",
    ]);
    expect(fetchMock.mock.calls.map((call) => call[1].method)).toEqual([
      "POST",
      "GET",
      "GET",
    ]);
    expect(fetchMock.mock.calls[0][1].body).toBe(JSON.stringify(body));
  });

  it("encodes path ids", async () => {
    const { client, fetchMock } = mockClient();
    await client.gates.list("p/1", { page: 1 });
    await client.gates.get("gate/1");
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://qj.example/v1/projects/p%2F1/gates?page=1",
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      "https://qj.example/v1/gates/gate%2F1",
    );
  });
});

describe("webhook events and test delivery", () => {
  it("passes events on create/update and posts the test endpoint", async () => {
    const { client, fetchMock } = mockClient();
    await client.webhooks.create("p1", {
      url: "https://consumer.example.com/hook",
      events: ["round.completed", "gate.completed"],
    });
    await client.webhooks.update("p1", "w1", { events: ["gate.completed"] });
    await client.webhooks.test("p1", "w1");

    const [createCall, updateCall, testCall] = fetchMock.mock.calls as Array<
      [string, RequestInit]
    >;
    expect(createCall[0]).toBe("https://qj.example/v1/projects/p1/webhooks");
    expect(createCall[1].body).toBe(
      JSON.stringify({
        url: "https://consumer.example.com/hook",
        events: ["round.completed", "gate.completed"],
      }),
    );
    expect(updateCall[0]).toBe("https://qj.example/v1/projects/p1/webhooks/w1");
    expect(updateCall[1].body).toBe(JSON.stringify({ events: ["gate.completed"] }));
    expect(testCall[0]).toBe(
      "https://qj.example/v1/projects/p1/webhooks/w1/test",
    );
    expect(testCall[1].method).toBe("POST");
  });
});

describe("low-score contract fields", () => {
  it("sends cursor/tag filters and types the extended response", async () => {
    const { client, fetchMock } = mockClient();
    await client.rounds.lowScoreQueries("r1", {
      maxScore: 1.5,
      limit: 20,
      cursor: "abc",
      symptomTag: "brand_model_mismatch",
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://qj.example/v1/rounds/r1/low-score-queries?max_score=1.5&limit=20&cursor=abc&symptom_tag=brand_model_mismatch",
    );
  });
});
