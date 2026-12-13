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

const pushMock = vi.hoisted(() => vi.fn());

vi.mock("vue-router", () => ({
  useRoute: () => ({ params: { id: "p1", gateId: "g1" }, query: {} }),
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
}));

import { api } from "../api/client";
import { i18n } from "../i18n";
import GateDetailPage from "./GateDetailPage.vue";
import GatesPage from "./GatesPage.vue";

const apiMock = vi.mocked(api);

const GATE = {
  gate_run_id: "g1",
  project_id: "p1",
  mode: "fast_llm",
  status: "completed",
  verdict: "fail",
  source_ref: {
    system: "rulepilot",
    ruleset_id: "rs_main",
    ruleset_version: "rp-main-v13",
  },
  baseline_round_id: "rnd_base",
  candidate_round_id: "rnd_cand",
  thresholds: {
    max_ndcg_drop: 0.01,
    max_single_query_drop: 0.15,
    max_zero_result_rate_increase: 0.005,
    min_improved_target_queries_ratio: 0.5,
  },
  metrics: {
    k: 10,
    baseline_ndcg: 0.712,
    candidate_ndcg: 0.758,
    ndcg_delta: 0.046,
    zero_result_rate_delta: -0.012,
    target_improved_ratio: 0.85,
    regressed_query_count: 1,
  },
  failed_checks: ["max_single_query_drop"],
  regressed_queries: [
    {
      query_id: "q1",
      query: "iphone16pro",
      role: "target",
      base_score: 0.9,
      target_score: 0.2,
      delta: -0.7,
    },
  ],
  callback_url: null,
  callback_status: null,
  error_code: null,
  completed_at: "2026-12-13T06:05:00Z",
  created_at: "2026-12-13T06:00:00Z",
  updated_at: "2026-12-13T06:05:00Z",
};

function mount(page: Component): HTMLElement {
  setActivePinia(createPinia());
  const el = document.createElement("div");
  document.body.appendChild(el);
  const app = createApp(page);
  app.use(i18n);
  app.use(ElementPlus);
  app.mount(el);
  return el;
}

function findButton(el: HTMLElement, label: string): HTMLButtonElement {
  const button = [...el.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) =>
      candidate.textContent?.trim() === label && !candidate.closest(".hidden-columns"),
  );
  expect(button, `button ${label}`).not.toBeUndefined();
  return button!;
}

beforeEach(() => {
  apiMock.mockReset();
  pushMock.mockReset();
  localStorage.clear();
  document.body.innerHTML = "";
});

describe("GatesPage", () => {
  it("lists gates with verdict badges and the ruleset version", async () => {
    apiMock.mockResolvedValue({ items: [GATE], total: 1, page: 1, page_size: 20 });
    const el = mount(GatesPage);

    await vi.waitFor(() => expect(el.textContent).toContain("rp-main-v13"));
    expect(el.textContent).toContain("未通过");
    expect(el.textContent).toContain("快速 LLM");
    expect(el.textContent).toContain("1 个门禁");
    expect(apiMock).toHaveBeenCalledWith("/api/projects/p1/gates?page=1&page_size=20");
  });

  it("opens the detail page from a row", async () => {
    apiMock.mockResolvedValue({ items: [GATE], total: 1, page: 1, page_size: 20 });
    const el = mount(GatesPage);

    await vi.waitFor(() => expect(el.querySelector(".gate-row")).not.toBeNull());
    el.querySelector<HTMLElement>(".gate-row")?.click();

    expect(pushMock).toHaveBeenCalledWith("/projects/p1/gates/g1");
  });

  it("renders the empty and error states", async () => {
    apiMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, page_size: 20 });
    const emptyEl = mount(GatesPage);
    await vi.waitFor(() => expect(emptyEl.textContent).toContain("暂无门禁运行"));

    apiMock.mockRejectedValueOnce(new Error("boom"));
    const errorEl = mount(GatesPage);
    await vi.waitFor(() => expect(errorEl.textContent).toContain("门禁加载失败"));
  });
});

describe("GateDetailPage", () => {
  it("renders metrics, every threshold result, and regressed queries", async () => {
    apiMock.mockResolvedValue(GATE);
    const el = mount(GateDetailPage);

    await vi.waitFor(() => expect(el.textContent).toContain("rp-main-v13"));
    expect(el.textContent).toContain("未通过");
    expect(el.textContent).toContain("0.7580");
    expect(el.textContent).toContain("最大 NDCG 平均降幅");
    expect(el.textContent).toContain("单查询最大降幅");
    expect(el.textContent).toContain("iphone16pro");
    expect(el.textContent).toContain("-0.7000");

    const rows = [...el.querySelectorAll<HTMLElement>(".threshold-row")];
    const singleDrop = rows.find((row) => row.textContent?.includes("单查询最大降幅"));
    const aggregate = rows.find((row) => row.textContent?.includes("最大 NDCG 平均降幅"));
    expect(singleDrop?.textContent).toContain("未通过");
    expect(aggregate?.textContent).toContain("通过");
  });

  it("stores an approval note separately without changing the verdict", async () => {
    apiMock.mockResolvedValue(GATE);
    const el = mount(GateDetailPage);

    await vi.waitFor(() => expect(el.querySelector(".approval-note")).not.toBeNull());
    const verdictBefore = el.querySelector(".gate-verdict")?.textContent;

    const note = el.querySelector<HTMLTextAreaElement>(".approval-note textarea")!;
    note.value = "已确认回退来自实验性排序，允许上线";
    note.dispatchEvent(new Event("input"));
    await nextTick();
    findButton(el, "保存备注").click();

    await vi.waitFor(() =>
      expect(localStorage.getItem("qj:gateNote:g1")).toBe(
        "已确认回退来自实验性排序，允许上线",
      ),
    );
    expect(el.querySelector(".gate-verdict")?.textContent).toBe(verdictBefore);
    expect(el.textContent).toContain("备注不会改变算法判定");
  });

  it("shows a load error for a missing gate", async () => {
    apiMock.mockRejectedValue(new Error("404"));
    const el = mount(GateDetailPage);

    await vi.waitFor(() => expect(el.textContent).toContain("门禁加载失败"));
  });
});
