// GP1 · the settings a generation was sent with, as the Lightbox's Info rows (the owner, 12-04: "if image has been
// generated show the parameters and model used so we know quality"). Reads a run's inputs as they were sent — the
// provider's own keys (quality, size, resolution, aspect_ratio, seed, …) — and leaves out what the Lightbox shows
// elsewhere or cannot show as a line: the prompt, the pictures (files, URLs, lists) and nested objects. Pure.

export type SettingRow = { label: string; value: string; title?: string };

/** keys never shown as a setting: the prompt (its own row) and the request's plumbing */
const SKIP = new Set(["prompt", "webhook_url", "enable_sync_mode", "enable_base64_output", "model"]);
/** a longer text is not a setting (a negative prompt, an instruction): its first words, the whole in the tip */
const MAX = 60;

/** "aspect_ratio" / "numInferenceSteps" → "Aspect ratio" / "Num inference steps" */
export function settingLabelOf(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
}

/** the run's inputs → one row per plain setting, in the order sent; [] = none (or not an object) */
export function settingRowsOf(inputs: unknown): SettingRow[] {
  if (!inputs || typeof inputs !== "object" || Array.isArray(inputs)) return [];
  const rows: SettingRow[] = [];
  for (const [k, v] of Object.entries(inputs as Record<string, unknown>)) {
    if (SKIP.has(k)) continue;
    let value: string;
    if (typeof v === "boolean") value = v ? "On" : "Off";
    else if (typeof v === "number" && Number.isFinite(v)) value = String(v);
    else if (typeof v === "string") {
      const s = v.trim();
      if (!s || /^(?:https?:|data:)/i.test(s)) continue;
      value = s;
    } else continue; // a list, an object, null: pictures and nested parts, not a setting
    const label = settingLabelOf(k);
    rows.push(value.length > MAX ? { label, value: `${value.slice(0, MAX - 1)}…`, title: value } : { label, value });
  }
  return rows;
}
