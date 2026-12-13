<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";

import { api } from "../api/client";
import GradingPanel from "../components/GradingPanel.vue";
import { useRatingStore } from "../stores/rating";
import { AppButton, AppSkeleton, EmptyState, ErrorState, TaskShell } from "../ui";
import {
  DEFAULT_SYMPTOM_TAGS_CONFIG,
  normalizeSymptomTagsConfig,
  type SymptomTagsConfig,
} from "../utils/symptomTags";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const store = useRatingStore();

const task = computed(() => store.task);
const projectId = computed(() => route.params.id as string);

/** Session-local completed count; it only grows while this page is mounted. */
const sessionCount = ref(0);
const justSubmitted = ref(false);
let toastTimer: ReturnType<typeof setTimeout> | null = null;

/** Project tag vocabulary; a failed read degrades to "tags disabled" so
 *  rating never blocks on console configuration. */
const symptomConfig = ref<SymptomTagsConfig>({
  ...DEFAULT_SYMPTOM_TAGS_CONFIG,
  tags: [],
});

async function loadSymptomConfig(id: string): Promise<void> {
  try {
    const project = await api<{ symptomTagsConfig?: unknown }>(`/api/projects/${id}`);
    symptomConfig.value = normalizeSymptomTagsConfig(project.symptomTagsConfig);
  } catch {
    symptomConfig.value = { ...DEFAULT_SYMPTOM_TAGS_CONFIG, tags: [] };
  }
}

onMounted(() => {
  void store.start(projectId.value);
  void loadSymptomConfig(projectId.value);
});
watch(projectId, (id) => {
  if (id) {
    void store.start(id);
    void loadSymptomConfig(id);
  }
});
onBeforeUnmount(() => {
  if (toastTimer) clearTimeout(toastTimer);
});

function showSubmitted(): void {
  justSubmitted.value = true;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    justSubmitted.value = false;
    toastTimer = null;
  }, 2400);
}

async function onSubmit(grade: number, reason: string, symptomTags: string[]): Promise<void> {
  await store.submit(grade, reason, symptomTags);
  if (store.error === null) {
    sessionCount.value += 1;
    showSubmitted();
  }
}

function retry(): void {
  void store.start(projectId.value);
}

/** Map the store's error code onto its locale key. */
const errorText = computed(() => {
  switch (store.error) {
    case "load_error":
      return t("page.rating.loadError");
    case "invalid_grade":
      return t("page.rating.error.invalidGrade");
    case "reason_required":
      return t("page.rating.error.reasonRequired");
    case "already_submitted":
      return t("page.rating.error.alreadySubmitted");
    case "invalid_symptom_tag":
      return t("page.symptomTags.error.invalid");
    case "symptom_tag_required":
      return t("page.symptomTags.error.required");
    case "symptom_tags_disabled":
      return t("page.symptomTags.error.disabled");
    case "submit_error":
      return t("page.rating.error.submit");
    default:
      return "";
  }
});

function goExam(): void {
  if (store.projectId) {
    void router.push(`/projects/${store.projectId}/exam`);
  }
}
</script>

<template>
  <div class="rating-page qj-page">
    <TaskShell kind="rating" :completed="sessionCount">
      <template #header>
        <span v-if="justSubmitted" class="task-toast" role="status">
          {{ t("page.rating.submitted") }}
        </span>
      </template>

      <AppSkeleton v-if="store.loading" :rows="6" />

      <ErrorState
        v-else-if="store.error === 'load_error'"
        :title="t('page.rating.loadError')"
        :retry-label="t('page.rating.retry')"
        @retry="retry"
      />

      <EmptyState
        v-else-if="store.qualification === 'required'"
        :title="t('page.rating.qualification.requiredTitle')"
        :description="t('page.rating.qualification.requiredHint')"
      >
        <template #actions>
          <AppButton variant="primary" @click="goExam">
            {{ t("page.rating.qualification.goExam") }}
          </AppButton>
        </template>
      </EmptyState>

      <EmptyState
        v-else-if="store.qualification === 'suspended'"
        :title="t('page.rating.qualification.suspendedTitle')"
        :description="t('page.rating.qualification.suspendedHint')"
      />

      <EmptyState
        v-else-if="!task"
        :title="t('page.rating.empty')"
        :description="t('page.rating.emptyHint')"
      />

      <GradingPanel
        v-else
        :task-key="task.assignment_id"
        :query-text="task.query.text"
        :product="task.product"
        :levels="task.grading.levels"
        :symptom-config="symptomConfig"
        :submitting="store.submitting"
        require-reason
        :error-text="errorText"
        :submit-label="t('page.rating.submit')"
        :submitting-label="t('page.rating.submitting')"
        :reason-label="t('page.rating.reasonLabel')"
        :reason-placeholder="t('page.rating.reasonPlaceholder')"
        @submit="onSubmit"
      />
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
</style>
