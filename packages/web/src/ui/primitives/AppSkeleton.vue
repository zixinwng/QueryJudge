<script setup lang="ts">
import { AppSkeleton as SharedAppSkeleton } from "../../ui-kit";

withDefaults(
  defineProps<{
    rows?: number;
    height?: number;
  }>(),
  {
    rows: 3,
    height: 14,
  },
);
</script>

<template>
  <SharedAppSkeleton class="app-skeleton" :rows="rows" :height="height" />
</template>
