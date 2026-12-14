<script setup lang="ts">
import { PageHeader as SharedPageHeader } from "../../ui-kit";

defineProps<{
  title: string;
  subtitle?: string;
}>();
</script>

<template>
  <SharedPageHeader class="page-header" :title="title" :subtitle="subtitle">
    <template v-if="$slots.meta" #meta>
      <slot name="meta" />
    </template>
    <template v-if="$slots.actions" #actions>
      <slot name="actions" />
    </template>
  </SharedPageHeader>
</template>
