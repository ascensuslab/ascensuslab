// Cross-page hand-offs via localStorage (survive navigation, cleared on read).

export const DESCRIBE_PROMPT_KEY = "realstagram.describe.prompt";

export function sendPromptToStudio(text: string) {
  try {
    localStorage.setItem(DESCRIBE_PROMPT_KEY, text);
  } catch {
    // storage unavailable — the copy button still works
  }
}

export function takePromptHandoff(): string | null {
  try {
    const v = localStorage.getItem(DESCRIBE_PROMPT_KEY);
    if (v) localStorage.removeItem(DESCRIBE_PROMPT_KEY);
    return v;
  } catch {
    return null;
  }
}

// Describe › Send to Studio (redesign 2026-09 §0.3): the description lands in Studio › Video's
// "Notes for Gemini" — same pattern as the prompt hand-off above (which stays for dev mode).
export const NOTES_KEY = "realstagram.describe.notes";

export function sendNotesToStudio(text: string) {
  try {
    localStorage.setItem(NOTES_KEY, text);
  } catch {
    // storage unavailable — the copy button still works
  }
}

export function takeNotesHandoff(): string | null {
  try {
    const v = localStorage.getItem(NOTES_KEY);
    if (v) localStorage.removeItem(NOTES_KEY);
    return v;
  } catch {
    return null;
  }
}
