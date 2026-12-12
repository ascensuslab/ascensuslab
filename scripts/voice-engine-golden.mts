// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's rules — the mode from what goes in,
// the bar's settings and the run's inputs, the system workflow "Voice" valid against the real node registry (and its
// recipe found for a new run), the worker's step ask read (and refused before anything is paid), the signed step call,
// WaveSpeed's answer read, the dub as ElevenLabs Dubbing v2 (VE2: the project + its language at the Speaker similarity).
// `npm run voice-engine:golden`.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { DEFAULT_LIP, DUB_V2_MODEL, LIP_MODELS, SIMILARITY_DEFAULT, VOICE_SLUG, lipUsdOf, modeOf, readVoiceAsk, similarityOf, voiceDefinition } from "@/lib/voiceEngine/model";
import { languageBodyOf, languageLookOf, projectFormOf } from "@/lib/voiceEngine/dubV2";
import { jobOf } from "@/lib/voiceEngine/wavespeed";
import { signStep, verifyStep } from "@/lib/voiceEngine/stepCall";
import { VOICE_ENGINE, isVoiceEngine, readVoiceSettings, voiceBlocked, voiceMenuPrice, voicePriceOf, voiceRunInputs } from "@/lib/studio/voiceEngine";
import { studioKindOf } from "@/lib/studio/play";
import { systemWorkflow } from "@/lib/workflows/system";
import { recipeForNewRun } from "@/lib/recipes";
import { providersOfRun } from "@/lib/providers";
import { DUB_V2_CREDITS_PER_SEC, dubPriceOf } from "@/lib/dubbing/price";
import { elCreditsLeft, elCreditsLine, elCreditsOf, elCreditsOfRoute, elCreditsTip, elShortfallOf, elShortfallText } from "@/lib/dubbing/credits";
import { forgetElCredits, readElCredits } from "@/lib/dubbing/subscription";
import { DUB_LANGUAGES, DUB_TARGET_LANGUAGES } from "@/lib/dubbing/languages";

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
ok("the run's inputs: a dub sends the language, a line sends her voice; VEED only when picked", () => {
  const dub = voiceRunInputs({ video: VID, characterId: null, s: readVoiceSettings({ target: "es" }), herVoiceId: "v1" });
  assert.deepEqual(dub, { video: VID, target: "es", similarity: 10, veed: false });
  assert.equal(voiceRunInputs({ video: VID, characterId: null, s: readVoiceSettings({ similarity: 4 }), herVoiceId: null }).similarity, 4);
  const line = voiceRunInputs({ video: VID, characterId: HER, s: readVoiceSettings({ text: " hi ", lip: "veed" }), herVoiceId: "v1" });
  assert.equal(line.text, "hi");
  assert.equal(line.voiceId, "v1");
  assert.equal(line.preset, "video");
  assert.equal(line.veed, true);
  assert.equal(line.similarity, undefined);
});
ok("the system workflow is valid, its recipe runs it, and only VEED asks for the Atlas key", () => {
  const wf = systemWorkflow(voiceDefinition);
  assert.equal(wf.slug, VOICE_SLUG);
  assert.equal(recipeForNewRun({ id: null, slug: wf.slug, version: wf.version, definition: wf.definition })?.slug, VOICE_SLUG);
  assert.deepEqual(providersOfRun(wf.definition.steps, { video: VID, veed: false }), []);
  assert.deepEqual(providersOfRun(wf.definition.steps, { video: VID, veed: true }), ["atlas"]);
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
  assert.equal(lipUsdOf("veed", 10), 0.13);
  assert.equal(lipUsdOf("latentsync", null), null);
  // VE4 repin: dub mode's price is the TOTAL now (the dub's credits + the lip-sync), no longer the lip-sync alone
  assert.equal(voicePriceOf("dub", "latentsync", 37).usd, Math.round((dubPriceOf(37).usd + 0.37) * 10000) / 10000);
  assert.equal(voicePriceOf(null, "veed", 10).usd, null);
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
ok("Dubbing v2's language answer read (FLAC once completed, stale keeps its output)", () => {
  assert.equal(languageLookOf({ status: "queued" }).state, "working");
  assert.equal(languageLookOf({ status: "processing", outputs: null }).state, "working");
  assert.deepEqual(languageLookOf({ status: "completed", outputs: { lossless_audio: "https://el/a.flac" } }), { state: "done", audioUrl: "https://el/a.flac", error: null });
  assert.equal(languageLookOf({ status: "stale", outputs: { lossless_audio: "https://el/a.flac" } }).state, "done");
  assert.equal(languageLookOf({ status: "completed", outputs: {} }).state, "working");
  // repinned wave 4 A5 (12-12): ElevenLabs answers a failed target's error as DubbingError { code, message, retryable }
  // (OpenAPI DubbingLanguageResponse.error) — the old pin's { error } shape was never sent, so the real reason was lost
  assert.deepEqual(languageLookOf({ status: "failed", error: { code: "dubbing_failed", message: "no speech", retryable: false } }), { state: "failed", audioUrl: null, error: "no speech" });
  assert.equal(languageLookOf({ status: "failed", error: { code: "x", message: "  ", retryable: false } }).error, "ElevenLabs couldn't dub it.");
  assert.equal(languageLookOf({ status: "failed", error: null }).error, "ElevenLabs couldn't dub it.");
});

// ── VE4 · the true cost (Adam 12-12): the dub's credits + the lip-sync on Generate, the agency's credits counter ──
/** the Studio's money formatter (components/studio/play/shared.tsx money), as the bar passes it */
const money = (usd: number) => `$${usd < 1 ? usd.toFixed(3).replace(/0$/, "") : usd.toFixed(2)}`;
ok("VE4 · Generate's total: dub credits at the plan's value + the lip-sync, for each lip-sync model (17.5 s)", () => {
  const lat = voicePriceOf("dub", "latentsync", 17.5, money);
  console.log("    latentsync:", JSON.stringify(lat), "button ≈", lat.usd === null ? "" : money(lat.usd));
  assert.equal(lat.credits, 3938);
  assert.equal(lat.credits, Math.round(17.5 * DUB_V2_CREDITS_PER_SEC));
  assert.equal(lat.usd, Math.round((dubPriceOf(17.5).usd + 0.175) * 10000) / 10000);
  assert.equal(money(lat.usd!), "$0.891");
  assert.equal(lat.tip, "Dub ≈ 3,938 credits ($0.716) + lip-sync $0.175 (LatentSync) = ≈ $0.891.");
  const veed = voicePriceOf("dub", "veed", 17.5, money);
  console.log("    veed:", JSON.stringify(veed), "button ≈", veed.usd === null ? "" : money(veed.usd));
  assert.equal(veed.credits, 3938);
  assert.equal(veed.usd, Math.round((dubPriceOf(17.5).usd + 0.2275) * 10000) / 10000);
  assert.equal(veed.tip, "Dub ≈ 3,938 credits ($0.716) + lip-sync $0.228 (VEED) = ≈ $0.944.");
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
console.log(`voice-engine golden: ${n}/${n}`);
