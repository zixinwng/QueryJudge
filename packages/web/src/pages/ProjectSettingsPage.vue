<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";

import { ApiError, api } from "../api/client";
import {
  AppAlert,
  AppButton,
  AppForm,
  AppFormItem,
  AppInput,
  AppNumberInput,
  AppSkeleton,
  AppSwitch,
  AppTextarea,
  ErrorState,
  PageHeader,
  toast,
} from "../ui";
import {
  CONTENT_SYMPTOM_PRESET,
  ECOMMERCE_SYMPTOM_PRESET,
  normalizeSymptomTagsConfig,
  type SymptomTagDefinition,
} from "../utils/symptomTags";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();

interface ProjectSettings {
  id: string;
  name: string;
  gradingConfig: Record<string, unknown>;
  fingerprintFields: string[];
  dispatchConfig: Record<string, unknown>;
  qcConfig: Record<string, unknown>;
  symptomTagsConfig: unknown;
  createdAt: string;
}

const projectId = computed(() => route.params.id as string);
const loading = ref(true);
const saving = ref(false);
const loadError = ref("");
const saveError = ref("");
const project = ref<ProjectSettings | null>(null);

const form = reactive({
  name: "",
  levels: 4,
  fingerprintFields: "",
  kappaThreshold: 0.6,
  goldenMixRatio: 0.05,
  resampleRatio: 0.1,
  dispatchJson: "{}",
  symptomEnabled: false,
  requireBelowGrade: undefined as number | undefined,
  tags: [] as SymptomTagDefinition[],
});

const thresholdMax = computed(() => Math.max(1, (form.levels || 1) - 1));

function hydrate(settings: ProjectSettings): void {
  const levels =
    typeof settings.gradingConfig.levels === "number" &&
    Number.isFinite(settings.gradingConfig.levels)
      ? settings.gradingConfig.levels
      : 4;
  const symptom = normalizeSymptomTagsConfig(settings.symptomTagsConfig);
  form.name = settings.name;
  form.levels = levels;
  form.fingerprintFields = (settings.fingerprintFields ?? []).join(", ");
  form.kappaThreshold =
    typeof settings.qcConfig.kappaThreshold === "number"
      ? settings.qcConfig.kappaThreshold
      : 0.6;
  form.goldenMixRatio =
    typeof settings.qcConfig.goldenMixRatio === "number"
      ? settings.qcConfig.goldenMixRatio
      : 0.05;
  form.resampleRatio =
    typeof settings.qcConfig.resampleRatio === "number"
      ? settings.qcConfig.resampleRatio
      : 0.1;
  form.dispatchJson = JSON.stringify(settings.dispatchConfig ?? {}, null, 2);
  form.symptomEnabled = symptom.enabled;
  form.requireBelowGrade =
    symptom.require_below_grade === null ? undefined : symptom.require_below_grade;
  form.tags = symptom.tags.map((tag) => ({ ...tag }));
}

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = "";
  saveError.value = "";
  try {
    const settings = await api<ProjectSettings>(`/api/projects/${projectId.value}`);
    project.value = settings;
    hydrate(settings);
  } catch {
    loadError.value = t("page.projectSettings.loadError");
  } finally {
    loading.value = false;
  }
}

function ensureUniqueTags(): boolean {
  const keys = new Set<string>();
  for (const tag of form.tags) {
    const key = tag.key.trim();
    if (key === "" || tag.label.trim() === "") {
      saveError.value = t("page.projectSettings.error.tagIncomplete");
      return false;
    }
    if (keys.has(key)) {
      saveError.value = t("page.projectSettings.error.tagDuplicate", { key });
      return false;
    }
    keys.add(key);
  }
  return true;
}

function applyPreset(preset: SymptomTagDefinition[]): void {
  const existing = new Set(form.tags.map((tag) => tag.key));
  for (const tag of preset) {
    if (!existing.has(tag.key)) {
      form.tags.push({ ...tag });
      existing.add(tag.key);
    }
  }
}

function addCustomTag(): void {
  form.tags.push({ key: "", label: "" });
}

function removeTag(index: number): void {
  form.tags.splice(index, 1);
}

function fingerprintFields(): string[] {
  return form.fingerprintFields
    .split(/[,，\n]/)
    .map((field) => field.trim())
    .filter((field) => field !== "");
}

async function save(): Promise<void> {
  if (!project.value) return;
  saveError.value = "";
  if (!ensureUniqueTags()) return;

  let dispatchConfig: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(form.dispatchJson.trim() === "" ? "{}" : form.dispatchJson);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      saveError.value = t("page.projectSettings.error.dispatchObject");
      return;
    }
    dispatchConfig = parsed as Record<string, unknown>;
  } catch {
    saveError.value = t("page.projectSettings.error.dispatchJson");
    return;
  }

  saving.value = true;
  try {
    const updated = await api<ProjectSettings>(`/api/projects/${projectId.value}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        gradingConfig: { ...project.value.gradingConfig, levels: form.levels },
        fingerprintFields: fingerprintFields(),
        dispatchConfig,
        qcConfig: {
          ...project.value.qcConfig,
          kappaThreshold: form.kappaThreshold,
          goldenMixRatio: form.goldenMixRatio,
          resampleRatio: form.resampleRatio,
        },
        symptomTagsConfig: {
          enabled: form.symptomEnabled,
          require_below_grade: form.requireBelowGrade ?? null,
          tags: form.tags.map((tag) => ({
            key: tag.key.trim(),
            label: tag.label.trim(),
            ...(tag.description ? { description: tag.description } : {}),
          })),
        },
      }),
    });
    project.value = updated;
    hydrate(updated);
    toast.success(t("page.projectSettings.saved"));
  } catch (err) {
    saveError.value = t("page.projectSettings.saveError", {
      code: err instanceof ApiError ? err.code : "unknown",
    });
  } finally {
    saving.value = false;
  }
}

function goBack(): void {
  void router.push("/settings/projects");
}

onMounted(load);
</script>

<template>
  <div class="project-settings-page qj-page">
    <PageHeader :title="t('page.projectSettings.title')" :subtitle="t('page.projectSettings.subtitle')">
      <template #actions>
        <AppButton variant="ghost" size="sm" @click="goBack">
          {{ t("page.projectSettings.back") }}
        </AppButton>
      </template>
    </PageHeader>

    <AppSkeleton v-if="loading" :rows="8" />
    <ErrorState v-else-if="loadError" :title="loadError" @retry="load" />

    <template v-else-if="project">
      <AppAlert
        v-if="saveError"
        type="error"
        :title="saveError"
        class="settings-error"
        :closable="false"
      />

      <AppForm :model="form" label-position="top" class="settings-form">
        <section class="settings-section">
          <h2 class="settings-section__title">{{ t("page.projectSettings.projectSection") }}</h2>
          <p class="settings-hint">{{ project.name }} · {{ project.id }}</p>
        </section>

        <section class="settings-section">
          <h2 class="settings-section__title">{{ t("page.projectSettings.gradingSection") }}</h2>
          <div class="settings-grid">
            <AppFormItem :label="t('page.projectSettings.levels')" class="field field-levels">
              <AppNumberInput v-model="form.levels" :min="1" :max="20" />
              <p class="settings-hint">{{ t("page.projectSettings.levelsHint") }}</p>
            </AppFormItem>
            <AppFormItem
              :label="t('page.projectSettings.fingerprintFields')"
              class="field field-fingerprint"
            >
              <AppInput
                v-model="form.fingerprintFields"
                :placeholder="t('page.projectSettings.fingerprintPlaceholder')"
              />
              <p class="settings-hint">{{ t("page.projectSettings.fingerprintHint") }}</p>
            </AppFormItem>
          </div>
        </section>

        <section class="settings-section">
          <h2 class="settings-section__title">{{ t("page.projectSettings.qcSection") }}</h2>
          <div class="settings-grid settings-grid--three">
            <AppFormItem :label="t('page.projectSettings.kappa')" class="field field-kappa">
              <AppNumberInput
                v-model="form.kappaThreshold"
                :min="0"
                :max="1"
                :step="0.05"
                :step-strictly="false"
              />
            </AppFormItem>
            <AppFormItem :label="t('page.projectSettings.goldenMix')" class="field field-golden">
              <AppNumberInput
                v-model="form.goldenMixRatio"
                :min="0"
                :max="1"
                :step="0.01"
                :step-strictly="false"
              />
            </AppFormItem>
            <AppFormItem :label="t('page.projectSettings.resample')" class="field field-resample">
              <AppNumberInput
                v-model="form.resampleRatio"
                :min="0"
                :max="1"
                :step="0.01"
                :step-strictly="false"
              />
            </AppFormItem>
          </div>
        </section>

        <section class="settings-section">
          <h2 class="settings-section__title">{{ t("page.projectSettings.dispatchSection") }}</h2>
          <AppFormItem :label="t('page.projectSettings.dispatch')" class="field field-dispatch">
            <AppTextarea
              v-model="form.dispatchJson"
              :rows="6"
              :placeholder="t('page.projectSettings.dispatchPlaceholder')"
            />
            <p class="settings-hint">{{ t("page.projectSettings.dispatchHint") }}</p>
          </AppFormItem>
        </section>

        <section class="settings-section">
          <h2 class="settings-section__title">{{ t("page.projectSettings.symptomSection") }}</h2>
          <div class="symptom-toggle-row">
            <AppSwitch v-model="form.symptomEnabled" />
            <span>{{ t("page.projectSettings.symptomEnabled") }}</span>
          </div>
          <p class="settings-hint">{{ t("page.symptomTags.hint") }}</p>

          <div class="settings-grid">
            <AppFormItem
              :label="t('page.projectSettings.requireBelow')"
              class="field field-require-below"
            >
              <AppNumberInput
                v-model="form.requireBelowGrade"
                :min="0"
                :max="thresholdMax"
                :placeholder="t('page.projectSettings.requireBelowPlaceholder')"
              />
              <p class="settings-hint">{{ t("page.projectSettings.requireBelowHint") }}</p>
            </AppFormItem>
            <div class="preset-actions">
              <span class="settings-hint">{{ t("page.projectSettings.presetLabel") }}</span>
              <div class="preset-buttons">
                <AppButton variant="ghost" size="sm" @click="applyPreset(ECOMMERCE_SYMPTOM_PRESET)">
                  {{ t("page.projectSettings.presetEcommerce") }}
                </AppButton>
                <AppButton variant="ghost" size="sm" @click="applyPreset(CONTENT_SYMPTOM_PRESET)">
                  {{ t("page.projectSettings.presetContent") }}
                </AppButton>
              </div>
            </div>
          </div>

          <div class="tag-list">
            <div v-for="(tag, index) in form.tags" :key="index" class="custom-tag-row">
              <AppInput
                v-model="tag.key"
                class="tag-key-input"
                :placeholder="t('page.projectSettings.tagKeyPlaceholder')"
                :maxlength="64"
              />
              <AppInput
                v-model="tag.label"
                class="tag-label-input"
                :placeholder="t('page.projectSettings.tagLabelPlaceholder')"
                :maxlength="100"
              />
              <AppButton variant="danger-ghost" size="sm" @click="removeTag(index)">
                {{ t("page.projectSettings.removeTag") }}
              </AppButton>
            </div>
            <p v-if="form.tags.length === 0" class="settings-hint">
              {{ t("page.projectSettings.tagsEmpty") }}
            </p>
          </div>

          <AppButton variant="ghost" size="sm" @click="addCustomTag">
            {{ t("page.projectSettings.addTag") }}
          </AppButton>
        </section>
      </AppForm>

      <div class="settings-actions">
        <AppButton
          class="settings-save"
          variant="primary"
          :loading="saving"
          :disabled="saving"
          @click="save"
        >
          {{ saving ? t("page.projectSettings.saving") : t("page.projectSettings.save") }}
        </AppButton>
      </div>
    </template>
  </div>
</template>

<style scoped>
.settings-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin-top: var(--space-4);
}

.settings-section {
  padding: var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.settings-section__title {
  margin: 0 0 var(--space-3);
  color: var(--text);
  font-size: 14px;
  font-weight: 600;
}

.settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
}

.settings-grid--three {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.settings-hint {
  margin: var(--space-1) 0 0;
  color: var(--text-faint);
  font-size: 12px;
  line-height: 1.5;
}

.symptom-toggle-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--text-muted);
  font-size: 13px;
}

.preset-actions {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  align-self: end;
}

.preset-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.tag-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: var(--space-3) 0;
}

.custom-tag-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: var(--space-2);
  align-items: center;
}

.settings-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--space-4);
}

@media (max-width: 959px) {
  .settings-grid,
  .settings-grid--three {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 639px) {
  .custom-tag-row {
    grid-template-columns: minmax(0, 1fr);
  }

  .settings-actions {
    position: sticky;
    bottom: 0;
    padding: var(--space-3) 0 max(var(--space-2), env(safe-area-inset-bottom));
    background: var(--bg);
    border-top: 1px solid var(--line);
  }

  .settings-save {
    width: 100%;
  }
}
</style>
