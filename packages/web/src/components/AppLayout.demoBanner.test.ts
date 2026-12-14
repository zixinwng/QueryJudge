import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPinia } from "pinia";
import { createApp, defineComponent, h, nextTick, type Component } from "vue";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import messages from "../locales/zh-CN";
import { mockViewport, restoreViewport } from "../test/viewport";

const mocks = vi.hoisted(() => ({
  demo: true,
  route: {
    path: "/projects/p1",
    fullPath: "/projects/p1",
    params: { id: "p1" } as Record<string, string>,
    query: {} as Record<string, string>,
  },
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("../api/client", () => ({
  api: vi.fn().mockResolvedValue({ projects: [], demo: true }),
  ApiError: class extends Error {},
}));

vi.mock("../composables/useDemoStatus", async () => {
  const { ref } = await import("vue");
  return { useDemoStatus: () => ({ demo: ref(mocks.demo), loaded: ref(true) }) };
});

vi.mock("vue-router", () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
}));

import { i18n } from "../i18n";
import AppLayout from "./AppLayout.vue";

beforeEach(() => {
  mocks.demo = true;
  mocks.push.mockClear();
  mocks.replace.mockClear();
});

afterEach(() => {
  document.body.innerHTML = "";
  restoreViewport();
});

function mount() {
  mockViewport(1440);
  const el = document.createElement("div");
  document.body.appendChild(el);
  const app = createApp(AppLayout as Component);
  app.use(createPinia());
  app.use(i18n);
  app.use(ElementPlus);
  app.component("router-view", { template: "<div />" });
  app.component(
    "router-link",
    defineComponent({
      props: { to: { type: [String, Object], required: true } },
      setup(props, { slots }) {
        return () => h("a", { href: String(props.to) }, slots.default?.());
      },
    }),
  );
  app.mount(el);
  return app;
}

describe("demo notice copy", () => {
  it("matches the RulePilot wording", () => {
    expect(messages.layout.demoTitle).toBe("演示模式");
    expect(messages.layout.demoBanner).toBe(
      "当前为演示数据，将定时重置，部分操作已受限。",
    );
    expect(messages.layout.demoBack).toBe("返回介绍页");
  });
});

describe("AppLayout demo indicator", () => {
  it("drops the old full-width banner in favour of the header chip", async () => {
    const app = mount();
    await nextTick();

    expect(document.querySelector(".demo-banner")).toBeNull();

    const header = document.querySelector(".sl-header");
    expect(header, "shared shell header should render").not.toBeNull();
    const chip = header!.querySelector<HTMLElement>('[data-test="demo-status-chip"]');
    expect(chip, "demo chip should render in the header").not.toBeNull();
    expect(chip!.closest(".sl-header__right"), "chip should sit top-right").not.toBeNull();
    expect(chip!.querySelector('[data-test="demo-status-popover"]')).toBeNull();

    app.unmount();
  });

  it("opens the popover with the demo copy and returns to the intro page", async () => {
    const app = mount();
    await nextTick();

    const trigger = document.querySelector<HTMLButtonElement>(
      '[data-test="demo-status-trigger"]',
    );
    expect(trigger, "chip trigger should render").not.toBeNull();
    trigger!.click();
    await nextTick();

    const popover = document.querySelector<HTMLElement>('[data-test="demo-status-popover"]');
    expect(popover, "popover should open on click").not.toBeNull();
    expect(popover!.textContent).toContain("演示模式");
    expect(popover!.textContent).toContain(
      "当前为演示数据，将定时重置，部分操作已受限。",
    );

    const exit = popover!.querySelector<HTMLAnchorElement>('[data-test="demo-status-exit"]');
    expect(exit, "exit link should render").not.toBeNull();
    expect(exit!.getAttribute("href")).toBe("/");
    expect(exit!.textContent).toContain("返回介绍页");

    exit!.click();
    await nextTick();
    expect(mocks.push).toHaveBeenCalledWith("/");

    app.unmount();
  });

  it("hides the chip outside demo mode", async () => {
    mocks.demo = false;
    const app = mount();
    await nextTick();

    expect(document.querySelector('[data-test="demo-status-chip"]')).toBeNull();
    expect(document.querySelector(".demo-banner")).toBeNull();

    app.unmount();
  });

  it("keeps the demo banner out of the layout source", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/components/AppLayout.vue"),
      "utf8",
    );

    expect(source).not.toContain('class="demo-banner"');
    expect(source).not.toContain(".demo-banner {");
  });
});
