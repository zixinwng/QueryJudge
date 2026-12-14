<script setup lang="ts">
import { StatusBadge as SharedStatusBadge } from "../../ui-kit";

type StatusTone = "neutral" | "accent" | "success" | "warning" | "danger";

withDefaults(
  defineProps<{
    label: string;
    tone?: StatusTone;
  }>(),
  {
    tone: "neutral",
  },
);
</script>

<template>
  <SharedStatusBadge class="status-badge" :label="label" :tone="tone" />
</template>
