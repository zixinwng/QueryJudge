import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./api/client", () => ({
  api: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

vi.mock("element-plus", async (importOriginal) => {
  const actual = await importOriginal<typeof import("element-plus")>();
  return { ...actual, ElMessage: { warning: vi.fn() } };
});

import { api } from "./api/client";
import messages from "./locales/zh-CN";
import GateDetailPage from "./pages/GateDetailPage.vue";
import GatesPage from "./pages/GatesPage.vue";
import ProjectSettingsPage from "./pages/ProjectSettingsPage.vue";
import WebhooksPage from "./pages/WebhooksPage.vue";
import { requireAuthGuard, router } from "./router";

const apiMock = vi.mocked(api);

function dig(path: string): unknown {
  return path.split(".").reduce<unknown>((node, key) => {
    if (node === null || typeof node !== "object") return undefined;
    return (node as Record<string, unknown>)[key];
  }, messages);
}

function roleGuard(path: string) {
  return {
    path,
    fullPath: path,
    meta: router.resolve(path).meta,
  } as never;
}

beforeEach(() => {
  setActivePinia(createPinia());
  apiMock.mockReset();
});

describe("matrix console routes", () => {
  it("registers the project settings page", () => {
    const resolved = router.resolve("/settings/projects/p1");
    expect(resolved.matched.at(-1)?.components?.default).toBe(ProjectSettingsPage);
    expect(resolved.meta.roles).toEqual(["tenant_admin", "project_manager"]);
  });

  it("registers the webhook management page", () => {
    const resolved = router.resolve("/projects/p1/webhooks");
    expect(resolved.matched.at(-1)?.components?.default).toBe(WebhooksPage);
    expect(resolved.meta.roles).toEqual(["tenant_admin", "project_manager"]);
  });

  it("registers the gate list and detail pages", () => {
    const list = router.resolve("/projects/p1/gates");
    const detail = router.resolve("/projects/p1/gates/g1");
    expect(list.matched.at(-1)?.components?.default).toBe(GatesPage);
    expect(detail.matched.at(-1)?.components?.default).toBe(GateDetailPage);
    expect(list.meta.roles).toEqual(["tenant_admin", "project_manager"]);
    expect(detail.meta.roles).toEqual(["tenant_admin", "project_manager"]);
  });

  it("forbids raters from every matrix console route", async () => {
    apiMock.mockResolvedValue({
      user: { id: "u1", email: "a@b.com", name: "A", roles: ["rater"] },
    });

    for (const path of [
      "/settings/projects/p1",
      "/projects/p1/webhooks",
      "/projects/p1/gates",
      "/projects/p1/gates/g1",
    ]) {
      await expect(requireAuthGuard(roleGuard(path), {} as never, {} as never), path).resolves.toEqual(
        { path: "/403" },
      );
    }
  });

  it("ships copy for the new console pages", () => {
    for (const path of [
      "page.projectSettings.title",
      "page.webhooks.title",
      "page.gates.title",
      "page.symptomTags.label",
    ]) {
      expect(dig(path), path).toEqual(expect.any(String));
      expect(String(dig(path)).length, path).toBeGreaterThan(0);
    }
  });
});
