import type React from "react";

/**
 * Returns true while an Input Method Editor (e.g. Hindi/Marathi Devanagari)
 * is actively composing characters so Enter confirms composition instead of submitting.
 */
export function isImeComposing(e: React.KeyboardEvent): boolean {
  const native = e.nativeEvent as KeyboardEvent & { keyCode?: number };
  return Boolean(native?.isComposing || native?.keyCode === 229);
}

/**
 * Determines whether a keydown event should trigger submission.
 * - Ignores IME composition, held-down key repeats, and in-flight busy states.
 * - Single-line inputs submit on Enter (without Shift/Alt).
 * - Multiline textareas keep Enter for newlines and submit on Ctrl+Enter / Cmd+Enter.
 */
export function shouldSubmitOnEnter(
  e: React.KeyboardEvent,
  options?: { multiline?: boolean; busy?: boolean }
): boolean {
  if (e.key !== "Enter") return false;
  if (e.repeat || options?.busy || isImeComposing(e)) return false;

  if (options?.multiline) {
    return e.ctrlKey || e.metaKey;
  }
  return !e.shiftKey && !e.altKey;
}

/**
 * Prevents native <form> Enter submission when composing with an IME,
 * holding down the Enter key (repeat), or while a request is already in flight.
 */
export function guardFormKeyDown(e: React.KeyboardEvent<HTMLFormElement>, busy = false): void {
  if (e.key !== "Enter") return;
  if (e.repeat || busy || isImeComposing(e)) {
    e.preventDefault();
  }
}
