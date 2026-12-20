// CV1 (2026-12-20): the one-time import of Lab's old voice lines ("Make her say", RV1 — one JSON history per account in
// the private bucket, generations/<owner>/voice/index.json; the MP3s in the public bucket, generations/<owner>/voice/<id>.mp3)
// into the CRM's shared marketing history (POST /api/v1/voices/marketing/import, ≤ 25 per call, idempotent by lab_id).
// PURE (scripts/crm-voices-golden.mts): the lines → the import items, and why a line is left out. The runner is
// scripts/crm-voices-import.mts (dry run by default).
import { readHistory, type VoiceLine } from "@/lib/voice/history";
import { voiceFileKey } from "@/lib/voice/keys";

export const IMPORT_BATCH = 25;
/** the host the CRM copies from by default (LAB_VOICES_IMPORT_HOSTS on the CRM adds others) — the same bucket as
 *  storage.ascensuslab.com */
export const IMPORT_AUDIO_BASE = "https://storage.realstagram.ai";

export type ImportItem = {
  lab_id: string;
  kind: "tts" | "voice_note";
  model: string;
  text: string;
  audio_url: string;
  created_at: string;
  member: { email: string; name: string };
  voice_id?: string;
  engine?: string;
};
export type ImportSkip = { owner: string; id: string; why: "no character" | "no agency name" | "no email" | "no text" };

export type ImportInput = {
  owner: string;
  /** the account's index.json as stored */
  index: unknown;
  /** the account's characters: id → her agency names */
  characters: ReadonlyMap<string, readonly string[]>;
  /** actor id (a line's `by`) → the person */
  people: ReadonlyMap<string, { email: string | null; name: string | null }>;
  /** the CRM's models and their voice ids (optional): picks the agency name whose CRM model has the line's voice */
  crmVoices?: ReadonlyMap<string, ReadonlySet<string>>;
  audioBase?: string;
};

/** The model a line goes to: among her agency names, the CRM model that has the line's voice; else the first that is a
 *  CRM model; else her first agency name (the CRM answers "failed: unknown model" for a name it does not know). */
export function modelOfLine(names: readonly string[], voiceId: string, crm?: ReadonlyMap<string, ReadonlySet<string>>): string | null {
  const clean = names.map((n) => n.trim()).filter(Boolean);
  if (!clean.length) return null;
  if (crm) {
    const key = (n: string) => n.toLowerCase();
    const lower = new Map([...crm.entries()].map(([k, v]) => [key(k), v]));
    const withVoice = clean.find((n) => lower.get(key(n))?.has(voiceId));
    if (withVoice) return withVoice;
    const known = clean.find((n) => lower.has(key(n)));
    if (known) return known;
  }
  return clean[0];
}

export function planImport(input: ImportInput): { items: ImportItem[]; skipped: ImportSkip[]; lines: number } {
  const lines: VoiceLine[] = readHistory(input.index);
  const base = (input.audioBase ?? IMPORT_AUDIO_BASE).replace(/\/+$/, "");
  const items: ImportItem[] = [];
  const skipped: ImportSkip[] = [];
  for (const l of lines) {
    const skip = (why: ImportSkip["why"]) => skipped.push({ owner: input.owner, id: l.id, why });
    const names = input.characters.get(l.characterId);
    if (!names) {
      skip("no character");
      continue;
    }
    const model = modelOfLine(names, l.voiceId, input.crmVoices);
    if (!model) {
      skip("no agency name");
      continue;
    }
    const who = input.people.get(l.by);
    const email = (who?.email ?? "").trim().toLowerCase();
    if (!email) {
      skip("no email");
      continue;
    }
    const text = (l.spoken || l.text || "").trim();
    if (!text) {
      skip("no text");
      continue;
    }
    items.push({
      lab_id: l.id,
      kind: l.preset === "voice_note" ? "voice_note" : "tts",
      model,
      text,
      audio_url: `${base}/${voiceFileKey(input.owner, l.id)}`,
      created_at: l.created_at,
      member: { email, name: (who?.name ?? "").trim() || email },
      ...(l.voiceId ? { voice_id: l.voiceId } : {}),
      ...(l.engine ? { engine: l.engine } : {}),
    });
  }
  return { items, skipped, lines: lines.length };
}

/** Items in calls of at most IMPORT_BATCH. */
export function batches<T>(items: readonly T[], size = IMPORT_BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** The owner id of an index key (generations/<owner>/voice/index.json), or null. */
export function ownerOfIndexKey(key: string): string | null {
  const m = /^generations\/([A-Za-z0-9_-]{1,80})\/voice\/index\.json$/.exec(key);
  return m ? m[1] : null;
}
