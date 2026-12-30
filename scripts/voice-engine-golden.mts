// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's rules — the mode from what goes in,
// the bar's settings and the run's inputs, the system workflow "Voice" valid against the real node registry (and its
// recipe found for a new run), the worker's step ask read (and refused before anything is paid), the signed step call,
// WaveSpeed's answer read, the dub as ElevenLabs Dubbing v2 (VE2: the project + its language at the Speaker similarity).
// `npm run voice-engine:golden`.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { DEFAULT_DUB, DUB_MODELS, WS_DUB_JOB, dubInfo, dubModelOf, isDubModel, isWsDub, wsDubUsdOf, wsTargetOf } from "@/lib/voiceEngine/model";
import { DEFAULT_LIP, DUB_V2_MODEL, LIP_MODELS, SIMILARITY_DEFAULT, VOICE_SLUG, isLipModel, lipUsdOf, modeOf, readVoiceAsk, similarityOf, voiceDefinition } from "@/lib/voiceEngine/model";
import { PROJECT_FAILED, dubErrorOf, languageBodyOf, languageLookOf, projectFailureOf, projectFormOf } from "@/lib/voiceEngine/dubV2";
import { jobOf } from "@/lib/voiceEngine/wavespeed";
import { signStep, verifyStep } from "@/lib/voiceEngine/stepCall";
import { VOICE_BULK_MAX, VOICE_ENGINE, isVoiceEngine, launchLock, notSentWords, readVoiceSettings, sendEach, voiceBlocked, voiceBulkPrice, voiceMenuPrice, voiceModeOf, voicePressBodies, voicePriceOf, voiceReels, voiceRunInputs, voiceTryRows, voicePriceLines, withReel, withoutReel } from "@/lib/studio/voiceEngine";
import { studioKindOf, type StudioDraft, type StudioPic } from "@/lib/studio/play";
import { TURN_MAX_MS, isBusyRefusal, turnDelayMs } from "@/lib/voiceEngine/turn";
import { lipsyncNode, voiceNode } from "@/lib/workflows/nodes/voice";
import { POST as voiceStepRoute } from "@/app/api/webhooks/voice-step/route";
import type { NodeCtx } from "@/lib/workflows/types";
import { NextRequest } from "next/server";
import { systemWorkflow } from "@/lib/workflows/system";
import { recipeForNewRun } from "@/lib/recipes";
import { providersOfRun } from "@/lib/providers";
import { DUB_V2_CREDITS_PER_SEC, dubPriceOf } from "@/lib/dubbing/price";
import { elCreditsLeft, elCreditsLine, elCreditsOf, elCreditsOfRoute, elCreditsTip, elShortfallOf, elShortfallText } from "@/lib/dubbing/credits";
import { forgetElCredits, readElCredits } from "@/lib/dubbing/subscription";
import { DUB_LANGUAGES, DUB_TARGET_LANGUAGES } from "@/lib/dubbing/languages";
import { storageBase } from "@/lib/brand";
import { VOICE_STEP, lipCreditsOf, lipNameOf, voiceDefinitionOf, voiceElevenDefinition, voiceElevenResumeDefinition, voiceResumeDefinition } from "@/lib/voiceEngine/model";
import { lipFailureOf, lipFormOf, lipLookOf } from "@/lib/voiceEngine/elevenLipsync";
import { RESUME_WORDS, clashOf, isRefusal, keptAudioOf, resumeBodyOf, resumeOfPress, type ResumeReads, type ResumeRunOf } from "@/lib/voiceEngine/resume";
import { isSpent, lipWhy, relipOf, resumableOf, resumeLipOf, resumeCredits, resumeCreditsWords, resumePriceText, resumeUsd, resumedBy, spentHint, voiceResumeBodies, type ResumeRow } from "@/lib/studio/voiceResume";
import { tryOfRun } from "@/lib/studio/stripRead";
import { voicePress } from "@/app/api/studio/voice/_press";
import type { WorkflowRunRow, WorkflowStepRow } from "@/lib/workflows/types";
import { READ_AGAIN_MS, READ_WAIT_MS, keptReads, readPatiently, slots, type OpenFile, type ReadEnv } from "@/lib/studio/mediaRead";

let n = 0;
const ok = (name: string, f: () => void) => {
  f();
  n++;
  console.log(`  ✓ ${name}`);
};
const HER = "11111111-2222-3333-4444-555555555555";
const own = (u: unknown) => typeof u === "string" && u.startsWith("https://storage.ascensuslab.com/");
const VID = "https://storage.ascensuslab.com/uploads/a.mp4";

ok("the engine is a Video Studio engine", () => {
  assert.equal(studioKindOf(VOICE_ENGINE), "video");
  assert.ok(isVoiceEngine(VOICE_ENGINE) && !isVoiceEngine("custom:character-swap-video"));
});
ok("the mode follows what goes in (the reel is always needed)", () => {
  assert.equal(modeOf(true, false), "dub");
  assert.equal(modeOf(true, true), "sayOn");
  assert.equal(modeOf(false, true), null);
  assert.equal(modeOf(false, false), null);
});
ok("the bar: settings read back, LatentSync the default, blocked words", () => {
  const s = readVoiceSettings({ text: " hey ", lip: "nope", target: "fr" });
  assert.equal(s.lip, DEFAULT_LIP);
  assert.equal(DEFAULT_LIP, "latentsync");
  assert.equal(LIP_MODELS[0].id, "latentsync");
  assert.equal(s.target, "fr");
  assert.equal(s.spoken, true);
  assert.match(voiceBlocked({ mode: null, characterId: null, hasVoice: false }) ?? "", /reel/);
  assert.match(voiceBlocked({ mode: "sayOn", characterId: null, hasVoice: true }) ?? "", /character/);
  assert.equal(voiceBlocked({ mode: "dub", characterId: null, hasVoice: false }), null);
});
ok("the run's inputs: a dub sends the language, a line sends her voice; VX1: no lip-sync pick (LatentSync is the one)", () => {
  const dub = voiceRunInputs({ video: VID, characterId: null, s: readVoiceSettings({ target: "es" }), herVoiceId: "v1" });
  assert.deepEqual(dub, { video: VID, target: "es", similarity: 10 });
  assert.equal(voiceRunInputs({ video: VID, characterId: null, s: readVoiceSettings({ similarity: 4 }), herVoiceId: null }).similarity, 4);
  const line = voiceRunInputs({ video: VID, characterId: HER, s: readVoiceSettings({ text: " hi ", lip: "veed" }), herVoiceId: "v1" });
  assert.equal(line.text, "hi");
  assert.equal(line.voiceId, "v1");
  assert.equal(line.preset, "video");
  assert.ok(!("veed" in line), "VX1: no VEED pick is sent");
  assert.equal(line.similarity, undefined);
  assert.equal(readVoiceSettings({ lip: "veed" }).lip, "latentsync", "a draft saved with VEED (before VX1) reads as LatentSync");
});
ok("the system workflow is valid, its recipe runs it; VX1: LatentSync's run has LatentSync's step alone, no step asks for the Atlas key", () => {
  const wf = systemWorkflow(voiceDefinition);
  assert.equal(wf.slug, VOICE_SLUG);
  assert.equal(recipeForNewRun({ id: null, slug: wf.slug, version: wf.version, definition: wf.definition })?.slug, VOICE_SLUG);
  assert.deepEqual(providersOfRun(wf.definition.steps, { video: VID }), []);
  assert.deepEqual(wf.definition.steps.map((x) => x.key), [VOICE_STEP.voice, VOICE_STEP.latentsync]);
  assert.ok(!wf.definition.inputs.some((i) => i.key === "veed"));
  assert.deepEqual(LIP_MODELS.map((m) => m.id), ["latentsync", "eleven"], "ELS1: Eleven Lipsync, second; the default stays LatentSync");
  assert.ok(!isLipModel("veed"));
});
ok("the step ask: a foreign reel, a bad language, a line without her → refused", () => {
  assert.ok("error" in readVoiceAsk({ video: "https://evil.example/a.mp4" }, own));
  assert.ok("error" in readVoiceAsk({ video: VID, target: "xx" }, own));
  assert.ok("error" in readVoiceAsk({ video: VID, text: "hi" }, own));
  const d = readVoiceAsk({ video: VID, target: "es" }, own);
  assert.ok(!("error" in d) && d.mode === "dub" && d.target === "es" && d.text === null && d.similarity === 10);
  const d3 = readVoiceAsk({ video: VID, target: "es", similarity: 3 }, own);
  assert.ok(!("error" in d3) && d3.similarity === 3);
  const s = readVoiceAsk({ video: VID, text: "hi", characterId: HER, preset: "dry" }, own);
  assert.ok(!("error" in s) && s.mode === "sayOn" && s.preset === "video");
});
ok("the price: the lip-sync per second", () => {
  assert.equal(lipUsdOf("latentsync", 10), 0.1);
  assert.equal(lipUsdOf("latentsync", null), null);
  // VE4 repin: dub mode's price is the TOTAL now (the dub's credits + the lip-sync), no longer the lip-sync alone
  assert.equal(voicePriceOf("dub", "latentsync", 37).usd, Math.round((dubPriceOf(37).usd + 0.37) * 10000) / 10000);
  assert.equal(voicePriceOf(null, "latentsync", 10).usd, null);
  assert.ok(LIP_MODELS.find((m) => m.id === "latentsync")?.temporary);
  // VE6: the Engine menu chip = dub + the cheapest lip-sync per second, from the constants (225 × $22/121,000 + $0.01)
  const m = voiceMenuPrice();
  assert.equal(m.chip, "≈ $0.051/s · dub + lip-sync");
  assert.ok(m.tip.includes("225 ElevenLabs credits a second") && m.tip.includes("lip-sync alone"));
});
ok("the step call: signed, checked, refused when changed, old or unsigned", () => {
  const env = { ATLAS_KEY_SECRET: "x".repeat(32) };
  const body = JSON.stringify({ op: "lipStatus", userId: HER, job: "j1", runId: "r1" });
  const ts = String(Date.now());
  const sig = signStep(ts, body, env);
  assert.ok(verifyStep(ts, sig, body, Date.now(), env));
  assert.ok(!verifyStep(ts, sig, body + " ", Date.now(), env));
  assert.ok(!verifyStep(ts, sig, body, Date.now() + 10 * 60_000, env));
  assert.ok(!verifyStep(null, sig, body, Date.now(), env));
  assert.ok(!verifyStep(ts, sig, body, Date.now(), { ATLAS_KEY_SECRET: "y".repeat(32) }));
});
ok("WaveSpeed's answer read", () => {
  assert.equal(jobOf({ status: "processing" }).state, "working");
  assert.deepEqual(jobOf({ status: "completed", outputs: ["https://x/y.mp4"] }), { state: "done", url: "https://x/y.mp4", error: null });
  assert.equal(jobOf({ status: "completed", outputs: [] }).state, "failed");
  assert.equal(jobOf({ status: "failed", error: "bad audio" }).error, "bad audio");
});
ok("the dub: ElevenLabs Dubbing v2, Speaker similarity 10 by default, clamped 0–10", () => {
  assert.equal(SIMILARITY_DEFAULT, 10);
  assert.equal(readVoiceSettings({}).similarity, 10);
  assert.equal(similarityOf(14), 10);
  assert.equal(similarityOf(-2), 0);
  assert.equal(similarityOf("6.4"), 6);
  assert.equal(similarityOf("nope"), 10);
  assert.deepEqual(projectFormOf({ sourceUrl: VID, reference: "Voice · English" }), [["source_url", VID], ["model_id", DUB_V2_MODEL], ["reference", "Voice · English"]]);
  assert.equal(DUB_V2_MODEL, "dubbing_v2");
  assert.deepEqual(languageBodyOf("en", 10), { target_language: "en", voice_settings: { cloning_strength: 10 } });
  assert.deepEqual(languageBodyOf("fr", 99).voice_settings, { cloning_strength: 10 });
});
// VX2 (2026-12-17, Bartolic: "I want v2.5 added as an option"): Dubbing v2.5 beside v2, v2 the default
ok("VX2 · Dub model: v2 (default) or v2.5 → its model_id; anything else = v2; sent only when v2.5", () => {
  // VX3 (repinned — was v2 + v2.5): + WaveSpeed's Video Translator
  assert.deepEqual(DUB_MODELS.map((m) => [m.id, m.model, m.short, m.tag ?? null, m.via]), [["v2", "dubbing_v2", "Dubbing v2", null, "elevenlabs"], ["v2.5", "dubbing_v2.5", "Dubbing v2.5", "New", "elevenlabs"], ["wavespeed", "wavespeed-ai/ai-video-editor/video-translator", "WaveSpeed Translator", null, "wavespeed"]]);
  assert.equal(DEFAULT_DUB, "v2");
  assert.deepEqual([isDubModel("v2.5"), isDubModel("v2"), isDubModel("v3"), isDubModel(2.5)], [true, true, false, false]);
  assert.deepEqual([dubModelOf(undefined), dubModelOf("v2.5"), dubModelOf("dubbing_v2.5")], ["v2", "v2.5", "v2"]);
  assert.equal(dubInfo(null).name, "ElevenLabs Dubbing v2");
  assert.equal(dubInfo("v2.5").name, "ElevenLabs Dubbing v2.5");
  assert.deepEqual(projectFormOf({ sourceUrl: VID, reference: "r", model: "v2.5" }), [["source_url", VID], ["model_id", "dubbing_v2.5"], ["reference", "r"]]);
  assert.deepEqual(projectFormOf({ sourceUrl: VID, reference: "r", model: null })[1], ["model_id", "dubbing_v2"]);
  assert.equal(readVoiceSettings({}).dubModel, "v2");
  assert.equal(readVoiceSettings({ dubModel: "v2.5" }).dubModel, "v2.5");
  assert.equal(readVoiceSettings({ dubModel: "v9" }).dubModel, "v2");
  const v25 = voiceRunInputs({ video: VID, characterId: null, s: readVoiceSettings({ dubModel: "v2.5" }), herVoiceId: null });
  assert.equal(v25.dubModel, "v2.5");
  assert.equal("dubModel" in voiceRunInputs({ video: VID, characterId: null, s: readVoiceSettings({}), herVoiceId: null }), false, "v2 sends what it always sent");
  assert.equal("dubModel" in voiceRunInputs({ video: VID, characterId: HER, s: readVoiceSettings({ text: "hi", dubModel: "v2.5" }), herVoiceId: "v1" }), false, "a line has no dub");
  assert.ok(voiceDefinition.inputs.some((i) => i.key === "dubModel"), "the press may send it (runSystemRoute refuses an undeclared key)");
  const own = (u: unknown) => u === VID;
  const ask = readVoiceAsk({ video: VID, target: "en", dubModel: "v2.5" }, own);
  assert.equal("error" in ask ? null : ask.dubModel, "v2.5");
  const old = readVoiceAsk({ video: VID, target: "en" }, own);
  assert.equal("error" in old ? null : old.dubModel, "v2", "a run made before VX2 dubs on v2");
  assert.ok(voiceNode.inputs.some((f) => f.name === "dubModel"));
});
// VX3 (2026-12-17, Bartolic: "can we add the wavespeed dubber on the website too"): WaveSpeed's AI Video Translator
ok("VX3 · WaveSpeed Translator: its languages, its price a started minute, never ElevenLabs' project form", () => {
  assert.deepEqual([wsTargetOf("en-US"), wsTargetOf("en"), wsTargetOf("pt-BR"), wsTargetOf("zh"), wsTargetOf("cmn"), wsTargetOf("zh-TW"), wsTargetOf("fil"), wsTargetOf("es-MX"), wsTargetOf("hu"), wsTargetOf("yue"), wsTargetOf(null)], ["en", "en", "pt", "zh-CN", "zh-CN", "zh-TW", "tl", "es", null, null, null]);
  assert.deepEqual([wsDubUsdOf(17), wsDubUsdOf(60), wsDubUsdOf(61), wsDubUsdOf(125), wsDubUsdOf(null), wsDubUsdOf(0)], [0.25, 0.25, 0.5, 0.75, null, null], "its page: a started minute, $0.25 at least (12-17 test: $0.25 for 17 s)");
  assert.deepEqual([isWsDub("wavespeed"), isWsDub("v2.5"), isWsDub(undefined)], [true, false, false]);
  assert.deepEqual(projectFormOf({ sourceUrl: VID, reference: "r", model: "wavespeed" })[1], ["model_id", "dubbing_v2"], "WaveSpeed never reaches ElevenLabs' form");
  const own = (u: unknown) => u === VID;
  const ask = readVoiceAsk({ video: VID, target: "en-US", dubModel: "wavespeed" }, own);
  assert.equal("error" in ask ? ask.error : ask.dubModel, "wavespeed");
  const hu = readVoiceAsk({ video: VID, target: "hu", dubModel: "wavespeed" }, own);
  assert.ok("error" in hu && /can't dub into/.test(hu.error), "a language it lacks is refused before anything is paid");
  assert.ok(!("error" in readVoiceAsk({ video: VID, target: "hu" }, own)), "ElevenLabs keeps every language");
  const s = readVoiceSettings({ dubModel: "wavespeed", target: "hu" });
  assert.match(voiceBlocked({ mode: "dub", characterId: null, hasVoice: false, s }) ?? "", /WaveSpeed's dubber can't dub into Hungarian/);
  assert.equal(voiceBlocked({ mode: "dub", characterId: null, hasVoice: false, s: readVoiceSettings({ dubModel: "wavespeed", target: "es" }) }), null);
  assert.equal(voiceRunInputs({ video: VID, characterId: null, s: readVoiceSettings({ dubModel: "wavespeed" }), herVoiceId: null }).dubModel, "wavespeed");
  assert.equal(WS_DUB_JOB, "wavespeed");
});
ok("VX3 · Generate's price with WaveSpeed: the dub in dollars a started minute (no ElevenLabs credits) + LatentSync", () => {
  const usd$ = (usd: number) => `$${usd.toFixed(2)}`;
  const p = voicePriceOf("dub", "latentsync", 17, usd$, null, "wavespeed");
  assert.deepEqual([p.usd, p.credits], [0.42, null], "$0.25 + 17 s × $0.01");
  assert.match(p.tip, /WaveSpeed Video Translator, 1 started minute/);
  assert.equal(voicePriceOf("dub", "latentsync", null, usd$, null, "wavespeed").usd, null);
  const b = voiceBulkPrice("dub", "latentsync", [17, 70], usd$, null, "wavespeed");
  assert.deepEqual([b.usd, b.credits], [1.62, null], "0.25 + 0.5 + (17 + 70) × 0.01");
  const lines = voicePriceLines("dub", "latentsync", [17, 70], null, "wavespeed");
  assert.deepEqual(lines.map((l) => [l.name, l.model, l.usd, l.payer]), [["Dub", "WaveSpeed Video Translator · 3 min", 0.75, "app"], ["Lip-sync", "LatentSync · 87 s", 0.87, "app"]]);
  assert.equal(voicePriceLines("dub", "latentsync", [17], null)[0].payer, "agency", "ElevenLabs stays on the agency's plan");
  assert.equal(voicePriceOf("dub", "latentsync", 17, usd$).credits !== null, true, "v2 still counts ElevenLabs credits");
});
ok("VX3 · WaveSpeed's answer: the video is the output, the subtitles are not (either order)", () => {
  const v = "https://d2h7xmz5gqybh9.cloudfront.net/output/a.mp4";
  const t = "https://d2h7xmz5gqybh9.cloudfront.net/output/a.srt";
  assert.equal(jobOf({ status: "completed", outputs: [v, t] }).url, v);
  assert.equal(jobOf({ status: "completed", outputs: [t, v] }).url, v);
  assert.equal(jobOf({ status: "completed", outputs: [t] }).state, "failed", "subtitles alone are no video");
});
ok("VX2 · a try's Lightbox rows: never \"Veed\"; the dub model, the language, the similarity, LatentSync", () => {
  assert.deepEqual(voiceTryRows({ veed: false, target: "en-US", similarity: 10, characterId: HER }), [
    { label: "Dub model", value: "Dubbing v2" }, { label: "Dub into", value: "American English" }, { label: "Speaker similarity", value: "10" }, { label: "Lip-sync", value: "LatentSync" },
  ]);
  assert.deepEqual(voiceTryRows({ target: "es", similarity: 7, dubModel: "v2.5" }).map((r) => r.value).slice(0, 1), ["Dubbing v2.5"]);
  assert.deepEqual(voiceTryRows({ veed: false, audio: `${VID}.mp3`, characterId: HER }), [{ label: "Dub", value: "Kept from the try it resumed" }, { label: "Lip-sync", value: "LatentSync" }]);
  assert.deepEqual(voiceTryRows({ text: "hi", characterId: HER }), [{ label: "Lip-sync", value: "LatentSync" }], "her line is the Prompt row");
  assert.deepEqual(voiceTryRows({ veed: true, audio: `${VID}.mp3` }).at(-1), { label: "Lip-sync", value: "VEED" }, "an old try VEED really made says so");
  assert.ok(voiceTryRows(null).every((r) => !/veed/i.test(r.label)));
  assert.deepEqual(voiceTryRows({ target: "es", similarity: 10, dubModel: "wavespeed" }).map((r) => r.label + ": " + r.value), ["Dub model: WaveSpeed Translator", "Dub into: Spanish", "Lip-sync: LatentSync"], "VX3: no similarity for WaveSpeed");
});
ok("Dubbing v2's language answer read (FLAC once completed, stale keeps its output)", () => {
  assert.equal(languageLookOf({ status: "queued" }).state, "working");
  assert.equal(languageLookOf({ status: "processing", outputs: null }).state, "working");
  assert.deepEqual(languageLookOf({ status: "completed", outputs: { lossless_audio: "https://el/a.flac" } }), { state: "done", audioUrl: "https://el/a.flac", error: null });
  assert.equal(languageLookOf({ status: "stale", outputs: { lossless_audio: "https://el/a.flac" } }).state, "done");
  assert.equal(languageLookOf({ status: "completed", outputs: {} }).state, "working");
  // repinned wave 4 A5 (12-12): ElevenLabs answers a failed target's error as DubbingError { code, message, retryable }
  // (OpenAPI DubbingLanguageResponse.error) — the old pin's { error } shape was never sent, so the real reason was lost
  // repinned DF1 (12-17): the failed look also carries the error's code and retryable (the project read, the one retry)
  assert.deepEqual(languageLookOf({ status: "failed", error: { code: "dubbing_failed", message: "no speech", retryable: false } }), { state: "failed", audioUrl: null, error: "no speech", code: "dubbing_failed", retryable: false });
  assert.equal(languageLookOf({ status: "failed", error: { code: "x", message: "  ", retryable: false } }).error, "ElevenLabs couldn't dub it.");
  assert.deepEqual(languageLookOf({ status: "failed", error: null }), { state: "failed", audioUrl: null, error: "ElevenLabs couldn't dub it.", code: null, retryable: false });
});
ok("DF1 · a language whose PROJECT failed: the project's own reason and its retryable; the language's words when it gives none", () => {
  const PARENT = "The parent project failed, so this language could not be dubbed. See the project for the underlying cause.";
  const lang = languageLookOf({ status: "failed", error: { code: PROJECT_FAILED, message: PARENT, retryable: false } });
  assert.deepEqual([lang.code, lang.error], [PROJECT_FAILED, PARENT]);
  assert.deepEqual(projectFailureOf(lang, { status: "failed", error: { code: "no_speech_detected", message: "No speech was found in the source.", retryable: false } }), { ...lang, error: "ElevenLabs couldn't prepare the reel: No speech was found in the source.", code: "no_speech_detected", retryable: false });
  assert.equal(projectFailureOf(lang, { status: "failed", error: { code: "internal_error", message: "Something went wrong.", retryable: true } }).retryable, true);
  for (const p of [null, {}, { status: "failed", error: null }, { status: "failed", error: { code: "x", message: " " } }, { status: "ready", error: { code: "x", message: "y", retryable: true } }]) assert.deepEqual(projectFailureOf(lang, p), lang, JSON.stringify(p));
  assert.deepEqual(dubErrorOf({ code: " c ", message: "a\n b", retryable: "yes" }), { code: "c", message: "a b", retryable: false }, "only a real true is retryable");
  assert.equal(dubErrorOf("nope"), null);
});

// ── VE4 · the true cost (Adam 12-12): the dub's credits + the lip-sync on Generate, the agency's credits counter ──
/** the Studio's money formatter (components/studio/play/shared.tsx money), as the bar passes it */
const money = (usd: number) => `$${usd < 1 ? usd.toFixed(3).replace(/0$/, "") : usd.toFixed(2)}`;
ok("VE4 · Generate's total: dub credits at the plan's value + the lip-sync (17.5 s)", () => {
  const lat = voicePriceOf("dub", "latentsync", 17.5, money);
  console.log("    latentsync:", JSON.stringify(lat), "button ≈", lat.usd === null ? "" : money(lat.usd));
  assert.equal(lat.credits, 3938);
  assert.equal(lat.credits, Math.round(17.5 * DUB_V2_CREDITS_PER_SEC));
  assert.equal(lat.usd, Math.round((dubPriceOf(17.5).usd + 0.175) * 10000) / 10000);
  assert.equal(money(lat.usd!), "$0.891");
  assert.equal(lat.tip, "Dub ≈ 3,938 credits ($0.716) + lip-sync $0.175 (LatentSync) = ≈ $0.891.");
});
ok("VE4 · unknown length: no number, the per-second rates in the tip", () => {
  const p = voicePriceOf("dub", "latentsync", null, money);
  assert.equal(p.usd, null);
  assert.equal(p.credits, null);
  assert.equal(p.tip, "The dub uses 225 ElevenLabs credits ($0.041) a second; the lip-sync (LatentSync) $0.01 a second of video.");
});
ok("VE4 · sayOn keeps the lip-sync price alone (RealVoice has no per-line credits rate)", () => {
  const p = voicePriceOf("sayOn", "latentsync", 17.5, money);
  assert.equal(p.usd, 0.175);
  assert.equal(p.credits, null);
  assert.equal(p.tip, `≈ $${(0.175).toFixed(2)} for the lip-sync. Her line is on the agency's ElevenLabs plan.`, "sayOn's tip unchanged from VE1");
});
ok("VE4 · the counter reads ElevenLabs' subscription answer (and refuses what it can't read)", () => {
  const c = elCreditsOf({ tier: "creator", character_count: 130423, character_limit: 307080, next_character_count_reset_unix: 1798009700 });
  assert.deepEqual(c, { used: 130423, limit: 307080, resetUnix: 1798009700 });
  assert.equal(elCreditsLine(c!), "ElevenLabs credits · 130,423 / 307,080 used");
  assert.equal(elCreditsLeft(c!), 176657);
  assert.equal(elCreditsTip(c!), "176,657 left · resets Dec 23, 2026 (ElevenLabs › Subscription).");
  assert.equal(elCreditsTip({ used: 1, limit: 10, resetUnix: null }), "9 left this period (ElevenLabs › Subscription).");
  assert.equal(elCreditsOf({ detail: { status: "invalid_api_key", message: "Invalid API key" } }), null);
  assert.equal(elCreditsOf({ character_count: 5 }), null);
  assert.equal(elCreditsOf({ character_count: "5", character_limit: 10 }), null);
  assert.equal(elCreditsOf(null), null);
  assert.equal(elCreditsLeft({ used: 400, limit: 300, resetUnix: null }), 0);
  assert.deepEqual(elCreditsOfRoute({ credits: { used: 130423, limit: 307080, resetUnix: null } }), { used: 130423, limit: 307080, resetUnix: null });
  assert.equal(elCreditsOfRoute({ credits: null }), null);
  assert.equal(elCreditsOfRoute("nope"), null);
});
ok("VE4 · not enough credits: a warning with what is needed and left", () => {
  const c = { used: 305000, limit: 307080, resetUnix: null };
  const s = elShortfallOf(3938, c);
  assert.deepEqual(s, { needs: 3938, left: 2080 });
  assert.equal(elShortfallText(s!), "needs ≈ 3,938, 2,080 left");
  assert.equal(elShortfallOf(2080, c), null);
  assert.equal(elShortfallOf(null, c), null);
  assert.equal(elShortfallOf(3938, null), null);
});
{
  const env = { ELEVENLABS_API_KEY: "k", ELEVENLABS_BASE_URL: "https://el.test" };
  let calls = 0;
  let seen = "";
  const answer = (status: number, body: unknown) =>
    (async (url: string | URL | Request, init?: RequestInit) => {
      calls++;
      seen = `${String(url)} ${new Headers(init?.headers).get("xi-api-key")}`;
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
  forgetElCredits();
  let t = 1_000_000;
  const now = () => t;
  const good = answer(200, { character_count: 130423, character_limit: 307080, next_character_count_reset_unix: 1798009700 });
  assert.deepEqual(await readElCredits({ env, fetch: good, now }), { used: 130423, limit: 307080, resetUnix: 1798009700 });
  assert.equal(seen, "https://el.test/v1/user/subscription k");
  await readElCredits({ env, fetch: good, now });
  assert.equal(calls, 1, "kept 60 s");
  await readElCredits({ env, fetch: good, now, fresh: true });
  assert.equal(calls, 2, "fresh re-reads");
  t += 61_000;
  await readElCredits({ env, fetch: good, now });
  assert.equal(calls, 3, "read again after 60 s");
  forgetElCredits();
  assert.equal(await readElCredits({ env, fetch: answer(401, { detail: { status: "missing_permissions", message: "no user_read" } }), now }), null);
  assert.equal(await readElCredits({ env, fetch: answer(200, { detail: "nope" }), now }), null);
  assert.equal(await readElCredits({ env: {}, fetch: good, now }), null);
  const boom = (async () => {
    throw new Error("network");
  }) as typeof fetch;
  assert.equal(await readElCredits({ env, fetch: boom, now }), null);
  forgetElCredits();
  n++;
  console.log("  ✓ VE4 · the server read: the key's header, kept 60 s, fresh on demand; a refusal, no key or a network error = null");
}
ok("VE4 · the dub languages (BCP-47 tags) fit the bar, the run's inputs and the node's 12-char target; an old 'en' still reads", () => {
  for (const l of DUB_LANGUAGES) {
    assert.ok(l.code.length <= 12, l.code);
    assert.equal(readVoiceSettings({ target: l.code }).target, l.code);
    const d = readVoiceAsk({ video: VID, target: l.code }, own);
    assert.ok(!("error" in d) && d.target === l.code, l.code);
  }
  assert.equal(DUB_TARGET_LANGUAGES.length, DUB_LANGUAGES.length);
  assert.equal(readVoiceSettings({ target: "en" }).target, "en");
  assert.equal(readVoiceSettings({ target: "xx-YY" }).target, readVoiceSettings({}).target);
  const inp = voiceRunInputs({ video: VID, characterId: null, s: readVoiceSettings({ target: "es-MX" }), herVoiceId: null });
  assert.equal(inp.target, "es-MX");
  assert.deepEqual(languageBodyOf("pt-BR", 10), { target_language: "pt-BR", voice_settings: { cloning_strength: 10 } });
});
// ── wave 4 A10 (12-12): her line's voice cap is the PERSON's (the worker names the run's started_by — workflows-worker VW (j))
ok("wave 4 A10 · the app's say step counts the cap for the person the worker names (a uuid), else the account", () => {
  const server = readFileSync("src/lib/voiceEngine/server.ts", "utf8");
  const route = readFileSync("src/app/api/webhooks/voice-step/route.ts", "utf8");
  const sayFn = server.slice(server.indexOf("export async function sayStep"), server.indexOf("export async function dubStartStep"));
  assert.match(sayFn, /actorId: o\.actorId \?\? o\.userId,/);
  assert.match(route, /case "say":\s*(?:\/\/[^\n]*\n\s*)?return \(o\.actorId === undefined \|\| \(isStr\(o\.actorId\) && UUID_RE\.test\(o\.actorId\)\)\) &&/);
});
// ── VE7 (2026-12-14): several reels, one Generate ──
const okA = async (name: string, f: () => Promise<void>) => {
  await f();
  n++;
  console.log(`  ✓ ${name}`);
};
const pic = (i: number, kind: "video" | "image" = "video", off = false): StudioPic => ({ url: `https://storage.ascensuslab.com/uploads/r${i}.${kind === "video" ? "mp4" : "jpg"}`, kind, label: "", from: "Upload", ...(off ? { off: true } : {}) }) as StudioPic;
const draftOf = (pictures: StudioPic[], settings: Record<string, string | number | boolean> = {}): StudioDraft => ({ model: VOICE_ENGINE, prompt: "", pictures, settings: { [VOICE_ENGINE]: settings }, characterId: null, template: null, tries: 1 }) as unknown as StudioDraft;

ok("VE7 · the bar's reels: a reel adds after the others, once; × takes out its own; one reel reads as before", () => {
  assert.equal(VOICE_BULK_MAX, 20);
  let pics: StudioPic[] = [];
  for (const i of [1, 2, 1, 3]) pics = withReel(pics, pic(i));
  assert.deepEqual(pics.map((p) => p.url), [pic(1).url, pic(2).url, pic(3).url]);
  assert.deepEqual(withoutReel(pics, pic(2).url).map((p) => p.url), [pic(1).url, pic(3).url]);
  assert.deepEqual(voiceReels([pic(9, "image"), pic(1), pic(2, "video", true)]).map((p) => p.url), [pic(1).url], "a left-out video and a picture are not reels of the press");
  assert.deepEqual(voiceReels([pic(9, "image"), pic(2, "video", true)]), [pic(2)], "none in use: the first video, as before");
  assert.deepEqual(voiceReels([pic(9, "image")]), []);
  assert.match(voiceBlocked({ mode: "dub", characterId: null, hasVoice: false, reels: 23 }) ?? "", /At most 20 reels at once\. Remove 3\./);
  assert.equal(voiceBlocked({ mode: "dub", characterId: null, hasVoice: false, reels: 20 }), null);
});
ok("VE7 · n reels → n runs: their own ids, each stamp holds its own reel alone; the settings and the line are every one's", () => {
  const reels = [pic(1), pic(2), pic(3)];
  let id = 0;
  const bodies = voicePressBodies({ draft: draftOf([...reels, pic(9, "image")], { target: "es-MX" }), reels, s: readVoiceSettings({ target: "es-MX", similarity: 8 }), herVoiceId: null }, () => `run-${++id}`);
  assert.deepEqual(bodies.map((b) => b.id), ["run-1", "run-2", "run-3"]);
  bodies.forEach((b, i) => {
    assert.deepEqual(b.inputs, { video: reels[i].url, target: "es-MX", similarity: 8 });
    assert.deepEqual((b.studio.pictures as StudioPic[]).map((p) => p.url), [reels[i].url]);
    assert.equal(b.studio.model, VOICE_ENGINE);
    assert.ok(!("characterId" in b));
  });
  const said = voicePressBodies({ draft: { ...draftOf(reels), characterId: HER }, reels, s: readVoiceSettings({ text: " hola " }), herVoiceId: "v1" }, () => "x");
  assert.ok(said.every((b) => b.inputs.text === "hola" && b.inputs.voiceId === "v1" && b.characterId === HER && b.studio.prompt === "hola"));
});
await okA("VE7 · every run is sent, 4 at most on their way; one refused or thrown stops nobody; one toast for all", async () => {
  let on = 0;
  let most = 0;
  const sent: number[] = [];
  const got = await sendEach([1, 2, 3, 4, 5, 6, 7, 8], async (i) => {
    most = Math.max(most, ++on);
    await new Promise((r) => setTimeout(r, 2));
    on--;
    sent.push(i);
    if (i === 2) throw new Error("network");
    return i === 5 || i === 6 ? "No key" : null;
  }, (e) => (e as Error).message);
  assert.equal(sent.length, 8);
  assert.equal(most, 4);
  assert.deepEqual(got, [null, "network", null, null, "No key", "No key", null, null]);
  assert.deepEqual(notSentWords(8, got.flatMap((x) => (x ? [x] : []))), { title: "3 of 8 not sent", detail: "network · No key" });
  assert.deepEqual(notSentWords(1, ["No key"]), { title: "Not sent", detail: "No key" }, "one reel: today's words");
  assert.equal(notSentWords(8, []), null);
});
await okA("VE7 · a second press while the launch is on its way sends nothing; the next one after it goes", async () => {
  const launch = launchLock();
  let runs = 0;
  let release = () => {};
  const first = launch(async () => {
    runs++;
    await new Promise<void>((r) => {
      release = r;
    });
  });
  assert.equal(await launch(async () => void runs++), false);
  release();
  assert.equal(await first, true);
  await launch(async () => {
    runs++;
    throw new Error("x");
  }).catch(() => undefined);
  assert.equal(await launch(async () => void runs++), true, "a launch that threw leaves no lock behind");
  assert.equal(runs, 3);
});
ok("VE7 · the price: one reel = its own words; several = the total, split in the hover; one unknown length = no total", () => {
  assert.deepEqual(voiceBulkPrice("dub", "latentsync", [17.5]), voicePriceOf("dub", "latentsync", 17.5));
  assert.deepEqual(voiceBulkPrice("dub", "latentsync", [null]), voicePriceOf("dub", "latentsync", null));
  assert.deepEqual(voiceBulkPrice(null, "latentsync", []), { usd: null, credits: null, tip: "" });
  const a = voicePriceOf("dub", "latentsync", 17.5);
  const b = voicePriceOf("dub", "latentsync", 30);
  const all = voiceBulkPrice("dub", "latentsync", [17.5, 30, 30]);
  assert.equal(all.credits, a.credits! + 2 * b.credits!);
  assert.ok(Math.abs(all.usd! - (a.usd! + 2 * b.usd!)) < 1e-3);
  assert.match(all.tip, /^3 reels: dubs ≈ [\d,]+ credits \(\$[\d.]+\) \+ lip-syncs \$[\d.]+ \(LatentSync\) = ≈ \$[\d.]+\.$/);
  const some = voiceBulkPrice("dub", "latentsync", [17.5, null, 30]);
  assert.equal(some.usd, null);
  assert.equal(some.credits, null);
  assert.match(some.tip, /a second.*The length of 1 of the 3 reels is not known yet, so no total\.$/);
  const line = voiceBulkPrice("sayOn", "latentsync", [10, 20]);
  assert.equal(line.credits, null);
  assert.ok(Math.abs(line.usd! - lipUsdOf("latentsync", 10)! - lipUsdOf("latentsync", 20)!) < 1e-3);
});
ok("VE7 · only a refusal that started nothing is a wait: the providers' codes first, then a bare 429; never credits, never a 5xx", () => {
  const busy = (http: number, code: string | null, text = "") => isBusyRefusal({ http, codes: [code], text });
  assert.ok(busy(429, "too_many_concurrent_requests", "Your subscription's limit reached: 3 concurrent"));
  assert.ok(busy(400, "too_many_concurrent_requests") && busy(429, "concurrent_limit_exceeded") && busy(429, "system_busy") && busy(429, "rate_limit_exceeded"));
  assert.ok(busy(429, "429", "Rate limit exceeded") && busy(429, null, "Too many concurrent requests. Your current subscription exceeds your limit"));
  assert.ok(!busy(429, "quota_exceeded") && !busy(402, "insufficient_credits") && !busy(429, "daily_generation_limit_reached") && !busy(429, "1407"));
  assert.ok(!busy(429, null, "This request exceeds your quota of 1000 credits"));
  // WaveSpeed's real answer on a lip-sync start (production, 12-14), with or without a code, and were it ever a 429
  for (const http of [400, 402, 429]) for (const code of [null, String(http), "1407"]) assert.ok(!busy(http, code, "Insufficient credits. Please top up your account to continue…"), `${http} ${code}`);
  assert.ok(!busy(500, "system_busy") && !busy(503, null) && !busy(401, "quota_exceeded") && !busy(400, null, "bad url"));
  for (let k = 0; k < 8; k++) {
    assert.ok(turnDelayMs(k, () => 0) < turnDelayMs(k, () => 1));
    assert.ok(turnDelayMs(k + 1, () => 0.5) >= turnDelayMs(k, () => 0.5));
    if (k >= 3) assert.ok(turnDelayMs(k, () => 0) > 60_000, "long waits give the task's place to another run");
  }
});

// ═══ KS1 (2026-12-27): the reel's own sound kept, only the lips moved (docs/changes/2026-12-27-keep-reel-sound-ks1.md) ═══
ok("KS1 · the reel's own sound: no dub sent or priced, a line typed wins, a bar from before still dubs", () => {
  const s = readVoiceSettings({ keepSound: true, target: "es" });
  assert.equal(voiceModeOf(VID, s), "keep");
  assert.deepEqual(voiceRunInputs({ video: VID, characterId: HER, s, herVoiceId: null }), { video: VID, keepSound: true, characterId: HER });
  const line = readVoiceSettings({ keepSound: true, text: "hi" });
  assert.equal(voiceModeOf(VID, line), "sayOn");
  assert.ok(!("keepSound" in voiceRunInputs({ video: VID, characterId: HER, s: line, herVoiceId: "v1" })));
  assert.equal(voiceModeOf(VID, readVoiceSettings({})), "dub");
  const p = voicePriceOf("keep", "latentsync", 8, money);
  assert.deepEqual([p.usd, p.credits], [0.08, null]);
  assert.equal(voicePriceOf("keep", "eleven", 8, money).credits, 2420);
  assert.equal(voiceBulkPrice("keep", "latentsync", [8, 12], money).usd, 0.2);
  assert.deepEqual(voicePriceLines("keep", "latentsync", [8]).map((x) => x.name), ["Lip-sync"]);
  assert.deepEqual(voiceTryRows({ audio: "https://s.test/generations/u/voice-engine/reel-sound/ab12.mp3" }), [{ label: "Sound", value: "The reel's own" }, { label: "Lip-sync", value: "LatentSync" }]);
});
// ═══ ELS1 (2026-12-22): Eleven Lipsync, a second lip-sync (docs/changes/2026-12-22-eleven-lipsync-els1.md) ═══
ok("ELS1 · the pick goes with the run only when it is Eleven Lipsync; the bar reads it back; the Lightbox names the one that made it", () => {
  const s = readVoiceSettings({ target: "es", lip: "eleven" });
  assert.equal(s.lip, "eleven");
  assert.deepEqual(voiceRunInputs({ video: VID, characterId: null, s, herVoiceId: null }), { video: VID, target: "es", similarity: 10, lip: "eleven" });
  assert.equal(voiceRunInputs({ video: VID, characterId: HER, s: readVoiceSettings({ text: "hi", lip: "eleven" }), herVoiceId: "v1" }).lip, "eleven", "her line too");
  assert.ok(!("lip" in voiceRunInputs({ video: VID, characterId: null, s: readVoiceSettings({ lip: "latentsync" }), herVoiceId: null })), "LatentSync sends what it always sent");
  assert.deepEqual(voiceTryRows({ target: "es", similarity: 10, lip: "eleven" }).at(-1), { label: "Lip-sync", value: "ElevenLabs Lip Sync V1" });
});
ok("ELS1 · its outline has its own step alone: a worker that does not know it can only stop, never lip-sync with LatentSync", () => {
  for (const [d, plain] of [[voiceElevenDefinition, voiceDefinition], [voiceElevenResumeDefinition, voiceResumeDefinition]] as const) {
    const wf = systemWorkflow(d);
    assert.deepEqual([wf.slug, recipeForNewRun({ id: null, slug: wf.slug, version: wf.version, definition: wf.definition })?.slug], [VOICE_SLUG, VOICE_SLUG]);
    assert.deepEqual(providersOfRun(wf.definition.steps, { video: VID, lip: "eleven" }), []);
    assert.deepEqual(d.steps.map((x) => x.key), [VOICE_STEP.voice, VOICE_STEP.eleven]);
    assert.deepEqual(d.steps[0], plain.steps[0], "the voice step is the same");
    assert.deepEqual([d.steps[1].kind, d.steps[1].with.lip], ["lipsync", "$inputs.lip"]);
    assert.deepEqual(d.outputs, [{ key: "video", from: "$steps.lipsyncEleven.outputs.video" }]);
    assert.ok(!plain.inputs.some((i) => i.key === "lip") && !plain.steps.some((x) => "lip" in x.with), "LatentSync's outline is untouched");
  }
  assert.deepEqual([voiceDefinitionOf("latentsync"), voiceDefinitionOf("latentsync", true), voiceDefinitionOf("eleven"), voiceDefinitionOf("eleven", true)], [voiceDefinition, voiceResumeDefinition, voiceElevenDefinition, voiceElevenResumeDefinition]);
});
ok("ELS1 · its price: 302.5 credits a second ($0.055) on the agency's plan, on the REEL's seconds even for a shorter line", () => {
  assert.deepEqual([lipUsdOf("eleven", 10), lipCreditsOf("eleven", 10), lipCreditsOf("latentsync", 10), lipCreditsOf("eleven", null)], [0.55, 3025, null, null]);
  const p = voicePriceOf("dub", "eleven", 17.5, money);
  assert.deepEqual([p.usd, p.credits], [Math.round((dubPriceOf(17.5).usd + 0.9625) * 10000) / 10000, 3938 + 5294]);
  assert.equal(p.tip, "Dub ≈ 3,938 credits ($0.716) + lip-sync ≈ 5,294 credits ($0.963, ElevenLabs Lip Sync V1) = ≈ $1.68.");
  assert.match(voicePriceOf("dub", "eleven", null, money).tip, /the lip-sync \(ElevenLabs Lip Sync V1\) 302\.5 ElevenLabs credits \(\$0\.055\) a second of video\.$/);
  const line = voicePriceOf("sayOn", "eleven", 15, money, 5);
  assert.deepEqual([line.usd, line.credits], [0.825, 4538], "15 s of reel, not the line's 5 s");
  const ws = voicePriceOf("dub", "eleven", 17, money, null, "wavespeed");
  assert.equal(ws.credits, 5143, "a dub in dollars, the lip-sync in credits");
  const two = voiceBulkPrice("dub", "eleven", [10, 20], money);
  assert.equal(two.credits, 2250 + 4500 + 3025 + 6050);
  assert.match(two.tip, /dubs ≈ 6,750 credits .* \+ lip-syncs ≈ 9,075 credits/);
  assert.equal(voiceBulkPrice("sayOn", "eleven", [10, 20], money, 5).credits, 9075);
  assert.equal(voiceMenuPrice().chip, "≈ $0.051/s · dub + lip-sync", "the Engine menu's chip stays the cheapest");
});
ok("ELS1 · its request and its answers: done only with a video, a failure in words", () => {
  assert.deepEqual(lipFormOf({ video: "v", audio: "a", reference: "r" }), [["video_url", "v"], ["audio_url", "a"], ["model_id", "eleven_lipsync_v1"], ["reference", "r"]]);
  for (const status of ["preparing", "processing", "something new"]) assert.deepEqual(lipLookOf({ status }), { state: "working", url: null, error: null });
  assert.deepEqual(lipLookOf({ status: "queued" }), { state: "working", url: null, error: null, queued: true });
  assert.deepEqual(lipLookOf({ status: "completed", outputs: { synced_video: "https://x.test/a.mp4" } }), { state: "done", url: "https://x.test/a.mp4", error: null });
  assert.equal(lipLookOf({ status: "completed", outputs: null }).state, "failed");
  assert.match(lipLookOf({ status: "failed", error: { code: "audio_longer_than_video", message: "x", retryable: false } }).error!, /voice is longer than the reel/);
  assert.equal(lipLookOf({ status: "failed", error: { code: "new_code", message: "Their words.", retryable: false } }).error, "Their words.");
  assert.equal(lipFailureOf(new Error("ElevenLabs 401 [missing_permissions]: The API key you used is missing the permission lipsync_write to execute this operation.")).code, "missing_permissions");
  assert.equal(lipFailureOf(new Error("ELEVENLABS_API_KEY is not configured.")).code, "not_configured");
});
// the worker's nodes, the app's signed route and the two clients are the REAL ones; only the providers are faked
{
  const env0 = { ...process.env };
  const fetch0 = globalThis.fetch;
  Object.assign(process.env, { ATLAS_WEBHOOK_BASE_URL: "https://app.golden.test", ATLAS_KEY_SECRET: "golden-voice-step-secret-0123456789", ELEVENLABS_API_KEY: "k", ELEVENLABS_BASE_URL: "https://el.golden.test", WAVESPEED_API_KEY: "k", NEXT_PUBLIC_SUPABASE_URL: "https://db.golden.test", SUPABASE_SERVICE_ROLE_KEY: "k" });
  type Ans = [status: number, body: unknown] | "cut";
  const BUSY: Ans = [429, { detail: { type: "rate_limit_error", code: "concurrent_limit_exceeded", status: "too_many_concurrent_requests", message: "Too many concurrent dubbing jobs." } }];
  const SPENT: Ans = [401, { detail: { status: "quota_exceeded", message: "This request exceeds your quota. You have 12 credits remaining." } }];
  let script: Record<string, Ans[]> = {};
  let calls: string[] = [];
  let sentForm: Record<string, string> = {};
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://app.golden.test/")) return voiceStepRoute(new NextRequest(url, { method: "POST", headers: init?.headers, body: String(init?.body) }));
    const name = /\/project$/.test(url) ? "project" : /\/language$/.test(url) ? "language" : /\/language\/[^/]+$/.test(url) ? "look" : /\/project\/[^/]+$/.test(url) ? "read" : /latentsync$/.test(url) ? "lip" : /\/result$/.test(url) ? "lipLook" : /\/v1\/lipsync$/.test(url) ? "eleven" : /\/v1\/lipsync\/[^/]+$/.test(url) ? "elevenLook" : `? ${url}`;
    if (name === "eleven") sentForm = Object.fromEntries((init?.body as FormData).entries()) as Record<string, string>;
    calls.push(name === "language" ? `language:${url.split("/").at(-2)}` : name);
    const a = script[name]?.shift() ?? [400, { detail: "unscripted" }];
    if (a === "cut") throw new TypeError("fetch failed");
    return new Response(JSON.stringify(a[1]), { status: a[0], headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const PROJECT: Ans = [200, { project_id: "proj-1" }];
  const LANG: Ans = [200, { language_id: "lang-1" }];
  const EMPTY: Ans = [200, { project_id: "proj-1", status: "ready", language_ids: [] }];
  // the dub ends "failed" at its first look: its start is what is checked here (its audio needs our storage)
  const LOOK: Ans = [200, { status: "failed", error: { message: "golden end" } }];
  const reel = `${(await import("@/lib/brand")).storageBase()}/uploads/u/reel.mp4`;
  const dubIn = { video: reel, target: "es", similarity: 10 };
  const lipIn = { video: reel, audio: reel };
  let clock = 1_000_000;
  let waits: number[] = [];
  let saved: Record<string, unknown>[] = [];
  let stopAt = Infinity;
  let saveOk = true;
  const STOP = () => Object.assign(new Error("stop"), { taskStop: true });
  const isStop = (e: unknown) => (e as { taskStop?: boolean }).taskStop === true;
  const ctxOf = () => ({
    userId: HER, runId: "run-1", stepId: "step-1", now: () => clock,
    wait: async (ms: number) => {
      waits.push(ms);
      clock += ms;
      if (waits.length >= stopAt) throw STOP();
    },
    saveJob: async (j: Record<string, unknown>) => (saveOk ? (saved.push(structuredClone(j)), true) : false),
  }) as unknown as NodeCtx;
  const given = (s: Record<string, Ans[]>, stop = Infinity) => {
    script = s;
    calls = [];
    waits = [];
    saved = [];
    stopAt = stop;
    saveOk = true;
  };
  const errOf = (r: unknown) => String((r as { error?: string }).error ?? "");
  const refused = (r: unknown) => (r as { ok: boolean }).ok === false;
  const count = (c: string) => calls.filter((x) => x === c).length;
  try {
    await okA("VE7 · 429 then a free slot: the dub waits (marked on its row) and starts once", async () => {
      given({ project: [BUSY, BUSY, PROJECT], language: [LANG], look: [LOOK] });
      assert.match(errOf(await voiceNode.start(ctxOf(), dubIn)), /golden end/);
      assert.deepEqual(calls, ["project", "project", "project", "language:proj-1", "look"]);
      assert.equal(waits.length, 3, "two turns, then the dub's own pause");
      assert.ok(waits[0] >= 18_000 && waits[0] <= 30_000 && waits[1] > waits[0], String(waits));
      assert.deepEqual(saved.map((j) => j.turn ?? "job"), ["waiting", "asking", "waiting", "asking", "job"]);
      assert.deepEqual(saved.at(-1), { projectId: "proj-1", languageId: "lang-1" });
    });
    await okA("VE7 · nothing busy: no wait, no mark (as before)", async () => {
      given({ project: [PROJECT], language: [LANG], look: [LOOK] });
      await voiceNode.start(ctxOf(), dubIn);
      assert.deepEqual(saved, [{ projectId: "proj-1", languageId: "lang-1" }]);
      assert.deepEqual(waits, [10_000]);
    });
    await okA("VE7 · 429 on the language: the SAME project is kept, only its language is asked again", async () => {
      // (the look at the kept project answers 503 twice in between: a read, so it waits and looks again)
      given({ project: [PROJECT], language: [BUSY, BUSY, LANG], read: [EMPTY, [503, {}], [503, {}], EMPTY], look: [LOOK] });
      await voiceNode.start(ctxOf(), dubIn);
      assert.equal(count("project"), 1);
      assert.equal(count("language:proj-1"), 3);
      assert.equal(saved[0].projectId, "proj-1");
      assert.deepEqual(saved.at(-1), { projectId: "proj-1", languageId: "lang-1" });
    });
    await okA("VE7 · credits used up fail at once, in words; an unclear failure (5xx, a cut line) is never asked again", async () => {
      given({ project: [SPENT, PROJECT] });
      assert.match(errOf(await voiceNode.start(ctxOf(), dubIn)), /credit|quota/i);
      assert.deepEqual([calls, waits], [["project"], []]);
      for (const bad of [[500, {}], [503, { detail: { status: "system_busy" } }], "cut"] as Ans[]) {
        given({ project: [bad, PROJECT], language: [LANG] });
        assert.ok(refused(await voiceNode.start(ctxOf(), dubIn)));
        assert.deepEqual([calls, waits], [["project"], []]);
        given({ project: [PROJECT], language: [bad, LANG] });
        assert.ok(refused(await voiceNode.start(ctxOf(), dubIn)));
        assert.deepEqual([calls, waits], [["project", "language:proj-1"], []]);
      }
    });
    await okA("VE7 · never a free slot: it gives up after the limit, in words", async () => {
      given({ project: Array.from({ length: 400 }, () => BUSY) });
      const t0 = clock;
      assert.match(errOf(await voiceNode.start(ctxOf(), dubIn)), /busy.*waited 2 hours for a free slot/i);
      assert.ok(clock - t0 >= TURN_MAX_MS && clock - t0 < TURN_MAX_MS + 200_000);
      assert.equal(count("language:proj-1"), 0);
    });
    await okA("VE7 · a run stopped while it waits stops there; the next task goes on from the mark, the project kept", async () => {
      given({ project: [PROJECT], language: [BUSY] }, 1);
      await assert.rejects(async () => voiceNode.start(ctxOf(), dubIn), isStop);
      assert.equal(count("language:proj-1"), 1);
      const mark = saved.at(-1)!;
      assert.equal(mark.turn, "waiting");
      given({ read: [EMPTY], language: [LANG], look: [LOOK], project: [PROJECT] });
      await voiceNode.resume!(ctxOf(), dubIn, mark);
      assert.deepEqual(calls, ["read", "language:proj-1", "look"]);
    });
    await okA("VE7 · a task that stopped while ASKING never pays twice: no second project; a kept project's language is looked for first", async () => {
      given({ project: [PROJECT] });
      assert.match(errOf(await voiceNode.resume!(ctxOf(), dubIn, { turn: "asking", since: clock, n: 1 })), /not started a second time/);
      assert.deepEqual(calls, []);
      given({ read: [[200, { project_id: "proj-1", status: "ready", language_ids: ["lang-9"] }]], look: [LOOK] });
      await voiceNode.resume!(ctxOf(), dubIn, { turn: "asking", since: clock, n: 1, projectId: "proj-1" });
      assert.deepEqual(calls, ["read", "look"]);
      assert.deepEqual(saved.at(-1), { projectId: "proj-1", languageId: "lang-9" });
      given({ lip: [[200, { data: { id: "lip-12345" } }]] });
      assert.match(errOf(await lipsyncNode.resume!(ctxOf(), lipIn, { turn: "asking", since: clock, n: 0 })), /not started a second time/);
      assert.deepEqual(calls, []);
    });
    await okA("VE7 · the mark can't be written: nothing is asked", async () => {
      given({ project: [BUSY, PROJECT] }, 4);
      const c = ctxOf();
      const wait0 = c.wait!;
      c.wait = (ms) => ((saveOk = false), wait0(ms));
      await assert.rejects(async () => voiceNode.start(c, dubIn), isStop);
      assert.equal(count("project"), 1);
    });
    await okA("VE7 · the lip-sync: WaveSpeed's 429 waits and starts once; its credits and 5xx fail at once", async () => {
      const LIP_BUSY: Ans = [429, { code: 429, message: "Rate limit exceeded" }];
      given({ lip: [LIP_BUSY, [200, { data: { id: "lip-12345" } }]], lipLook: [[200, { data: { status: "created" } }], [200, { data: { status: "failed", error: "golden end" } }]] });
      assert.match(errOf(await lipsyncNode.start(ctxOf(), lipIn)), /golden end/);
      assert.equal(count("lip"), 2);
      assert.deepEqual(saved.at(-1), { job: "lip-12345" });
      // a look it is too busy to answer is not a miss, however many
      given({ lip: [[200, { data: { id: "lip-12345" } }]], lipLook: [...Array.from({ length: 12 }, () => LIP_BUSY), [200, { data: { status: "failed", error: "golden end" } }]] });
      assert.match(errOf(await lipsyncNode.start(ctxOf(), lipIn)), /golden end/);
      given({ lip: [[400, { code: 400, message: "Insufficient credits. Please top up your account to continue." }], [200, { data: { id: "lip-12345" } }]] });
      assert.match(errOf(await lipsyncNode.start(ctxOf(), lipIn)), /Lip-sync.*Insufficient credits/);
      assert.deepEqual([calls, waits, saved], [["lip"], [], []], "asked once, no wait, nothing kept: nothing was started");
      for (const bad of [[400, { code: 1407, message: "Insufficient credits" }], [429, { code: 1407, message: "Insufficient credits" }], [502, {}], "cut"] as Ans[]) {
        given({ lip: [bad, [200, { data: { id: "lip-12345" } }]] });
        assert.ok(refused(await lipsyncNode.start(ctxOf(), lipIn)));
        assert.deepEqual([calls, waits], [["lip"], []]);
      }
    });
    await okA("DF1 · the project failed: its reason read and shown; retryable = ONE new project (marked first), never a third", async () => {
      const PARENT: Ans = [200, { status: "failed", error: { code: "project_failed", message: "The parent project failed, so this language could not be dubbed. See the project for the underlying cause.", retryable: false } }];
      const P_RETRY: Ans = [200, { project_id: "proj-1", status: "failed", error: { code: "internal_error", message: "Something went wrong preparing the source.", retryable: true } }];
      const P_FINAL: Ans = [200, { project_id: "proj-1", status: "failed", error: { code: "unsupported_source", message: "The source could not be decoded.", retryable: false } }];
      // not retryable: the project's words, one project
      given({ project: [PROJECT, PROJECT], language: [LANG, LANG], look: [PARENT], read: [P_FINAL] });
      const r1 = errOf(await voiceNode.start(ctxOf(), dubIn));
      assert.equal(r1, "Dub (ElevenLabs Dubbing v2): ElevenLabs couldn't prepare the reel: The source could not be decoded.");
      assert.deepEqual(calls, ["project", "language:proj-1", "look", "read"]);
      // retryable: a second project, the mark written before it is asked, the job kept as the second sending
      given({ project: [PROJECT, PROJECT, PROJECT], language: [LANG, LANG, LANG], look: [PARENT, PARENT, PARENT], read: [P_RETRY, P_RETRY, P_RETRY] });
      const r2 = errOf(await voiceNode.start(ctxOf(), dubIn));
      assert.deepEqual(calls, ["project", "language:proj-1", "look", "read", "project", "language:proj-1", "look", "read"], "two projects, never three");
      assert.deepEqual(saved.map((j) => j.turn ?? "job"), ["job", "asking", "job"]);
      assert.deepEqual([saved[1].again, saved[2]], [1, { projectId: "proj-1", languageId: "lang-1", again: 1 }]);
      assert.equal(r2, "Dub (ElevenLabs Dubbing v2): ElevenLabs couldn't prepare the reel: Something went wrong preparing the source. It was sent twice.");
      // a task that stopped while the second was asked never asks a third; one that stopped while it ran looks at it, no third
      given({ project: [PROJECT] });
      assert.match(errOf(await voiceNode.resume!(ctxOf(), dubIn, { turn: "asking", since: clock, n: 0, again: 1 })), /not started a second time/);
      assert.deepEqual(calls, []);
      given({ project: [PROJECT], language: [LANG], look: [PARENT], read: [P_RETRY] });
      assert.match(errOf(await voiceNode.resume!(ctxOf(), dubIn, { projectId: "proj-1", languageId: "lang-1", again: 1 })), /It was sent twice\.$/);
      assert.deepEqual(calls, ["look", "read"]);
      // the first sending resumed after a stop: a retryable failure is still sent once more
      given({ project: [PROJECT], language: [LANG], look: [PARENT, LOOK], read: [P_RETRY] });
      assert.match(errOf(await voiceNode.resume!(ctxOf(), dubIn, { projectId: "proj-1", languageId: "lang-1" })), /golden end/);
      assert.deepEqual(calls, ["look", "read", "project", "language:proj-1", "look"]);
      // the project can't be read: the language's own words, no retry
      given({ project: [PROJECT, PROJECT], language: [LANG, LANG], look: [PARENT], read: [[404, { detail: "not found" }]] });
      assert.match(errOf(await voiceNode.start(ctxOf(), dubIn)), /parent project failed/);
      assert.equal(count("project"), 1);
      // a language that fails retryable on its own is sent again too
      given({ project: [PROJECT, PROJECT], language: [LANG, LANG], look: [[200, { status: "failed", error: { code: "internal_error", message: "Try again.", retryable: true } }], LOOK] });
      assert.match(errOf(await voiceNode.start(ctxOf(), dubIn)), /golden end/);
      assert.equal(count("project"), 2);
    });
    await okA("SV9 · LatentSync's row carries the whole params.run (its endpoint, the rate and no made-up figure): the Feed and Saved show it", async () => {
      const { readWholeRun } = await import("@/lib/models/types");
      const { mergeRows } = await import("@/lib/jobs");
      const { feedItemsOf, feedJobsOf } = await import("@/components/feed/feedItems");
      const { runCostText } = await import("@/components/models/modelsView");
      const made = reel.replace("/uploads/u/reel.mp4", "/generations/u/lip/out.mp4");
      const routed = globalThis.fetch;
      const rows: Record<string, unknown>[] = [];
      globalThis.fetch = (async () => Response.json({ state: "done", url: made })) as typeof fetch;
      try {
        const ctx = Object.assign(ctxOf(), { generationId: () => "gen-1", extraParams: { workflow: { key: "lipsync", final: true, runId: "run-1", stepId: "step-1", attempt: 1 } }, admin: { from: () => ({ insert: async (r: Record<string, unknown>) => (rows.push(r), { error: null }) }) } });
        given({});
        assert.deepEqual(await lipsyncNode.resume!(ctx as never, { ...lipIn, characterId: HER }, { job: "lip-12345" }), { ok: true, generationId: "gen-1" });
      } finally {
        globalThis.fetch = routed;
      }
      const row = rows[0] as { params: Record<string, unknown>; status: string };
      const run = readWholeRun(row.params);
      assert.deepEqual([rows.length, row.status, run?.endpoint, run?.kind, run?.characterId], [1, "completed", "generateVideo", "video", HER]);
      assert.deepEqual([run?.estimate.usd, run?.estimate.text, runCostText({ status: "done", params: row.params })], [0, "≈ $0.01/s of video", "per run"]);
      assert.ok(!("atlasUsd" in row.params), "not on the user's Atlas key");
      const at = new Date(0).toISOString();
      const items = feedItemsOf(feedJobsOf(mergeRows([], [{ provider_job_id: null, error: null, created_at: at, ...row } as never])), new Map());
      assert.deepEqual(items.map((i) => [i.status, i.video, i.url]), [["done", true, made]]);
    });
    await okA("ELS1 · Eleven Lipsync through the worker, the signed route and its client: ElevenLabs alone, its turn, never paid twice, its row", async () => {
      const elIn = { ...lipIn, lip: "eleven" };
      const JOB: Ans = [202, { lipsync_id: "lipsync_golden1", status: "preparing" }];
      const END: Ans = [200, { lipsync_id: "lipsync_golden1", status: "failed", error: { code: "source_media_unreadable", message: "x", retryable: false } }];
      given({ eleven: [BUSY, JOB], elevenLook: [[200, { status: "queued" }], BUSY, BUSY, [200, { status: "processing" }], END] });
      assert.equal(errOf(await lipsyncNode.start(ctxOf(), elIn)), "Lip-sync (ElevenLabs Lip Sync V1): it couldn't read the reel or the voice.");
      assert.equal(count("eleven"), 2, "a refused start, then one job");
      assert.ok(!calls.some((c) => c.startsWith("lip") || c.startsWith("?")), `WaveSpeed is never asked: ${calls}`);
      assert.deepEqual(saved.at(-1), { job: "lipsync_golden1" });
      assert.deepEqual(sentForm, { video_url: reel, audio_url: reel, model_id: "eleven_lipsync_v1", reference: "Dubbing + Lip-sync · run run-1" });
      // a job kept on the step is looked at again with ElevenLabs, not started again
      given({ elevenLook: [END] });
      assert.match(errOf(await lipsyncNode.resume!(ctxOf(), elIn, { job: "lipsync_golden1" })), /ElevenLabs Lip Sync V1/);
      assert.deepEqual(calls, ["elevenLook"]);
      // no credits, a key without the permission, a 5xx, a cut: asked once, no wait, in words
      for (const [a, re] of [
        [SPENT, /aren't enough ElevenLabs credits left/],
        [[401, { detail: { status: "missing_permissions", message: "The API key you used is missing the permission lipsync_write to execute this operation." } }], /Lipsync permission \(read and write\)/],
        [[500, {}], /HTTP 500/],
        ["cut", /could not be reached/],
      ] as [Ans, RegExp][]) {
        given({ eleven: [a, JOB], lip: [[200, { data: { id: "lip-12345" } }]] });
        assert.match(errOf(await lipsyncNode.start(ctxOf(), elIn)), re);
        assert.deepEqual([calls, waits, saved], [["eleven"], [], []]);
      }
      assert.ok(isSpent("Lip-sync (ElevenLabs Lip Sync V1): there aren't enough ElevenLabs credits left. Top up ElevenLabs."));
      // the finished video's row names the model that made it
      const routed = globalThis.fetch;
      const rows: Record<string, unknown>[] = [];
      globalThis.fetch = (async () => Response.json({ state: "done", url: reel })) as typeof fetch;
      try {
        const ctx = Object.assign(ctxOf(), { generationId: () => "gen-2", extraParams: {}, admin: { from: () => ({ insert: async (r: Record<string, unknown>) => (rows.push(r), { error: null }) }) } });
        assert.deepEqual(await lipsyncNode.resume!(ctx as never, elIn, { job: "lipsync_golden1" }), { ok: true, generationId: "gen-2" });
      } finally {
        globalThis.fetch = routed;
      }
      const r = rows[0] as { model: string; endpoint: string; sampler_backend: string; prompt: string; params: { run: { name: string; estimate: { text: string } } } };
      assert.deepEqual([r.model, r.endpoint, r.sampler_backend, r.prompt, r.params.run.name, r.params.run.estimate.text], ["elevenlabs/eleven_lipsync_v1", "elevenlabs", "elevenlabs", "Dubbing + Lip-sync · ElevenLabs Lip Sync V1", lipNameOf("eleven"), "≈ $0.055/s of video"]);
    });
    await okA("VE7 · her line: ElevenLabs' busy 429 is a wait, its quota and the person's daily cap are not", async () => {
      const { voiceEngineFailure } = await import("@/app/api/webhooks/voice-step/_failure");
      const { VoiceRequestError } = await import("@/lib/voice/sayServer");
      const codeOf = async (e: unknown, step: "line" | "dub" | "lip") => ((await voiceEngineFailure(e, step).json()) as { code?: string }).code;
      assert.equal(await codeOf(new Error("ElevenLabs 429: Too many concurrent requests."), "line"), "busy");
      assert.notEqual(await codeOf(new Error("ElevenLabs 429: This request exceeds your quota."), "line"), "busy");
      assert.notEqual(await codeOf(new VoiceRequestError("50 lines today", 429, "voice_cap"), "line"), "busy");
      assert.notEqual(await codeOf(new Error("ElevenLabs 500: oops"), "line"), "busy");
    });
  } finally {
    globalThis.fetch = fetch0;
    for (const k of Object.keys(process.env)) if (!(k in env0)) delete process.env[k];
    Object.assign(process.env, env0);
  }
}
// ═══ VE8 (2026-12-14): a try whose lip-sync failed, resumed with its dub (docs/changes/2026-12-14-dub-resume-ve8.md) ═══
{
  const RUN = "aaaaaaaa-1111-4111-8111-111111111111";
  const NEXT = "bbbbbbbb-2222-4222-8222-222222222222";
  const SESSION = "cccccccc-3333-4333-8333-333333333333";
  const ME = "dddddddd-4444-4444-8444-444444444444";
  const CHAR = "eeeeeeee-5555-4555-8555-555555555555";
  const DUB = `${storageBase()}/generations/u/voice-engine/r/dub-1.mp3`;
  // production's words, 2026-12-14
  const SPENT = 'Step "lipsync": Lip-sync (LatentSync · WaveSpeed): WaveSpeed 400: Insufficient credits. Please top up your account to continue.';
  // VX1: a run made before VEED was removed has its VEED step's row too (skipped); the fixtures keep it, so old runs are read as before
  const OLD_VEED_STEP = "lipsyncVeed";
  const REEL = `${storageBase()}/uploads/a.mp4`;
  type Row = Record<string, unknown>;
  const runOf = (o: Row = {}) =>
    ({
      id: RUN, workflow_slug: VOICE_SLUG, status: "failed", items: null, error: SPENT, definition: voiceDefinition,
      inputs: { video: REEL, target: "es", similarity: 10, characterId: CHAR, veed: false },
      params: { characterId: CHAR, studio: { v: 1, model: VOICE_ENGINE, prompt: "", pictures: [{ url: REEL, kind: "video", label: "Reel" }], settings: { target: "es", lip: "latentsync" }, characterId: CHAR, session: SESSION } },
      ...o,
    }) as unknown as WorkflowRunRow;
  const stepsOf = (voice: Row = {}, lip: Row = {}) =>
    [
      { key: VOICE_STEP.voice, status: "done", outputs: { audio: DUB }, error: null, ...voice },
      { key: VOICE_STEP.latentsync, status: "failed", outputs: null, error: SPENT, ...lip },
      { key: OLD_VEED_STEP, status: "skipped", outputs: null, error: null },
    ] as unknown as WorkflowStepRow[];
  const reads = (run: WorkflowRunRow | null, steps: WorkflowStepRow[] = stepsOf(), resumes: ResumeRunOf[] = []): ResumeReads => ({
    run: async (userId, id) => (run && userId === ME && id === run.id ? run : null),
    steps: async () => steps,
    resumes: async () => resumes,
  });
  const ask = { resume: RUN, lip: "latentsync", id: NEXT };
  const doneSteps = stepsOf({}, { status: "done", outputs: { video: REEL }, error: null });

  // ── the Studio's reading ──
  const rowsOf = (voice: Partial<ResumeRow> = {}, lip: Partial<ResumeRow> = {}): ResumeRow[] => [
    { run_id: RUN, key: VOICE_STEP.voice, status: "done", error: null, audio: DUB, ...voice },
    { run_id: RUN, key: VOICE_STEP.latentsync, status: "failed", error: SPENT, audio: null, ...lip },
    { run_id: RUN, key: OLD_VEED_STEP, status: "skipped", error: null, audio: null },
  ];
  const seen = { id: RUN, error: SPENT, given: null, reel: REEL };
  ok("VE8 · a failed try reads as resumable only when its dub is kept and no lip-sync worked", () => {
    const r = resumableOf(seen, rowsOf());
    assert.deepEqual(r, { id: RUN, lip: "latentsync", meant: "latentsync", spent: true, why: "WaveSpeed has no credits left.", raw: SPENT, reel: REEL });
    assert.equal(resumableOf(seen, rowsOf({ status: "failed", audio: null })), null, "the dub failed");
    assert.equal(resumableOf(seen, rowsOf({ audio: null })), null, "a dub with no audio");
    assert.equal(resumableOf(seen, []), null, "no step");
    assert.equal(resumableOf(seen, rowsOf().map((x) => ({ ...x, run_id: NEXT }))), null, "another run's steps");
    assert.equal(resumableOf(seen, rowsOf({}, { status: "done" })), null, "a lip-sync done");
    assert.ok(resumableOf({ ...seen, given: DUB }, rowsOf({ status: "failed", audio: null }, { status: "pending", error: null })), "a resumed run an older worker stopped at its first step");
    const stopped = resumableOf({ ...seen, error: null }, [rowsOf()[0], { ...rowsOf()[1], status: "skipped", error: null }, { ...rowsOf()[2], status: "cancelled" }]);
    assert.deepEqual([stopped?.lip, stopped?.meant, stopped?.why], [null, "latentsync", ""], "cancelled before the lip-sync: no failure is claimed");
    const oldVeed = resumableOf(seen, [rowsOf()[0], { ...rowsOf()[1], status: "skipped", error: null }, { ...rowsOf()[2], status: "failed", error: "VEED: bad audio" }]);
    assert.deepEqual([oldVeed?.lip, oldVeed?.meant], [null, "latentsync"], "VX1: a try whose VEED lip-sync failed (before VX1) is offered LatentSync");
  });
  ok("VE9 · the model offered: the one the try was meant for, out of credits or not; the panel says what to do", () => {
    assert.equal(resumeLipOf({ meant: "latentsync", spent: false }), "latentsync");
    assert.equal(resumeLipOf({ meant: "latentsync", spent: true }), "latentsync");
    assert.equal(spentHint({ meant: "latentsync", spent: true }, "latentsync"), "Top up WaveSpeed, then resume.");
    assert.equal(spentHint({ meant: "latentsync", spent: false }, "latentsync"), null);
    assert.ok(isSpent(SPENT) && !isSpent("WaveSpeed 500: the model crashed"));
    assert.equal(lipWhy('Step "lipsync": Lip-sync (LatentSync · WaveSpeed): No face was found.', "latentsync"), "LatentSync: No face was found.");
    assert.match(lipWhy("", "latentsync"), /gave no reason/);
  });
  ok("VE8 · the price is the lip-sync's alone; a length not known gives no figure", () => {
    assert.equal(resumeUsd("latentsync", [20]), lipUsdOf("latentsync", 20));
    assert.equal(resumeUsd("latentsync", [20, 30]), Math.round((lipUsdOf("latentsync", 20)! + lipUsdOf("latentsync", 30)!) * 10000) / 10000);
    assert.equal(resumeUsd("latentsync", [20, null]), null);
    assert.equal(resumeUsd("latentsync", []), null);
  });
  ok("VE8 · Resume all: one body per failed try, each its own run id, the same model, no file address", () => {
    let i = 0;
    const bodies = voiceResumeBodies([RUN, NEXT, RUN], "latentsync", SESSION, () => `new-${++i}`);
    assert.deepEqual(bodies, [{ id: "new-1", resume: RUN, lip: "latentsync", session: SESSION }, { id: "new-2", resume: NEXT, lip: "latentsync", session: SESSION }]);
    assert.ok(!JSON.stringify(bodies).includes("http"));
  });
  ok("VE8 · the strip knows what a try resumed, and a failed try its latest resume", () => {
    const at = "2026-12-14T02:00:00Z";
    const plain = tryOfRun(RUN, at, runOf().params as Parameters<typeof tryOfRun>[2]);
    const stamped = { studio: { ...(runOf().params as { studio: Row }).studio, resumeOf: RUN } } as Parameters<typeof tryOfRun>[2];
    assert.ok(!("resumeOf" in plain), "a try that resumes nothing is as before");
    assert.equal(tryOfRun(NEXT, at, stamped).resumeOf, RUN);
    const tries = [{ id: "a", at: 1 }, { id: "b", at: 2, resumeOf: "a" }, { id: "c", at: 3, resumeOf: "a" }];
    assert.equal(resumedBy(tries).get("a"), "c");
    assert.equal(resumedBy(tries, (id) => id === "c").get("a"), "b");
    assert.equal(resumedBy(tries, () => true).size, 0);
  });

  // ── the server ──
  ok("VE8 · the new run's body comes from the failed run's own rows: its reel, its dub, its stamp, the model picked", () => {
    const b = resumeBodyOf(runOf(), stepsOf(), { lip: "latentsync", id: NEXT, session: undefined }) as Row & { studio: Row };
    assert.deepEqual(b.inputs, { video: REEL, audio: DUB, characterId: CHAR });
    assert.equal(b.id, NEXT);
    assert.equal(b.studio.resumeOf, RUN);
    assert.equal(b.studio.session, SESSION);
    assert.deepEqual(b.studio.settings, { target: "es", lip: "latentsync" });
    assert.deepEqual(b.studio.pictures, [{ url: REEL, kind: "video", label: "Reel" }]);
  });
  ok("VE8 · a resumed run that fails is resumable too, even one an older worker stopped at its first step", () => {
    const given = { definition: voiceResumeDefinition, inputs: { video: REEL, audio: DUB } };
    assert.equal(keptAudioOf(runOf(given), stepsOf()), DUB);
    assert.equal(keptAudioOf(runOf(given), stepsOf({ status: "failed", outputs: null })), DUB);
    assert.equal(keptAudioOf(runOf({ inputs: { video: REEL, audio: DUB } }), stepsOf({ status: "failed", outputs: null })), null, "an `audio` in a plain run's inputs is nothing");
    assert.equal(keptAudioOf(runOf(), stepsOf({ outputs: { audio: "https://evil.example/a.mp3" } })), null, "not our storage");
  });
  ok("VE8 · the resumed run's outline: valid, the same recipe, the plain outline has no `audio`", () => {
    const wf = systemWorkflow(voiceResumeDefinition);
    assert.equal(recipeForNewRun({ id: null, slug: wf.slug, version: wf.version, definition: wf.definition })?.slug, VOICE_SLUG);
    assert.deepEqual(providersOfRun(wf.definition.steps, { video: REEL, audio: DUB }), []);
    assert.ok(!voiceResumeDefinition.inputs.some((i) => i.key === "veed"));
    assert.ok(!voiceDefinition.inputs.some((i) => i.key === "audio"));
    assert.deepEqual(voiceResumeDefinition.steps.map((x) => x.key), voiceDefinition.steps.map((x) => x.key));
    assert.equal(voiceResumeDefinition.steps[0].kind, "script", "a worker that does not know `audio` refuses this step, free");
    assert.deepEqual(voiceResumeDefinition.steps.slice(1), voiceDefinition.steps.slice(1));
  });
  await okA("VE8 · each refusal in its words, nothing made", async () => {
    const no = async (r: ResumeReads, body: Row, user = ME) => {
      const x = await resumeOfPress(r, user, body);
      assert.ok(isRefusal(x), JSON.stringify(x));
      return [x.status, x.error];
    };
    assert.deepEqual(await no(reads(runOf()), { ...ask, resume: "nope" }), [400, RESUME_WORDS.ask]);
    assert.deepEqual(await no(reads(runOf()), { ...ask, lip: "sora" }), [400, RESUME_WORDS.ask]);
    assert.deepEqual(await no(reads(runOf()), { ...ask, lip: "veed" }), [400, RESUME_WORDS.gone], "VX1: a tab from before still offering VEED");
    assert.deepEqual(await no(reads(null), ask), [404, RESUME_WORDS.none]);
    assert.deepEqual(await no(reads(runOf()), ask, "99999999-9999-4999-8999-999999999999"), [404, RESUME_WORDS.none], "another account's run");
    assert.deepEqual(await no(reads(runOf({ workflow_slug: "character-swap" })), ask), [400, RESUME_WORDS.other]);
    for (const status of ["queued", "running", "paused"]) assert.deepEqual(await no(reads(runOf({ status })), ask), [409, RESUME_WORDS.going]);
    assert.deepEqual(await no(reads(runOf({ status: "done" }), stepsOf({ outputs: {} })), ask), [400, RESUME_WORDS.noDub], "a finished try with no dub kept");
    assert.deepEqual(await no(reads(runOf(), stepsOf({ status: "failed", outputs: null })), ask), [400, RESUME_WORDS.noDub]);
    assert.deepEqual(await no(reads(runOf(), stepsOf({ outputs: {} })), ask), [400, RESUME_WORDS.noDub]);
    assert.deepEqual(await no(reads(runOf({ inputs: { target: "es" } })), ask), [400, RESUME_WORDS.noReel]);
    assert.deepEqual(await no(reads(runOf(), stepsOf(), [{ status: "done", lip: "latentsync" }]), ask), [409, RESUME_WORDS.twice("latentsync")]);
    assert.deepEqual(await no(reads(runOf({ status: "done" }), doneSteps, [{ status: "running", lip: "latentsync" }]), ask), [409, RESUME_WORDS.onItsWay("latentsync")]);
  });

  // ── VE9 (2026-12-14, docs/changes/2026-12-14-lip-sync-again-ve9.md): a finished try lip-synced again ──
  ok("VE9 · a finished try's body: its reel, its kept dub, the model picked, nothing else changed", () => {
    const b = resumeBodyOf(runOf({ status: "done", error: null }), doneSteps, { lip: "latentsync", id: NEXT, session: undefined }) as Row & { studio: Row };
    assert.ok(!isRefusal(b));
    assert.deepEqual(b.inputs, { video: REEL, audio: DUB, characterId: CHAR });
    assert.deepEqual([b.studio.resumeOf, b.studio.settings], [RUN, { target: "es", lip: "latentsync" }]);
  });
  ok("VE9 · a resumed try that finished: its given audio, and the new try names IT, not the first one", () => {
    const first = { v: 1, model: VOICE_ENGINE, settings: { lip: "veed" }, resumeOf: SESSION };
    const b = resumeBodyOf(runOf({ status: "done", definition: voiceResumeDefinition, inputs: { video: REEL, audio: DUB, veed: true }, params: { studio: first } }), stepsOf({ outputs: null }), { lip: "latentsync", id: NEXT, session: undefined }) as Row & { studio: Row };
    assert.deepEqual(b.inputs, { video: REEL, audio: DUB }, "VX1: an old resumed run's `veed` is not carried on");
    assert.deepEqual([b.studio.resumeOf, b.studio.settings], [RUN, { lip: "latentsync" }]);
  });
  ok("VE9 · the same model never twice at once; done: a failed try no, a finished one yes; another model's resume never clashes", () => {
    for (const status of ["queued", "running", "paused"] as const)
      for (const of of ["done", "failed", "cancelled"] as const) {
        assert.equal(clashOf(of, "latentsync", [{ status, lip: "latentsync" }]), RESUME_WORDS.onItsWay("latentsync"));
        assert.equal(clashOf(of, "latentsync", [{ status, lip: "veed" }]), null, "an old VEED resume (before VX1)");
      }
    const made: ResumeRunOf[] = [{ status: "failed", lip: "latentsync" }, { status: "done", lip: "latentsync" }];
    assert.equal(clashOf("failed", "latentsync", made), RESUME_WORDS.twice("latentsync"));
    assert.equal(clashOf("failed", "latentsync", [{ status: "done", lip: "veed" }]), null, "a VEED video made before VX1 is no LatentSync one");
    assert.equal(clashOf("done", "latentsync", made), null);
    assert.equal(clashOf("failed", "latentsync", made.slice(0, 1)), null, "a resume that failed is no resume");
  });
  ok("VE9 · the Studio reads a finished try: the model that made it, and if its dub is kept; never as a failed one", () => {
    const run = { ...seen, error: null };
    const rows = rowsOf({}, { status: "done", error: null });
    assert.deepEqual(relipOf(run, rows), { id: RUN, made: "latentsync", again: true, reel: REEL });
    assert.equal(relipOf(run, rowsOf({ audio: null }, { status: "done" }))?.again, false, "no dub: the model is said, nothing is offered");
    assert.equal(relipOf({ ...run, given: DUB }, rowsOf({ audio: null }, { status: "done" }))?.again, true);
    assert.equal(relipOf({ ...run, reel: null }, rows)?.again, false);
    assert.equal(relipOf(run, rowsOf()), null, "no lip-sync done");
    assert.equal(relipOf(run, [rowsOf()[0], { ...rowsOf()[1], status: "skipped", error: null }, { ...rowsOf()[2], status: "done" }]), null, "VX1: a video VEED made (before VX1) is not offered again");
    assert.equal(resumableOf(run, rows), null, "so Resume all never takes it");
  });
  ok("ELS1 · a try lip-synced again with the other model: free to go beside the first, its own step read back", () => {
    const b = resumeBodyOf(runOf({ status: "done", error: null }), doneSteps, { lip: "eleven", id: NEXT, session: undefined }) as Row & { studio: Row };
    assert.deepEqual(b.inputs, { video: REEL, audio: DUB, characterId: CHAR, lip: "eleven" });
    assert.deepEqual(b.studio.settings, { target: "es", lip: "eleven" });
    assert.equal(clashOf("done", "eleven", [{ status: "running", lip: "latentsync" }]), null);
    assert.equal(clashOf("failed", "eleven", [{ status: "running", lip: "eleven" }]), RESUME_WORDS.onItsWay("eleven"));
    const el = (lip: Partial<ResumeRow>): ResumeRow[] => [rowsOf()[0], { ...rowsOf()[1], key: VOICE_STEP.eleven, ...lip }];
    assert.equal(relipOf({ ...seen, error: null }, el({ status: "done", error: null }))?.made, "eleven");
    const failed = resumableOf(seen, el({ error: "Lip-sync (ElevenLabs Lip Sync V1): there aren't enough ElevenLabs credits left. Top up ElevenLabs." }));
    assert.deepEqual([failed?.lip, failed?.meant, failed?.why], ["eleven", "eleven", "ElevenLabs has no credits left."]);
    assert.equal(resumeCreditsWords("eleven", 10), "≈ 3,025 ElevenLabs credits.");
    assert.equal(resumeCreditsWords("latentsync", 10), "No ElevenLabs credits.");
    // ELS2: the buttons carry the credits beside the dollars, only for a lip-sync that uses them
    const said = (lip: "eleven" | "latentsync", s: (number | null)[]) => resumePriceText(resumeUsd(lip, s), resumeCredits(lip, s), money);
    assert.equal(said("eleven", [34.34]), "≈ 10,388 credits · $1.89");
    assert.equal(said("eleven", [10, 20]), "≈ 9,075 credits · $1.65");
    assert.equal(said("latentsync", [34.34]), "≈ $0.343");
    assert.deepEqual([said("eleven", [10, null]), said("latentsync", [null]), said("eleven", [])], [null, null, null]);
  });
  await okA("VE8 · the route: file addresses sent by the client are never used, for a resume or a plain press", async () => {
    const made: Row[] = [];
    const given = {
      requireUser: async () => ({ id: ME }), admin: () => ({}), quoteRun: async (_a: unknown, _u: unknown, e: unknown) => e, missingKeys: async () => [], actorOf: async (u: unknown) => u, memberCap: async () => null,
      workerReady: () => true, originalsOfFiles: async () => [], savedLooks: async () => new Map(), ownsCharacter: async () => true, ownedIds: async () => [ME],
      createRun: async (_a: unknown, input: Row) => { made.push(input); throw new Error("golden: stopped at createRun"); },
    } as unknown as Parameters<typeof voicePress>[2];
    const press = (body: Row, r?: ResumeReads) => voicePress(new Request("https://app.golden.test/api/studio/voice", { method: "POST", body: JSON.stringify(body) }), ME, given, r);
    const EVIL = `${storageBase()}/uploads/someone-else.mp3`;
    const log = console.error;
    console.error = () => {}; // the fake createRun's stop is logged by the route
    try {
      await press({ ...ask, audio: EVIL, video: EVIL, inputs: { video: EVIL, audio: EVIL }, studio: { resumeOf: NEXT } }, reads(runOf()));
      assert.equal(made.length, 1, "the resume reached createRun");
      const r = made[0] as { inputs: Row; workflow: { definition: unknown; slug: string }; params: { studio: Row } };
      assert.deepEqual([r.inputs.video, r.inputs.audio, "veed" in r.inputs], [REEL, DUB, false]);
      assert.equal(r.workflow.slug, VOICE_SLUG);
      assert.equal((r.workflow.definition as typeof voiceResumeDefinition).steps[0].kind, "script");
      assert.equal(r.params.studio.resumeOf, RUN);
      assert.ok(!JSON.stringify(r).includes("someone-else"));
      assert.equal((r.params.studio.settings as Row).lip, "latentsync", "what resumesOf reads to know its model");
      const refused = await press({ ...ask }, reads(runOf({ status: "running" })));
      assert.deepEqual([refused.status, ((await refused.json()) as Row).error], [409, RESUME_WORDS.going]);
      assert.equal(made.length, 1);
      await press({ inputs: { video: REEL, target: "es", audio: EVIL } });
      assert.equal(made.length, 2, "the plain press runs, its audio dropped");
      const p = made[1] as { inputs: Row; workflow: { definition: typeof voiceDefinition } };
      assert.ok(!("audio" in p.inputs));
      assert.equal(p.workflow.definition.steps[0].kind, voiceDefinition.steps[0].kind);
      await press({ inputs: { video: REEL, target: "es", veed: true } });
      assert.equal(made.length, 3, "VX1: a tab from before VEED was removed still runs, on LatentSync");
      assert.ok(!("veed" in (made[2] as { inputs: Row }).inputs));
      // ELS1: the pick decides the outline; LatentSync named = LatentSync's own; one the app does not have = nothing run
      type Made = { inputs: Row; workflow: { definition: typeof voiceDefinition } };
      const keys = (i: number) => (made[i] as Made).workflow.definition.steps.map((x) => x.key);
      await press({ inputs: { video: REEL, target: "es", lip: "eleven", audio: EVIL } });
      assert.deepEqual([keys(3), (made[3] as Made).inputs.lip, "audio" in (made[3] as Made).inputs], [["voice", "lipsyncEleven"], "eleven", false]);
      await press({ inputs: { video: REEL, target: "es", lip: "latentsync" } });
      assert.deepEqual([keys(4), "lip" in (made[4] as Made).inputs], [["voice", "lipsync"], false]);
      const unknown = await press({ inputs: { video: REEL, target: "es", lip: "sora" } });
      assert.deepEqual([unknown.status, made.length], [400, 5]);
      await press({ ...ask, lip: "eleven" }, reads(runOf()));
      assert.deepEqual([keys(5), (made[5] as Made).inputs.lip, (made[5] as Made).inputs.audio, (made[5] as Made).workflow.definition.steps[0].kind], [["voice", "lipsyncEleven"], "eleven", DUB, "script"]);
      // KS1: the reel's own sound: taken out by the server, never the client's audio, no dub step; one that fails = nothing run
      const keep = (inputs: Row, sound: () => Promise<string> = async () => DUB) => voicePress(new Request("https://app.golden.test/api/studio/voice", { method: "POST", body: JSON.stringify({ inputs }) }), ME, given, undefined, sound);
      await keep({ video: REEL, keepSound: true, audio: EVIL, target: "es" });
      assert.deepEqual([(made[6] as Made).inputs, keys(6), (made[6] as Made).workflow.definition.steps[0].kind], [{ video: REEL, audio: DUB }, ["voice", "lipsync"], "script"]);
      await keep({ video: REEL, keepSound: true, lip: "eleven" });
      assert.deepEqual([(made[7] as Made).inputs, keys(7)], [{ video: REEL, audio: DUB, lip: "eleven" }, ["voice", "lipsyncEleven"]]);
      const mute = await keep({ video: REEL, keepSound: true }, async () => { throw new Error("no sound"); });
      const outside = await keep({ video: "https://elsewhere.test/a.mp4", keepSound: true });
      assert.deepEqual([mute.status, outside.status, made.length], [422, 400, 8]);
    } finally {
      console.error = log;
    }
  });
}
// ── VE8b: the reels' lengths are read when the Studio opened in a background tab (lib/studio/mediaRead.ts) ──
{
  const okLater = async (name: string, f: () => Promise<void>) => {
    await f();
    n++;
    console.log(`  ✓ ${name}`);
  };
  const flush = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  /** a tab and its clock, moved by hand */
  const tab = (shown: boolean) => {
    let at = 0;
    const timers = new Set<{ at: number; f: () => void }>();
    const subs = new Set<() => void>();
    const env: ReadEnv = {
      visible: () => shown,
      onVisibility: (f) => (subs.add(f), () => void subs.delete(f)),
      now: () => at,
      later: (f, ms) => {
        const t = { at: at + ms, f };
        timers.add(t);
        return () => void timers.delete(t);
      },
    };
    const go = async (ms: number) => {
      at += ms;
      for (const t of [...timers]) if (t.at <= at && timers.delete(t)) t.f();
      await flush();
    };
    const show = async (v: boolean) => {
      shown = v;
      for (const f of [...subs]) f();
      await flush();
    };
    return { env, go, show, left: () => timers.size + subs.size };
  };
  /** a file that answers at its `at`-th opening (0 = never) */
  const file = (answerAt: number, v: number | null = 12) => {
    const s = { opened: 0, released: 0 };
    const open: OpenFile<number> = (answer) => {
      s.opened++;
      if (s.opened === answerAt) void Promise.resolve().then(() => answer(v));
      return () => void s.released++;
    };
    return { s, open };
  };
  const result = <T,>(p: Promise<T>) => {
    const r: { v?: T } = {};
    void p.then((v) => (r.v = v));
    return r;
  };

  await okLater("VE8b: a hidden tab opens nothing; shown, the file is read and let go", async () => {
    const t = tab(false);
    const f = file(1);
    const r = result(readPatiently(f.open, t.env));
    await t.go(10 * READ_WAIT_MS);
    assert.deepEqual([f.s.opened, r.v], [0, undefined]);
    await t.show(true);
    assert.deepEqual([f.s.opened, f.s.released, r.v], [1, 1, 12]);
    assert.equal(t.left(), 0, "no timer and no listener left");
  });
  await okLater("VE8b: nothing comes → opened again, the second one answers; hidden time is not counted", async () => {
    const t = tab(true);
    const f = file(2);
    const r = result(readPatiently(f.open, t.env));
    await t.go(READ_WAIT_MS - 1000);
    await t.show(false);
    await t.go(5 * READ_WAIT_MS);
    await t.show(true);
    await t.go(999);
    assert.deepEqual([f.s.opened, r.v], [1, undefined]);
    await t.go(1);
    assert.deepEqual([f.s.opened, f.s.released, r.v], [2, 2, 12]);
    assert.equal(t.left(), 0);
  });
  await okLater("VE8b: gives up after 3 openings (null); a failure is an answer at once; an opening that answers or throws at once", async () => {
    const t = tab(true);
    const f = file(0);
    const r = result(readPatiently(f.open, t.env));
    await flush();
    await t.go(READ_WAIT_MS);
    await t.go(READ_WAIT_MS);
    assert.deepEqual([f.s.opened, r.v], [3, undefined]);
    await t.go(READ_WAIT_MS);
    assert.deepEqual([f.s.opened, f.s.released, r.v], [3, 3, null]);
    const bad = file(1, null);
    assert.equal(await readPatiently(bad.open, t.env), null);
    assert.deepEqual([bad.s.opened, bad.s.released], [1, 1]);
    let gone = 0;
    assert.equal(await readPatiently<number>((answer) => (answer(7), () => void gone++), t.env), 7);
    assert.equal(gone, 1);
    assert.equal(await readPatiently<number>(() => { throw new Error("no element"); }, t.env), null);
    assert.equal(t.left(), 0);
  });
  await okLater("VE8b: 6 files at once; silent ones go behind the others", async () => {
    const t = tab(true);
    const slot = slots(6);
    const silent = Array.from({ length: 6 }, () => file(0));
    const good = Array.from({ length: 14 }, () => file(1));
    const rs = [...silent, ...good].map((f) => result(readPatiently(f.open, t.env, { slot })));
    await flush();
    assert.deepEqual([silent.every((f) => f.s.opened === 1), good.some((f) => f.s.opened)], [true, false]);
    for (let i = 0; i < 20; i++) await flush();
    await t.go(READ_WAIT_MS);
    for (let i = 0; i < 20; i++) await flush();
    assert.ok(rs.slice(6).every((r) => r.v === 12), "the 14 good ones are read in the next round");
    await t.go(READ_WAIT_MS);
    await t.go(READ_WAIT_MS);
    assert.ok(rs.slice(0, 6).every((r) => r.v === null));
  });
  await okLater("VE8b: a null is read again later, not at once, and stays null until it works; a size and a picture are kept", async () => {
    let at = 0;
    let asked = 0;
    let told = 0;
    let next: number | null = null;
    const k = keptReads<number, "image" | "video">({ ask: async () => (asked++, next), again: (kind) => kind === "video", now: () => at });
    const off = k.onRead(() => told++);
    assert.ok(!k.seen.has("a"), "missing = still reading");
    const both = [k.read("a", "video"), k.read("a", "video")];
    assert.deepEqual([await Promise.all(both), asked, k.seen.get("a")], [[null, null], 1, null]);
    assert.deepEqual([await k.read("a", "video"), asked], [null, 1], "not hammered");
    at += READ_AGAIN_MS;
    next = 9;
    const p = k.read("a", "video");
    assert.equal(k.seen.get("a"), null, "still null while it is read again");
    assert.deepEqual([await p, asked, k.seen.get("a"), k.seen.size, k.count(), told], [9, 2, 9, 1, 2, 2]);
    at += READ_AGAIN_MS;
    assert.deepEqual([await k.read("a", "video"), asked], [9, 2]);
    next = null;
    await k.read("p", "image");
    at += READ_AGAIN_MS;
    assert.deepEqual([await k.read("p", "image"), asked], [null, 3], "a picture is read once per visit, as before");
    off();
  });
}
console.log(`voice-engine golden: ${n}/${n}`);
