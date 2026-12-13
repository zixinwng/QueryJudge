<script setup lang="ts">
import { useI18n } from "vue-i18n";

import { toggleTag, type SymptomTagDefinition } from "../utils/symptomTags";

const { t } = useI18n();

const props = withDefaults(
  defineProps<{
    tags: SymptomTagDefinition[];
    modelValue: string[];
    disabled?: boolean;
  }>(),
  {
    disabled: false,
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: string[]];
}>();

function onToggle(key: string): void {
  if (props.disabled) return;
  emit("update:modelValue", toggleTag(props.modelValue, key));
}
</script>

<template>
  <div class="symptom-tag-chips" role="group" :aria-label="t('page.symptomTags.label')">
    <button
      v-for="tag in tags"
      :key="tag.key"
      type="button"
      class="symptom-tag-chip"
      :class="{ 'is-selected': modelValue.includes(tag.key) }"
      :data-tag="tag.key"
      :aria-pressed="modelValue.includes(tag.key)"
      :disabled="disabled"
      @click="onToggle(tag.key)"
    >
      {{ tag.label }}
    </button>
  </div>
</template>

<style scoped>
.symptom-tag-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.symptom-tag-chip {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap-min);
  padding: 0 var(--space-3);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-full);
  background: var(--surface);
  color: var(--text-muted);
  font-family: inherit;
  font-size: 12px;
  line-height: 1.2;
  cursor: pointer;
  transition:
    border-color var(--motion),
    background-color var(--motion),
    color var(--motion);
}

.symptom-tag-chip:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--text);
}

.symptom-tag-chip:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}

.symptom-tag-chip.is-selected {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent-on-tint);
}

.symptom-tag-chip:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

@media (max-width: 639px) {
  .symptom-tag-chip {
    flex: 1 1 calc(50% - var(--space-2));
    justify-content: center;
  }
}
</style>
