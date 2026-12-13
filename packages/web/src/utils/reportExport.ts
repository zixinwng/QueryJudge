/**
 * Report export helpers. The round report downloads exactly the API payload
 * it displays (filtered low-score queries and the structured round diff), so
 * no client-side recomputation can drift from the server contract.
 */

export interface LowScoreExportItem {
  rank: number;
  product_id: string;
  title: string;
  grade: number | null;
  symptom_tags?: string[];
}

export interface LowScoreExportQuery {
  query_id: string;
  query: string;
  query_hash: string;
  avg_score: number;
  zero_result: boolean;
  error_tags: string[];
  symptom_tags?: string[];
  reasons: string[];
  daily_pv: number | null;
  top_k_items: LowScoreExportItem[];
}

export interface LowScoreExportPayload {
  round_id: string;
  max_score: number;
  limit: number;
  total: number;
  next_cursor?: string | null;
  queries: LowScoreExportQuery[];
}

const CSV_COLUMNS = [
  "query_id",
  "query",
  "query_hash",
  "avg_score",
  "zero_result",
  "error_tags",
  "symptom_tags",
  "reasons",
  "daily_pv",
  "top_k_items",
] as const;

/** RFC 4180-style quoting: quotes, commas, and newlines force a quoted cell. */
export function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (!/[",\n\r]/.test(text)) return text;
  return `"${text.replace(/"/g, '""')}"`;
}

function tagged(value: string[] | undefined): string {
  return (value ?? []).join("|");
}

/** CSV export of the currently displayed (already filtered) query page. */
export function buildLowScoreCsv(queries: readonly LowScoreExportQuery[]): string {
  const lines = [CSV_COLUMNS.join(",")];
  for (const query of queries) {
    lines.push(
      [
        query.query_id,
        query.query,
        query.query_hash,
        query.avg_score,
        query.zero_result,
        tagged(query.error_tags),
        tagged(query.symptom_tags),
        tagged(query.reasons),
        query.daily_pv,
        JSON.stringify(query.top_k_items),
      ]
        .map(csvEscape)
        .join(","),
    );
  }
  return lines.join("\n");
}

/** Pretty JSON export preserving the API payload shape (incl. `query_hash`). */
export function buildLowScoreJson(payload: LowScoreExportPayload | null): string {
  return JSON.stringify(payload, null, 2);
}

/** Browser download helper; separated from the builders so tests stay DOM-free. */
export function downloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
