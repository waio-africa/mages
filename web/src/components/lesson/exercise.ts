/**
 * Exercises (quiz, fill) report attempts with a bubbling, composed event so the
 * enclosing <waio-lesson> can gate sections and the portal can record progress.
 */
export interface ExerciseDetail {
  /** True on a correct attempt. */
  correct: boolean;
}

export const EXERCISE_EVENT = 'waio-exercise';

export function reportAttempt(el: HTMLElement, correct: boolean): void {
  el.dispatchEvent(new CustomEvent<ExerciseDetail>(EXERCISE_EVENT, { detail: { correct }, bubbles: true, composed: true }));
}

/** Parses the JSON `data` attribute written by the lesson parser. */
export function parseData<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
