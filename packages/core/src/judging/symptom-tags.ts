/**
 * Project-configurable business symptom tags.
 *
 * The JSON shape stored on `projects.symptom_tags_config` is
 * `{ enabled, require_below_grade, tags: [{ key, label, description? }] }`.
 * Keys are lowercase snake case and unique per project. Human/arbitration
 * submissions are validated strictly; LLM output is filtered leniently so a
 * hallucinated key never fails an annotation (it is dropped and audited).
 */

export interface SymptomTag {
  key: string;
  label: string;
  description?: string;
}

export interface SymptomTagsConfig {
  enabled: boolean;
  require_below_grade: number | null;
  tags: SymptomTag[];
}

export type HumanSymptomTagError =
  | "invalid_symptom_tag"
  | "symptom_tags_disabled"
  | "symptom_tag_required";

export type SymptomTagsValidation =
  | { ok: true; config: SymptomTagsConfig }
  | { ok: false; error: "invalid_request"; detail: string };

export type HumanSymptomTagsResult =
  | { ok: true; tags: string[] }
  | { ok: false; error: HumanSymptomTagError };

export interface LlmSymptomTagFilter {
  tags: string[];
  /** Rejected values, exactly as they appeared, for the audit trail. */
  dropped: string[];
  /** True when `symptom_tags` was present but not a string array. */
  malformed: boolean;
}

export const DEFAULT_SYMPTOM_TAGS_CONFIG: SymptomTagsConfig = {
  enabled: false,
  require_below_grade: null,
  tags: [],
};

/** E-commerce preset (labels are the default Chinese UI copy). */
export const ECOMMERCE_SYMPTOM_TAGS: SymptomTag[] = [
  { key: "category_mismatch", label: "类目不符" },
  { key: "brand_model_mismatch", label: "品牌或型号不符" },
  { key: "attribute_mismatch", label: "属性不符" },
  { key: "intent_mismatch", label: "搜索意图不符" },
  { key: "low_quality_or_policy", label: "低质或违规" },
  { key: "price_mismatch", label: "价格不符" },
];

/** Content/knowledge preset. */
export const CONTENT_SYMPTOM_TAGS: SymptomTag[] = [
  { key: "off_topic", label: "偏题" },
  { key: "outdated", label: "内容过时" },
  { key: "shallow_content", label: "内容单薄" },
  { key: "duplicate_spam", label: "重复或垃圾内容" },
  { key: "policy_violation", label: "违规内容" },
];

export const SYMPTOM_TAG_PRESETS: Record<
  "ecommerce" | "content",
  SymptomTag[]
> = {
  ecommerce: ECOMMERCE_SYMPTOM_TAGS,
  content: CONTENT_SYMPTOM_TAGS,
};

/**
 * Read-side parse for a stored `symptom_tags_json` cell. Null, malformed, and
 * non-string entries all degrade to a clean string array (historically `[]`).
 */
export function parseSymptomTagList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is string => typeof value === "string");
  } catch {
    return [];
  }
}

const KEY_RE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

function cloneTag(tag: SymptomTag): SymptomTag {
  return tag.description === undefined
    ? { key: tag.key, label: tag.label }
    : { key: tag.key, label: tag.label, description: tag.description };
}

/** Deep copy of a preset so callers can edit the form payload safely. */
export function presetTags(
  preset: "ecommerce" | "content",
): SymptomTag[] {
  return SYMPTOM_TAG_PRESETS[preset].map(cloneTag);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeTag(value: unknown): SymptomTag | null {
  if (!isRecord(value)) return null;
  const key = typeof value.key === "string" ? value.key.trim() : "";
  const label = typeof value.label === "string" ? value.label.trim() : "";
  if (!KEY_RE.test(key) || label === "" || label.length > 100) return null;
  const tag: SymptomTag = { key, label };
  if (value.description !== undefined) {
    if (typeof value.description !== "string") return null;
    const description = value.description.trim();
    if (description !== "") tag.description = description.slice(0, 500);
  }
  return tag;
}

/**
 * Lenient read-side parse for a stored `symptom_tags_config` JSON string.
 * Malformed input and invalid tag rows degrade to the disabled default so
 * historical projects never break reads.
 */
export function parseSymptomTagsConfig(
  raw: string | null | undefined,
): SymptomTagsConfig {
  if (raw === null || raw === undefined || raw === "") {
    return { ...DEFAULT_SYMPTOM_TAGS_CONFIG, tags: [] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_SYMPTOM_TAGS_CONFIG, tags: [] };
  }
  if (!isRecord(parsed)) {
    return { ...DEFAULT_SYMPTOM_TAGS_CONFIG, tags: [] };
  }
  const enabled = parsed.enabled === true;
  const requireBelow =
    typeof parsed.require_below_grade === "number" &&
    Number.isInteger(parsed.require_below_grade) &&
    parsed.require_below_grade >= 0
      ? parsed.require_below_grade
      : null;
  const tags: SymptomTag[] = [];
  const seen = new Set<string>();
  if (Array.isArray(parsed.tags)) {
    for (const candidate of parsed.tags) {
      const tag = normalizeTag(candidate);
      if (!tag || seen.has(tag.key)) continue;
      seen.add(tag.key);
      tags.push(tag);
    }
  }
  return { enabled, require_below_grade: requireBelow, tags };
}

/**
 * Strict write-side validation. `levels` is the project's grading level count;
 * `require_below_grade` must be `null` or an integer in `[0, levels)`.
 */
export function validateSymptomTagsConfig(
  input: unknown,
  levels: number,
): SymptomTagsValidation {
  if (!isRecord(input)) {
    return { ok: false, error: "invalid_request", detail: "symptom_tags_config must be an object" };
  }
  if (typeof input.enabled !== "boolean") {
    return { ok: false, error: "invalid_request", detail: "enabled must be a boolean" };
  }
  let requireBelow: number | null = null;
  if (input.require_below_grade !== undefined && input.require_below_grade !== null) {
    if (
      typeof input.require_below_grade !== "number" ||
      !Number.isInteger(input.require_below_grade) ||
      input.require_below_grade < 0 ||
      input.require_below_grade >= levels
    ) {
      return {
        ok: false,
        error: "invalid_request",
        detail: `require_below_grade must be null or an integer in [0, ${levels - 1}]`,
      };
    }
    requireBelow = input.require_below_grade;
  }
  if (!Array.isArray(input.tags)) {
    return { ok: false, error: "invalid_request", detail: "tags must be an array" };
  }

  const tags: SymptomTag[] = [];
  const seen = new Set<string>();
  for (const candidate of input.tags) {
    if (!isRecord(candidate)) {
      return { ok: false, error: "invalid_request", detail: "tags must contain objects" };
    }
    if (typeof candidate.key !== "string" || !KEY_RE.test(candidate.key.trim())) {
      return {
        ok: false,
        error: "invalid_request",
        detail: "tag keys must be non-empty lowercase snake case",
      };
    }
    const key = candidate.key.trim();
    if (seen.has(key)) {
      return { ok: false, error: "invalid_request", detail: `duplicate tag key: ${key}` };
    }
    if (typeof candidate.label !== "string" || candidate.label.trim() === "") {
      return { ok: false, error: "invalid_request", detail: `tag ${key} requires a label` };
    }
    const tag: SymptomTag = { key, label: candidate.label.trim() };
    if (candidate.description !== undefined) {
      if (typeof candidate.description !== "string") {
        return {
          ok: false,
          error: "invalid_request",
          detail: `tag ${key} description must be a string`,
        };
      }
      const description = candidate.description.trim();
      if (description !== "") tag.description = description;
    }
    seen.add(key);
    tags.push(tag);
  }

  return {
    ok: true,
    config: { enabled: input.enabled, require_below_grade: requireBelow, tags },
  };
}

function configuredKeys(config: SymptomTagsConfig): Set<string> {
  return new Set(config.tags.map((tag) => tag.key));
}

/**
 * Strict human/arbitration validation against the project vocabulary.
 * `raw` is the request's `symptom_tags` value (undefined/null means absent).
 */
export function validateHumanSymptomTags(
  config: SymptomTagsConfig,
  raw: unknown,
  grade: number,
): HumanSymptomTagsResult {
  if (raw === undefined || raw === null) {
    if (
      config.enabled &&
      config.require_below_grade !== null &&
      grade < config.require_below_grade
    ) {
      return { ok: false, error: "symptom_tag_required" };
    }
    return { ok: true, tags: [] };
  }
  if (!Array.isArray(raw) || raw.some((value) => typeof value !== "string")) {
    return { ok: false, error: "invalid_symptom_tag" };
  }

  const tags: string[] = [];
  const seen = new Set<string>();
  for (const value of raw as string[]) {
    if (seen.has(value)) continue;
    seen.add(value);
    tags.push(value);
  }

  if (tags.length > 0 && !config.enabled) {
    return { ok: false, error: "symptom_tags_disabled" };
  }
  if (config.enabled) {
    const keys = configuredKeys(config);
    if (tags.some((tag) => !keys.has(tag))) {
      return { ok: false, error: "invalid_symptom_tag" };
    }
  }
  if (
    config.enabled &&
    config.require_below_grade !== null &&
    grade < config.require_below_grade &&
    tags.length === 0
  ) {
    return { ok: false, error: "symptom_tag_required" };
  }
  return { ok: true, tags };
}

/**
 * Lenient LLM validation: keep configured keys, drop everything else. A
 * non-array `symptom_tags` is reported as malformed but never throws, so the
 * annotation vote itself is still recorded.
 */
export function filterLlmSymptomTags(
  config: SymptomTagsConfig,
  raw: unknown,
): LlmSymptomTagFilter {
  if (raw === undefined || raw === null) {
    return { tags: [], dropped: [], malformed: false };
  }
  if (!Array.isArray(raw)) {
    return { tags: [], dropped: [String(raw)], malformed: true };
  }

  const keys = config.enabled ? configuredKeys(config) : new Set<string>();
  const tags: string[] = [];
  const dropped: string[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    if (typeof value !== "string") {
      dropped.push(JSON.stringify(value) ?? String(value));
      continue;
    }
    if (!keys.has(value)) {
      dropped.push(value);
      continue;
    }
    if (!seen.has(value)) {
      seen.add(value);
      tags.push(value);
    }
  }
  return { tags, dropped, malformed: false };
}
