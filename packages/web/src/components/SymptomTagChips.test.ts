import { createApp, nextTick, type App as VueApp } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { i18n } from "../i18n";
import SymptomTagChips from "./SymptomTagChips.vue";

const mounted: VueApp[] = [];

function mountChips(
  tags = [
    { key: "category_mismatch", label: "类目不符" },
    { key: "price_mismatch", label: "价格不符" },
  ],
  modelValue: string[] = [],
  onUpdate = vi.fn(),
): HTMLElement {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const app = createApp(SymptomTagChips, {
    tags,
    modelValue,
    "onUpdate:modelValue": onUpdate,
  });
  app.use(i18n);
  app.mount(el);
  mounted.push(app);
  return el;
}

function chips(el: HTMLElement): HTMLButtonElement[] {
  return [...el.querySelectorAll<HTMLButtonElement>(".symptom-tag-chip")];
}

beforeEach(() => {
  document.body.innerHTML = "";
});

afterEach(() => {
  for (const app of mounted.splice(0)) app.unmount();
  document.body.innerHTML = "";
});

describe("SymptomTagChips", () => {
  it("renders one accessible chip per configured tag", () => {
    const el = mountChips();

    expect(chips(el)).toHaveLength(2);
    expect(chips(el)[0]?.textContent?.trim()).toBe("类目不符");
    expect(chips(el)[0]?.getAttribute("aria-pressed")).toBe("false");
  });

  it("marks the selected keys", () => {
    const el = mountChips(undefined, ["price_mismatch"]);

    expect(chips(el)[0]?.getAttribute("aria-pressed")).toBe("false");
    expect(chips(el)[1]?.getAttribute("aria-pressed")).toBe("true");
  });

  it("emits multi-select toggles preserving order", async () => {
    const onUpdate = vi.fn();
    const el = mountChips(undefined, ["price_mismatch"], onUpdate);

    chips(el)[0]?.click();
    await nextTick();
    expect(onUpdate).toHaveBeenLastCalledWith(["price_mismatch", "category_mismatch"]);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(chips(el)[0]?.getAttribute("aria-pressed")).toBe("false");
  });

  it("disables every chip while a submission is in flight", () => {
    const el = mountChips(undefined, [], vi.fn());
    // Remount with the disabled flag to reflect the submitting state.
    mounted.pop()?.unmount();
    document.body.innerHTML = "";
    const disabledEl = document.createElement("div");
    document.body.appendChild(disabledEl);
    const app = createApp(SymptomTagChips, {
      tags: [{ key: "category_mismatch", label: "类目不符" }],
      modelValue: [],
      disabled: true,
      "onUpdate:modelValue": vi.fn(),
    });
    app.use(i18n);
    app.mount(disabledEl);
    mounted.push(app);

    expect(disabledEl.querySelector<HTMLButtonElement>(".symptom-tag-chip")?.disabled).toBe(true);
    expect(el).not.toBe(disabledEl);
  });
});
