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

vi.mock("vue-router", () => ({
  useRoute: () => ({ params: { id: "p1" }, query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

import { api } from "../api/client";
import { i18n } from "../i18n";
import ArbitrationPage from "./ArbitrationPage.vue";
import RatingPage from "./RatingPage.vue";

const apiMock = vi.mocked(api);

const SYMPTOM_CONFIG = {
  enabled: true,
  require_below_grade: null,
  tags: [
    { key: "category_mismatch", label: "类目不符" },
    { key: "price_mismatch", label: "价格不符" },
  ],
};

const PROJECT = {
  id: "p1",
  name: "商城搜索",
  gradingConfig: { levels: 4 },
  fingerprintFields: ["title"],
  dispatchConfig: {},
  qcConfig: {},
  symptomTagsConfig: SYMPTOM_CONFIG,
  createdAt: "2026-12-01T00:00:00.000Z",
};

const TASK = {
  assignment_id: "a1",
  pair: { id: "pair1", rank: 1 },
  query: { text: "苹果16" },
  product: {
    title: "适用苹果16手机壳",
    category: "配件",
    image_url: null,
    price: 29,
    attrs: null,
  },
  grading: { levels: 4 },
};

const CASE = {
  pair_id: "pair1",
  query: { text: "苹果16" },
  product: {
    title: "Apple iPhone 16",
    category: "手机",
    image_url: null,
    price: 5999,
    attrs: null,
  },
  judgments: [
    { label: "A" as const, grade: 0, reason: "类目不符" },
    { label: "B" as const, grade: 3, reason: null },
  ],
  grading: { levels: 4 },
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

function gradeButtons(el: HTMLElement): HTMLButtonElement[] {
  return [...el.querySelectorAll<HTMLButtonElement>(".grade-scale__button")];
}

function chips(el: HTMLElement): HTMLButtonElement[] {
  return [...el.querySelectorAll<HTMLButtonElement>(".symptom-tag-chip")];
}

function typeReason(el: HTMLElement, value: string): void {
  const textarea = el.querySelector<HTMLTextAreaElement>("textarea");
  expect(textarea).not.toBeNull();
  textarea!.value = value;
  textarea!.dispatchEvent(new Event("input"));
}

function submitBody(): Record<string, unknown> {
  const call = apiMock.mock.calls.find(
    ([path, options]) =>
      String(path).endsWith("/submit") &&
      (options as RequestInit | undefined)?.method === "POST",
  );
  expect(call).not.toBeUndefined();
  return JSON.parse(String((call![1] as RequestInit).body)) as Record<string, unknown>;
}

beforeEach(() => {
  apiMock.mockReset();
  document.body.innerHTML = "";
});

describe("rating console symptom chips", () => {
  it("shows chips below the threshold and submits the selected keys", async () => {
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (path === "/api/projects/p1/tasks/next") return Promise.resolve({ task: TASK });
      if (path === "/api/projects/p1") return Promise.resolve(PROJECT);
      if (path === "/api/tasks/a1/submit" && options?.method === "POST") return Promise.resolve({});
      return Promise.reject(new Error(`unexpected api call: ${path}`));
    });

    const el = mount(RatingPage);
    await vi.waitFor(() => expect(gradeButtons(el)).toHaveLength(4));

    gradeButtons(el)[1]?.click();
    await nextTick();
    await vi.waitFor(() => expect(chips(el)).toHaveLength(2));

    chips(el)[0]?.click();
    typeReason(el, "类目完全不匹配");
    await nextTick();

    el.querySelector<HTMLButtonElement>(".submit-button")?.click();
    await vi.waitFor(() => expect(apiMock).toHaveBeenCalledWith(
      "/api/tasks/a1/submit",
      expect.objectContaining({ method: "POST" }),
    ));

    const body = submitBody();
    expect(body.grade).toBe(1);
    expect(body.reason).toBe("类目完全不匹配");
    expect(body.symptom_tags).toEqual(["category_mismatch"]);
  });

  it("hides chips for a high grade and omits tags from the payload", async () => {
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (path === "/api/projects/p1/tasks/next") return Promise.resolve({ task: TASK });
      if (path === "/api/projects/p1") return Promise.resolve(PROJECT);
      if (path === "/api/tasks/a1/submit" && options?.method === "POST") return Promise.resolve({});
      return Promise.reject(new Error(`unexpected api call: ${path}`));
    });

    const el = mount(RatingPage);
    await vi.waitFor(() => expect(gradeButtons(el)).toHaveLength(4));

    gradeButtons(el)[1]?.click();
    await nextTick();
    await vi.waitFor(() => expect(chips(el)).toHaveLength(2));

    gradeButtons(el)[2]?.click();
    await nextTick();
    expect(chips(el)).toHaveLength(0);

    el.querySelector<HTMLButtonElement>(".submit-button")?.click();
    await vi.waitFor(() => expect(apiMock).toHaveBeenCalledWith(
      "/api/tasks/a1/submit",
      expect.objectContaining({ method: "POST" }),
    ));

    expect(submitBody().symptom_tags).toBeUndefined();
  });
});

describe("arbitration console symptom chips", () => {
  it("shows chips above the reason field and submits tags with the override", async () => {
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (path === "/api/projects/p1/arbitration/next") return Promise.resolve({ case: CASE });
      if (path === "/api/projects/p1") return Promise.resolve(PROJECT);
      if (path === "/api/arbitration/pair1/submit" && options?.method === "POST") {
        return Promise.resolve({});
      }
      return Promise.reject(new Error(`unexpected api call: ${path}`));
    });

    const el = mount(ArbitrationPage);
    await vi.waitFor(() => expect(gradeButtons(el)).toHaveLength(4));

    gradeButtons(el)[0]?.click();
    await nextTick();
    await vi.waitFor(() => expect(chips(el)).toHaveLength(2));

    chips(el)[1]?.click();
    typeReason(el, "价格与查询意图不符");
    await nextTick();

    el.querySelector<HTMLButtonElement>(".submit-button")?.click();
    await vi.waitFor(() => expect(apiMock).toHaveBeenCalledWith(
      "/api/arbitration/pair1/submit",
      expect.objectContaining({ method: "POST" }),
    ));

    const body = submitBody();
    expect(body.grade).toBe(0);
    expect(body.reason).toBe("价格与查询意图不符");
    expect(body.symptom_tags).toEqual(["price_mismatch"]);
  });
});
