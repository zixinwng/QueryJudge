import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("page pattern responsiveness", () => {
  it("delegates the page header to the shared kit", () => {
    const source = read("src/ui/patterns/PageHeader.vue");
    const shell = read("src/ui-kit/shell.css");
    expect(source).toContain("PageHeader as SharedPageHeader");
    expect(source).toContain('from "../../ui-kit"');
    expect(shell).toMatch(
      /@media \(max-width: 639px\)[\s\S]*?\.sl-page-header\s*\{[^}]*flex-direction:\s*column/s,
    );
    expect(shell).toMatch(
      /\.sl-page-header__actions\s*\{[^}]*flex-wrap:\s*wrap/s,
    );
    expect(shell).toContain("font-size: 20px");
  });

  it("stacks the section header below 640px", () => {
    const source = read("src/ui/patterns/SectionHeader.vue");
    expect(source).toMatch(/@media \(max-width: 639px\)[\s\S]*?\.section-header\s*\{[^}]*flex-direction:\s*column/s);
    expect(source).toMatch(/@media \(max-width: 639px\)[\s\S]*?\.section-header__actions\s*\{[^}]*flex-wrap:\s*wrap/s);
  });

  it("delegates the filter bar to the shared kit", () => {
    const source = read("src/ui/patterns/FilterBar.vue");
    const shell = read("src/ui-kit/shell.css");
    expect(source).toContain("FilterBar as SharedFilterBar");
    expect(source).toContain('from "../../ui-kit"');
    expect(shell).not.toContain("@media (max-width: 960px)");
    expect(shell).toMatch(
      /@media \(max-width: 639px\)[\s\S]*?\.sl-filter-bar__fields\s*\{[^}]*flex-direction:\s*column/s,
    );
    expect(shell).toMatch(
      /@media \(max-width: 639px\)[\s\S]*?\.sl-filter-bar\s*\{[^}]*align-items:\s*stretch/s,
    );
  });
});
