import { describe, expect, it } from "vitest";
import {
  buildAnnotateVars,
  DEFAULT_PROMPT_TEMPLATE,
  renderPrompt,
  type AnnotateContext,
} from "../src/llm/prompt";
import type { SymptomTagsConfig } from "../src/judging/symptom-tags";

const base: AnnotateContext = {
  query: "coffee maker",
  product: {
    title: "Coffee Maker",
    category: "kitchen",
    price: "99",
    attrs: null,
  },
  levels: 4,
};

const enabled: SymptomTagsConfig = {
  enabled: true,
  require_below_grade: 2,
  tags: [
    { key: "category_mismatch", label: "类目不符" },
    { key: "price_mismatch", label: "价格不符", description: "价格明显偏离" },
  ],
};

describe("symptom-tag prompt injection", () => {
  it("renders only the project's configured keys, labels, and descriptions", () => {
    const vars = buildAnnotateVars({ ...base, symptomTags: enabled });
    const rendered = renderPrompt(DEFAULT_PROMPT_TEMPLATE, vars);

    expect(rendered).toContain("category_mismatch");
    expect(rendered).toContain("类目不符");
    expect(rendered).toContain("price_mismatch");
    expect(rendered).toContain("价格明显偏离");
    expect(rendered).not.toContain("off_topic");
    expect(rendered).not.toContain("brand_model_mismatch");
    expect(rendered).toContain('"symptom_tags"');
  });

  it("leaves the legacy prompt when the taxonomy is disabled", () => {
    const vars = buildAnnotateVars({
      ...base,
      symptomTags: { enabled: false, require_below_grade: null, tags: [] },
    });
    const rendered = renderPrompt(DEFAULT_PROMPT_TEMPLATE, vars);

    expect(vars.symptom_tags).toBe("");
    expect(vars.symptom_tags_output).toBe("");
    expect(rendered).not.toContain("category_mismatch");
    expect(rendered).not.toContain('"symptom_tags"');
    expect(rendered).toContain('"grade"');
    expect(rendered).toContain('"reason"');
    expect(rendered).toContain('"confidence"');
  });
});
