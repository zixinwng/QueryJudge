import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPinia } from "pinia";
import { createApp, nextTick, reactive, type Component } from "vue";
import ElementPlus from "element-plus";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockViewport, restoreViewport } from "../test/viewport";

const mocks = vi.hoisted(() => ({
  route: null as null | {
    path: string;
    fullPath: string;
    params: Record<string, string>;
    query: Record<string, string>;
  },
  push: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("../api/client", () => ({
  api: vi.fn().mockResolvedValue({
    projects: [{ id: "p1", name: "Project 1" }],
    demo: false,
  }),
  ApiError: class extends Error {},
}));
vi.mock("vue-router", () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
}));

import { i18n } from "../i18n";
import { useAuthStore } from "../stores/auth";
import AppLayout from "./AppLayout.vue";

const route = reactive({
  path: "/projects/p1",
  fullPath: "/projects/p1",
  params: { id: "p1" },
  query: {},
});
mocks.route = route;

interface TestUser {
  id: string;
  email: string;
  name: string;
  roles: string[];
}

function mount(user?: TestUser) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const pinia = createPinia();
  const app = createApp(AppLayout as Component);
  app.use(pinia);
  app.use(i18n);
  app.use(ElementPlus);
  if (user) useAuthStore(pinia).user = user;
  app.component("router-view", { template: "<div />" });
  app.mount(el);
  return { app, el };
}

afterEach(() => {
  document.body.innerHTML = "";
  restoreViewport();
  route.path = "/projects/p1";
  route.fullPath = "/projects/p1";
});

describe("AppLayout shared shell", () => {
  it("opens the drawer from the shell hamburger and closes it on navigation", async () => {
    mockViewport(768);
    const { app } = mount();
    await nextTick();
    const toggle = document.querySelector<HTMLElement>(
      '[data-test="nav-drawer-toggle"]',
    )!;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    toggle.click();
    await nextTick();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector("#sl-nav-drawer")).not.toBeNull();

    route.path = "/members";
    route.fullPath = "/members";
    await nextTick();

    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("#sl-nav-drawer")).toBeNull();
    app.unmount();
  });

  it("does not render the drawer on desktop", async () => {
    mockViewport(1440);
    const { app } = mount();
    await nextTick();
    expect(document.querySelector("#sl-nav-drawer")).toBeNull();
    expect(document.querySelector(".sl-aside")).not.toBeNull();
    app.unmount();
  });

  it("closes the drawer on Escape", async () => {
    mockViewport(768);
    const { app } = mount();
    await nextTick();
    const toggle = document.querySelector<HTMLElement>(
      '[data-test="nav-drawer-toggle"]',
    )!;
    toggle.click();
    await nextTick();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }),
    );
    await vi.waitFor(() => {
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
    });
    app.unmount();
  });

  it("keeps the current-user identity and logout in the drawer footer", async () => {
    mockViewport(768);
    const { app } = mount({
      id: "u1",
      email: "ada@example.com",
      name: "Ada",
      roles: ["rater"],
    });
    await nextTick();
    document.querySelector<HTMLElement>('[data-test="nav-drawer-toggle"]')!.click();
    await nextTick();

    const identity = document.querySelector<HTMLElement>(".nav-drawer-user");
    expect(identity, "drawer identity block should render").not.toBeNull();
    expect(identity!.textContent).toContain("Ada");
    expect(identity!.textContent).toContain("ada@example.com");
    expect(document.querySelector(".nav-drawer-logout")?.textContent).toContain("退出");
    app.unmount();
  });

  it("keeps a single navigation surface between 960 and 1279", async () => {
    mockViewport(1024);
    const { app } = mount();
    await nextTick();
    expect(document.querySelector(".sl-aside")).not.toBeNull();
    expect(document.querySelector("#sl-nav-drawer")).toBeNull();
    app.unmount();
  });

  it("maps the role navigation into the shared shell sections", async () => {
    mockViewport(1440);
    const { app } = mount();
    await vi.waitFor(() => {
      expect(
        document.querySelector(".sl-nav__link.is-active"),
        "the current route should mark one nav entry active",
      ).not.toBeNull();
    });

    const active = document.querySelector<HTMLAnchorElement>(".sl-nav__link.is-active");
    expect(active).not.toBeNull();
    expect(active!.getAttribute("href")).toBe("/projects/p1");
    expect(active!.textContent).toContain("运行台");
    expect(document.querySelector(".sl-nav__heading")?.textContent).toContain("运行");
    app.unmount();
  });

  it("enters and exits focus mode manually on judgement desks", async () => {
    mockViewport(1440);
    route.path = "/projects/p1/tasks";
    route.fullPath = "/projects/p1/tasks";
    const { app } = mount();
    await nextTick();
    const shell = document.querySelector(".sl-shell")!;
    expect(shell.classList.contains("qj-focus-mode")).toBe(false);

    const enter = document.querySelector<HTMLButtonElement>('[data-test="focus-enter"]');
    expect(enter).not.toBeNull();
    enter!.click();
    await nextTick();
    expect(shell.classList.contains("qj-focus-mode")).toBe(true);
    expect(document.querySelector('[data-test="focus-enter"]')).toBeNull();

    const exit = document.querySelector<HTMLButtonElement>('[data-test="focus-exit"]');
    expect(exit).not.toBeNull();
    exit!.click();
    await nextTick();
    expect(shell.classList.contains("qj-focus-mode")).toBe(false);
    expect(document.querySelector('[data-test="focus-exit"]')).toBeNull();
    app.unmount();
  });

  it("does not offer focus mode outside the judgement desks", async () => {
    mockViewport(1440);
    route.path = "/projects/p1/rounds";
    route.fullPath = "/projects/p1/rounds";
    const { app } = mount();
    await nextTick();
    expect(document.querySelector(".sl-shell")?.classList.contains("qj-focus-mode")).toBe(false);
    expect(document.querySelector('[data-test="focus-enter"]')).toBeNull();
    app.unmount();
  });

  it("opens the account menu from the whole footer row and runs its commands", async () => {
    mockViewport(1440);
    const { app } = mount({
      id: "u1",
      email: "pm@example.com",
      name: "PM",
      roles: ["project_manager"],
    });
    await nextTick();
    const trigger = document.querySelector<HTMLButtonElement>(
      '[data-test="sidebar-account-trigger"]',
    );
    expect(trigger).not.toBeNull();
    expect(trigger!.textContent).toContain("pm@example.com");
    trigger!.click();
    await vi.waitFor(() => {
      expect(document.querySelector(".sidebar-account-popper")).not.toBeNull();
    });
    const items = [
      ...document.querySelectorAll<HTMLElement>(
        ".sidebar-account-popper .el-dropdown-menu__item",
      ),
    ];
    const tokens = items.find((item) => item.textContent?.includes("API Token"));
    expect(tokens).toBeDefined();
    tokens!.click();
    await vi.waitFor(() => {
      expect(mocks.push).toHaveBeenCalledWith("/settings/tokens");
    });
    app.unmount();
  });

  it("highlights only the rounds entry on a nested rounds route", async () => {
    mockViewport(1440);
    route.path = "/projects/p1/rounds";
    route.fullPath = "/projects/p1/rounds";
    const { app } = mount();
    await vi.waitFor(() => {
      expect(document.querySelectorAll(".sl-nav__link.is-active").length).toBeGreaterThan(0);
    });
    const active = [...document.querySelectorAll<HTMLAnchorElement>(".sl-nav__link.is-active")];
    expect(active).toHaveLength(1);
    expect(active[0]!.getAttribute("href")).toBe("/projects/p1/rounds");
    expect(active[0]!.textContent).toContain("评测轮次");
    app.unmount();
  });

  it("delegates the shell to the shared ui-kit", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/components/AppLayout.vue"),
      "utf8",
    );
    expect(source).toContain('from "../ui-kit"');
    expect(source).toContain("<AppShell");
    expect(source).toContain(':active-path="route.path"');
    expect(source).toContain(':is-item-active="isItemActive"');
    expect(source).toContain(':nav-sections="navSections"');
    expect(source).toContain(':demo-mode="isDemoInstance"');
    expect(source).toContain('@navigate="(to) => router.push(to)"');
    expect(source).toContain('@demo-exit="router.push(\'/\')"');
    expect(source).not.toContain('class="demo-banner"');

    const main = readFileSync(resolve(process.cwd(), "src/main.ts"), "utf8");
    expect(main).toMatch(
      /import "\.\/ui-kit\/tokens\.css";\s*import "\.\/ui-kit\/shell\.css";\s*import "\.\/ui\/tokens\.css";/,
    );
  });

  it("keeps the shell breakpoints in the shared stylesheet", () => {
    const shell = readFileSync(resolve(process.cwd(), "src/ui-kit/shell.css"), "utf8");
    const tokens = readFileSync(resolve(process.cwd(), "src/ui-kit/tokens.css"), "utf8");
    expect(tokens).toContain("--shell-aside-compact");
    expect(shell).toMatch(
      /@media \(max-width: 959px\)[\s\S]*?\.sl-aside\s*\{[^}]*display:\s*none/s,
    );
    expect(shell).toMatch(
      /@media \(max-width: 639px\)[\s\S]*?\.sl-header__center\s*\{[^}]*flex-basis:\s*100%/s,
    );
  });

  it("gives the token icon the same header control treatment", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/components/AppLayout.vue"),
      "utf8",
    );
    expect(source).toMatch(
      /\.header-token-button\s*\{[^}]*border:\s*1px solid var\(--line\)[^}]*border-radius:\s*var\(--radius-sm\)/s,
    );
  });

  it("resets the shared main scroll container on navigation", async () => {
    mockViewport(1440);
    const scrollTo = vi
      .spyOn(Element.prototype, "scrollTo")
      .mockImplementation(() => undefined);
    const { app } = mount();
    await nextTick();
    scrollTo.mockClear();
    route.fullPath = "/settings/tokens";
    await nextTick();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    app.unmount();
    scrollTo.mockRestore();
  });

  it("scopes header identity hiding so the drawer footer stays visible", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/components/AppLayout.vue"),
      "utf8",
    );
    expect(source).toContain(".header-user .app-user,");
    expect(source).toContain(".header-user .app-user-email {");
    expect(source).not.toMatch(/\n\s*\.app-user-email\s*\{\s*display:\s*none/s);
    expect(source).toMatch(/\.nav-drawer-user\s*\{[^}]*text-align:\s*left/s);
    const compact = source.slice(
      source.indexOf("@media (max-width: 959px)"),
      source.indexOf("@media (max-width: 639px)"),
    );
    expect(compact).not.toMatch(/(^|\n)\s*\.app-user\s*[,{]/);
  });
});
