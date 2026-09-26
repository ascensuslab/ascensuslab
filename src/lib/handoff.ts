// Cross-page hand-offs via localStorage (survive navigation, cleared on read).
// (The Describe → Studio image-prompt hand-off went with the image pipeline, 2026-09-26.)

// Describe › Send to Studio (redesign 2026-09 §0.3): the description lands in Studio › Video's
// "Notes for Gemini".
const NOTES_KEY = "realstagram.describe.notes";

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
