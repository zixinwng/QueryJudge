import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const WIDTH_QUERY = /@media[^{]*\(\s*(min|max)-width\s*:\s*([\d.]+)px\s*\)/gi;
const ALLOWED = new Set([639, 959, 1279]);

function breakpoints(source: string): string[] {
  return [...source.matchAll(WIDTH_QUERY)]
    .filter((match) => match[1] !== "max" || !ALLOWED.has(Number(match[2])))
    .map((match) => match[0]);
}

describe("matrix console responsive and accessibility contract", () => {
  it.each([
    "ProjectSettingsPage.vue",
    "WebhooksPage.vue",
    "GatesPage.vue",
    "GateDetailPage.vue",
  ])("%s uses the shared page shell and AppDialog", (file) => {
    const source = read(`src/pages/${file}`);
    expect(source).toContain("qj-page");
    expect(source).not.toContain("<el-dialog");
    expect(source).not.toMatch(/<ElDialog/);
    expect(breakpoints(source)).toEqual([]);
  });

  it("keeps table actions and event controls usable on phones", () => {
    for (const file of ["WebhooksPage.vue", "GatesPage.vue"]) {
      const source = read(`src/pages/${file}`);
      expect(source, file).toContain("mobile:");
    }
    const chips = read("src/components/SymptomTagChips.vue");
    expect(chips).toMatch(/min-height:\s*var\(--tap-min\)/);
    expect(chips).toContain("flex-wrap: wrap");
    expect(chips).toContain("@media (max-width: 639px)");
  });

  it("collapses the settings grid below the tablet breakpoint", () => {
    const source = read("src/pages/ProjectSettingsPage.vue");
    expect(source).toMatch(/@media \(max-width: 959px\)/);
    expect(source).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  });

  it("stacks gate detail sections on phones", () => {
    const source = read("src/pages/GateDetailPage.vue");
    expect(source).toMatch(/@media \(max-width: 639px\)/);
    expect(source).toContain("overflow-wrap: anywhere");
  });
});
