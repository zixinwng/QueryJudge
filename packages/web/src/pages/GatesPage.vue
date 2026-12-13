<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";

import { api } from "../api/client";
import {
  AppButton,
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  PageHeader,
  StatusBadge,
} from "../ui";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const projectId = computed(() => route.params.id as string);

interface GateRecord {
  gate_run_id: string;
  project_id: string;
  mode: string;
  status: string;
  verdict: string | null;
  source_ref: { ruleset_id?: string; ruleset_version?: string; system?: string };
  metrics: { ndcg_delta?: number | null } | null;
  created_at: string;
  completed_at: string | null;
}

const gates = ref<GateRecord[]>([]);
const total = ref(0);
const loading = ref(true);
const loadError = ref("");

const columns = computed(() => [
  {
    key: "ruleset",
    label: t("page.gates.colRuleset"),
    minWidth: 180,
    mobile: { primary: true },
  },
  { key: "mode", label: t("page.gates.colMode"), width: 130, mobile: { order: 10 } },
  { key: "status", label: t("page.gates.colStatus"), width: 110, mobile: { order: 20 } },
  { key: "verdict", label: t("page.gates.colVerdict"), width: 110, mobile: { order: 30 } },
  { key: "created", label: t("page.gates.colCreated"), width: 180, mobile: { order: 40 } },
  {
    key: "actions",
    label: t("page.gates.colActions"),
    width: 100,
    align: "right" as const,
    mobile: { action: true },
  },
]);

const rows = computed<Record<string, unknown>[]>(
  () => gates.value.map((gate) => ({ ...gate })),
);

function asGate(row: Record<string, unknown>): GateRecord {
  return row as unknown as GateRecord;
}

function rulesetVersion(gate: GateRecord): string {
  return gate.source_ref?.ruleset_version ?? "—";
}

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

function statusLabel(status: string): string {
  return t(`page.gates.status.${status}`);
}

function modeLabel(mode: string): string {
  if (mode === "fast_llm") return t("page.gates.mode.fast");
  if (mode === "hybrid_async") return t("page.gates.mode.hybrid");
  return mode;
}

function formatDate(value: string | null): string {
  return value === null ? "—" : new Date(value).toLocaleString("zh-CN");
}

function openGate(gate: GateRecord): void {
  void router.push(`/projects/${projectId.value}/gates/${gate.gate_run_id}`);
}

function openRow(row: Record<string, unknown>): void {
  openGate(asGate(row));
}

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = "";
  try {
    const res = await api<{ items: GateRecord[]; total: number }>(
      `/api/projects/${projectId.value}/gates?page=1&page_size=20`,
    );
    gates.value = res.items;
    total.value = res.total;
  } catch {
    loadError.value = t("page.gates.loadError");
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="gates-page qj-page">
    <PageHeader :title="t('page.gates.title')" :subtitle="t('page.gates.subtitle')">
      <template #actions>
        <AppButton variant="ghost" size="sm" :loading="loading" @click="load">
          {{ t("page.gates.refresh") }}
        </AppButton>
      </template>
    </PageHeader>

    <ErrorState v-if="loadError" :title="loadError" @retry="load" />

    <FilterBar>
      <span class="gate-count">{{ t("page.gates.count", { count: total }) }}</span>
    </FilterBar>

    <DataTable
      v-if="loading || gates.length > 0"
      :columns="columns"
      :rows="rows"
      :loading="loading"
      :empty-text="t('page.gates.empty')"
      row-class-name="gate-row"
      @row-click="openRow"
    >
      <template #cell-ruleset="{ row }">
        <div class="ruleset-cell">
          <span class="ruleset-version">{{ rulesetVersion(asGate(row)) }}</span>
          <span class="ruleset-id">{{ asGate(row).source_ref?.ruleset_id ?? "" }}</span>
        </div>
      </template>
      <template #cell-mode="{ row }">
        {{ modeLabel(String(row.mode)) }}
      </template>
      <template #cell-status="{ row }">
        <StatusBadge :label="statusLabel(String(row.status))" :tone="row.status === 'failed' ? 'danger' : 'neutral'" />
      </template>
      <template #cell-verdict="{ row }">
        <StatusBadge
          :label="verdictLabel(asGate(row).verdict)"
          :tone="verdictTone(asGate(row).verdict)"
        />
      </template>
      <template #cell-created="{ row }">
        {{ formatDate(asGate(row).created_at) }}
      </template>
      <template #cell-actions="{ row }">
        <AppButton variant="ghost" size="sm" @click.stop="openRow(row)">
          {{ t("page.gates.detail") }}
        </AppButton>
      </template>
    </DataTable>
    <EmptyState
      v-else-if="!loadError"
      :title="t('page.gates.empty')"
      :description="t('page.gates.emptyHint')"
    />
  </div>
</template>

<style scoped>
.gate-count {
  color: var(--text-muted);
  font-size: 12px;
}

.ruleset-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ruleset-version {
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.ruleset-id {
  color: var(--text-faint);
  font-size: 11px;
}

:deep(.gate-row) {
  cursor: pointer;
}

@media (max-width: 639px) {
  .ruleset-version {
    font-size: 12px;
  }
}
</style>
