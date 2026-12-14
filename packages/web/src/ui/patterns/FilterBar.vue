<script setup lang="ts">
import { FilterBar as SharedFilterBar } from "../../ui-kit";
</script>

<template>
  <SharedFilterBar class="filter-bar">
    <slot />
  </SharedFilterBar>
</template>
