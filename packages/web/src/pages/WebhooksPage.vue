<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";

import { ApiError, api } from "../api/client";
import {
  AppAlert,
  AppButton,
  AppCheckbox,
  AppDialog,
  AppForm,
  AppFormItem,
  AppInput,
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  SectionHeader,
  confirm,
  toast,
} from "../ui";

const { t } = useI18n();
const route = useRoute();
const projectId = computed(() => route.params.id as string);

interface Webhook {
  id: string;
  url: string;
  enabled: boolean;
  events: string[];
  has_secret: boolean;
  created_at: string;
  updated_at: string;
  secret?: string;
}

const EVENTS = ["round.completed", "gate.completed"] as const;

const items = ref<Webhook[]>([]);
const loading = ref(true);
const loadError = ref("");
const actionError = ref("");
const testingId = ref<string | null>(null);
const testResults = ref<Record<string, { delivered: boolean; status: number | null }>>({});
const revealed = ref<{ url: string; secret: string } | null>(null);

const createVisible = ref(false);
const editVisible = ref(false);
const saving = ref(false);
const formError = ref("");
const form = reactive({
  id: "",
  url: "",
  secret: "",
  enabled: true,
  events: ["round.completed"] as string[],
});

const columns = computed(() => [
  { key: "url", label: t("page.webhooks.colUrl"), minWidth: 260, overflowTooltip: true, mobile: { primary: true } },
  { key: "events", label: t("page.webhooks.colEvents"), minWidth: 180, mobile: { order: 10 } },
  { key: "enabled", label: t("page.webhooks.colEnabled"), width: 90, mobile: { order: 20 } },
  { key: "secret", label: t("page.webhooks.colSecret"), width: 120, mobile: { order: 30 } },
  {
    key: "actions",
    label: t("page.webhooks.colActions"),
    width: 220,
    align: "right" as const,
    mobile: { action: true },
  },
]);

const rows = computed<Record<string, unknown>[]>(() =>
  items.value.map((item) => ({ ...item })),
);

const eventOptions = computed(() =>
  EVENTS.map((event) => ({
    key: event,
    label: t(`page.webhooks.event.${event === "round.completed" ? "round" : "gate"}`),
  })),
);

function eventLabel(event: string): string {
  if (event === "round.completed") return t("page.webhooks.event.round");
  if (event === "gate.completed") return t("page.webhooks.event.gate");
  return event;
}

function toggleEvent(event: string): void {
  form.events = form.events.includes(event)
    ? form.events.filter((value) => value !== event)
    : [...form.events, event];
}

function resetForm(): void {
  form.id = "";
  form.url = "";
  form.secret = "";
  form.enabled = true;
  form.events = ["round.completed"];
  formError.value = "";
}

function openCreate(): void {
  resetForm();
  createVisible.value = true;
}

function openEdit(row: Webhook): void {
  resetForm();
  form.id = row.id;
  form.url = row.url;
  form.enabled = row.enabled;
  form.events = row.events.length > 0 ? [...row.events] : ["round.completed"];
  editVisible.value = true;
}

function openEditIndex(index: number): void {
  const hook = items.value[index];
  if (hook) openEdit(hook);
}

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = "";
  try {
    const res = await api<{ items: Webhook[] }>(`/api/projects/${projectId.value}/webhooks`);
    items.value = res.items;
  } catch {
    loadError.value = t("page.webhooks.loadError");
  } finally {
    loading.value = false;
  }
}

async function submitForm(mode: "create" | "edit"): Promise<void> {
  formError.value = "";
  if (form.url.trim() === "") {
    formError.value = t("page.webhooks.error.urlRequired");
    return;
  }
  if (form.events.length === 0) {
    formError.value = t("page.webhooks.error.eventsRequired");
    return;
  }

  saving.value = true;
  try {
    const body: Record<string, unknown> = {
      url: form.url.trim(),
      enabled: form.enabled,
      events: form.events,
    };
    if (form.secret.trim() !== "") body.secret = form.secret.trim();

    const saved =
      mode === "create"
        ? await api<Webhook>(`/api/projects/${projectId.value}/webhooks`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        : await api<Webhook>(`/api/projects/${projectId.value}/webhooks/${form.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });

    createVisible.value = false;
    editVisible.value = false;
    if (typeof saved.secret === "string" && saved.secret !== "") {
      revealed.value = { url: saved.url, secret: saved.secret };
    }
    await load();
    toast.success(t("page.webhooks.saved"));
  } catch (err) {
    formError.value = t("page.webhooks.error.save", {
      code: err instanceof ApiError ? err.code : "unknown",
    });
  } finally {
    saving.value = false;
  }
}

async function onTest(row: Webhook): Promise<void> {
  actionError.value = "";
  testingId.value = row.id;
  try {
    const result = await api<{
      delivered: boolean;
      status: number | null;
      delivery_id: string;
      has_secret: boolean;
    }>(`/api/projects/${projectId.value}/webhooks/${row.id}/test`, { method: "POST" });
    testResults.value = {
      ...testResults.value,
      [row.id]: { delivered: result.delivered, status: result.status },
    };
  } catch (err) {
    actionError.value = t("page.webhooks.error.test", {
      code: err instanceof ApiError ? err.code : "unknown",
    });
  } finally {
    testingId.value = null;
  }
}

function onTestIndex(index: number): void {
  const hook = items.value[index];
  if (hook) void onTest(hook);
}

async function onDelete(row: Webhook): Promise<void> {
  const confirmed = await confirm({
    title: t("page.webhooks.deleteTitle"),
    message: t("page.webhooks.deleteConfirm", { url: row.url }),
    confirmLabel: t("page.webhooks.delete"),
    cancelLabel: t("page.webhooks.cancel"),
  });
  if (!confirmed) return;

  actionError.value = "";
  try {
    await api(`/api/projects/${projectId.value}/webhooks/${row.id}`, { method: "DELETE" });
    await load();
  } catch (err) {
    actionError.value = t("page.webhooks.error.delete", {
      code: err instanceof ApiError ? err.code : "unknown",
    });
  }
}

function onDeleteIndex(index: number): void {
  const hook = items.value[index];
  if (hook) void onDelete(hook);
}

onMounted(load);
</script>

<template>
  <div class="webhooks-page qj-page">
    <PageHeader :title="t('page.webhooks.title')" :subtitle="t('page.webhooks.subtitle')">
      <template #actions>
        <AppButton variant="primary" size="sm" @click="openCreate">
          {{ t("page.webhooks.create") }}
        </AppButton>
      </template>
    </PageHeader>

    <ErrorState v-if="loadError" :title="loadError" @retry="load" />
    <AppAlert v-if="actionError" type="error" :title="actionError" :closable="false" />

    <div v-if="revealed" class="webhook-secret">
      <SectionHeader :title="t('page.webhooks.secretTitle')" />
      <p class="secret-warning">{{ t("page.webhooks.secretWarning") }}</p>
      <code class="secret-value">{{ revealed.secret }}</code>
      <p class="secret-url">{{ revealed.url }}</p>
      <AppButton variant="secondary" size="sm" @click="revealed = null">
        {{ t("page.webhooks.close") }}
      </AppButton>
    </div>

    <DataTable
      v-if="loading || items.length > 0"
      :columns="columns"
      :rows="rows"
      :loading="loading"
      :empty-text="t('page.webhooks.empty')"
      row-key="id"
    >
      <template #cell-url="{ row }">
        <code class="webhook-url">{{ row.url }}</code>
      </template>
      <template #cell-events="{ row }">
        <div class="event-tags">
          <span v-for="event in (row.events as string[])" :key="event" class="event-tag">
            {{ eventLabel(event) }}
          </span>
        </div>
      </template>
      <template #cell-enabled="{ row }">
        {{ row.enabled ? t("page.webhooks.enabled") : t("page.webhooks.disabled") }}
      </template>
      <template #cell-secret="{ row }">
        {{ row.has_secret ? t("page.webhooks.secretConfigured") : t("page.webhooks.secretMissing") }}
      </template>
      <template #cell-actions="{ index }">
        <div class="row-actions">
          <AppButton
            variant="ghost"
            size="sm"
            :loading="testingId === items[index]?.id"
            @click="onTestIndex(index)"
          >
            {{ t("page.webhooks.test") }}
          </AppButton>
          <AppButton variant="ghost" size="sm" @click="openEditIndex(index)">
            {{ t("page.webhooks.edit") }}
          </AppButton>
          <AppButton variant="danger-ghost" size="sm" @click="onDeleteIndex(index)">
            {{ t("page.webhooks.delete") }}
          </AppButton>
        </div>
        <div
          v-if="testResults[String(items[index]?.id)]"
          class="webhook-test-result"
          role="status"
        >
          {{
            testResults[String(items[index]?.id)]?.delivered
              ? t("page.webhooks.testSuccess")
              : t("page.webhooks.testFailure")
          }}
          <template v-if="testResults[String(items[index]?.id)]?.status !== null">
            · {{ t("page.webhooks.testStatus", { status: testResults[String(items[index]?.id)]?.status }) }}
          </template>
        </div>
      </template>
    </DataTable>
    <EmptyState
      v-else-if="!loadError"
      :title="t('page.webhooks.empty')"
      :description="t('page.webhooks.emptyHint')"
    >
      <template #actions>
        <AppButton variant="primary" size="sm" @click="openCreate">
          {{ t("page.webhooks.create") }}
        </AppButton>
      </template>
    </EmptyState>

    <AppDialog
      v-model="createVisible"
      :title="t('page.webhooks.createTitle')"
      width="520px"
    >
      <AppAlert v-if="formError" type="error" :title="formError" :closable="false" />
      <AppForm :model="form" label-position="top" @submit.prevent="submitForm('create')">
        <AppFormItem :label="t('page.webhooks.url')">
          <AppInput
            v-model="form.url"
            :placeholder="t('page.webhooks.urlPlaceholder')"
            :maxlength="2048"
          />
        </AppFormItem>
        <AppFormItem :label="t('page.webhooks.secret')">
          <AppInput
            v-model="form.secret"
            :placeholder="t('page.webhooks.secretPlaceholder')"
            :maxlength="200"
          />
          <p class="dialog-hint">{{ t("page.webhooks.secretHint") }}</p>
        </AppFormItem>
        <AppFormItem :label="t('page.webhooks.events')">
          <div class="event-choices">
            <AppCheckbox
              v-for="option in eventOptions"
              :key="option.key"
              :model-value="form.events.includes(option.key)"
              :label="option.label"
              @update:model-value="toggleEvent(option.key)"
            />
          </div>
        </AppFormItem>
        <AppFormItem :label="t('page.webhooks.enabled')">
          <AppCheckbox v-model="form.enabled" :label="t('page.webhooks.enabled')" />
        </AppFormItem>
      </AppForm>
      <template #footer>
        <AppButton variant="secondary" @click="createVisible = false">
          {{ t("page.webhooks.cancel") }}
        </AppButton>
        <AppButton
          variant="primary"
          :loading="saving"
          :disabled="saving"
          @click="submitForm('create')"
        >
          {{ saving ? t("page.webhooks.saving") : t("page.webhooks.submitCreate") }}
        </AppButton>
      </template>
    </AppDialog>

    <AppDialog
      v-model="editVisible"
      :title="t('page.webhooks.editTitle')"
      width="520px"
    >
      <AppAlert v-if="formError" type="error" :title="formError" :closable="false" />
      <AppForm :model="form" label-position="top" @submit.prevent="submitForm('edit')">
        <AppFormItem :label="t('page.webhooks.url')">
          <AppInput v-model="form.url" :placeholder="t('page.webhooks.urlPlaceholder')" />
        </AppFormItem>
        <AppFormItem :label="t('page.webhooks.rotateSecret')">
          <AppInput
            v-model="form.secret"
            :placeholder="t('page.webhooks.secretPlaceholder')"
            :maxlength="200"
          />
          <p class="dialog-hint">{{ t("page.webhooks.rotateHint") }}</p>
        </AppFormItem>
        <AppFormItem :label="t('page.webhooks.events')">
          <div class="event-choices">
            <AppCheckbox
              v-for="option in eventOptions"
              :key="option.key"
              :model-value="form.events.includes(option.key)"
              :label="option.label"
              @update:model-value="toggleEvent(option.key)"
            />
          </div>
        </AppFormItem>
        <AppFormItem :label="t('page.webhooks.enabled')">
          <AppCheckbox v-model="form.enabled" :label="t('page.webhooks.enabled')" />
        </AppFormItem>
      </AppForm>
      <template #footer>
        <AppButton variant="secondary" @click="editVisible = false">
          {{ t("page.webhooks.cancel") }}
        </AppButton>
        <AppButton
          variant="primary"
          :loading="saving"
          :disabled="saving"
          @click="submitForm('edit')"
        >
          {{ saving ? t("page.webhooks.saving") : t("page.webhooks.save") }}
        </AppButton>
      </template>
    </AppDialog>
  </div>
</template>

<style scoped>
.webhook-url {
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.event-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.event-tag {
  padding: 2px 6px;
  border: 1px solid var(--line);
  border-radius: var(--radius-xs);
  background: var(--surface-raised);
  color: var(--text-muted);
  font-size: 11px;
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-1);
}

.webhook-test-result {
  margin-top: var(--space-2);
  color: var(--text-muted);
  font-size: 12px;
  text-align: right;
}

.webhook-secret {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4);
  border: 1px solid var(--warning);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--warning) 8%, var(--surface));
  margin-bottom: var(--space-4);
}

.secret-warning {
  margin: 0;
  color: var(--warning-on-tint);
  font-size: 12px;
}

.secret-value {
  padding: var(--space-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-xs);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.secret-url {
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.event-choices {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.dialog-hint {
  margin: var(--space-1) 0 0;
  color: var(--text-faint);
  font-size: 12px;
  line-height: 1.5;
}

@media (max-width: 639px) {
  .row-actions {
    justify-content: flex-start;
  }

  .webhook-test-result {
    text-align: left;
  }
}
</style>
