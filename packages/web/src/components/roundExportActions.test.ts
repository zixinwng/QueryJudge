import { createApp, nextTick, type Component } from "vue";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/client", () => ({
  api: vi.fn(),
  ApiError: class ApiError extends Error {
    constructor(
      public readonly status: number,
      public readonly code: string,
    ) {
      super(code);
      this.name = "ApiError";
    }
  },
}));

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { api } from "../api/client";
import RoundCompare from "../components/RoundCompare.vue";
import RoundReport from "../components/RoundReport.vue";
import { i18n } from "../i18n";
import { useAuthStore } from "../stores/auth";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const apiMock = vi.mocked(api);

const METRICS = {
  round_id: "r1",
  status: "done",
  graded_pairs: 10,
  total_pairs: 10,
  ks: [10],
  gain: "exp",
  weight: "frequency",
  relevance_threshold: 1,
  overall: {
    ndcg: { "10": 0.5 },
    precision: { "10": 0.5 },
    mrr: { "10": 0.5 },
  },
  by_category: {},
  by_query_type: {},
  coverage: {
    reused: 0,
    human_agreed: 4,
    human_llm: 0,
    llm: 6,
    arbitration: 0,
    resample_overturns: 0,
  },
};

const PROJECT = {
  id: "p1",
  name: "商城搜索",
  gradingConfig: { levels: 4 },
  fingerprintFields: ["title"],
  dispatchConfig: {},
  qcConfig: {},
  symptomTagsConfig: {
    enabled: true,
    require_below_grade: null,
    tags: [
      { key: "category_mismatch", label: "类目不符" },
      { key: "price_mismatch", label: "价格不符" },
    ],
  },
  createdAt: "2026-12-01T00:00:00.000Z",
};

const LOW_SCORE = {
  round_id: "r1",
  max_score: 1.5,
  limit: 200,
  total: 2,
  next_cursor: null,
  queries: [
    {
      query_id: "q1",
      query: "苹果16",
      query_hash: "hash-1",
      avg_score: 0.5,
      zero_result: false,
      error_tags: ["low_relevance"],
      symptom_tags: ["category_mismatch"],
      reasons: ["首位是手机壳"],
      daily_pv: 120,
      top_k_items: [],
    },
    {
      query_id: "q2",
      query: "苹果16 价格",
      query_hash: "hash-2",
      avg_score: 1,
      zero_result: false,
      error_tags: [],
      symptom_tags: ["category_mismatch", "price_mismatch"],
      reasons: [],
      daily_pv: 30,
      top_k_items: [],
    },
  ],
};

function mount(page: Component): HTMLElement {
  const pinia = createPinia();
  setActivePinia(pinia);
  useAuthStore().user = {
    id: "u1",
    email: "a@b.com",
    name: "A",
    roles: ["project_manager"],
  };
  const el = document.createElement("div");
  document.body.appendChild(el);
  const app = createApp(page, { roundId: "r1", projectId: "p1" });
  app.use(pinia);
  app.use(i18n);
  app.use(ElementPlus);
  app.mount(el);
  return el;
}

function findButton(el: HTMLElement, label: string): HTMLButtonElement {
  const button = [...el.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  expect(button, `button ${label}`).not.toBeUndefined();
  return button!;
}

beforeEach(() => {
  apiMock.mockReset();
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("RoundReport symptom distribution and exports", () => {
  it("shows counts and shares per tag for the low-score queries", async () => {
    apiMock.mockImplementation((path: string) => {
      if (path.startsWith("/api/rounds/r1/metrics")) return Promise.resolve(METRICS);
      if (path === "/api/projects/p1/rounds") return Promise.resolve({ rounds: [] });
      if (path === "/api/projects/p1") return Promise.resolve(PROJECT);
      if (path.startsWith("/api/rounds/r1/low-score-queries")) return Promise.resolve(LOW_SCORE);
      return Promise.reject(new Error(`unexpected api call: ${path}`));
    });

    const el = mount(RoundReport);

    await vi.waitFor(() =>
      expect(el.querySelector('.symptom-distribution-row[data-tag="category_mismatch"]')).not.toBeNull(),
    );
    const category = el.querySelector('.symptom-distribution-row[data-tag="category_mismatch"]');
    const price = el.querySelector('.symptom-distribution-row[data-tag="price_mismatch"]');
    expect(category?.textContent).toContain("类目不符");
    expect(category?.textContent).toContain("2");
    expect(category?.textContent).toContain("100%");
    expect(price?.textContent).toContain("1");
    expect(price?.textContent).toContain("50%");
    expect(el.querySelector(".symptom-filter")).not.toBeNull();
  });

  it("follows the low-score cursor before computing the distribution", async () => {
    const page1 = {
      ...LOW_SCORE,
      next_cursor: "cursor-1",
      queries: [LOW_SCORE.queries[0]],
    };
    const page2 = {
      ...LOW_SCORE,
      next_cursor: null,
      queries: [LOW_SCORE.queries[1]],
    };
    let lowScoreCalls = 0;
    apiMock.mockImplementation((path: string) => {
      if (path.startsWith("/api/rounds/r1/metrics")) return Promise.resolve(METRICS);
      if (path === "/api/projects/p1/rounds") return Promise.resolve({ rounds: [] });
      if (path === "/api/projects/p1") return Promise.resolve(PROJECT);
      if (path.startsWith("/api/rounds/r1/low-score-queries")) {
        lowScoreCalls += 1;
        return Promise.resolve(path.includes("cursor=cursor-1") ? page2 : page1);
      }
      return Promise.reject(new Error(`unexpected api call: ${path}`));
    });

    const el = mount(RoundReport);

    await vi.waitFor(() =>
      expect(el.querySelector('.symptom-distribution-row[data-tag="category_mismatch"]')).not.toBeNull(),
    );
    expect(lowScoreCalls).toBe(2);
    expect(
      el.querySelector('.symptom-distribution-row[data-tag="category_mismatch"]')?.textContent,
    ).toContain("2");
    expect(
      el.querySelector('.symptom-distribution-row[data-tag="price_mismatch"]'),
    ).not.toBeNull();
  });

  it("downloads the filtered payload as JSON and CSV", async () => {
    apiMock.mockImplementation((path: string) => {
      if (path.startsWith("/api/rounds/r1/metrics")) return Promise.resolve(METRICS);
      if (path === "/api/projects/p1/rounds") return Promise.resolve({ rounds: [] });
      if (path === "/api/projects/p1") return Promise.resolve(PROJECT);
      if (path.startsWith("/api/rounds/r1/low-score-queries")) return Promise.resolve(LOW_SCORE);
      return Promise.reject(new Error(`unexpected api call: ${path}`));
    });
    const createObjectURL = vi.fn(() => "blob:mock");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const el = mount(RoundReport);
    await vi.waitFor(() => expect(el.querySelector(".symptom-distribution-row")).not.toBeNull());

    findButton(el, "导出 JSON").click();
    await nextTick();
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);

    await vi.waitFor(() => expect(findButton(el, "导出 CSV")).not.toBeUndefined());
    findButton(el, "导出 CSV").click();
    await nextTick();
    expect(createObjectURL).toHaveBeenCalledTimes(2);
  });

  it("passes the selected tag through the API filter and diff exports reuse the diff endpoint", () => {
    const report = read("src/components/RoundReport.vue");
    expect(report).toContain('params.set("symptom_tag"');
    expect(report).toContain("buildLowScoreCsv");
    expect(report).toContain("downloadText");

    const compare = read("src/components/RoundCompare.vue");
    expect(compare).toContain("/rounds/diff");
    expect(compare).toContain("downloadText");
    expect(compare).toContain("page.roundDetail.compare.diffExport");
  });
});
