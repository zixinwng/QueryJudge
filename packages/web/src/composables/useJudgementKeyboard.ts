import { nextTick, onBeforeUnmount, onMounted } from "vue";

export interface JudgementKeyboardOptions {
  /** Current number of grade levels. */
  levels: () => number;
  /** Disable shortcuts while submitting. */
  submitting: () => boolean;
  /** Called for a digit shortcut (`0..levels-1`). */
  onSelectGrade: (grade: number) => void;
  /** Called on Ctrl+Enter / Cmd+Enter. */
  onSubmit: () => void;
  /** Focus the reason input when Tab/Enter is pressed after choosing a grade.
   *  Returns true when a reason input is currently rendered and was focused. */
  focusReason?: () => boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

/** Shared keyboard workflow for rating, exam and arbitration judgement panels:
 * digits select a grade, Enter submits (Ctrl/Cmd+Enter while editing a reason),
 * and both panels share the same focus hand-off to the reason field. */
export function useJudgementKeyboard(options: JudgementKeyboardOptions): void {
  function onKeydown(event: KeyboardEvent): void {
    if (options.submitting()) return;
    if (event.key === "Enter") {
      // One submit gesture everywhere: Ctrl/⌘ + Enter (Enter alone stays a
      // newline inside the reason field and never submits implicitly).
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        options.onSubmit();
        return;
      }
      if (!isEditableTarget(event.target) && options.focusReason?.()) {
        event.preventDefault();
      }
      return;
    }
    if (isEditableTarget(event.target)) return;
    if (event.key === "Tab") {
      if (options.focusReason?.()) event.preventDefault();
      return;
    }
    if (event.key >= "0" && event.key <= "9") {
      const grade = Number(event.key);
      if (grade < options.levels()) options.onSelectGrade(grade);
    }
  }

  onMounted(() => window.addEventListener("keydown", onKeydown));
  onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown));
}

/** Move focus to a freshly rendered reason textarea after choosing a grade. */
export function focusReasonInput(id: string): void {
  void nextTick(() => {
    const target = document.getElementById(id);
    if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
      target.focus();
      return;
    }
    const control =
      target?.querySelector<HTMLTextAreaElement>("textarea") ??
      document.querySelector<HTMLTextAreaElement>(`textarea#${id}`) ??
      target?.querySelector<HTMLInputElement>("input");
    control?.focus();
  });
}
