import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "../src/index";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("rounds", () => {
  it("builds round, metrics, and compare URLs", async () => {
    const fetchMock = vi.fn().mockImplementation(() => jsonResponse({}));
    const client = createClient({ baseUrl: "https://qj.example", token: "t", fetch: fetchMock });

    await client.rounds.metrics("r1", { k: [5, 10], perQuery: true, relevanceThreshold: 2 });
    await client.rounds.compare("a", "b", { k: 10 });
    await client.rounds.start("r1");

    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://qj.example/v1/rounds/r1/metrics?k=5%2C10&relevance_threshold=2&per_query=1",
    );
    expect(fetchMock.mock.calls[1][0]).toBe("https://qj.example/v1/rounds/a/compare/b?k=10");
    expect(fetchMock.mock.calls[2][1].method).toBe("POST");
    expect(fetchMock.mock.calls[2][0]).toBe("https://qj.example/v1/rounds/r1/start");
  });

  it("maps gain, weight, and perQuery=false without emitting extra params", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    const client = createClient({ baseUrl: "https://qj.example", token: "t", fetch: fetchMock });

    await client.rounds.metrics("r1", { gain: "linear", weight: "none", perQuery: false });

    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://qj.example/v1/rounds/r1/metrics?gain=linear&weight=none",
    );
  });

  it("omits the metrics query string when options are omitted", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    const client = createClient({ baseUrl: "https://qj.example", token: "t", fetch: fetchMock });

    await client.rounds.metrics("r1");

    expect(fetchMock.mock.calls[0][0]).toBe("https://qj.example/v1/rounds/r1/metrics");
  });

  it("omits k when compare is called without options", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    const client = createClient({ baseUrl: "https://qj.example", token: "t", fetch: fetchMock });

    await client.rounds.compare("a", "b");

    expect(fetchMock.mock.calls[0][0]).toBe("https://qj.example/v1/rounds/a/compare/b");
  });

  it("lists rounds under a project with pagination", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ rounds: [] }));
    const client = createClient({ baseUrl: "https://qj.example", token: "t", fetch: fetchMock });

    await client.rounds.list("p1", { page: 2, page_size: 50 });

    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://qj.example/v1/projects/p1/rounds?page=2&page_size=50",
    );
    expect(fetchMock.mock.calls[0][1].method).toBe("GET");
  });

  it("reads one round and its progress", async () => {
    const fetchMock = vi.fn().mockImplementation(() => jsonResponse({ id: "r1" }));
    const client = createClient({ baseUrl: "https://qj.example", token: "t", fetch: fetchMock });

    await client.rounds.get("r1");
    await client.rounds.progress("r1");

    expect(fetchMock.mock.calls[0][0]).toBe("https://qj.example/v1/rounds/r1");
    expect(fetchMock.mock.calls[1][0]).toBe("https://qj.example/v1/rounds/r1/progress");
  });

  it("creates a round with a JSON body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ round: { id: "r1" } }, 201));
    const client = createClient({ baseUrl: "https://qj.example", token: "t", fetch: fetchMock });

    await client.rounds.create("p1", { name: "Round A", top_n: 20 });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://qj.example/v1/projects/p1/rounds");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ name: "Round A", top_n: 20 }));
  });

  it("encodes ids used in round paths", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    const client = createClient({ baseUrl: "https://qj.example", token: "t", fetch: fetchMock });

    await client.rounds.get("r/1");

    expect(fetchMock.mock.calls[0][0]).toBe("https://qj.example/v1/rounds/r%2F1");
  });

  it("fetches low-score queries with optional filters", async () => {
    const fetchMock = vi.fn().mockImplementation(() => jsonResponse({ queries: [] }));
    const client = createClient({ baseUrl: "https://qj.example", token: "t", fetch: fetchMock });

    await client.rounds.lowScoreQueries("r1", { maxScore: 1.5, limit: 20 });
    await client.rounds.lowScoreQueries("r1");

    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://qj.example/v1/rounds/r1/low-score-queries?max_score=1.5&limit=20",
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      "https://qj.example/v1/rounds/r1/low-score-queries",
    );
  });

  it("returns low-score reasons and zero_result from the response", async () => {
    const report = {
      round_id: "r1",
      max_score: 1.5,
      limit: 20,
      total: 1,
      queries: [
        {
          query_id: "q1",
          query: "apple",
          avg_score: 0.5,
          top_k_items: [],
          reasons: ["标题不相关"],
          zero_result: true,
          error_tags: ["zero_result"],
          daily_pv: null,
        },
      ],
    };
    const fetchMock = vi.fn().mockImplementation(() => jsonResponse(report));
    const client = createClient({ baseUrl: "https://qj.example", token: "t", fetch: fetchMock });

    await expect(client.rounds.lowScoreQueries("r1")).resolves.toEqual(report);
  });

  it("diffs two rounds under their project", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    const client = createClient({ baseUrl: "https://qj.example", token: "t", fetch: fetchMock });

    await client.rounds.diff("p1", "a/1", "b/2");

    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://qj.example/v1/projects/p1/rounds/diff?base_round_id=a%2F1&target_round_id=b%2F2",
    );
  });
});

describe("webhooks", () => {
  it("lists, creates, updates, and deletes project webhooks", async () => {
    const fetchMock = vi.fn().mockImplementation(() => jsonResponse({}));
    const client = createClient({ baseUrl: "https://qj.example", token: "t", fetch: fetchMock });

    await client.webhooks.list("p1");
    await client.webhooks.create("p1", {
      url: "https://caseloop.example.com/hook",
      secret: "0123456789abcdef",
    });
    await client.webhooks.update("p1", "w1", { enabled: false });
    await client.webhooks.delete("p1", "w1");

    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://qj.example/v1/projects/p1/webhooks",
    );
    const createCall = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(createCall[0]).toBe("https://qj.example/v1/projects/p1/webhooks");
    expect(createCall[1].method).toBe("POST");
    expect(createCall[1].body).toBe(
      JSON.stringify({
        url: "https://caseloop.example.com/hook",
        secret: "0123456789abcdef",
      }),
    );
    const updateCall = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(updateCall[0]).toBe("https://qj.example/v1/projects/p1/webhooks/w1");
    expect(updateCall[1].method).toBe("PATCH");
    expect(updateCall[1].body).toBe(JSON.stringify({ enabled: false }));
    const deleteCall = fetchMock.mock.calls[3] as [string, RequestInit];
    expect(deleteCall[0]).toBe("https://qj.example/v1/projects/p1/webhooks/w1");
    expect(deleteCall[1].method).toBe("DELETE");
  });
});

describe("performance", () => {
  it("fetches the performance report with optional filters", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ raters: [] }));
    const client = createClient({ baseUrl: "https://qj.example", token: "t", fetch: fetchMock });

    await client.performance.get("p1", { from: "1", to: "2", round_id: "r1" });

    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://qj.example/v1/projects/p1/performance?from=1&to=2&round_id=r1",
    );
    expect(fetchMock.mock.calls[0][1].method).toBe("GET");
  });

  it("omits the performance query string when no filters are given", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ raters: [] }));
    const client = createClient({ baseUrl: "https://qj.example", token: "t", fetch: fetchMock });

    await client.performance.get("p1");

    expect(fetchMock.mock.calls[0][0]).toBe("https://qj.example/v1/projects/p1/performance");
  });
});
