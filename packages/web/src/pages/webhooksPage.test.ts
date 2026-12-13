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
import WebhooksPage from "./WebhooksPage.vue";

const apiMock = vi.mocked(api);

interface Hook {
  id: string;
  url: string;
  enabled: boolean;
  events: string[];
  has_secret: boolean;
  created_at: string;
  updated_at: string;
  secret?: string;
}

function hook(overrides: Partial<Hook> = {}): Hook {
  return {
    id: "w1",
    url: "https://caseloop.example.com/hooks/qj",
    enabled: true,
    events: ["round.completed", "gate.completed"],
    has_secret: true,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function mountPage(): HTMLElement {
  setActivePinia(createPinia());
  const el = document.createElement("div");
  document.body.appendChild(el);
  const app = createApp(WebhooksPage as Component);
  app.use(i18n);
  app.use(ElementPlus);
  app.mount(el);
  return el;
}

function findButton(label: string): HTMLButtonElement {
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) =>
      candidate.textContent?.trim() === label && !candidate.closest(".hidden-columns"),
  );
  expect(button, `button ${label}`).not.toBeUndefined();
  return button!;
}

function setInput(placeholder: string, value: string): void {
  const input = document.querySelector<HTMLInputElement>(
    `input[placeholder="${placeholder}"]`,
  );
  expect(input, placeholder).not.toBeNull();
  input!.value = value;
  input!.dispatchEvent(new Event("input"));
}

function toggleEvent(label: string): void {
  const checkbox = [...document.querySelectorAll<HTMLElement>(".el-checkbox")].find((node) =>
    node.textContent?.includes(label),
  );
  expect(checkbox, label).not.toBeUndefined();
  checkbox!.querySelector<HTMLInputElement>("input")?.click();
}

beforeEach(() => {
  apiMock.mockReset();
  document.body.innerHTML = "";
});

describe("WebhooksPage", () => {
  it("lists endpoints with events and a masked secret indicator", async () => {
    apiMock.mockResolvedValue({ items: [hook()] });
    const el = mountPage();

    await vi.waitFor(() => expect(el.textContent).toContain("caseloop.example.com"));
    expect(el.textContent).toContain("已配置密钥");
    expect(el.textContent).toContain("轮次完成");
    expect(el.textContent).toContain("门禁完成");
    expect(el.textContent).not.toContain("s3cr3t-value");
  });

  it("creates a subscription with gate events and shows the secret exactly once", async () => {
    let items: Hook[] = [];
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (path === "/api/projects/p1/webhooks" && options?.method === "POST") {
        items = [hook({ id: "w2", url: "https://rulepilot.example.com/hook" })];
        return Promise.resolve({ ...items[0], secret: "s3cr3t-value" });
      }
      if (path === "/api/projects/p1/webhooks") {
        return Promise.resolve({ items });
      }
      return Promise.reject(new Error(`unexpected api call: ${path}`));
    });

    const el = mountPage();
    await vi.waitFor(() => expect(el.textContent).toContain("暂无 Webhook"));

    findButton("新建 Webhook").click();
    await vi.waitFor(() =>
      expect(document.querySelector('input[placeholder="https://example.com/webhook"]')).not.toBeNull(),
    );
    setInput("https://example.com/webhook", "https://rulepilot.example.com/hook");
    toggleEvent("门禁完成");
    findButton("创建").click();

    await vi.waitFor(() => expect(document.querySelector(".webhook-secret")).not.toBeNull());
    expect(document.querySelector(".webhook-secret")?.textContent).toContain("s3cr3t-value");
    findButton("我已保存").click();

    await vi.waitFor(() => expect(el.textContent).toContain("rulepilot.example.com"));
    expect(el.textContent).not.toContain("s3cr3t-value");
    expect(el.textContent).toContain("已配置密钥");

    const create = apiMock.mock.calls.find(
      ([path, options]) =>
        path === "/api/projects/p1/webhooks" &&
        (options as RequestInit | undefined)?.method === "POST",
    );
    const body = JSON.parse(String((create![1] as RequestInit).body)) as {
      events: string[];
      enabled: boolean;
    };
    expect(body.events).toContain("gate.completed");
    expect(body.events).toContain("round.completed");
    expect(body.enabled).toBe(true);
  });

  it("tests connectivity without exposing the stored secret", async () => {
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (path === "/api/projects/p1/webhooks/w1/test" && options?.method === "POST") {
        return Promise.resolve({
          delivered: true,
          status: 200,
          delivery_id: "delivery-1",
          has_secret: true,
        });
      }
      return Promise.resolve({ items: [hook()] });
    });

    const el = mountPage();
    await vi.waitFor(() => expect(el.textContent).toContain("caseloop.example.com"));
    await nextTick();
    await nextTick();

    findButton("测试").click();

    await vi.waitFor(() => expect(el.textContent).toContain("投递成功"));
    expect(el.textContent).toContain("HTTP 200");
    expect(el.textContent).not.toContain("s3cr3t-value");
  });
});
