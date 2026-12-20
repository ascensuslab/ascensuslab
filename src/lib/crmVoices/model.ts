// CV1 (2026-12-20, docs/changes/2026-12-20-crm-shared-voices.md): the character Voice tab = the CRM's Model voices ›
// Marketing studio, on ONE shared database (the CRM). PURE + CLIENT-SAFE (scripts/crm-voices-golden.mts): the shapes the
// CRM's Lab Voices API answers (contract: CRM `app/api/v1/voices/marketing/**`), read defensively, and the small rules
// the tab draws from them. Nothing here fetches.
//
// A Lab character ↔ a CRM model: the character's `agency_names` (the names she carries in the agency — the same link the
// old tab, the cards' "Voice" chip and "Her voice" in the Studio use), matched case-insensitively on the CRM's `model`.

export type EngineId = "eleven_v4" | "eleven_v3" | "eleven_multilingual_v2";
export type EngineChoice = "auto" | EngineId;
export const ENGINE_IDS: readonly EngineId[] = ["eleven_v4", "eleven_v3", "eleven_multilingual_v2"];
/** the CRM's engine grid (voice-settings.tsx ENGINES), Auto first — [id, name, sub] */
export const ENGINE_CHOICES: readonly [EngineChoice, string, string][] = [
  ["auto", "Auto", "Best for the voice and line"],
  ["eleven_v4", "v4", "Newest · 90+ languages"],
  ["eleven_v3", "v3", "Expressive · tags"],
  ["eleven_multilingual_v2", "Multilingual", "Highest quality"],
];
export const isEngineId = (v: unknown): v is EngineId => typeof v === "string" && (ENGINE_IDS as readonly string[]).includes(v);
export const isEngineChoice = (v: unknown): v is EngineChoice => v === "auto" || isEngineId(v);
export function engineName(id: string | null | undefined): string {
  return id === "eleven_v4" ? "Eleven v4" : id === "eleven_v3" ? "Eleven v3" : id === "eleven_multilingual_v2" ? "Multilingual v2" : id ? id : "Auto";
}

export type EngineDecision = { engine: EngineId; reason: string; accent: string | null };
export type CrmVoice = {
  voice_id: string;
  voice_name: string;
  tags: string[];
  orb_family: string | null;
  sample_url: string | null;
  default_engine: { english: EngineDecision | null; other_languages: EngineDecision | null };
};
export type CrmModel = { model: string; market: string | null; photo_url: string | null; default_voice_id: string | null; voices: CrmVoice[] };

export type HistoryKind = "tts" | "voice_note" | "sound_effect";
export type HistoryRow = {
  id: string;
  kind: HistoryKind;
  model: string | null;
  voice_id: string | null;
  voice_name: string | null;
  text: string;
  chars: number;
  engine: string | null;
  url: string;
  dry_url: string | null;
  realvoice: boolean;
  settings: Record<string, unknown> | null;
  created_at: string;
  by: string;
  by_email: string | null;
  source: string;
  trashed_at: string | null;
  trashed_by: string | null;
  lab_id: string | null;
};

export type Choice = { id: string; label: string };
export type CrmOptions = {
  tones: { key: string; label: string; hint: string; stability: number | null }[];
  realvoice: { filters: Choice[]; spaces: Choice[]; distances: Choice[]; noises: Choice[] } | null;
  tag_engines: string[];
  v3_tags: string[];
  languages: { code: string; label: string }[];
  limits: { voice_note_chars: number; tts_chars: number; recording_seconds: number; per_member_per_day: number };
  credits_line: string;
};

export type LineAnswer = {
  engine: EngineId;
  reason: string;
  accent: string | null;
  language_known: boolean;
  line_language: string | null;
  english: EngineDecision | null;
  credits: { chars: number; max_chars: number; estimate: number; over_limit: boolean };
};

// ── reading ──

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** an audio URL the browser may play: https only (the CRM's storage), else null */
export const playableUrl = (v: unknown): string | null => {
  const s = str(v);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
};

function readDecision(v: unknown): EngineDecision | null {
  const o = obj(v);
  if (!o || !isEngineId(o.engine)) return null;
  return { engine: o.engine, reason: str(o.reason) ?? "", accent: str(o.accent) };
}

function readVoice(v: unknown): CrmVoice | null {
  const o = obj(v);
  const id = o && str(o.voice_id);
  if (!o || !id) return null;
  const de = obj(o.default_engine);
  return {
    voice_id: id,
    voice_name: str(o.voice_name) ?? id,
    tags: arr(o.tags).map(str).filter((x): x is string => !!x),
    orb_family: str(o.orb_family),
    sample_url: playableUrl(o.sample_url),
    default_engine: { english: readDecision(de?.english), other_languages: readDecision(de?.other_languages) },
  };
}

/** GET /api/v1/voices/marketing → its models (a bad row dropped; a model without a voice dropped) */
export function readModels(raw: unknown): CrmModel[] {
  const out: CrmModel[] = [];
  for (const m of arr(obj(raw)?.models)) {
    const o = obj(m);
    const name = o && str(o.model);
    if (!o || !name) continue;
    const voices = arr(o.voices).map(readVoice).filter((x): x is CrmVoice => !!x);
    if (!voices.length) continue;
    out.push({ model: name, market: str(o.market), photo_url: playableUrl(o.photo_url), default_voice_id: str(o.default_voice_id), voices });
  }
  return out;
}

const readChoices = (v: unknown): Choice[] =>
  arr(v)
    .map((c) => {
      const o = obj(c);
      const id = o && (str(o.id) ?? str(o.key));
      return id ? { id, label: str(o?.label) ?? id } : null;
    })
    .filter((x): x is Choice => !!x);

/** GET /api/v1/voices/marketing/options → the studio's options (defaults where the CRM gave none) */
export function readOptions(raw: unknown): CrmOptions {
  const o = obj(raw) ?? {};
  const rv = obj(o.realvoice);
  const rvo = obj(rv?.options);
  const lim = obj(o.limits) ?? {};
  const cr = obj(o.credits);
  return {
    tones: arr(o.tones)
      .map((t) => {
        const x = obj(t);
        const key = x && str(x.key);
        return key ? { key, label: str(x?.label) ?? key, hint: str(x?.hint) ?? "", stability: typeof x?.stability === "number" ? x.stability : null } : null;
      })
      .filter((x): x is CrmOptions["tones"][number] => !!x),
    realvoice:
      o.realvoice_unavailable === true || !rvo
        ? null
        : { filters: readChoices(rvo.filters), spaces: readChoices(rvo.spaces), distances: readChoices(rvo.distances), noises: readChoices(rvo.noises) },
    tag_engines: arr(o.tag_engines).map(str).filter((x): x is string => !!x),
    v3_tags: arr(o.v3_tags).map(str).filter((x): x is string => !!x),
    languages: arr(o.languages)
      .map((l) => {
        const x = obj(l);
        const code = x && str(x.code);
        return code ? { code, label: str(x?.label) ?? code } : null;
      })
      .filter((x): x is { code: string; label: string } => !!x),
    limits: {
      voice_note_chars: num(lim.voice_note_chars, 600),
      tts_chars: num(lim.tts_chars, 600),
      recording_seconds: num(lim.recording_seconds, 90),
      per_member_per_day: num(lim.per_member_per_day, 80),
    },
    credits_line: str(cr?.line) ?? "≈ 1 ElevenLabs credit per character",
  };
}

const KINDS: readonly HistoryKind[] = ["tts", "voice_note", "sound_effect"];
export function readRow(v: unknown): HistoryRow | null {
  const o = obj(v);
  const id = o && str(o.id);
  const url = o && playableUrl(o.url);
  if (!o || !id || !url || !KINDS.includes(o.kind as HistoryKind)) return null;
  return {
    id,
    kind: o.kind as HistoryKind,
    model: str(o.model),
    voice_id: str(o.voice_id),
    voice_name: str(o.voice_name),
    text: typeof o.text === "string" ? o.text : "",
    chars: num(o.chars, typeof o.text === "string" ? o.text.length : 0),
    engine: str(o.engine),
    url,
    dry_url: playableUrl(o.dry_url),
    realvoice: o.realvoice === true,
    settings: obj(o.settings),
    created_at: str(o.created_at) ?? "",
    by: str(o.by) ?? str(o.by_email) ?? "",
    by_email: str(o.by_email)?.toLowerCase() ?? null,
    source: str(o.source) ?? "",
    trashed_at: str(o.trashed_at),
    trashed_by: str(o.trashed_by),
    lab_id: str(o.lab_id),
  };
}

/** GET …/history → { items, next_cursor } (a bad row dropped) */
export function readHistoryPage(raw: unknown): { items: HistoryRow[]; next_cursor: string | null } {
  const o = obj(raw);
  return { items: arr(o?.items).map(readRow).filter((x): x is HistoryRow => !!x), next_cursor: str(o?.next_cursor) };
}

/** GET …/line → the line's default engine (null when the answer is not one) */
export function readLine(raw: unknown): LineAnswer | null {
  const o = obj(raw);
  if (!o || !isEngineId(o.engine)) return null;
  const c = obj(o.credits) ?? {};
  return {
    engine: o.engine,
    reason: str(o.reason) ?? "",
    accent: str(o.accent),
    language_known: o.language_known === true,
    line_language: str(o.line_language),
    english: readDecision(o.english),
    credits: { chars: num(c.chars, 0), max_chars: num(c.max_chars, 600), estimate: num(c.estimate, 0), over_limit: c.over_limit === true },
  };
}

// ── the rules the tab draws ──

/** Her CRM models: the character's agency names that are CRM models with a voice, in her names' order (case aside). */
export function modelsForCharacter(models: readonly CrmModel[], agencyNames: readonly string[] | null | undefined): CrmModel[] {
  const byName = new Map(models.map((m) => [m.model.trim().toLowerCase(), m]));
  const seen = new Set<string>();
  const out: CrmModel[] = [];
  for (const n of agencyNames ?? []) {
    const k = (n ?? "").trim().toLowerCase();
    const m = k && !seen.has(k) ? byName.get(k) : undefined;
    if (m) {
      seen.add(k);
      out.push(m);
    }
  }
  return out;
}

/** The voice a model speaks with by default: its default_voice_id when it is one of hers, else her first voice. */
export function defaultVoiceOf(m: CrmModel | null | undefined): CrmVoice | null {
  if (!m) return null;
  return m.voices.find((v) => v.voice_id === m.default_voice_id) ?? m.voices[0] ?? null;
}

export type HistoryTab = "notes" | "tts" | "trash";
/** The CRM history's three tabs: Voice notes (kind voice_note), Text to speech (tts + sound effects), Trash (anything
 *  trashed). Newest first (ties by id), as the CRM sorts. */
export function splitHistory(rows: readonly HistoryRow[]): Record<HistoryTab, HistoryRow[]> {
  const sorted = [...rows].sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? 1 : -1) : a.created_at < b.created_at ? 1 : -1));
  return {
    notes: sorted.filter((r) => !r.trashed_at && r.kind === "voice_note"),
    tts: sorted.filter((r) => !r.trashed_at && r.kind !== "voice_note"),
    trash: sorted.filter((r) => !!r.trashed_at),
  };
}

/** The tab the history opens on: Voice notes if it has rows, else Text to speech if that has rows, else Voice notes
 *  (never the Trash). Only until the user picks a tab: their pick stays. */
export function firstHistoryTab(split: Pick<Record<HistoryTab, readonly unknown[]>, "notes" | "tts">): HistoryTab {
  return split.notes.length === 0 && split.tts.length > 0 ? "tts" : "notes";
}

/** A row's place in the history after an action: trash → trashed now by `who`; restore → back; delete → gone. */
export function applyRowAction(rows: readonly HistoryRow[], id: string, action: "trash" | "restore" | "delete_forever", who: string, at: string): HistoryRow[] {
  if (action === "delete_forever") return rows.filter((r) => r.id !== id);
  return rows.map((r) => (r.id !== id ? r : action === "trash" ? { ...r, trashed_at: at, trashed_by: who } : { ...r, trashed_at: null, trashed_by: null }));
}

/** A new row in front of the history (a repeat of its id replaced). */
export const withRow = (rows: readonly HistoryRow[], row: HistoryRow): HistoryRow[] => [row, ...rows.filter((r) => r.id !== row.id)];

/** Rows of two pages merged (the second page's repeats dropped). */
export const mergePages = (a: readonly HistoryRow[], b: readonly HistoryRow[]): HistoryRow[] => {
  const have = new Set(a.map((r) => r.id));
  return [...a, ...b.filter((r) => !have.has(r.id))];
};

/** The engine the line will be spoken with: the choice made by hand, else the CRM's default for this line. */
export const engineInUse = (choice: EngineChoice, auto: EngineId | null): EngineId => (choice === "auto" ? (auto ?? "eleven_v3") : choice);

/** The CRM's Auto explanations (lib/voice-engine-auto.ts autoReasonText), {voice} and {accent} filled. */
export function autoReasonText(reason: string, voice: string, accent: string | null): string {
  const t =
    reason === "native-english"
      ? "Auto: Eleven v4 — {voice} speaks English with a native accent ({accent})"
      : reason === "foreign-accent"
        ? "Auto: Eleven v3 — this voice keeps a foreign accent ({accent})"
        : reason === "not-english-voice"
          ? "Auto: Eleven v3 — this voice doesn't speak English natively"
          : reason === "line-not-english"
            ? "Auto: Eleven v3 — these lines aren't in English"
            : reason === "no-accent"
              ? "Auto: Eleven v3 — no accent set on this voice in ElevenLabs"
              : "Auto: Eleven v3 — no language or accent set on this voice in ElevenLabs";
  return t.replace("{voice}", voice).replace("{accent}", accent ?? "");
}

/** The line under the engine grid (CRM wording): by hand → "Set by hand. Default for this voice: …"; else Auto's reason;
 *  nothing typed and no language known → what Auto does for English vs other languages. */
export function engineNote(choice: EngineChoice, line: LineAnswer | null, voice: string): { byHand: string | null; auto: string } {
  const auto = !line
    ? "Auto: the engine is chosen from the voice and the line."
    : line.language_known
      ? autoReasonText(line.reason, voice, line.accent)
      : line.english?.engine === "eleven_v4"
        ? `Auto: Eleven v4 if the line is in English (${voice} speaks English with a native accent${line.english.accent ? `, ${line.english.accent}` : ""}), Eleven v3 otherwise`
        : autoReasonText(line.english?.reason ?? line.reason, voice, line.english?.accent ?? line.accent);
  const byHand = choice === "auto" ? null : `Set by hand. Default for this voice: ${engineName(line?.engine ?? null)}.`;
  return { byHand, auto };
}

/** The engine pill of the Voice note card (CRM wording). */
export function enginePill(choice: EngineChoice, line: LineAnswer | null): string {
  if (choice !== "auto") return `${engineName(choice)} · set by hand`;
  if (line && !line.language_known && line.english?.engine === "eleven_v4") return "Auto · v4 in English, v3 otherwise";
  return `${engineName(line?.engine ?? "eleven_v3")} · Auto`;
}

/** Tags ([whispers], [laughs]…) are read by these engines only. */
export const tagsAllowed = (engine: string, tagEngines: readonly string[]): boolean => (tagEngines.length ? tagEngines : ["eleven_v4", "eleven_v3"]).includes(engine);

// ── the voice settings (the CRM's sliders) ──

export type VoiceSettings = { stability: number; similarity: number; style: number; speed: number; speakerBoost: boolean };
export const DEFAULT_SETTINGS: VoiceSettings = { stability: 0.5, similarity: 0.75, style: 0, speed: 1, speakerBoost: true };
export type Effects = { filter: string | null; noises: string[]; space: string | null; distance: string | null; level: "subtle" | "medium" };
export const EFFECTS_NONE: Effects = { filter: null, noises: [], space: null, distance: null, level: "subtle" };
export const anyEffect = (e: Effects): boolean => !!(e.filter || e.space || e.distance || e.noises.length);
export const MAX_NOISES = 3;

/** The body fields a Voice note / TTS POST takes from the settings (the CRM's names). `effects` only when one is on. */
export function settingsBody(s: VoiceSettings, engine: EngineChoice, language: string, fx: Effects): Record<string, unknown> {
  return {
    engine,
    ...(language ? { language } : {}),
    stability: s.stability,
    similarity: s.similarity,
    style: s.style,
    speaker_boost: s.speakerBoost,
    speed: s.speed,
    ...(anyEffect(fx) ? { effects: { filter: fx.filter, noises: fx.noises, space: fx.space, distance: fx.distance, level: fx.level } } : {}),
  };
}

/** "Reuse" (the CRM's): the settings a history row was made with, what can be read of them (the rest: the defaults). */
export function settingsOfRow(r: HistoryRow): { engine: EngineChoice; language: string; voice: VoiceSettings; effects: Effects } {
  const s = r.settings ?? {};
  const n = (k: string, d: number) => (typeof s[k] === "number" && Number.isFinite(s[k] as number) ? (s[k] as number) : d);
  const choice = s.engineChoice ?? s.engine_choice;
  const engine: EngineChoice = choice === "auto" ? "auto" : isEngineChoice(choice) ? choice : isEngineId(r.engine) ? r.engine : "auto";
  const fxRaw = obj(s.effects) ?? obj(s.realism);
  const effects: Effects = fxRaw
    ? {
        filter: str(fxRaw.filter),
        noises: arr(fxRaw.noises).map(str).filter((x): x is string => !!x).slice(0, MAX_NOISES),
        space: str(fxRaw.space),
        distance: str(fxRaw.distance),
        level: fxRaw.level === "medium" ? "medium" : "subtle",
      }
    : EFFECTS_NONE;
  return {
    engine,
    language: str(s.language) ?? "",
    voice: {
      stability: n("stability", DEFAULT_SETTINGS.stability),
      similarity: n("similarity", n("similarity_boost", DEFAULT_SETTINGS.similarity)),
      style: n("style", DEFAULT_SETTINGS.style),
      speed: n("speed", DEFAULT_SETTINGS.speed),
      speakerBoost: typeof s.speaker_boost === "boolean" ? s.speaker_boost : typeof s.speakerBoost === "boolean" ? s.speakerBoost : DEFAULT_SETTINGS.speakerBoost,
    },
    effects,
  };
}

// ── the tab's states ──

/** The not-connected codes (the Lab key missing, or the CRM side not configured / refusing the key) → the calm
 *  "Voice studio not connected yet" state, never an error page. */
export const NOT_CONNECTED_CODES = ["not_connected", "crm_not_configured", "key_refused"] as const;
export const isNotConnected = (code: unknown): boolean => typeof code === "string" && (NOT_CONNECTED_CODES as readonly string[]).includes(code);

/** A file name for a download (the CRM's: "<model>-<id>.mp3", "<model>-voice-<id>.mp3" for a voice note). */
export const downloadName = (r: Pick<HistoryRow, "model" | "id" | "kind">): string =>
  `${(r.model ?? "voice").toLowerCase().replace(/[^a-z0-9_-]+/g, "-")}${r.kind === "voice_note" ? "-voice" : ""}-${r.id}.mp3`;
