import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("state pattern responsiveness", () => {
  it("stacks the task shell header", () => {
    const source = read("src/ui/patterns/TaskShell.vue");
    expect(source).toMatch(/@media \(max-width: 639px\)[\s\S]*?\.task-shell__header\s*\{[^}]*flex-direction:\s*column/s);
    expect(source).toMatch(/@media \(max-width: 639px\)[\s\S]*?\.task-shell__status\s*\{[^}]*flex-wrap:\s*wrap/s);
  });
  it("delegates the empty state to the shared kit", () => {
    const source = read("src/ui/patterns/EmptyState.vue");
    const shell = read("src/ui-kit/shell.css");
    expect(source).toContain("EmptyState as SharedEmptyState");
    expect(source).toContain('from "../../ui-kit"');
    expect(shell).toMatch(/\.sl-state\s*\{[^}]*flex-direction:\s*column[^}]*padding:\s*36px 24px/s);
    expect(shell).toMatch(/\.sl-state__description\s*\{[^}]*max-width:\s*440px/s);
    expect(shell).toMatch(/\.sl-state__actions\s*\{[^}]*flex-wrap:\s*wrap/s);
  });
  it("delegates the error state to the shared kit", () => {
    const source = read("src/ui/patterns/ErrorState.vue");
    const shell = read("src/ui-kit/shell.css");
    expect(source).toContain("ErrorState as SharedErrorState");
    expect(source).toContain('from "../../ui-kit"');
    expect(shell).toMatch(/\.sl-state--error\s*\{[^}]*align-items:\s*flex-start/s);
    expect(shell).toMatch(/\.sl-state--error\s*\{[^}]*border-left:\s*3px solid var\(--danger\)/s);
  });
});
