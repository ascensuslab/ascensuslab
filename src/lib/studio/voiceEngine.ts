// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine in the Video Studio's Engine menu —
// its id, words, the bar's settings (kept in the draft as primitives, draft.settings[VOICE_ENGINE]) and the run's inputs.
// PURE. A press = one run of the system workflow "Dubbing + Lip-sync" (lib/voiceEngine/model.ts), a Studio try like any engine's.
import { DEFAULT_DUB, DEFAULT_LIP, LIP_MODELS, SIMILARITY_DEFAULT, WS_DUB_USD_PER_MIN, dubInfo, dubModelOf, isWsDub, wsDubUsdOf, wsTargetOf, isLipModel, isReelSound, lipCreditsOf, lipInfo, lipSecondsOf, lipUsdOf, modeOf, similarityOf, type DubModel, type LipModel, type VoiceMode } from "@/lib/voiceEngine/model";
import { dubLanguageName, isDubLanguage } from "@/lib/dubbing/languages";
import type { SettingRow } from "@/lib/models/settingRows";
import { DUB_CREDIT_USD, DUB_V2_CREDITS_PER_SEC, dubCreditsText, dubMoney, dubPriceOf } from "@/lib/dubbing/price";
import { SWAP_BULK_MAX, bulkFull } from "@/lib/studio/characterSwap";
import type { PriceLine } from "@/lib/studio/priceLines";
import { picUsed, stampOf, usedPictures, type StudioDraft, type StudioPic, type StudioValue } from "@/lib/studio/play";

/** the "-video" ending makes it a Video Studio engine (lib/studio/play.ts studioKindOf) */
export const VOICE_ENGINE = "custom:voice-video";
/** VE5 (Adam 12-12): the name the user sees — named for what it does; the id, slug and keys stay "voice" */
export const VOICE_NAME = "Dubbing + Lip-sync";
export const isVoiceEngine = (id: string | null | undefined): boolean => id === VOICE_ENGINE;

export const VOICE_WORDS = {
  tag: "Dub a reel, or put her line on it",
  pane: "Each reel in the bar is dubbed into another language in the speaker's own voice, then lip-synced: one try per reel. With a line written, the line is said in her CRM voice and lip-synced onto each reel instead.",
  off: "Owners only",
} as const;

export type VoiceSettings = {
  text: string;
  /** "" = her own (the first of her CRM voices) */
  voiceId: string;
  spoken: boolean;
  place: string;
  target: string;
  /** Speaker similarity of the dub (ElevenLabs Dubbing's cloning strength, 0–10; his 10) */
  similarity: number;
  /** VX2: which ElevenLabs Dubbing model dubs (v2 = what it always was) */
  dubModel: DubModel;
  lip: LipModel;
  /** KS1: no dub, the reel keeps its own sound and only the lips move (a line typed wins) */
  keepSound: boolean;
};
export const VOICE_DEFAULTS: VoiceSettings = { text: "", voiceId: "", spoken: true, place: "auto", target: "en", similarity: SIMILARITY_DEFAULT, dubModel: DEFAULT_DUB, lip: DEFAULT_LIP, keepSound: false };

const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);
export function readVoiceSettings(raw: Record<string, StudioValue> | undefined): VoiceSettings {
  const r = raw ?? {};
  return {
    text: str(r.text, ""),
    voiceId: str(r.voiceId, ""),
    spoken: r.spoken !== false,
    place: str(r.place, "auto") || "auto",
    target: isDubLanguage(r.target) ? r.target : VOICE_DEFAULTS.target,
    similarity: similarityOf(r.similarity),
    dubModel: dubModelOf(r.dubModel),
    lip: isLipModel(r.lip) ? r.lip : DEFAULT_LIP,
    keepSound: r.keepSound === true,
  };
}
export const voiceSettingsValue = (s: VoiceSettings): Record<string, StudioValue> => ({ ...s });

/** VX2 (2026-12-17, Adam: "why is there veed written here"): a try's Lightbox Info rows, worded here instead of the
 *  run's raw inputs — an older run sent `veed: false` (VEED was the other lip-sync, removed in VX1), which read "Veed: Off"
 *  although LatentSync made it. Dub: the dub model (none = v2), the language, the similarity (a line is the try's Prompt
 *  row). Then the lip-sync that made it: the run's `lip` (ELS1: Eleven Lipsync; none = LatentSync); VEED only on the old
 *  runs it really made (`veed: true`, the last on 12-14). The character, the reel and the kept audio are not settings. Pure. */
export function voiceTryRows(inputs: unknown): SettingRow[] {
  const r = inputs && typeof inputs === "object" && !Array.isArray(inputs) ? (inputs as Record<string, unknown>) : {};
  const rows: SettingRow[] = [];
  // her line is the try's Prompt row already
  const text = typeof r.text === "string" ? r.text.trim() : "";
  if (!text && typeof r.target === "string" && r.target) {
    rows.push({ label: "Dub model", value: dubInfo(r.dubModel).short });
    rows.push({ label: "Dub into", value: dubLanguageName(r.target) });
    if (!isWsDub(r.dubModel)) rows.push({ label: "Speaker similarity", value: String(similarityOf(r.similarity)) });
  } else if (!text && isReelSound(r.audio)) rows.push({ label: "Sound", value: "The reel's own" });
  else if (!text && typeof r.audio === "string" && r.audio) rows.push({ label: "Dub", value: "Kept from the try it resumed" });
  rows.push({ label: "Lip-sync", value: r.veed === true ? "VEED" : lipInfo(isLipModel(r.lip) ? r.lip : DEFAULT_LIP).name });
  return rows;
}

/** the press's mode, from the bar: the reel in it, a line typed */
export const voiceModeOf = (video: string | null, s: VoiceSettings): VoiceMode | null => modeOf(!!video, !!s.text.trim(), s.keepSound);

/** why Generate can't go (null: it can) */
export function voiceBlocked(o: { mode: VoiceMode | null; characterId: string | null; hasVoice: boolean; reels?: number; s?: VoiceSettings }): string | null {
  if (!o.mode) return "Put the reel in the bar.";
  // VX3: WaveSpeed's translator dubs into its own 28 languages only
  if (o.mode === "dub" && o.s && isWsDub(o.s.dubModel) && !wsTargetOf(o.s.target)) return `WaveSpeed's dubber can't dub into ${dubLanguageName(o.s.target)}: pick another language or Dub model.`;
  if ((o.reels ?? 1) > VOICE_BULK_MAX) return `At most ${VOICE_BULK_MAX} reels at once. Remove ${(o.reels ?? 1) - VOICE_BULK_MAX}.`;
  if (o.mode === "sayOn" && !o.characterId) return "Pick the character who says it.";
  if (o.mode === "sayOn" && !o.hasVoice) return "She has no voice yet (voices come from the CRM): pick another voice.";
  return null;
}

/** the run's inputs (the system workflow "Dubbing + Lip-sync" — lib/voiceEngine/model.ts voiceDefinitionOf). ELS1: `lip` goes
 *  only when it is not LatentSync, whose runs stay what they were */
export function voiceRunInputs(o: { video: string; characterId: string | null; s: VoiceSettings; herVoiceId: string | null }): Record<string, unknown> {
  const text = o.s.text.trim();
  return {
    video: o.video,
    ...(text ? { text, voiceId: o.s.voiceId || o.herVoiceId, spoken: o.s.spoken, place: o.s.place, preset: "video" } : o.s.keepSound ? { keepSound: true } : { target: o.s.target, similarity: similarityOf(o.s.similarity), ...(o.s.dubModel !== DEFAULT_DUB ? { dubModel: o.s.dubModel } : {}) }),
    ...(o.s.lip !== DEFAULT_LIP ? { lip: o.s.lip } : {}),
    ...(o.characterId ? { characterId: o.characterId } : {}),
  };
}

/** VE6 (Adam 12-12: the true price everywhere): the Engine menu row's chip and hover — a dub run per second of video =
 *  the dub (lib/dubbing/price.ts' rate) + the cheapest lip-sync (LIP_MODELS); computed, never typed. `fmt` = the Studio's
 *  money formatter. A line in her CRM voice has no credits rate, so it is priced on the lip-sync alone. */
export function voiceMenuPrice(fmt: (usd: number) => string = dubMoney): { chip: string; tip: string } {
  const dubPerSec = DUB_V2_CREDITS_PER_SEC * DUB_CREDIT_USD;
  const lipPerSec = Math.min(...LIP_MODELS.map((m) => m.usdPerSecond));
  return {
    chip: `≈ ${fmt(dubPerSec + lipPerSec)}/s · dub + lip-sync`,
    tip: `Dub ≈ ${fmt(dubPerSec)}/s (${dubCreditsText(DUB_V2_CREDITS_PER_SEC)} ElevenLabs credits a second) + lip-sync from ${fmt(lipPerSec)}/s. A line said in her CRM voice is priced on the lip-sync alone.`,
  };
}

/** ELS1: a lip-sync's price in the hovers: dollars and who made it, its ElevenLabs credits when it uses them */
const lipWords = (lip: LipModel, usd: number | null, credits: number | null, fmt: (usd: number) => string): string =>
  usd === null ? "" : credits === null ? `${fmt(usd)} (${lipInfo(lip).name})` : `≈ ${dubCreditsText(credits)} credits (${fmt(usd)}, ${lipInfo(lip).name})`;
const lipRateWords = (lip: LipModel, fmt: (usd: number) => string): string => {
  const { creditsPerSecond, usdPerSecond } = lipInfo(lip);
  return creditsPerSecond === null ? fmt(usdPerSecond) : `${creditsPerSecond} ElevenLabs credits (${fmt(usdPerSecond)})`;
};

/** VE4 · what Generate shows (Adam 12-12: the true cost): in dub mode the TOTAL in dollars — the dub's ElevenLabs credits
 *  at the plan's credit value (lib/dubbing/price.ts, the ONE place the rate lives) + the lip-sync — and the credits the
 *  run will use (`credits`, shown next to the button). A line said in her voice (sayOn) has no credits rate in RealVoice:
 *  only the lip-sync is priced, as before. ELS1: Eleven Lipsync's own credits are added to the run's (dub or line). Unknown length: no number, the per-second rates in the tip. `fmt` = the
 *  Studio's money formatter (the button's). */
export function voicePriceOf(mode: VoiceMode | null, lip: LipModel, videoSeconds: number | null, fmt: (usd: number) => string = dubMoney, lineSeconds?: number | null, dubModel: DubModel = DEFAULT_DUB): { usd: number | null; credits: number | null; tip: string } {
  if (!mode) return { usd: null, credits: null, tip: "" };
  // PB1: a line said in her voice is lip-synced on ITS audio (LatentSync bills the audio's seconds — WaveSpeed's page),
  // not on the reel's; a press that knows her line's length (lineSecondsGuess) prices that
  // (ELS1: Eleven Lipsync bills the reel's seconds, whatever the line's)
  const lipSeconds = mode === "sayOn" ? lipSecondsOf(lip, videoSeconds, lineSeconds ?? null) : videoSeconds;
  const lipUsd = lipUsdOf(lip, lipSeconds);
  const lipCredits = lipCreditsOf(lip, lipSeconds);
  const info = lipInfo(lip);
  const lipSays = lipWords(lip, lipUsd, lipCredits, fmt);
  if (mode === "keep") return { usd: lipUsd, credits: lipCredits, tip: lipUsd === null ? `The reel keeps its own sound; the lip-sync (${info.name}) is ${lipRateWords(lip, fmt)} a second of video.` : `Lip-sync ${lipSays}. The reel keeps its own sound.` };
  if (mode === "sayOn") {
    const voice = "Her line is on the agency's ElevenLabs plan";
    return { usd: lipUsd, credits: lipCredits, tip: lipUsd === null ? `${voice}; the lip-sync is priced per second of video.` : `≈ $${lipUsd.toFixed(2)} for the lip-sync${lipCredits !== null ? ` (${info.name}, ≈ ${dubCreditsText(lipCredits)} ElevenLabs credits)` : ""}. ${voice}.` };
  }
  // VX3: WaveSpeed's translator: dollars on the app's WaveSpeed key, a started minute each, no ElevenLabs credits
  if (isWsDub(dubModel)) {
    const ws = wsDubUsdOf(videoSeconds);
    if (lipUsd === null || ws === null) return { usd: null, credits: null, tip: `The dub (WaveSpeed Video Translator) is ${fmt(WS_DUB_USD_PER_MIN)} a started minute of video; the lip-sync (${info.name}) ${lipRateWords(lip, fmt)} a second.` };
    const usd = Math.round((ws + lipUsd) * 10000) / 10000;
    return { usd, credits: lipCredits, tip: `Dub ${fmt(ws)} (WaveSpeed Video Translator, ${ws / WS_DUB_USD_PER_MIN} started minute${ws / WS_DUB_USD_PER_MIN === 1 ? "" : "s"}) + lip-sync ${lipSays} = ≈ ${fmt(usd)}.` };
  }
  if (lipUsd === null || videoSeconds === null) {
    const perSec = dubPriceOf(1);
    return { usd: null, credits: null, tip: `The dub uses ${dubCreditsText(DUB_V2_CREDITS_PER_SEC)} ElevenLabs credits (${fmt(perSec.usd)}) a second; the lip-sync (${info.name}) ${lipRateWords(lip, fmt)} a second of video.` };
  }
  const dub = dubPriceOf(videoSeconds);
  const usd = Math.round((dub.usd + lipUsd) * 10000) / 10000;
  return { usd, credits: dub.credits + (lipCredits ?? 0), tip: `Dub ≈ ${dubCreditsText(dub.credits)} credits (${fmt(dub.usd)}) + lip-sync ${lipSays} = ≈ ${fmt(usd)}.` };
}

// ── VE7 (2026-12-14, the owner: several reels, one Generate): the reels in the bar, one run each ─────────────────────
/** how many reels go in at once: Character swap's number, the Studio's one bulk limit */
export const VOICE_BULK_MAX = SWAP_BULK_MAX;
export const VOICE_FULL = bulkFull("reels", VOICE_NAME);

/** the reels in the bar, in order: the videos in use; with none in use the first video (a reel another engine had left
 *  out), as before. Pure. */
export function voiceReels(pictures: readonly StudioPic[]): StudioPic[] {
  const videos = pictures.filter((p) => p.kind === "video");
  const used = usedPictures(videos);
  return used.length ? used : videos.slice(0, 1).map((p) => picUsed(p, true));
}
/** a reel put in: after the others, once (the bar keeps only this engine's reels, as before). Pure. */
export function withReel(pictures: readonly StudioPic[], p: StudioPic): StudioPic[] {
  const reels = voiceReels(pictures);
  return reels.some((r) => r.url === p.url) ? reels : [...reels, picUsed(p, true)];
}
export const withoutReel = (pictures: readonly StudioPic[], url: string): StudioPic[] => voiceReels(pictures).filter((r) => r.url !== url);

/** what Generate shows for the reels in the bar: each run's price summed, the hover split; any length still unknown →
 *  no number (a part would read as the total), the per-second rates. One reel = voicePriceOf's own words. Pure. */
export function voiceBulkPrice(mode: VoiceMode | null, lip: LipModel, seconds: readonly (number | null)[], fmt: (usd: number) => string = dubMoney, lineSeconds?: number | null, dubModel: DubModel = DEFAULT_DUB): { usd: number | null; credits: number | null; tip: string } {
  if (seconds.length <= 1) return voicePriceOf(mode, lip, seconds[0] ?? null, fmt, lineSeconds, dubModel);
  const n = seconds.length;
  const each = seconds.map((s) => voicePriceOf(mode, lip, s, fmt, lineSeconds, dubModel));
  const unknown = each.filter((p) => p.usd === null).length;
  if (!mode || unknown) return { usd: null, credits: null, tip: mode ? `${voicePriceOf(mode, lip, null, fmt, undefined, dubModel).tip} The length of ${unknown === n ? `the ${n} reels` : `${unknown} of the ${n} reels`} is not known yet, so no total.` : "" };
  const usd = Math.round(each.reduce((t, p) => t + (p.usd ?? 0), 0) * 10000) / 10000;
  // ELS1: the lip-syncs' own ElevenLabs credits (null: the model uses none)
  const lipEach = seconds.map((s) => lipCreditsOf(lip, mode === "sayOn" ? lipSecondsOf(lip, s, lineSeconds ?? null) : s));
  const lipCredits = lipEach.some((c) => c !== null) ? lipEach.reduce<number>((t, c) => t + (c ?? 0), 0) : null;
  if (mode === "sayOn") return { usd, credits: lipCredits, tip: `${n} reels: ≈ ${fmt(usd)} for the lip-syncs${lipCredits !== null ? ` (${lipInfo(lip).name}, ≈ ${dubCreditsText(lipCredits)} ElevenLabs credits)` : ""}. Her lines are on the agency's ElevenLabs plan.` };
  if (mode === "keep") return { usd, credits: lipCredits, tip: `${n} reels: lip-syncs ${lipWords(lip, usd, lipCredits, fmt)}. Each keeps its own sound.` };
  const credits = each.reduce((t, p) => t + (p.credits ?? 0), 0);
  const lipUsd = seconds.reduce<number>((t, s) => t + (lipUsdOf(lip, s) ?? 0), 0);
  const lipSays = lipWords(lip, lipUsd, lipCredits, fmt);
  if (isWsDub(dubModel)) return { usd, credits: lipCredits, tip: `${n} reels: dubs ${fmt(usd - lipUsd)} (WaveSpeed Video Translator, a started minute each at ${fmt(WS_DUB_USD_PER_MIN)}) + lip-syncs ${lipSays} = ≈ ${fmt(usd)}.` };
  return { usd, credits, tip: `${n} reels: dubs ≈ ${dubCreditsText(credits - (lipCredits ?? 0))} credits (${fmt(usd - lipUsd)}) + lip-syncs ${lipSays} = ≈ ${fmt(usd)}.` };
}

/** PB1: a press step by step (Generate's hover; its total = voiceBulkPrice's): the dub on the agency's ElevenLabs plan
 *  (its credits at the plan's credit value) per reel, then the lip-sync per reel — LatentSync on the app's WaveSpeed key
 *  — on the reel's seconds, or on her line's when she says one (her line's speech is on
 *  the agency's plan and has no price here). ELS1: Eleven Lipsync is on the agency's plan, always on the reel's seconds. Pure. */
export function voicePriceLines(mode: VoiceMode | null, lip: LipModel, seconds: readonly (number | null)[], lineSeconds?: number | null, dubModel: DubModel = DEFAULT_DUB): PriceLine[] {
  if (!mode || !seconds.length) return [];
  const n = seconds.length;
  const known = seconds.every((x) => typeof x === "number" && x > 0);
  const total = seconds.reduce<number>((t, x) => t + (x ?? 0), 0);
  const secs = (v: number) => `${Math.round(v * 10) / 10} s`;
  const info = lipInfo(lip);
  const say = mode === "sayOn" && typeof lineSeconds === "number" && lineSeconds > 0 && info.bills === "audio";
  const lipSecs = say ? lineSeconds! * n : total;
  const lipUsd = say || known ? Math.round(seconds.reduce<number>((t, x) => t + (lipUsdOf(lip, say ? lineSeconds! : x) ?? 0), 0) * 10000) / 10000 : null;
  const lipCredits = info.creditsPerSecond !== null && known ? seconds.reduce<number>((t, x) => t + (lipCreditsOf(lip, x) ?? 0), 0) : null;
  const lines: PriceLine[] = [];
  if (mode === "dub" && isWsDub(dubModel)) {
    // VX3: WaveSpeed's translator on the app's key: $0.25 a started minute of each reel
    const ws = known ? seconds.reduce<number>((t, x) => t + (wsDubUsdOf(x) ?? 0), 0) : null;
    const mins = ws !== null ? Math.round(ws / WS_DUB_USD_PER_MIN) : null;
    lines.push({ name: "Dub", ...(n > 1 ? { times: n } : {}), model: `WaveSpeed Video Translator${mins !== null ? ` · ${mins} min` : ""}`, usd: ws, payer: "app" });
  } else if (mode === "dub") {
    const dub = known ? seconds.reduce<{ credits: number; usd: number }>((t, x) => { const d = dubPriceOf(x!); return { credits: t.credits + d.credits, usd: t.usd + d.usd }; }, { credits: 0, usd: 0 }) : null;
    lines.push({ name: "Dub", ...(n > 1 ? { times: n } : {}), model: `ElevenLabs Dubbing${dub ? ` · ${dubCreditsText(dub.credits)} credits` : ""}`, usd: dub ? Math.round(dub.usd * 10000) / 10000 : null, approx: true, payer: "agency" });
  }
  lines.push({ name: "Lip-sync", ...(n > 1 ? { times: n } : {}), model: `${info.name}${say || known ? ` · ${secs(lipSecs)}` : ""}${lipCredits !== null ? ` · ${dubCreditsText(lipCredits)} credits` : ""}`, usd: lipUsd, ...(say || info.creditsPerSecond !== null ? { approx: true } : {}), payer: info.via === "ElevenLabs" ? "agency" : info.atlas ? "atlas" : "app" });
  return lines;
}

/** one press's runs: one per reel, each with its own id and a stamp that holds its own reel alone (a try reopened shows
 *  that reel), everything else the same. Pure. */
export type VoiceRunBody = { id: string; inputs: Record<string, unknown>; characterId?: string; note: string; studio: Record<string, unknown> };
export function voicePressBodies(o: { draft: StudioDraft; reels: readonly StudioPic[]; s: VoiceSettings; herVoiceId: string | null }, newId: () => string): VoiceRunBody[] {
  const { draft, s, herVoiceId } = o;
  return o.reels.map((reel) => ({
    id: newId(),
    inputs: voiceRunInputs({ video: reel.url, characterId: draft.characterId, s, herVoiceId }),
    ...(draft.characterId ? { characterId: draft.characterId } : {}),
    note: `Studio · ${VOICE_NAME}`,
    studio: { ...stampOf({ ...draft, pictures: [picUsed(reel, true)] }), prompt: s.text.trim() } as unknown as Record<string, unknown>,
  }));
}

/** requests on their way at once while a press sends its runs */
export const VOICE_SEND_AT_ONCE = 4;
/** every item sent, at most `limit` on their way; one refused or thrown never stops the others. Answers in the items'
 *  order. Pure (the sending is the caller's). */
export async function sendEach<T, R>(items: readonly T[], send: (item: T) => Promise<R>, thrown: (e: unknown) => R, limit = VOICE_SEND_AT_ONCE): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const lane = async () => {
    for (let i = next++; i < items.length; i = next++) {
      try {
        out[i] = await send(items[i]);
      } catch (e) {
        out[i] = thrown(e);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return out;
}
/** a press's lock: while one launch is on its way another press does nothing (a double click or ⌘↵ never pays twice).
 *  Taken in the same tick as the press, so two presses before a render can't both pass. */
export function launchLock(): (launch: () => Promise<void>) => Promise<boolean> {
  let on = false;
  return async (launch) => {
    if (on) return false;
    on = true;
    try {
      await launch();
    } finally {
      on = false;
    }
    return true;
  };
}
/** the one toast of a press some runs of which were refused: "3 of 8 not sent" and why (each reason once). Null = all went. Pure. */
export function notSentWords(of: number, whys: readonly string[]): { title: string; detail: string } | null {
  if (!whys.length) return null;
  const reasons = [...new Set(whys)];
  const said = reasons.slice(0, 3).join(" · ");
  return { title: of > 1 ? `${whys.length} of ${of} not sent` : "Not sent", detail: reasons.length > 3 ? `${said} · and ${reasons.length - 3} more` : said };
}
