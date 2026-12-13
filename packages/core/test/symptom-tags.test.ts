import { describe, expect, it } from "vitest";
import {
  CONTENT_SYMPTOM_TAGS,
  DEFAULT_SYMPTOM_TAGS_CONFIG,
  ECOMMERCE_SYMPTOM_TAGS,
  filterLlmSymptomTags,
  parseSymptomTagsConfig,
  validateHumanSymptomTags,
  validateSymptomTagsConfig,
  type SymptomTagsConfig,
} from "../src/judging/symptom-tags";

const enabled: SymptomTagsConfig = {
  enabled: true,
  require_below_grade: 2,
  tags: [
    { key: "category_mismatch", label: "类目不符" },
    { key: "price_mismatch", label: "价格不符" },
  ],
};

describe("symptom tag presets", () => {
  it("exposes the documented e-commerce and content keys", () => {
    expect(ECOMMERCE_SYMPTOM_TAGS.map((tag) => tag.key)).toEqual([
      "category_mismatch",
      "brand_model_mismatch",
      "attribute_mismatch",
      "intent_mismatch",
      "low_quality_or_policy",
      "price_mismatch",
    ]);
    expect(CONTENT_SYMPTOM_TAGS.map((tag) => tag.key)).toEqual([
      "off_topic",
      "outdated",
      "shallow_content",
      "duplicate_spam",
      "policy_violation",
    ]);
  });
});

describe("parseSymptomTagsConfig", () => {
  it("defaults disabled when the stored JSON is missing or malformed", () => {
    expect(parseSymptomTagsConfig(null)).toEqual(DEFAULT_SYMPTOM_TAGS_CONFIG);
    expect(parseSymptomTagsConfig("{not json")).toEqual(DEFAULT_SYMPTOM_TAGS_CONFIG);
  });

  it("drops invalid and duplicate stored rows without throwing", () => {
    const parsed = parseSymptomTagsConfig(
      JSON.stringify({
        enabled: true,
        require_below_grade: 1,
        tags: [
          { key: "category_mismatch", label: "类目不符" },
          { key: "category_mismatch", label: "重复" },
          { key: "Bad Key", label: "非法" },
          { key: "price_mismatch", label: "" },
          { key: "off_topic", label: "偏题", description: " 主题不符 " },
        ],
      }),
    );
    expect(parsed).toEqual({
      enabled: true,
      require_below_grade: 1,
      tags: [
        { key: "category_mismatch", label: "类目不符" },
        { key: "off_topic", label: "偏题", description: "主题不符" },
      ],
    });
  });
});

describe("validateSymptomTagsConfig", () => {
  it("accepts a unique snake-case taxonomy and null threshold", () => {
    const result = validateSymptomTagsConfig(
      {
        enabled: true,
        require_below_grade: null,
        tags: [{ key: "category_mismatch", label: " 类目不符 " }],
      },
      4,
    );
    expect(result).toEqual({
      ok: true,
      config: {
        enabled: true,
        require_below_grade: null,
        tags: [{ key: "category_mismatch", label: "类目不符" }],
      },
    });
  });

  it("rejects duplicate, empty, and non-snake-case keys", () => {
    for (const tags of [
      [
        { key: "category_mismatch", label: "a" },
        { key: "category_mismatch", label: "b" },
      ],
      [{ key: "", label: "a" }],
      [{ key: "CategoryMismatch", label: "a" }],
      [{ key: "category-mismatch", label: "a" }],
      [{ key: "category_mismatch", label: "" }],
    ]) {
      const result = validateSymptomTagsConfig(
        { enabled: true, require_below_grade: null, tags },
        4,
      );
      expect(result.ok, JSON.stringify(tags)).toBe(false);
      if (!result.ok) expect(result.error).toBe("invalid_request");
    }
  });

  it("bounds require_below_grade to the project's grading levels", () => {
    for (const requireBelow of [-1, 4, 1.5]) {
      const result = validateSymptomTagsConfig(
        { enabled: true, require_below_grade: requireBelow, tags: [] },
        4,
      );
      expect(result.ok).toBe(false);
    }
    expect(
      validateSymptomTagsConfig(
        { enabled: true, require_below_grade: 3, tags: [] },
        4,
      ).ok,
    ).toBe(true);
  });
});

describe("validateHumanSymptomTags", () => {
  it("accepts configured keys and deduplicates them", () => {
    expect(
      validateHumanSymptomTags(
        enabled,
        ["category_mismatch", "price_mismatch", "category_mismatch"],
        0,
      ),
    ).toEqual({ ok: true, tags: ["category_mismatch", "price_mismatch"] });
  });

  it("rejects unknown keys and malformed values", () => {
    expect(validateHumanSymptomTags(enabled, ["made_up"], 0)).toEqual({
      ok: false,
      error: "invalid_symptom_tag",
    });
    expect(validateHumanSymptomTags(enabled, "category_mismatch", 0)).toEqual({
      ok: false,
      error: "invalid_symptom_tag",
    });
    expect(validateHumanSymptomTags(enabled, [1], 0)).toEqual({
      ok: false,
      error: "invalid_symptom_tag",
    });
  });

  it("enforces the required threshold only below require_below_grade", () => {
    expect(validateHumanSymptomTags(enabled, [], 1)).toEqual({
      ok: false,
      error: "symptom_tag_required",
    });
    expect(validateHumanSymptomTags(enabled, [], 2)).toEqual({
      ok: true,
      tags: [],
    });
    expect(
      validateHumanSymptomTags(
        { enabled: true, require_below_grade: null, tags: enabled.tags },
        [],
        0,
      ),
    ).toEqual({ ok: true, tags: [] });
  });

  it("rejects any tags when the project disables the taxonomy", () => {
    expect(
      validateHumanSymptomTags(DEFAULT_SYMPTOM_TAGS_CONFIG, ["off_topic"], 0),
    ).toEqual({ ok: false, error: "symptom_tags_disabled" });
    expect(validateHumanSymptomTags(DEFAULT_SYMPTOM_TAGS_CONFIG, [], 0)).toEqual({
      ok: true,
      tags: [],
    });
  });
});

describe("filterLlmSymptomTags", () => {
  it("keeps configured keys and drops unknown/duplicate values", () => {
    expect(
      filterLlmSymptomTags(enabled, [
        "category_mismatch",
        "made_up_key",
        "category_mismatch",
        "price_mismatch",
      ]),
    ).toEqual({
      tags: ["category_mismatch", "price_mismatch"],
      dropped: ["made_up_key"],
      malformed: false,
    });
  });

  it("drops malformed output without throwing", () => {
    expect(filterLlmSymptomTags(enabled, "category_mismatch")).toEqual({
      tags: [],
      dropped: ["category_mismatch"],
      malformed: true,
    });
    expect(filterLlmSymptomTags(enabled, [1, { key: "x" }])).toEqual({
      tags: [],
      dropped: ["1", '{"key":"x"}'],
      malformed: false,
    });
    expect(filterLlmSymptomTags(enabled, undefined)).toEqual({
      tags: [],
      dropped: [],
      malformed: false,
    });
  });

  it("accepts no keys when the taxonomy is disabled", () => {
    expect(
      filterLlmSymptomTags(DEFAULT_SYMPTOM_TAGS_CONFIG, ["category_mismatch"]),
    ).toEqual({
      tags: [],
      dropped: ["category_mismatch"],
      malformed: false,
    });
  });
});
