// VE8 (2026-12-14, docs/changes/2026-12-14-dub-resume-ve8.md): the Studio's side of resuming a Dubbing + Lip-sync try
// whose lip-sync failed: what its step rows say (the dub kept, why the lip-sync failed), the model offered, the price,
// the press's body. The server reads the run again and decides (lib/voiceEngine/resume.ts). PURE.
import { DEFAULT_LIP, LIP_MODELS, VOICE_STEP, lipInfo, lipUsdOf, type LipModel } from "@/lib/voiceEngine/model";

/** a failed try's run and steps, as the Studio reads them (components/studio/play/voice/useVoiceResume.ts). `given` = the
 *  audio a resumed run was made with */
export type ResumeRun = { id: string; error: string | null; given: string | null; reel: string | null };
export type ResumeRow = { run_id: string; key: string; status: string; error: string | null; audio: string | null };
/** a failed try that can be resumed. `lip` = the model that failed (null: the lip-sync never began, e.g. the try was
 *  cancelled), `meant` = the one the run was for; `raw` = the stored error, whole */
export type Resumable = { id: string; lip: LipModel | null; meant: LipModel; spent: boolean; why: string; raw: string; reel: string | null };

/** the provider has no credits left (WaveSpeed's "Insufficient credits. Please top up…", Atlas' balance) */
const SPENT_RE = /insufficient|no credits|not enough (?:credits?|balance|funds)|out of credits|top[ -]?up|payment required|\b1407\b/i;
export const isSpent = (raw: string): boolean => SPENT_RE.test(raw);
/** the stored error in plain words: no step key, no chain of names; credits used up said as such */
export function lipWhy(raw: string, lip: LipModel): string {
  const info = lipInfo(lip);
  if (isSpent(raw)) return `${info.via} has no credits left.`;
  const said = raw.replace(/^Step "[^"]*":\s*/, "").replace(/^Lip-sync \([^)]*\):\s*/, "").replace(/\s+/g, " ").trim();
  return said ? `${info.name}: ${said}` : `${info.name} gave no reason.`;
}

/** what a failed try's rows say: resumable when its voice is made and kept, else null (the Studio's usual failure) */
export function resumableOf(run: ResumeRun, rows: readonly ResumeRow[]): Resumable | null {
  const mine = rows.filter((r) => r.run_id === run.id);
  const voice = mine.find((r) => r.key === VOICE_STEP.voice);
  // made by this run, or given to it (a resumed run that an older worker stopped at its first step)
  if (!(voice?.status === "done" && voice.audio) && !run.given) return null;
  const at = (lip: LipModel) => mine.find((r) => r.key === VOICE_STEP[lip]);
  if (LIP_MODELS.some((m) => at(m.id)?.status === "done")) return null;
  const lip = LIP_MODELS.find((m) => at(m.id)?.status === "failed")?.id ?? null;
  const meant = lip ?? LIP_MODELS.find((m) => at(m.id) && at(m.id)?.status !== "skipped")?.id ?? DEFAULT_LIP;
  const raw = (lip && at(lip)?.error) || run.error || "";
  return { id: run.id, lip, meant, spent: !!lip && isSpent(raw), why: lip ? lipWhy(raw, lip) : "", raw, reel: run.reel };
}

/** the model offered: the one that failed; out of credits: the other one */
export function resumeLipOf(r: Pick<Resumable, "meant" | "spent">): LipModel {
  return r.spent ? (LIP_MODELS.find((m) => m.id !== r.meant)?.id ?? r.meant) : r.meant;
}

/** the lip-syncs' price, nothing else (the dubs are paid); a length not known: no figure */
export function resumeUsd(lip: LipModel, seconds: readonly (number | null)[]): number | null {
  const each = seconds.map((s) => lipUsdOf(lip, s));
  return each.length && each.every((x) => x !== null) ? Math.round(each.reduce<number>((t, x) => t + (x ?? 0), 0) * 10000) / 10000 : null;
}

/** each try's latest resume in the strip: the failed try's id → the one that resumed it. `lost` = tries whose press
 *  never got an answer and that have no run: they resumed nothing (the server refuses a second one if they did) */
export function resumedBy(tries: readonly { id: string; at: number; resumeOf?: string }[], lost: (id: string) => boolean = () => false): Map<string, string> {
  const last = new Map<string, { id: string; at: number }>();
  for (const t of tries) {
    if (!t.resumeOf || lost(t.id)) continue;
    const had = last.get(t.resumeOf);
    if (!had || t.at > had.at) last.set(t.resumeOf, { id: t.id, at: t.at });
  }
  return new Map([...last].map(([of, t]) => [of, t.id]));
}

/** the POSTs' bodies: the failed try named, the model, the new run's id, the session it was pressed in. No file address
 *  goes: the server finds the reel and the dub itself */
export type VoiceResumeBody = { id: string; resume: string; lip: LipModel; session?: string };
export const voiceResumeBodies = (ids: readonly string[], lip: LipModel, session: string | null, newId: () => string): VoiceResumeBody[] =>
  [...new Set(ids)].map((of) => ({ id: newId(), resume: of, lip, ...(session ? { session } : {}) }));

/** a stamp's `resumeOf` (the server writes it) */
export const resumeOfStamp = (studio: unknown): string | null => {
  const v = studio && typeof studio === "object" ? (studio as { resumeOf?: unknown }).resumeOf : null;
  return typeof v === "string" && v ? v : null;
};
