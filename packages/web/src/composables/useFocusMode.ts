import { ref } from "vue";

/** Shared manual focus-workspace state. Entering is always explicit: the
 * layout never auto-hides the navigation rail just because the route is a
 * grading/arbitration desk. */
const active = ref(false);

export function useFocusMode() {
  return {
    active,
    enter: () => {
      active.value = true;
    },
    exit: () => {
      active.value = false;
    },
    reset: () => {
      active.value = false;
    },
  };
}
