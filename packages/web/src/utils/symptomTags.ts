/**
 * Project-configurable business symptom tags (CONTRACTS §3.1) mirrored for the
 * web console. The server owns validation; this module only projects the
 * read-only configuration into chip visibility and submission payloads.
 */

export interface SymptomTagDefinition {
  key: string;
  label: string;
  description?: string;
}

export interface SymptomTagsConfig {
  enabled: boolean;
  require_below_grade: number | null;
  tags: SymptomTagDefinition[];
}

export const DEFAULT_SYMPTOM_TAGS_CONFIG: SymptomTagsConfig = {
  enabled: false,
  require_below_grade: null,
  tags: [],
};

/** E-commerce preset — keys match packages/core/src/judging/symptom-tags.ts. */
export const ECOMMERCE_SYMPTOM_PRESET: SymptomTagDefinition[] = [
  { key: "category_mismatch", label: "类目不符" },
  { key: "brand_model_mismatch", label: "品牌或型号不符" },
  { key: "attribute_mismatch", label: "属性不符" },
  { key: "intent_mismatch", label: "搜索意图不符" },
  { key: "low_quality_or_policy", label: "低质或违规" },
  { key: "price_mismatch", label: "价格不符" },
];

/** Content/knowledge preset. */
export const CONTENT_SYMPTOM_PRESET: SymptomTagDefinition[] = [
  { key: "off_topic", label: "偏题" },
  { key: "outdated", label: "内容过时" },
  { key: "shallow_content", label: "内容单薄" },
  { key: "duplicate_spam", label: "重复或垃圾内容" },
  { key: "policy_violation", label: "违规内容" },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeTag(value: unknown): SymptomTagDefinition | null {
  if (!isRecord(value)) return null;
  const key = typeof value.key === "string" ? value.key.trim() : "";
  const label = typeof value.label === "string" ? value.label.trim() : "";
  if (key === "" || label === "") return null;
  const tag: SymptomTagDefinition = { key, label };
  if (typeof value.description === "string" && value.description.trim() !== "") {
    tag.description = value.description.trim();
  }
  return tag;
}

/** Lenient read-side projection so a malformed preview never breaks the form. */
export function normalizeSymptomTagsConfig(input: unknown): SymptomTagsConfig {
  if (!isRecord(input)) {
    return { ...DEFAULT_SYMPTOM_TAGS_CONFIG, tags: [] };
  }
  const tags: SymptomTagDefinition[] = [];
  const seen = new Set<string>();
  if (Array.isArray(input.tags)) {
    for (const candidate of input.tags) {
      const tag = normalizeTag(candidate);
      if (!tag || seen.has(tag.key)) continue;
      seen.add(tag.key);
      tags.push(tag);
    }
  }
  const requireBelow =
    typeof input.require_below_grade === "number" &&
    Number.isInteger(input.require_below_grade) &&
    input.require_below_grade >= 0
      ? input.require_below_grade
      : null;
  return {
    enabled: input.enabled === true,
    require_below_grade: requireBelow,
    tags,
  };
}

/** Effective chip threshold: explicit `require_below_grade`, else the
 *  documented "below 2" default. Null when the project disables tags. */
export function effectiveTagThreshold(config: SymptomTagsConfig): number | null {
  if (!config.enabled) return null;
  return config.require_below_grade ?? 2;
}

/** Tags to show for the selected grade (empty above the threshold). */
export function tagsForGrade(
  config: SymptomTagsConfig,
  grade: number,
): SymptomTagDefinition[] {
  const threshold = effectiveTagThreshold(config);
  if (threshold === null || grade >= threshold) return [];
  return config.tags;
}

/** Submission payload: visible tags only, stale/unknown selections dropped. */
export function selectedSubmissionTags(
  config: SymptomTagsConfig,
  grade: number,
  selected: readonly string[],
): string[] {
  const allowed = new Set(tagsForGrade(config, grade).map((tag) => tag.key));
  return selected.filter((key) => allowed.has(key));
}

/** Multi-select toggle preserving first-seen order. */
export function toggleTag(selected: readonly string[], key: string): string[] {
  return selected.includes(key)
    ? selected.filter((value) => value !== key)
    : [...selected, key];
}
