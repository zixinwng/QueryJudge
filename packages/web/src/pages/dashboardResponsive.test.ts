import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const source = readFileSync(resolve(process.cwd(), "src/pages/DashboardPage.vue"), "utf8");
const layout = readFileSync(resolve(process.cwd(), "src/ui/layout.css"), "utf8");

describe("Dashboard responsive", () => {
  it("uses the page shell and allowed breakpoint", () => {
    expect(source).toContain("dashboard-page qj-page");
    expect(source).not.toContain("max-width: 1120px");
    expect(source).toContain("@media (max-width: 959px)");
    expect(source).not.toContain("@media (max-width: 960px)");
  });
  it("prevents grid overflow on narrow screens", () => {
    expect(source).toContain("minmax(min(100%, 170px), 1fr)");
    expect(source).toContain('class="health-grid"');
    expect(source).toMatch(/\.health-grid\s*\{[^}]*grid-template-columns:\s*repeat\(4/s);
    expect(source).toContain(".health-grid :deep(.metric-tile:first-child)");
    expect(layout).toContain("minmax(min(100%, 150px), 1fr)");
  });
});
