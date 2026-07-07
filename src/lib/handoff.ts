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
