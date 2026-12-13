import { createApp, type Component } from "vue";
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

import { ApiError, api } from "../api/client";
import { i18n } from "../i18n";
import ProjectSettingsPage from "./ProjectSettingsPage.vue";

const apiMock = vi.mocked(api);

const PROJECT = {
  id: "p1",
  name: "商城搜索",
  gradingConfig: { levels: 4 },
  fingerprintFields: ["title", "category", "image_url", "price"],
  dispatchConfig: { batch_size: 10 },
  qcConfig: { kappaThreshold: 0.6, goldenMixRatio: 0.05, resampleRatio: 0.1 },
  symptomTagsConfig: {
    enabled: false,
    require_below_grade: null,
    tags: [],
  },
  createdAt: "2026-12-01T00:00:00.000Z",
};

function mountPage(): HTMLElement {
  setActivePinia(createPinia());
  const el = document.createElement("div");
  document.body.appendChild(el);
  const app = createApp(ProjectSettingsPage as Component);
  app.use(i18n);
  app.use(ElementPlus);
  app.mount(el);
  return el;
}

function inputValue(el: HTMLElement, selector: string): string {
  const input = el.querySelector<HTMLInputElement>(selector);
  expect(input, selector).not.toBeNull();
  return input!.value;
}

function setInput(el: HTMLElement, selector: string, value: string): void {
  const input = el.querySelector<HTMLInputElement>(selector);
  expect(input, selector).not.toBeNull();
  input!.value = value;
  input!.dispatchEvent(new Event("input"));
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
  apiMock.mockResolvedValue(PROJECT);
  document.body.innerHTML = "";
});

describe("ProjectSettingsPage", () => {
  it("loads the project configuration into editable fields", async () => {
    const el = mountPage();

    await vi.waitFor(() => expect(inputValue(el, ".field-levels input")).toBe("4"));
    expect(inputValue(el, ".field-kappa input")).toBe("0.6");
    expect(inputValue(el, ".field-golden input")).toBe("0.05");
    expect(inputValue(el, ".field-resample input")).toBe("0.1");
    expect(inputValue(el, ".field-fingerprint input")).toBe(
      "title, category, image_url, price",
    );
    expect(el.textContent).toContain("业务现象标签");
    expect(apiMock).toHaveBeenCalledWith("/api/projects/p1");
  });

  it("adds the e-commerce template as editable custom tag rows", async () => {
    const el = mountPage();
    await vi.waitFor(() => expect(el.textContent).toContain("电商模板"));

    findButton(el, "电商模板").click();
    await vi.waitFor(() =>
      expect(el.querySelectorAll(".custom-tag-row")).toHaveLength(6),
    );
    expect(el.querySelectorAll(".custom-tag-row")).toHaveLength(6);
    const keyInput = el.querySelector<HTMLInputElement>(".custom-tag-row .tag-key-input input");
    expect(keyInput?.value).toBe("category_mismatch");
  });

  it("saves grading, fingerprint, QC, dispatch, and symptom configuration", async () => {
    const el = mountPage();
    await vi.waitFor(() => expect(inputValue(el, ".field-levels input")).toBe("4"));

    setInput(el, ".field-fingerprint input", "title, category");
    findButton(el, "电商模板").click();
    await vi.waitFor(() => expect(el.querySelectorAll(".custom-tag-row")).toHaveLength(6));

    findButton(el, "保存配置").click();

    await vi.waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/projects/p1", expect.anything()));
    const call = apiMock.mock.calls.find(
      ([path, options]) =>
        path === "/api/projects/p1" &&
        (options as RequestInit | undefined)?.method === "PATCH",
    );
    expect(call).toBeDefined();
    const body = JSON.parse(String((call![1] as RequestInit).body)) as {
      gradingConfig: { levels: number };
      fingerprintFields: string[];
      qcConfig: Record<string, unknown>;
      dispatchConfig: Record<string, unknown>;
      symptomTagsConfig: { enabled: boolean; tags: Array<{ key: string }> };
    };
    expect(body.gradingConfig.levels).toBe(4);
    expect(body.fingerprintFields).toEqual(["title", "category"]);
    expect(body.qcConfig.kappaThreshold).toBe(0.6);
    expect(body.dispatchConfig).toEqual({ batch_size: 10 });
    expect(body.symptomTagsConfig.tags).toHaveLength(6);
    expect(body.symptomTagsConfig.tags[0]?.key).toBe("category_mismatch");
  });

  it("keeps unsaved input and surfaces a server validation error", async () => {
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (path === "/api/projects/p1" && options?.method === "PATCH") {
        return Promise.reject(new ApiError(400, "invalid_request"));
      }
      return Promise.resolve(PROJECT);
    });

    const el = mountPage();
    await vi.waitFor(() => expect(inputValue(el, ".field-levels input")).toBe("4"));

    setInput(el, ".field-levels input", "5");
    findButton(el, "保存配置").click();

    await vi.waitFor(() => expect(el.querySelector(".settings-error")).not.toBeNull());
    expect(el.querySelector(".settings-error")?.textContent).toContain("invalid_request");
    expect(inputValue(el, ".field-levels input")).toBe("5");
  });
});
