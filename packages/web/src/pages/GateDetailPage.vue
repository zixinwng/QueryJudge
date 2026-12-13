<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";

import { api } from "../api/client";
import {
  AppButton,
  AppSkeleton,
  AppTextarea,
  DataTable,
  ErrorState,
  MetricTile,
  PageHeader,
  SectionHeader,
  StatusBadge,
  toast,
} from "../ui";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const projectId = computed(() => route.params.id as string);
const gateId = computed(() => route.params.gateId as string);

interface RegressedQuery {
  query_id: string;
  query: string;
  role?: string;
  base_score: number;
  target_score: number;
  delta: number;
}

interface GateRecord {
  gate_run_id: string;
  project_id: string;
  mode: string;
  status: string;
  verdict: string | null;
  source_ref: { ruleset_id?: string; ruleset_version?: string; system?: string };
  baseline_round_id: string | null;
  candidate_round_id: string | null;
  thresholds: Record<string, number>;
  metrics: {
    k: number;
    baseline_ndcg: number | null;
    candidate_ndcg: number | null;
    ndcg_delta: number | null;
    zero_result_rate_delta: number;
    target_improved_ratio: number | null;
    regressed_query_count: number;
  } | null;
  failed_checks: string[];
  regressed_queries: RegressedQuery[];
  callback_url: string | null;
  callback_status: string | null;
  error_code: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

const gate = ref<GateRecord | null>(null);
const loading = ref(true);
const loadError = ref("");
const note = ref("");

const THRESHOLDS = [
  "max_ndcg_drop",
  "max_single_query_drop",
  "max_zero_result_rate_increase",
  "min_improved_target_queries_ratio",
] as const;

const noteKey = computed(() => `qj:gateNote:${gateId.value}`);

const thresholdRows = computed(() => {
  if (!gate.value) return [];
  const failed = new Set(gate.value.failed_checks);
  return THRESHOLDS.map((id) => ({
    id,
    label: t(`page.gates.check.${id}`),
    threshold: gate.value?.thresholds[id] ?? null,
    result:
      gate.value?.status !== "completed"
        ? "pending"
        : failed.has(id)
          ? "fail"
          : "pass",
  }));
});

const regressedRows = computed(
  () => (gate.value?.regressed_queries ?? []) as unknown as Record<string, unknown>[],
);

const regressionColumns = computed(() => [
  { key: "query", label: t("page.gates.colQuery"), minWidth: 220, overflowTooltip: true },
  { key: "base_score", label: t("page.gates.colBase"), width: 110 },
  { key: "target_score", label: t("page.gates.colTarget"), width: 110 },
  { key: "delta", label: t("page.gates.colDelta"), width: 110 },
]);

function verdictLabel(verdict: string | null): string {
  if (verdict === "pass") return t("page.gates.verdict.pass");
  if (verdict === "fail") return t("page.gates.verdict.fail");
  if (verdict === "inconclusive") return t("page.gates.verdict.inconclusive");
  return t("page.gates.verdict.pending");
}

function verdictTone(verdict: string | null): "success" | "danger" | "warning" | "neutral" {
  if (verdict === "pass") return "success";
  if (verdict === "fail") return "danger";
  if (verdict === "inconclusive") return "warning";
  return "neutral";
}

function resultLabel(result: string): string {
  if (result === "pass") return t("page.gates.checkResult.pass");
  if (result === "fail") return t("page.gates.checkResult.fail");
  return t("page.gates.checkResult.pending");
}

function resultTone(result: string): "success" | "danger" | "neutral" {
  if (result === "pass") return "success";
  if (result === "fail") return "danger";
  return "neutral";
}

function modeLabel(mode: string): string {
  if (mode === "fast_llm") return t("page.gates.mode.fast");
  if (mode === "hybrid_async") return t("page.gates.mode.hybrid");
  return mode;
}

function formatNumber(value: number | null | undefined, digits = 4): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

function formatDelta(value: number): string {
  return value.toFixed(4);
}

function formatDate(value: string | null): string {
  return value === null ? "—" : new Date(value).toLocaleString("zh-CN");
}

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = "";
  try {
    gate.value = await api<GateRecord>(`/api/gates/${gateId.value}`);
    note.value = localStorage.getItem(noteKey.value) ?? "";
  } catch {
    gate.value = null;
    loadError.value = t("page.gates.loadError");
  } finally {
    loading.value = false;
  }
}

function saveNote(): void {
  localStorage.setItem(noteKey.value, note.value);
  toast.success(t("page.gates.noteSaved"));
}

function goBack(): void {
  void router.push(`/projects/${projectId.value}/gates`);
}

onMounted(load);
</script>

<template>
  <div class="gate-detail-page qj-page">
    <PageHeader
      :title="gate ? gate.source_ref?.ruleset_version ?? gate.gate_run_id : t('page.gates.detailTitle')"
      :subtitle="t('page.gates.detailSubtitle')"
    >
      <template #actions>
        <AppButton variant="ghost" size="sm" @click="goBack">
          {{ t("page.gates.back") }}
        </AppButton>
      </template>
    </PageHeader>

    <AppSkeleton v-if="loading" :rows="8" />
    <ErrorState v-else-if="loadError" :title="loadError" @retry="load" />

    <template v-else-if="gate">
      <section class="gate-summary">
        <div class="gate-verdict" :class="`gate-verdict--${verdictTone(gate.verdict)}`">
          <span class="gate-verdict__label">{{ t("page.gates.verdictLabel") }}</span>
          <StatusBadge :label="verdictLabel(gate.verdict)" :tone="verdictTone(gate.verdict)" />
        </div>
        <dl class="gate-meta">
          <div>
            <dt>{{ t("page.gates.colRuleset") }}</dt>
            <dd>{{ gate.source_ref?.ruleset_version ?? "—" }}</dd>
          </div>
          <div>
            <dt>{{ t("page.gates.colMode") }}</dt>
            <dd>{{ modeLabel(gate.mode) }}</dd>
          </div>
          <div>
            <dt>{{ t("page.gates.statusLabel") }}</dt>
            <dd>{{ t(`page.gates.status.${gate.status}`) }}</dd>
          </div>
          <div>
            <dt>{{ t("page.gates.completedAt") }}</dt>
            <dd>{{ formatDate(gate.completed_at) }}</dd>
          </div>
        </dl>
      </section>

      <section v-if="gate.metrics" class="gate-metrics">
        <h2 class="gate-section-title">{{ t("page.gates.metricsTitle", { k: gate.metrics.k }) }}</h2>
        <div class="gate-metric-grid">
          <MetricTile
            :label="t('page.gates.metric.baseline')"
            :value="formatNumber(gate.metrics.baseline_ndcg)"
          />
          <MetricTile
            :label="t('page.gates.metric.candidate')"
            :value="formatNumber(gate.metrics.candidate_ndcg)"
          />
          <MetricTile
            :label="t('page.gates.metric.delta')"
            :value="formatNumber(gate.metrics.ndcg_delta)"
            :tone="
              gate.metrics.ndcg_delta === null
                ? 'default'
                : gate.metrics.ndcg_delta >= 0
                  ? 'success'
                  : 'warning'
            "
          />
          <MetricTile
            :label="t('page.gates.metric.zeroResult')"
            :value="formatNumber(gate.metrics.zero_result_rate_delta)"
          />
          <MetricTile
            :label="t('page.gates.metric.improved')"
            :value="formatNumber(gate.metrics.target_improved_ratio)"
          />
          <MetricTile
            :label="t('page.gates.metric.regressed')"
            :value="String(gate.metrics.regressed_query_count)"
          />
        </div>
      </section>

      <section class="gate-thresholds">
        <SectionHeader :title="t('page.gates.thresholdsTitle')" />
        <div class="threshold-table">
          <div class="threshold-row threshold-row--head">
            <span>{{ t("page.gates.thresholdName") }}</span>
            <span>{{ t("page.gates.thresholdValue") }}</span>
            <span>{{ t("page.gates.thresholdResult") }}</span>
          </div>
          <div
            v-for="row in thresholdRows"
            :key="row.id"
            class="threshold-row"
            :data-check="row.id"
          >
            <span class="threshold-label">{{ row.label }}</span>
            <span class="threshold-value">{{ formatNumber(row.threshold) }}</span>
            <StatusBadge :label="resultLabel(row.result)" :tone="resultTone(row.result)" />
          </div>
        </div>
      </section>

      <section class="gate-regressions">
        <SectionHeader :title="t('page.gates.regressionsTitle')" />
        <DataTable
          v-if="regressedRows.length > 0"
          :columns="regressionColumns"
          :rows="regressedRows"
          :empty-text="t('page.gates.noRegressions')"
        >
          <template #cell-base_score="{ row }">
            {{ formatNumber(row.base_score as number) }}
          </template>
          <template #cell-target_score="{ row }">
            {{ formatNumber(row.target_score as number) }}
          </template>
          <template #cell-delta="{ row }">
            <span class="delta-down">{{ formatDelta(row.delta as number) }}</span>
          </template>
        </DataTable>
        <p v-else class="gate-empty">{{ t("page.gates.noRegressions") }}</p>
      </section>

      <section class="gate-note">
        <SectionHeader :title="t('page.gates.approvalNote')" />
        <p class="gate-note-hint">{{ t("page.gates.approvalHint") }}</p>
        <AppTextarea
          v-model="note"
          class="approval-note"
          :rows="3"
          :placeholder="t('page.gates.approvalPlaceholder')"
        />
        <div class="gate-note-actions">
          <AppButton variant="primary" size="sm" @click="saveNote">
            {{ t("page.gates.saveNote") }}
          </AppButton>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.gate-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.gate-verdict {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 160px;
}

.gate-verdict__label {
  color: var(--text-faint);
  font-size: 12px;
}

.gate-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3) var(--space-6);
  margin: 0;
}

.gate-meta dt {
  color: var(--text-faint);
  font-size: 11px;
}

.gate-meta dd {
  margin: 2px 0 0;
  color: var(--text);
  font-size: 13px;
  overflow-wrap: anywhere;
}

.gate-metrics,
.gate-thresholds,
.gate-regressions,
.gate-note {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-4);
}

.gate-section-title {
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.gate-metric-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
  gap: var(--space-3);
}

.threshold-table {
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.threshold-row {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) 100px;
  gap: var(--space-3);
  align-items: center;
  padding: var(--space-2) var(--space-3);
  border-top: 1px solid var(--line);
  font-size: 13px;
}

.threshold-row--head {
  border-top: 0;
  background: var(--surface-raised);
  color: var(--text-faint);
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
}

.threshold-label {
  color: var(--text);
}

.threshold-value {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}

.gate-empty {
  margin: 0;
  color: var(--text-faint);
  font-size: 13px;
}

.gate-note {
  padding: var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.gate-note-hint {
  margin: 0;
  color: var(--text-faint);
  font-size: 12px;
  line-height: 1.6;
}

.gate-note-actions {
  display: flex;
  justify-content: flex-end;
}

.delta-down {
  color: var(--danger);
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

@media (max-width: 639px) {
  .gate-summary {
    flex-direction: column;
  }

  .gate-meta {
    grid-template-columns: minmax(0, 1fr);
    width: 100%;
  }

  .threshold-row {
    grid-template-columns: minmax(0, 1fr) 72px;
    row-gap: var(--space-1);
  }

  .threshold-row > :nth-child(3) {
    grid-column: 1 / -1;
    justify-self: start;
  }

  .threshold-row--head > :nth-child(2) {
    display: none;
  }

  .gate-note-actions {
    position: sticky;
    bottom: 0;
    padding-top: var(--space-2);
  }
}
</style>
