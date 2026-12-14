import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPinia } from "pinia";
import { createApp, defineComponent, h, nextTick, ref, type Component } from "vue";
import ElementPlus from "element-plus";
import { afterEach, describe, expect, it, vi } from "vitest";

import messages from "../locales/zh-CN";
import { mockViewport, restoreViewport } from "../test/viewport";

const mocks = vi.hoisted(() => ({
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

vi.mock("../composables/useDemoStatus", () => ({
  useDemoStatus: () => ({ demo: ref(true), loaded: ref(true) }),
}));

vi.mock("vue-router", () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
}));

import { i18n } from "../i18n";
import AppLayout from "./AppLayout.vue";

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

describe("demo banner copy", () => {
  it("matches the RulePilot wording", () => {
    expect(messages.layout.demoTitle).toBe("演示模式");
    expect(messages.layout.demoBanner).toBe(
      "当前为演示数据，将定时重置，部分操作已受限。",
    );
    expect(messages.layout.demoBack).toBe("返回介绍页");
  });
});

describe("AppLayout demo banner", () => {
  it("renders the title, the limited-operations copy, and a back link", async () => {
    const app = mount();
    await nextTick();

    const banner = document.querySelector<HTMLElement>(".demo-banner");
    expect(banner, "demo banner should render in demo mode").not.toBeNull();
    expect(banner!.querySelector(".demo-banner__title")?.textContent).toBe("演示模式");
    expect(banner!.textContent).toContain("当前为演示数据，将定时重置，部分操作已受限。");

    const action = banner!.querySelector<HTMLAnchorElement>(".demo-banner__action");
    expect(action, "back link should render").not.toBeNull();
    expect(action!.getAttribute("href")).toBe("/");
    expect(action!.textContent).toBe("返回介绍页");

    app.unmount();
  });

  it("aligns the banner box and action styling with RulePilot", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/components/AppLayout.vue"),
      "utf8",
    );

    expect(source).toMatch(
      /\.demo-banner\s*\{[^}]*display:\s*flex[^}]*align-items:\s*center[^}]*gap:\s*var\(--space-3\)[^}]*margin-bottom:\s*var\(--space-4\)[^}]*padding:\s*10px 16px[^}]*border:\s*1px solid var\(--accent\)[^}]*border-radius:\s*var\(--radius-md\)[^}]*background:\s*var\(--accent-soft\)[^}]*color:\s*var\(--text\)[^}]*font-size:\s*13px/s,
    );
    expect(source).toMatch(/\.demo-banner__title\s*\{[^}]*font-weight:\s*(?:600|500)/s);
    expect(source).toMatch(
      /\.demo-banner__action\s*\{[^}]*margin-left:\s*auto[^}]*border:\s*1px solid var\(--line\)[^}]*border-radius:\s*var\(--radius-sm\)[^}]*padding:\s*4px 12px[^}]*background:\s*var\(--surface\)[^}]*color:\s*var\(--text\)[^}]*font-weight:\s*500[^}]*text-decoration:\s*none/s,
    );
    expect(source).toMatch(
      /\.demo-banner__action:hover\s*\{[^}]*background:\s*var\(--surface-hover\)/s,
    );
    expect(source).toMatch(/@media \(max-width: 639px\)[\s\S]*?\.demo-banner\s*\{[^}]*flex-wrap:\s*wrap/s);
  });
});
