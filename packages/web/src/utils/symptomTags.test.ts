import { describe, expect, it } from "vitest";

import {
  CONTENT_SYMPTOM_PRESET,
  DEFAULT_SYMPTOM_TAGS_CONFIG,
  ECOMMERCE_SYMPTOM_PRESET,
  effectiveTagThreshold,
  normalizeSymptomTagsConfig,
  selectedSubmissionTags,
  tagsForGrade,
  toggleTag,
  type SymptomTagsConfig,
} from "./symptomTags";

const enabled: SymptomTagsConfig = {
  enabled: true,
  require_below_grade: null,
  tags: [
    { key: "category_mismatch", label: "类目不符" },
    { key: "price_mismatch", label: "价格不符" },
  ],
};

describe("symptom tag presets", () => {
  it("mirrors the CONTRACTS §3.1 e-commerce vocabulary", () => {
    expect(ECOMMERCE_SYMPTOM_PRESET.map((tag) => tag.key)).toEqual([
      "category_mismatch",
      "brand_model_mismatch",
      "attribute_mismatch",
      "intent_mismatch",
      "low_quality_or_policy",
      "price_mismatch",
    ]);
  });

  it("offers a content preset", () => {
    expect(CONTENT_SYMPTOM_PRESET.map((tag) => tag.key)).toContain("off_topic");
    expect(CONTENT_SYMPTOM_PRESET.map((tag) => tag.key)).toContain("outdated");
  });
});

describe("tag visibility", () => {
  it("is hidden when the project disables symptom tags", () => {
    const disabled: SymptomTagsConfig = {
      ...enabled,
      enabled: false,
    };
    expect(effectiveTagThreshold(disabled)).toBeNull();
    expect(tagsForGrade(disabled, 0)).toEqual([]);
  });

  it("defaults to a below-2 threshold when none is configured", () => {
    expect(effectiveTagThreshold(enabled)).toBe(2);
    expect(tagsForGrade(enabled, 1).map((tag) => tag.key)).toEqual([
      "category_mismatch",
      "price_mismatch",
    ]);
    expect(tagsForGrade(enabled, 2)).toEqual([]);
  });

  it("honors a project require_below_grade", () => {
    const config: SymptomTagsConfig = { ...enabled, require_below_grade: 1 };
    expect(effectiveTagThreshold(config)).toBe(1);
    expect(tagsForGrade(config, 0)).toHaveLength(2);
    expect(tagsForGrade(config, 1)).toEqual([]);
  });

  it("omits stale selections and hidden grades from the payload", () => {
    expect(selectedSubmissionTags(enabled, 1, ["price_mismatch", "removed_key"])).toEqual([
      "price_mismatch",
    ]);
    expect(selectedSubmissionTags(enabled, 2, ["price_mismatch"])).toEqual([]);
  });

  it("toggles a key while preserving first-seen order", () => {
    expect(toggleTag([], "price_mismatch")).toEqual(["price_mismatch"]);
    expect(toggleTag(["price_mismatch"], "category_mismatch")).toEqual([
      "price_mismatch",
      "category_mismatch",
    ]);
    expect(toggleTag(["price_mismatch", "category_mismatch"], "price_mismatch")).toEqual([
      "category_mismatch",
    ]);
  });
});

describe("normalizeSymptomTagsConfig", () => {
  it("falls back to the disabled default for malformed input", () => {
    expect(normalizeSymptomTagsConfig(null)).toEqual(DEFAULT_SYMPTOM_TAGS_CONFIG);
    expect(normalizeSymptomTagsConfig("nope")).toEqual(DEFAULT_SYMPTOM_TAGS_CONFIG);
  });

  it("keeps only string keys and labels", () => {
    expect(
      normalizeSymptomTagsConfig({
        enabled: true,
        require_below_grade: 1,
        tags: [
          { key: "category_mismatch", label: "类目不符" },
          { key: "", label: "空" },
          { key: "price_mismatch" },
        ],
      }),
    ).toEqual({
      enabled: true,
      require_below_grade: 1,
      tags: [{ key: "category_mismatch", label: "类目不符" }],
    });
  });
});
