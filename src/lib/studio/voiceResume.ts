// VE8 (2026-12-14, docs/changes/2026-12-14-dub-resume-ve8.md): the Studio's side of resuming a Dubbing + Lip-sync try
// whose lip-sync failed: what its step rows say (the dub kept, why the lip-sync failed), the model offered, the price,
// the press's body. The server reads the run again and decides (lib/voiceEngine/resume.ts). PURE.
// VE9 (docs/changes/2026-12-14-lip-sync-again-ve9.md): a finished try lip-synced again too, with the model picked.
// VX1 (2026-12-17): VEED removed; a try made with VEED before is not offered again.
// ELS1 (2026-12-22): LatentSync or Eleven Lipsync, the one the try was meant for offered first.
import { dubCreditsText } from "@/lib/dubbing/price";
import { DEFAULT_LIP, LIP_MODELS, VOICE_STEP, lipCreditsOf, lipInfo, lipUsdOf, type LipModel } from "@/lib/voiceEngine/model";

/** an ended try's run and steps, as the Studio reads them (components/studio/play/voice/useVoiceResume.ts). `given` = the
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

/** the voice made by this run, or given to it (a resumed run that an older worker stopped at its first step) */
const hasDub = (run: ResumeRun, mine: readonly ResumeRow[]): boolean => {
  const voice = mine.find((r) => r.key === VOICE_STEP.voice);
  return (voice?.status === "done" && !!voice.audio) || !!run.given;
};

/** what a failed try's rows say: resumable when its voice is made and kept, else null (the Studio's usual failure) */
export function resumableOf(run: ResumeRun, rows: readonly ResumeRow[]): Resumable | null {
  const mine = rows.filter((r) => r.run_id === run.id);
  if (!hasDub(run, mine)) return null;
  const at = (lip: LipModel) => mine.find((r) => r.key === VOICE_STEP[lip]);
  if (LIP_MODELS.some((m) => at(m.id)?.status === "done")) return null;
  const lip = LIP_MODELS.find((m) => at(m.id)?.status === "failed")?.id ?? null;
  const meant = lip ?? LIP_MODELS.find((m) => at(m.id) && at(m.id)?.status !== "skipped")?.id ?? DEFAULT_LIP;
  const raw = (lip && at(lip)?.error) || run.error || "";
  return { id: run.id, lip, meant, spent: !!lip && isSpent(raw), why: lip ? lipWhy(raw, lip) : "", raw, reel: run.reel };
}

/** VE9 · a finished try: the model that made its video; `again` = its dub and reel are kept, so it can be lip-synced again.
 *  A try whose video no model of LIP_MODELS made (VEED's, before VX1) is not one */
export type Relipable = { id: string; made: LipModel; again: boolean; reel: string | null };
export function relipOf(run: ResumeRun, rows: readonly ResumeRow[]): Relipable | null {
  const mine = rows.filter((r) => r.run_id === run.id);
  const made = LIP_MODELS.find((m) => mine.some((r) => r.key === VOICE_STEP[m.id] && r.status === "done"))?.id;
  return made ? { id: run.id, made, again: hasDub(run, mine) && !!run.reel, reel: run.reel } : null;
}

/** the model offered: the one the try was meant for, ALWAYS, its credits used up or not (VE9: a switch he did not see
 *  made two videos with the other model); the panel says what to do (spentHint) */
export const resumeLipOf = (r: Pick<Resumable, "meant" | "spent">): LipModel => r.meant;
/** beside the menu while it is on the model that has no credits; null = nothing to say */
export const spentHint = (r: Pick<Resumable, "meant" | "spent">, lip: LipModel): string | null =>
  r.spent && lip === r.meant ? `Top up ${lipInfo(lip).via}, then resume.` : null;

/** the lip-syncs' price, nothing else (the dubs are paid); a length not known: no figure */
export function resumeUsd(lip: LipModel, seconds: readonly (number | null)[]): number | null {
  const each = seconds.map((s) => lipUsdOf(lip, s));
  return each.length && each.every((x) => x !== null) ? Math.round(each.reduce<number>((t, x) => t + (x ?? 0), 0) * 10000) / 10000 : null;
}

/** ELS2 (2026-12-22, Adam: "en crédit également, et pas seulement en dollars"): the lip-syncs' ElevenLabs credits, beside
 *  their dollars on the buttons; null = the model uses none, or a length is not known */
export function resumeCredits(lip: LipModel, seconds: readonly (number | null)[]): number | null {
  const each = seconds.map((s) => lipCreditsOf(lip, s));
  return each.length && each.every((x) => x !== null) ? each.reduce<number>((t, x) => t + (x ?? 0), 0) : null;
}

/** the price on a lip-sync button: "≈ 10,388 credits · $1.89" when it uses ElevenLabs credits, "≈ $0.343" when not;
 *  null = the length is not known. `fmt` = the Studio's money formatter */
export const resumePriceText = (usd: number | null, credits: number | null, fmt: (usd: number) => string): string | null =>
  usd === null ? null : `≈ ${credits !== null ? `${dubCreditsText(credits)} credits · ` : ""}${fmt(usd)}`;

/** ELS1: what a resume uses, for the buttons' hovers: Eleven Lipsync's credits, or none (LatentSync) */
export function resumeCreditsWords(lip: LipModel, seconds: number | null): string {
  const rate = lipInfo(lip).creditsPerSecond;
  if (rate === null) return "No ElevenLabs credits.";
  const credits = lipCreditsOf(lip, seconds);
  return credits === null ? `${rate} ElevenLabs credits a second of video.` : `≈ ${dubCreditsText(credits)} ElevenLabs credits.`;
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

/** the POSTs' bodies: the try named, the model, the new run's id, the session it was pressed in. No file address
 *  goes: the server finds the reel and the dub itself */
export type VoiceResumeBody = { id: string; resume: string; lip: LipModel; session?: string };
export const voiceResumeBodies = (ids: readonly string[], lip: LipModel, session: string | null, newId: () => string): VoiceResumeBody[] =>
  [...new Set(ids)].map((of) => ({ id: newId(), resume: of, lip, ...(session ? { session } : {}) }));

/** a stamp's `resumeOf` (the server writes it) */
export const resumeOfStamp = (studio: unknown): string | null => {
  const v = studio && typeof studio === "object" ? (studio as { resumeOf?: unknown }).resumeOf : null;
  return typeof v === "string" && v ? v : null;
};
