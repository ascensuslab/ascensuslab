// Qwen 2.1 engine constants (Q21, 2026-12-14) — client-safe and light (definition.ts carries the writer's script and
// sheet, so the browser imports these from here). Pure.

export const QWEN21_SLUG = "qwen21-swap";
/** the engine's name in the Studio (its Engine-menu row, a try's last step) */
export const QWEN21_NAME = "Qwen 2.1";
/** 2 = Q21o (2026-12-15): the outfit input */
export const QWEN21_VERSION = 2;
/** at most this many tries per press — one RunPod job each */
export const QWEN21_MAX_TAKES = 4;
/** the worker's steps the bar offers (the Image built-in's cells); 80 is the template's */
export const QWEN21_STEP_CHOICES = [20, 40, 60, 80] as const;
export const QWEN21_DEFAULT_STEPS = 80;
/** the model that writes the swap prompt (MODELS.swapPrompt) and what one call costs on average (547 swap rows, 12-14) */
export const QWEN21_WRITER_NAME = "Gemini 3.8 Flash";
export const QWEN21_WRITER_USD = 0.009;
