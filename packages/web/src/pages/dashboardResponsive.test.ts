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
    expect(source).toContain('id="dashboard-kpis"');
    expect(source).toContain("qj-metric-grid dashboard-kpi-grid");
    expect(source).toMatch(/\.focus-card\s*\{[^}]*border-top:\s*2px solid var\(--accent\)/s);
    expect(layout).toContain("minmax(min(100%, 150px), 1fr)");
  });
});
