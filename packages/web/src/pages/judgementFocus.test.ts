import { createApp, nextTick } from "vue";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

vi.mock("vue-router", () => ({
  useRoute: () => ({ params: { id: "p1" }, query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

import { api } from "../api/client";
import { i18n } from "../i18n";
import ArbitrationPage from "./ArbitrationPage.vue";

const apiMock = vi.mocked(api);
const PROJECT = {
  id: "p1",
  gradingConfig: { levels: 4 },
  symptomTagsConfig: { enabled: false, require_below_grade: null, tags: [] },
};
const CASE = {
  pair_id: "pair1",
  query: { text: "苹果16" },
  product: null,
  judgments: [
    { label: "A" as const, grade: 0, reason: "类目不符" },
    { label: "B" as const, grade: 3, reason: null },
  ],
  grading: { levels: 4 },
};

beforeEach(() => {
  apiMock.mockReset();
  document.body.innerHTML = "";
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("arbitration judgement panel focus", () => {
  it("keeps focus after choosing a grade and focuses the reason on Enter", async () => {
    apiMock.mockImplementation((path: string) => {
      if (path === "/api/projects/p1/arbitration/next") return Promise.resolve({ case: CASE });
      if (path === "/api/projects/p1") return Promise.resolve(PROJECT);
      return Promise.reject(new Error(`unexpected api call: ${path}`));
    });
    setActivePinia(createPinia());
    const el = document.createElement("div");
    document.body.appendChild(el);
    const app = createApp(ArbitrationPage);
    app.use(i18n);
    app.use(ElementPlus);
    app.mount(el);

    await vi.waitFor(() => expect(el.querySelectorAll(".grade-scale__button")).toHaveLength(4));
    const panelHeads = [...el.querySelectorAll(".qj-panel-head")].map((head) => head.textContent ?? "");
    expect(panelHeads.some((head) => head.includes("待仲裁样本"))).toBe(true);
    expect(panelHeads.some((head) => head.includes("终裁面板"))).toBe(true);
    el.querySelector<HTMLButtonElement>(".grade-scale__button")!.click();
    await nextTick();
    await nextTick();

    const textarea = el.querySelector<HTMLTextAreaElement>("textarea");
    expect(textarea).not.toBeNull();
    expect(document.activeElement).not.toBe(textarea);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await nextTick();
    await nextTick();
    expect(document.activeElement).toBe(textarea);
    app.unmount();
  });

  it("can change the arbitration grade with digits before focusing the reason", async () => {
    apiMock.mockImplementation((path: string) => {
      if (path === "/api/projects/p1/arbitration/next") return Promise.resolve({ case: CASE });
      if (path === "/api/projects/p1") return Promise.resolve(PROJECT);
      return Promise.reject(new Error(`unexpected api call: ${path}`));
    });
    setActivePinia(createPinia());
    const el = document.createElement("div");
    document.body.appendChild(el);
    const app = createApp(ArbitrationPage);
    app.use(i18n);
    app.use(ElementPlus);
    app.mount(el);

    await vi.waitFor(() => expect(el.querySelectorAll(".grade-scale__button")).toHaveLength(4));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "0" }));
    await nextTick();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "3" }));
    await nextTick();

    const buttons = [...el.querySelectorAll<HTMLButtonElement>(".grade-scale__button")];
    expect(buttons[3]?.classList.contains("is-selected")).toBe(true);
    expect(document.activeElement).not.toBe(el.querySelector("textarea"));
    app.unmount();
  });
});
