import { describe, expect, it } from "vitest";

import {
  buildLowScoreCsv,
  buildLowScoreJson,
  csvEscape,
  type LowScoreExportPayload,
  type LowScoreExportQuery,
} from "./reportExport";

const query: LowScoreExportQuery = {
  query_id: "q1",
  query: 'iPhone 16, "Pro"',
  query_hash: "e3b0c44298fc1c149afbf4c8996fb924",
  avg_score: 0.5,
  zero_result: false,
  error_tags: ["low_relevance"],
  symptom_tags: ["category_mismatch"],
  reasons: ["首位返回手机壳", "型号不符"],
  daily_pv: 120,
  top_k_items: [
    {
      rank: 1,
      product_id: "sku_991",
      title: "适用苹果16防摔手机壳",
      grade: 0,
      symptom_tags: ["category_mismatch"],
    },
  ],
};

const payload: LowScoreExportPayload = {
  round_id: "r1",
  max_score: 1.5,
  limit: 200,
  total: 1,
  next_cursor: null,
  queries: [query],
};

describe("low-score CSV export", () => {
  it("quotes values containing commas, quotes, and newlines", () => {
    expect(csvEscape("plain")).toBe("plain");
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('a"b')).toBe('"a""b"');
    expect(csvEscape("a\nb")).toBe('"a\nb"');
  });

  it("writes the contract columns and the filtered rows", () => {
    const csv = buildLowScoreCsv([query]);
    const lines = csv.split("\n");
    expect(lines[0]).toBe(
      "query_id,query,query_hash,avg_score,zero_result,error_tags,symptom_tags,reasons,daily_pv,top_k_items",
    );
    expect(lines[1]).toContain('"iPhone 16, ""Pro"""');
    expect(lines[1]).toContain("category_mismatch");
    expect(lines[1]).toContain("low_relevance");
  });

  it("handles an empty filtered set with a header only", () => {
    expect(buildLowScoreCsv([])).toBe(
      "query_id,query,query_hash,avg_score,zero_result,error_tags,symptom_tags,reasons,daily_pv,top_k_items",
    );
  });
});

describe("low-score JSON export", () => {
  it("keeps the API payload shape, including query_hash and tags", () => {
    const json = JSON.parse(buildLowScoreJson(payload)) as LowScoreExportPayload;
    expect(json.round_id).toBe("r1");
    expect(json.queries[0]?.query_hash).toBe(query.query_hash);
    expect(json.queries[0]?.symptom_tags).toEqual(["category_mismatch"]);
    expect(json.next_cursor).toBeNull();
  });
});
