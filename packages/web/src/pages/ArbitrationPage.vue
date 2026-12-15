<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";

import { api } from "../api/client";
import SymptomTagChips from "../components/SymptomTagChips.vue";
import { useArbitrationStore } from "../stores/arbitration";
import {
  AppButton,
  AppSkeleton,
  EmptyState,
  ErrorState,
  GradeBadge,
  GradeScale,
  QueryProductCard,
  SectionHeader,
  TaskShell,
} from "../ui";
import {
  DEFAULT_SYMPTOM_TAGS_CONFIG,
  normalizeSymptomTagsConfig,
  selectedSubmissionTags,
  tagsForGrade,
  type SymptomTagsConfig,
} from "../utils/symptomTags";

const { t } = useI18n();
const route = useRoute();
const store = useArbitrationStore();

/** Grade chosen for the current case; reset whenever a new case arrives. */
const selectedGrade = ref<number | null>(null);
const reason = ref("");
const selectedTags = ref<string[]>([]);

/** Project tag vocabulary; a failed read degrades to "tags disabled". */
const symptomConfig = ref<SymptomTagsConfig>({
  ...DEFAULT_SYMPTOM_TAGS_CONFIG,
  tags: [],
});

const visibleTags = computed(() =>
  selectedGrade.value === null ? [] : tagsForGrade(symptomConfig.value, selectedGrade.value),
);

async function loadSymptomConfig(id: string): Promise<void> {
  try {
    const project = await api<{ symptomTagsConfig?: unknown }>(`/api/projects/${id}`);
    symptomConfig.value = normalizeSymptomTagsConfig(project.symptomTagsConfig);
  } catch {
    symptomConfig.value = { ...DEFAULT_SYMPTOM_TAGS_CONFIG, tags: [] };
  }
}

/** Session-local completed count; it only grows while this page is mounted. */
const sessionCount = ref(0);
const justSubmitted = ref(false);
let toastTimer: ReturnType<typeof setTimeout> | null = null;

const currentCase = computed(() => store.case);
const projectId = computed(() => route.params.id as string);
const levels = computed(() => currentCase.value?.grading.levels ?? 0);
/** Highest selectable grade for the keyboard hint and ballot badges; falls
 *  back to the conventional 4-level scale when the case carries no data. */
const gradeHintMax = computed(() => Math.max((levels.value || 4) - 1, 0));
const judgments = computed(() => currentCase.value?.judgments ?? []);

/** Arbitration overrides are always auditable: the reason is mandatory for
 * every grade, not just low ones. */
const reasonMissing = computed(
  () => selectedGrade.value !== null && reason.value.trim() === "",
);
const canSubmit = computed(
  () =>
    currentCase.value !== null &&
    selectedGrade.value !== null &&
    !reasonMissing.value &&
    !store.submitting,
);

function selectGrade(grade: number): void {
  if (store.submitting) return;
  selectedGrade.value = grade;
  const allowed = new Set(tagsForGrade(symptomConfig.value, grade).map((tag) => tag.key));
  selectedTags.value = selectedTags.value.filter((key) => allowed.has(key));
  if (store.error === "reason_required") store.clearError();
}

async function onSubmit(): Promise<void> {
  if (!canSubmit.value || selectedGrade.value === null) return;
  await store.submit(
    selectedGrade.value,
    reason.value,
    selectedSubmissionTags(symptomConfig.value, selectedGrade.value, selectedTags.value),
  );
  if (store.error === null) {
    sessionCount.value += 1;
    showSubmitted();
  }
}

function showSubmitted(): void {
  justSubmitted.value = true;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    justSubmitted.value = false;
    toastTimer = null;
  }, 2400);
}

function retry(): void {
  void store.start(projectId.value);
}

/** Map the store's error code onto its locale key. */
const errorText = computed(() => {
  switch (store.error) {
    case "load_error":
      return t("page.arbitration.loadError");
    case "invalid_grade":
      return t("page.arbitration.error.invalidGrade");
    case "reason_required":
      return t("page.arbitration.error.reasonRequired");
    case "not_arbitration":
      return t("page.arbitration.error.notArbitration");
    case "forbidden":
      return t("page.arbitration.error.forbidden");
    case "invalid_symptom_tag":
      return t("page.symptomTags.error.invalid");
    case "symptom_tag_required":
      return t("page.symptomTags.error.required");
    case "symptom_tags_disabled":
      return t("page.symptomTags.error.disabled");
    case "submit_error":
      return t("page.arbitration.error.submit");
    default:
      return "";
  }
});

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

function onKeydown(e: KeyboardEvent): void {
  if (!currentCase.value || store.submitting) return;
  if (e.key === "Enter") {
    // Enter inside the reason field must not submit; Ctrl/Cmd+Enter does.
    if (isEditableTarget(e.target) && !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    void onSubmit();
    return;
  }
  if (isEditableTarget(e.target)) return;
  if (e.key >= "0" && e.key <= "9") {
    const grade = Number(e.key);
    if (grade < levels.value) selectGrade(grade);
  }
}

// A fresh case resets the verdict form.
watch(currentCase, () => {
  selectedGrade.value = null;
  reason.value = "";
  selectedTags.value = [];
});

onMounted(() => {
  window.addEventListener("keydown", onKeydown);
  void store.start(projectId.value);
  void loadSymptomConfig(projectId.value);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  if (toastTimer) clearTimeout(toastTimer);
});
watch(projectId, (id) => {
  if (id) {
    void store.start(id);
    void loadSymptomConfig(id);
  }
});
</script>

<template>
  <div class="arbitration-page qj-page">
    <TaskShell kind="arbitration" :completed="sessionCount">
      <template #header>
        <span v-if="justSubmitted" class="task-toast" role="status">
          {{ t("page.arbitration.submitted") }}
        </span>
      </template>

      <AppSkeleton v-if="store.loading" :rows="6" />

      <ErrorState
        v-else-if="store.error === 'load_error'"
        :title="t('page.arbitration.loadError')"
        :retry-label="t('page.arbitration.retry')"
        @retry="retry"
      />

      <EmptyState
        v-else-if="!currentCase"
        :title="t('page.arbitration.empty')"
        :description="t('page.arbitration.emptyHint')"
      />

      <div v-else class="arbitration-workspace">
        <div class="arbitration-workspace__card">
          <QueryProductCard
            :query-text="currentCase.query.text"
            :product="currentCase.product"
          />
        </div>

        <div class="arbitration-workspace__panel">
          <section class="ballot-section">
          <SectionHeader :title="t('page.arbitration.judgmentsTitle')" />
          <div class="judgments-grid">
            <article
              v-for="judgment in judgments"
              :key="judgment.label"
              class="judgment-card"
            >
              <div class="judgment-head">
                <span class="judgment-label">{{ judgment.label }}</span>
                <GradeBadge :grade="judgment.grade" :max="gradeHintMax" />
              </div>
              <p class="judgment-reason">
                <template v-if="judgment.reason">{{ judgment.reason }}</template>
                <template v-else>
                  <span class="judgment-no-reason">{{ t("page.arbitration.noReason") }}</span>
                </template>
              </p>
            </article>
          </div>
        </section>

        <section class="verdict-section">
          <header class="verdict-section__head">
            <span>{{ t("page.arbitration.judgementPanel") }}</span>
            <span>{{ t("page.arbitration.judgementShortcuts", { max: gradeHintMax }) }}</span>
          </header>
          <SectionHeader :title="t('page.arbitration.finalTitle')" />

          <div
            v-if="store.error && store.error !== 'load_error'"
            class="arbitration-error"
            role="alert"
          >
            {{ errorText }}
          </div>

          <div class="grade-grid">
            <GradeScale
              :model-value="selectedGrade"
              :levels="levels"
              :disabled="store.submitting"
              @update:model-value="selectGrade"
            />
          </div>
          <div class="grade-hint">{{ t("page.arbitration.gradeHint", { max: gradeHintMax }) }}</div>

          <template v-if="selectedGrade !== null">
            <div v-if="visibleTags.length > 0" class="symptom-tags-block">
              <label class="reason-label">{{ t("page.symptomTags.label") }}</label>
              <SymptomTagChips
                v-model="selectedTags"
                :tags="visibleTags"
                :disabled="store.submitting"
              />
              <div class="symptom-tags-hint">{{ t("page.symptomTags.hint") }}</div>
            </div>
            <label class="reason-label" for="arbitration-reason">
              {{ t("page.arbitration.reasonLabel") }}
            </label>
            <el-input
              id="arbitration-reason"
              v-model="reason"
              type="textarea"
              :rows="3"
              :placeholder="t('page.arbitration.reasonPlaceholder')"
            />
            <div v-if="reasonMissing || store.error === 'reason_required'" class="reason-error">
              {{ t("page.arbitration.reasonRequired") }}
            </div>
          </template>

          <div class="submit-row">
            <AppButton
              class="submit-button"
              variant="primary"
              :disabled="!canSubmit"
              :loading="store.submitting"
              @click="onSubmit"
            >
              {{ store.submitting ? t("page.arbitration.submitting") : t("page.arbitration.submit") }}
            </AppButton>
          </div>
          </section>
        </div>
      </div>
    </TaskShell>
  </div>
</template>

<style scoped>
.task-toast {
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--line-strong);
  background: var(--surface-raised);
  color: var(--text);
  font-size: 12px;
}

.arbitration-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(360px, 0.85fr);
  gap: var(--space-6);
  align-items: start;
}

.arbitration-workspace__card {
  min-width: 0;
}

.arbitration-workspace__panel {
  position: sticky;
  top: var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

.ballot-section,
.verdict-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.verdict-section {
  padding: 0;
  overflow: hidden;
}

.verdict-section > :not(.verdict-section__head) {
  margin-right: var(--space-4);
  margin-left: var(--space-4);
}

.verdict-section > :last-child {
  margin-bottom: var(--space-4);
}

.verdict-section__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: 10px var(--space-4);
  border-bottom: 1px solid var(--line);
  background: var(--surface-raised);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.verdict-section__head span:last-child {
  color: var(--text-faint);
  font-weight: 400;
  text-align: right;
}

@media (max-width: 959px) {
  .arbitration-workspace {
    grid-template-columns: minmax(0, 1fr);
  }

  .arbitration-workspace__panel {
    position: static;
  }
}

.judgments-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
}

.judgment-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface-raised);
}

.judgment-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.judgment-label {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid var(--line-strong);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
}

.judgment-reason {
  margin: 0;
  color: var(--text);
  font-size: 14px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.judgment-no-reason {
  color: var(--text-faint);
}

.arbitration-error {
  padding: var(--space-2) var(--space-3);
  border-left: 3px solid var(--danger);
  background: var(--surface-raised);
  color: var(--danger);
  font-size: 13px;
}

.grade-hint {
  color: var(--text-faint);
  font-size: 12px;
}

.reason-label {
  color: var(--text-muted);
  font-size: 13px;
}

.symptom-tags-block {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.symptom-tags-hint {
  color: var(--text-faint);
  font-size: 12px;
  line-height: 1.5;
}

.reason-error {
  margin-top: var(--space-1);
  color: var(--danger);
  font-size: 12px;
}

.submit-row {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--space-3);
}

.submit-button {
  min-width: 160px;
}

@media (max-width: 639px) {
  .judgments-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .submit-row {
    position: sticky;
    bottom: 0;
    z-index: 2;
    background: var(--bg);
    border-top: 1px solid var(--line);
    padding: var(--space-3) 0 max(var(--space-2), env(safe-area-inset-bottom));
    margin-top: var(--space-4);
  }

  .submit-button {
    width: 100%;
    min-width: 0;
  }
}
</style>
