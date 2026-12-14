<script setup lang="ts">
import { ErrorState as SharedErrorState } from "../../ui-kit";
import AppButton from "../primitives/AppButton.vue";

withDefaults(
  defineProps<{
    title: string;
    description?: string;
    retryLabel?: string;
  }>(),
  {
    retryLabel: "重试",
  },
);

const emit = defineEmits<{
  retry: [];
}>();
</script>

<template>
  <SharedErrorState class="error-state" :title="title" :description="description">
    <template #actions>
      <AppButton
        class="error-state__retry"
        variant="secondary"
        size="sm"
        @click="emit('retry')"
      >
        {{ retryLabel }}
      </AppButton>
    </template>
  </SharedErrorState>
</template>
