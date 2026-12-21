// RealVoice golden (RV1a, 2026-12-05 — docs/VOICE.md): the RV gate, the keys, the history, the body check, the error
// words, the places, the local store's atomic update, the Lab mixer on the real ffmpeg-static binary (a generated
// tone: no network, nothing paid) — with a LOOPED background (the ffmpeg 6.0 freeze, 2026-12-05) and a real timeout
// (SIGKILL of the process group) — and the routes' source (the gate first, 404 off it).   npm run voice:golden
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import { clientDomains, isOwnerSeat, previewEmails, rvAllowed } from "@/lib/voice/gate";
import { isVoiceId, ownerSegment, voiceFileKey, voiceIdOfKey, voiceIndexKey, voicePrefix } from "@/lib/voice/keys";
import { VOICE_HISTORY_MAX, historyFor, readHistory, withLine, type VoiceLine } from "@/lib/voice/history";
import { readSayBody } from "@/lib/voice/request";
import { VOICE_FAILED, VOICE_REWRITE_MISSING, voiceFailureOf } from "@/lib/voice/errors";
import { voicePlaces } from "@/lib/voice/places";
import { voiceStoreMode } from "@/lib/voice/store";
import { LocalVoiceStore } from "@/lib/voice/localStore";
import { LabMixer, audioSeconds, durationOfStderr } from "@/lib/voice/mixer";
import { assignmentsOf, voiceEnv } from "@/lib/voice/engine";
import { lineLangOf, pickVoice } from "@/lib/voice/sayServer";
import { SayError } from "@/lib/voice-engine/pipeline/say";
import { newId } from "@/lib/voice-engine/ports";
import { AMBIENCES } from "@/lib/voice-engine/effects/ambience-catalog";
import { mixRecipe, FX_BEDROOM } from "@/lib/voice-engine/effects/ambience";
import { MIX_MAX_OUTPUT_SECONDS, atrimSegments, buildMixArgs, mixInputFromRecipe, mixTotal } from "@/lib/voice-engine/effects/mix-args";
import { ProcessTimeoutError, runBounded } from "@/lib/voice-engine/util/run";
import type { AgencyVoice } from "@/lib/trending/agencyVoices";

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) console.log(`ok   ${name}`);
  else {
    fail++;
    console.log(`FAIL ${name}\n     got  ${g}\n     want ${w}`);
  }
};

// ── the RV gate ──
eq("preview list: trimmed, lowercased, blanks dropped", [...previewEmails(" Adam@X.com, ,b@y.io ,")], ["adam@x.com", "b@y.io"]);
eq("gate: listed (case aside)", rvAllowed("ADAM@x.com", "adam@x.com,b@y.io"), true);
eq("gate: not listed / no list / no email", [rvAllowed("c@x.com", "adam@x.com"), rvAllowed("adam@x.com", ""), rvAllowed("adam@x.com", undefined), rvAllowed(null, "adam@x.com")], [false, false, false, false]);
eq("gate: a client account never, even listed", [
  rvAllowed("mia@clients.ascensuslab.com", "mia@clients.ascensuslab.com"),
  rvAllowed("mia@clients.realstagram.ai", "mia@clients.realstagram.ai", clientDomains("clients.realstagram.ai")),
], [false, false]);
eq("owner seat: live owner only", [isOwnerSeat({ role: "owner", removed_at: null }), isOwnerSeat({ role: "manager", removed_at: null }), isOwnerSeat({ role: "owner", removed_at: "2026-11-10" }), isOwnerSeat(null)], [true, false, false, false]);
eq("gate: a look-alike domain is not a client", rvAllowed("x@notclients.ascensuslab.com", "x@notclients.ascensuslab.com"), true);

// ── the keys ──
const OWNER = "0c1e2f3a-1111-4222-8333-444455556666";
eq("owner segment: a UUID unchanged; junk sanitized", [ownerSegment(OWNER), ownerSegment("../a/b"), ownerSegment(""), ownerSegment("...")], [OWNER, "___a_b", "x", "x"]);
eq("keys", [voicePrefix(OWNER), voiceIndexKey(OWNER), voiceFileKey(OWNER, "mabc12345")], [
  `generations/${OWNER}/voice`, `generations/${OWNER}/voice/index.json`, `generations/${OWNER}/voice/mabc12345.mp3`,
]);
const nid = newId();
eq("the engine's ids are line ids", isVoiceId(nid), true);
eq("line ids: bad ones", [isVoiceId("../x"), isVoiceId("ABC123456"), isVoiceId("abc"), isVoiceId(7)], [false, false, false, false]);
eq("id of a key: hers / another account's / the dry voice", [
  voiceIdOfKey(OWNER, `generations/${OWNER}/voice/${nid}.mp3`),
  voiceIdOfKey(OWNER, `generations/someone-else/voice/${nid}.mp3`),
  voiceIdOfKey(OWNER, `generations/${OWNER}/voice/dry-${nid}.mp3`),
], [nid, null, null]);

// ── the history ──
const line = (id: string, at: string, characterId = "c1"): VoiceLine => ({
  id, characterId, voiceId: "v1", text: "hi", spoken: "hi", preset: "voice_note", place: "bed-night", placeAuto: true,
  engine: "eleven_v3", chars: 2, seconds: 1.5, created_at: at, by: "p1",
});
const h1 = withLine(null, line("aaaaaa1", "2026-12-05T10:00:00Z"));
const h2 = withLine(h1, line("bbbbbb2", "2026-12-05T11:00:00Z", "c2"));
eq("history: newest first", h2.map((l) => l.id), ["bbbbbb2", "aaaaaa1"]);
eq("history: per character", historyFor(h2, "c1").map((l) => l.id), ["aaaaaa1"]);
eq("history: a repeat replaced", withLine(h2, line("aaaaaa1", "2026-12-05T12:00:00Z")).map((l) => l.id), ["aaaaaa1", "bbbbbb2"]);
let big: VoiceLine[] = [];
for (let i = 0; i < VOICE_HISTORY_MAX + 5; i++) big = withLine(big, line(`line${String(i).padStart(4, "0")}`, `2026-12-05T10:00:${String(i % 60).padStart(2, "0")}Z`));
eq("history: capped", big.length, VOICE_HISTORY_MAX);
eq("history: junk read as []", [readHistory({}), readHistory([{ id: "../x" }, 3]).length], [[], 0]);

// ── the body ──
const CID = "5f0c0f6e-0000-4000-8000-000000000001";
eq("body: the minimum", readSayBody({ characterId: CID.toUpperCase(), text: "  hey you ", preset: "voice_note" }), {
  characterId: CID, voiceId: null, text: "hey you", preset: "voice_note", place: "auto", engine: "auto", spoken: true,
});
eq("body: dry has no place", readSayBody({ characterId: CID, text: "x", preset: "dry", place: "bus" }), {
  characterId: CID, voiceId: null, text: "x", preset: "dry", place: null, engine: "auto", spoken: true,
});
eq("body: a fixed place, v4, no rewrite", readSayBody({ characterId: CID, text: "x", preset: "video", place: "bus", engine: "eleven_v4", spoken: false, voiceId: "abcDEF123" }), {
  characterId: CID, voiceId: "abcDEF123", text: "x", preset: "video", place: "bus", engine: "eleven_v4", spoken: false,
});
eq("body: refusals", [
  readSayBody(null), readSayBody({ characterId: "x", text: "x", preset: "dry" }), readSayBody({ characterId: CID, text: " ", preset: "dry" }),
  readSayBody({ characterId: CID, text: "a".repeat(1501), preset: "dry" }), readSayBody({ characterId: CID, text: "x", preset: "studio" }),
  readSayBody({ characterId: CID, text: "x", preset: "video", place: "handling" }), readSayBody({ characterId: CID, text: "x", preset: "video", place: "moon" }),
  readSayBody({ characterId: CID, text: "x", preset: "dry", engine: "eleven_v2" }), readSayBody({ characterId: CID, text: "x", preset: "dry", spoken: "yes" }),
  readSayBody({ characterId: CID, text: "x", preset: "dry", voiceId: "../x" }),
], [
  { error: "Pick a character." }, { error: "Pick a character." }, { error: "Write what she says." },
  { error: "A line is at most 1,500 characters (this one has 1,501)." }, { error: "Output must be voice_note, video or dry." },
  { error: "Unknown place." }, { error: "Unknown place." }, { error: "Engine must be auto, eleven_v3 or eleven_v4." },
  { error: "spoken must be true or false." }, { error: "That voice isn't one of hers." },
]);
eq("body: exactly 1 500 passes", "error" in readSayBody({ characterId: CID, text: "a".repeat(1500), preset: "dry" }), false);

// ── the error words (never a stack, never a key) ──
eq("errors", [
  voiceFailureOf(new SayError("Unknown place \"x\".", 400, "bad_place")),
  voiceFailureOf(new SayError("No primary rewrite model…", 503, "not_configured")),
  voiceFailureOf(new Error("ELEVENLABS_API_KEY is not configured.")),
  voiceFailureOf(new Error("ElevenLabs 401: invalid api key")),
  voiceFailureOf(new Error("ElevenLabs 429: too many")),
  voiceFailureOf(new Error("ElevenLabs 400: The voice was not found")),
  voiceFailureOf(new Error("boom at /var/task/x.js:1 sk_live_secret")),
], [
  { status: 400, error: "Unknown place \"x\".", code: "bad_place" },
  { status: 503, error: VOICE_REWRITE_MISSING, code: "not_configured" },
  { status: 503, error: "The voices aren't set up on this server yet (ELEVENLABS_API_KEY).", code: "not_configured" },
  { status: 502, error: "ElevenLabs refused Lab's key (HTTP 401).", code: "elevenlabs_refused" },
  { status: 429, error: "ElevenLabs is busy or the quota is used up — try again later.", code: "elevenlabs_busy" },
  { status: 502, error: "ElevenLabs couldn't say the line (HTTP 400): The voice was not found", code: "elevenlabs_failed" },
  { status: 500, error: VOICE_FAILED, code: "failed" },
]);

// ── the places ──
const places = voicePlaces({ "bed-night": ["voices/ambience/bed-night-1.mp3"] });
eq("places: the catalogue has 51 entries, 50 askable (not the phone handling)", [AMBIENCES.length, places.length, places.some((p) => p.id === "handling")], [51, 50, false]);
eq("places: ready from the manifest; auto flag", [places.find((p) => p.id === "bed-night")?.ready, places.find((p) => p.id === "bus")?.ready, places.filter((p) => p.auto).length > 30], [true, false, true]);

// ── the store mode ──
eq("store mode", [
  voiceStoreMode({}), voiceStoreMode({ NODE_ENV: "development" }), voiceStoreMode({ NODE_ENV: "production" }),
  voiceStoreMode({ NODE_ENV: "production", VOICE_STORE: "local" }), voiceStoreMode({ VOICE_STORE: " R2 " }),
], ["local", "local", "r2", "local", "r2"]);
let threw = false;
try { voiceStoreMode({ VOICE_STORE: "s3" }); } catch { threw = true; }
eq("store mode: anything else refused", threw, true);

// ── the engine wiring (pure parts) ──
eq("assignments: her voices in order, a repeat once", assignmentsOf("Anna", ["v2", "v1", "v2"]), { v2: { creators: ["Anna"] }, v1: { creators: ["Anna"] } });
eq("engine env: only the voice names", Object.keys(voiceEnv({ ELEVENLABS_API_KEY: "k", LLM_API_KEY: "x", SUPABASE_SERVICE_ROLE_KEY: "y" })).sort(), [
  "CLAUDE_GATEWAY_TOKEN", "CLAUDE_GATEWAY_URL", "ELEVENLABS_API_KEY", "ELEVENLABS_BASE_URL", "ELEVENLABS_MENU_COLLECTION_ID", "ELEVENLABS_MENU_COLLECTION_NAME",
]);
const av = (model: string, voice_id: string): AgencyVoice => ({ model, market: "US", voice_id, voice_name: voice_id, tags: [], note: null, sample_url: "https://x/y.mp3", updated_at: "" });
const hers = [av("Anna", "a1"), av("Anna", "a2"), av("Anna B", "b1")];
eq("voice pick: default = her first; a chosen one first then its model's others", [pickVoice(hers, null), pickVoice(hers, "a2"), pickVoice(hers, "b1")].map((r) => ("error" in r ? r.error : [r.voice.voice_id, r.ids])), [
  ["a1", ["a1", "a2"]], ["a2", ["a2", "a1"]], ["b1", ["b1"]],
]);
eq("voice pick: not hers / none", [pickVoice(hers, "zz"), pickVoice([], null)], [{ error: "That voice isn't one of hers." }, { error: "She has no agency voice yet — voices are added in the CRM." }]);
eq("line language: en only when clearly English", [lineLangOf("hey babe what are you doing tonight"), lineLangOf("coucou bébé tu fais quoi"), lineLangOf("hey")], ["en", "", ""]);

// ── the mixer: ffmpeg's Duration line, and a real mix on ffmpeg-static (no ffprobe) ──
eq("duration line", [durationOfStderr("  Duration: 00:01:02.50, start: 0"), durationOfStderr("nothing")], [62.5, 0]);
const tmp = await mkdtemp(join(tmpdir(), "voice-golden-"));
try {
  const tone = join(tmp, "tone.mp3");
  const made = spawnSync(ffmpegPath as unknown as string, ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-ac", "1", "-ar", "44100", "-b:a", "128k", tone]);
  eq("a 2 s tone made", made.status, 0);
  const dry = new Uint8Array(readFileSync(tone));
  eq("audioSeconds ≈ 2", Math.abs((await audioSeconds(dry)) - 2) < 0.1, true);
  const mixer = new LabMixer();
  eq("LabMixer.duration reads ffmpeg (no ffprobe)", Math.abs((await mixer.duration(tone)) - 2) < 0.1, true);
  // the bedroom voice note with no ambience imported: phone mic + the room, pre-roll and tail
  const out = await mixer.mix(dry, mixRecipe(FX_BEDROOM, {}, (k) => k, () => 0.5));
  const outSec = await audioSeconds(out);
  eq("a real mix: an MP3, longer than the voice (pre-roll + tail)", [out.byteLength > 1000, outSec > 2.5 && outSec < 5], [true, true]);

  // ── a looped background (2026-12-05: ffmpeg 6.0 froze when a `-stream_loop` layer's atrim ended just before the loop
  // point — parity line 10). The take: a generated 5 s tone. The atrim end placed 0.04–0.20 s before the seam (where 6.0
  // froze) and across several loops; each mix must end, fast, at the expected length. ──
  const take = join(tmp, "take.mp3");
  eq("a 5 s take made", spawnSync(ffmpegPath as unknown as string, ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=220:duration=5", "-ac", "2", "-ar", "44100", "-b:a", "192k", take]).status, 0);
  const takeSec = await mixer.duration(take);
  const loopRecipe = (offset: number) => ({ filter: "smartphone", space: "outside", distance: null, layers: [{ file: take, lufs: -40, offset, loop: true }], handleIn: null, handleOut: null, preRoll: 0.8, tail: 0.7 });
  const loopTotal = mixTotal({ filter: "smartphone", preRoll: 0.8, tail: 0.7, voiceDuration: 2 });
  const offsets = [0.04, 0.08, 0.12, 0.16, 0.2].map((d) => Math.round((takeSec - loopTotal - d) * 1000) / 1000).concat([4.6]);
  const args0 = buildMixArgs({ ...mixInputFromRecipe(loopRecipe(1), "v.mp3", 2, "o.mp3"), layers: [{ file: "l.wav", lufs: -40, offset: 1, loop: true, rendered: true }] });
  eq("a rendered loop layer: no -stream_loop, no -ss, no atrim in the mix; -t = the total", [args0.includes("-stream_loop"), args0.includes("-ss"), /\[1:a\]aformat=sample_rates=44100:channel_layouts=mono,asetpts/.test(args0.join(" ")), args0[args0.lastIndexOf("-t") + 1]], [false, false, true, String(loopTotal)]);
  const longArgs = buildMixArgs({ voice: "v", voiceDuration: 400, out: "o", filter: null, space: null });
  eq("the output cap: -t never above 304 s", [MIX_MAX_OUTPUT_SECONDS, longArgs[longArgs.lastIndexOf("-t") + 1]], [304, "304"]);
  const looped = await Promise.all(offsets.map(async (off) => {
    const t0 = Date.now();
    const o = await mixer.mix(dry, loopRecipe(off)).catch((e: Error) => e);
    return { off, ms: Date.now() - t0, sec: o instanceof Uint8Array ? await audioSeconds(o) : -1 };
  }));
  eq(`looped background: ${offsets.length} mixes end < 20 s, each ≈ ${loopTotal} s`, looped.filter((r) => !(r.ms < 20_000 && Math.abs(r.sec - loopTotal) < 0.1)), []);
  // the CRM's -stream_loop graph on ffmpeg 6.0, for the record (not asserted: it may freeze — killed after 4 s)
  const old = await Promise.all(offsets.map((off) => runBounded(ffmpegPath as unknown as string, buildMixArgs(mixInputFromRecipe(loopRecipe(off), tone, 2, join(tmp, `old-${off}.mp3`))), { timeoutMs: 4000 }).then(() => 0, () => 1)));
  console.log(`info the same recipes with -stream_loop on ffmpeg-static: ${old.reduce<number>((a, b) => a + b, 0)}/${offsets.length} froze (killed)`);

  // ── the timeout is real: SIGKILL of the process group (children too), a clean error, at once ──
  const pidFile = join(tmp, "child.pid");
  const t1 = Date.now();
  const hung = await runBounded("/bin/sh", ["-c", `sleep 30 & echo $! > '${pidFile}'; wait`], { timeoutMs: 300 }).then(() => null, (e: unknown) => e);
  const hungMs = Date.now() - t1;
  let childAlive = true;
  const childPid = Number(readFileSync(pidFile, "utf8").trim());
  for (let i = 0; i < 20 && childAlive; i++) {
    try { process.kill(childPid, 0); await new Promise((r) => setTimeout(r, 50)); } catch { childAlive = false; }
  }
  eq("timeout: a never-ending command rejected with ProcessTimeoutError in < 2 s, its child process killed", [hung instanceof ProcessTimeoutError, hungMs < 2000, childAlive], [true, true, false]);
  const t2 = Date.now();
  const ff = await runBounded(ffmpegPath as unknown as string, ["-nostdin", "-re", "-f", "lavfi", "-i", "anullsrc", "-f", "null", "-"], { timeoutMs: 500 }).then(() => null, (e: unknown) => e);
  eq("timeout: a never-ending ffmpeg killed (ProcessTimeoutError, < 2 s)", [ff instanceof ProcessTimeoutError, Date.now() - t2 < 2000], [true, true]);
  eq("atrimSegments: kept while pts < end, cut at the sample, overlapping loops kept, the first frame past the end closes", atrimSegments([{ pts: 0, n: 100 }, { pts: 100, n: 100 }, { pts: 0, n: 100 }, { pts: 150, n: 100 }, { pts: 441, n: 10 }, { pts: 0, n: 5 }], 0.005), { segments: [[0, 100], [100, 100], [200, 100], [300, 71]], ended: true }); // end 0.005 s = 220.5 → 221 samples (av_rescale rounds half up)

  // ── the local store: atomic update (temp + rename), strict reads, locate = the disk path ──
  const store = new LocalVoiceStore(join(tmp, "store"));
  const key = voiceIndexKey(OWNER);
  await Promise.all(Array.from({ length: 25 }, (_, i) => store.updateJson<VoiceLine[]>(key, (cur) => withLine(cur, line(`conc${String(i).padStart(3, "0")}`, `2026-12-05T10:00:${String(i).padStart(2, "0")}Z`)))));
  eq("local store: 25 concurrent updates, none lost", ((await store.getJson<VoiceLine[]>(key)) ?? []).length, 25);
  const dir = join(tmp, "store", "generations", OWNER, "voice");
  eq("local store: no temp file left", readdirSync(dir).filter((f) => f.endsWith(".tmp")), []);
  await store.putBytes(voiceFileKey(OWNER, "abcdef1"), dry);
  eq("local store: locate = the file on disk", existsSync(store.locate(voiceFileKey(OWNER, "abcdef1"))), true);
  eq("local store: bytes back / missing = null", [((await store.getBytes(voiceFileKey(OWNER, "abcdef1"))) ?? new Uint8Array()).byteLength === dry.byteLength, await store.getBytes("nope.mp3")], [true, null]);
  let bad = false;
  try { store.locate("../../etc/passwd"); } catch { bad = true; }
  eq("local store: a key out of the root refused", bad, true);
  await store.putBytes("broken.json", new TextEncoder().encode("{not json"));
  let strict = false;
  try { await store.updateJson("broken.json", () => ({})); } catch { strict = true; }
  eq("local store: a broken document is never rewritten from empty", [strict, await store.getJson("broken.json")], [true, null]);
} finally {
  await rm(tmp, { recursive: true, force: true });
}

// ── VE-3 / VE-9 (OP5a 2026-12-07): the daily cap before any paid call; a made line is never lost ──
{
  const H = await import("@/lib/voice/history");
  const S = await import("@/lib/voice/sayServer");
  // no network in this block: a call that reaches fetch is a failure (the engine is stubbed, the listing too)
  const realFetch = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = (async () => { fetched++; throw new Error("golden: no network"); }) as typeof fetch;
  const NOW = Date.parse("2026-12-07T20:00:00Z");
  const ago = (h: number) => new Date(NOW - h * 3600_000).toISOString();
  const L = (id: string, by: string, at: string): VoiceLine => ({ id, characterId: "c1", voiceId: "v1", text: "hi", spoken: "hi", preset: "dry", place: null, placeAuto: false, engine: "eleven_v3", chars: 2, seconds: 1, created_at: at, by });
  eq("cap: the default and the env (a whole number ≥ 1, else the default)", [H.voiceDailyLines({}), H.voiceDailyLines({ VOICE_DAILY_LINES: "7" }), H.voiceDailyLines({ VOICE_DAILY_LINES: "0" }), H.voiceDailyLines({ VOICE_DAILY_LINES: "x" }), H.voiceDailyLines({ VOICE_DAILY_LINES: "2.5" })], [50, 7, 50, 50, 50]);
  const two = [L("aaaaaa1", "p1", ago(1)), L("aaaaaa2", "p1", ago(23)), L("aaaaaa3", "p1", ago(25)), L("aaaaaa4", "p2", ago(2))];
  eq("cap: counts this person's lines of the last 24 h only", [H.voiceCapRefusal(two, "p1", NOW, 3), H.voiceCapRefusal(two, "p2", NOW, 1) !== null, H.voiceCapRefusal(two, "p1", NOW, 2) !== null, H.voiceCapRefusal(null, "p1", NOW, 1)], [null, true, true, null]);
  const full = Array.from({ length: H.VOICE_HISTORY_MAX }, (_, i) => L(`full${String(i).padStart(4, "0")}`, i % 2 ? "p1" : "p2", ago(1 + i / 100)));
  const fullOld = [...full.slice(0, -1), L("fullold1", "p2", ago(30))];
  eq("cap: a full history all under 24 h old → refused for everyone (the count can't be exact past it); one older line → counted per person",
    [/200 voice lines/.test(H.voiceCapRefusal(full, "p3", NOW, 1000) ?? ""), H.voiceCapRefusal(fullOld, "p3", NOW, 1000)], [true, null]);

  const tmpCap = await mkdtemp(join(tmpdir(), "voice-cap-"));
  try {
    const ACTOR = "p1";
    const admin = { from: () => { const q: Record<string, unknown> = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { name: "Aria", agency_names: ["aria"] }, error: null }) }; return q; } };
    const listing = async () => ({ voices: [{ model: "aria", market: "", voice_id: "v1", voice_name: "Aria", tags: [], note: null, sample: null } as unknown as AgencyVoice], as_of: "", cached: false, source: "mock" as const });
    let said = 0;
    const sayStub = (async (_e: unknown, input: { prefix: string }) => {
      said++;
      const id = `line${String(said).padStart(4, "0")}`;
      return { audioKey: `${input.prefix}/${id}.mp3`, audio: new Uint8Array([1, 2, 3]), said: "hi there", written: "hi there", spoken: null, spokenBy: null, voiceId: "v1", voiceName: "Aria", engine: { choice: "auto", used: "eleven_v3", auto: null }, settings: {}, effects: null, preset: "dry", place: null, placeAuto: false, sceneBy: null, effectsFailed: false, dryKey: null, notice: null, chars: 8 };
    }) as unknown as NonNullable<Parameters<typeof S.sayForCharacter>[0]["say"]>;
    const body = { characterId: "11111111-2222-4333-8444-555555555555", voiceId: null, text: "hi there", preset: "dry" as const, place: null, engine: "auto" as const, spoken: false };
    const env = { ELEVENLABS_API_KEY: "golden-not-a-key", VOICE_DAILY_LINES: "2" };
    const store = new LocalVoiceStore(join(tmpCap, "store"));
    const run = (st: typeof store) => S.sayForCharacter({ admin: admin as never, store: st, ownerId: OWNER, actorId: ACTOR, body, env, say: sayStub, agencyVoices: listing as never, now: () => NOW });
    const a = await run(store).then((x) => x, (e: unknown) => e);
    const b = await run(store).then((x) => x, (e: unknown) => e);
    eq("say under the cap (2): two lines made, the engine called twice, both in the history", [said, (a as { id?: string }).id, (b as { id?: string }).id, ((await store.getJson<VoiceLine[]>(voiceIndexKey(OWNER))) ?? []).length], [2, "line0001", "line0002", 2]);
    const c = await run(store).then(() => null, (e: unknown) => e as { status?: number; code?: string; message?: string });
    eq("say at the cap: 429 voice_daily_cap with words, the engine NOT called", [c?.status, c?.code, /daily limit is 2/.test(c?.message ?? ""), said], [429, "voice_daily_cap", true, 2]);
    // the history write fails every time: the line is still answered, with the warning
    const storeB = new LocalVoiceStore(join(tmpCap, "storeB"));
    const brokenB = Object.assign(Object.create(Object.getPrototypeOf(storeB)), storeB, { updateJson: async () => { throw new Error("golden: the store is down"); } }) as typeof storeB;
    const t0 = Date.now();
    const d = await run(brokenB).then((x) => x, (e: unknown) => e);
    eq("say whose history write throws (3 tries): the line is answered anyway, with the warning, the engine called once", [(d as { id?: string }).id, (d as { warning?: string }).warning === S.VOICE_INDEX_LOST, said, Date.now() - t0 < 3000], ["line0003", true, 3, true]);
    eq("no network reached", fetched, 0);
  } finally {
    globalThis.fetch = realFetch;
    await rm(tmpCap, { recursive: true, force: true });
  }
}

// ── the routes and the config (their source) ──
const src = (p: string) => readFileSync(p, "utf8");
// CV1 REPIN (2026-12-20): GET /api/voice/history went with the character tab's "Make her say" (the Voice tab is the CRM's
// marketing studio now: /api/crm-voices, scripts/crm-voices-golden.mts); was ["say", "history", "places", "file/[id]"]
for (const r of ["say", "places", "file/[id]"]) {
  const s = src(`src/app/api/voice/${r}/route.ts`);
  eq(`route ${r}: the RV gate first`, /const \{ user, refusal \} = await requireVoiceUser\(\);\s*if \(!user\) return refusal;/.test(s), true);
}
eq("route say: maxDuration 300, POST only", [/export const maxDuration = 300;/.test(src("src/app/api/voice/say/route.ts")), /export async function GET/.test(src("src/app/api/voice/say/route.ts"))], [true, false]);
const gate = src("src/lib/voice/routeGate.ts");
// repinned RV-OWN 12-12: RV_PREVIEW_EMAILS is read in ownerGate.ts now (the list OR an agency owner seat)
const ownerGate = src("src/lib/voice/ownerGate.ts");
eq("the gate: requireActiveUser, RV_PREVIEW_EMAILS, 404 not_found", [/await requireActiveUser\(\)/.test(gate), /await rvAllowedFor\(user\.email, user\.actorId\)/.test(gate) && /process\.env\.RV_PREVIEW_EMAILS/.test(ownerGate), /\{ error: "not_found" \}, \{ status: 404 \}/.test(gate)], [true, true, true]);
eq("owner gate: a client login is off before any seat read", /if \(!e \|\| isClientEmail\(e, domains\)\) return false;\s+return agencyOwner/.test(ownerGate), true);
const tv = src("src/app/api/trending/voices/route.ts");
// OP5a A4 REPIN (2026-12-07): a client account is answered 200 { off: true, voices: [] } (no listing read) instead of a 404
// that turned red in every Characters load's console; was `return NextResponse.json({ error: "not_found" }, { status: 404 })`
eq("trending/voices: client accounts answered VOICES_OFF (200, no listing read) right after the session gate", /if \(!user\) return refusal;\s*if \(isClientEmail\(user\.email, clientDomains\(BRAND\.clientEmailDomain\)\)\) return NextResponse\.json\(VOICES_OFF, \{ headers: \{ "Cache-Control": "private, no-store" \} \}\);/.test(tv), true);
{
  const G = await import("@/lib/voice/gate");
  const hook = src("src/components/characters/useAgencyVoices.ts");
  eq("voices off: the body and its reader; the hook keeps no flag past the account (sign-in/out never reload the page)", [G.VOICES_OFF.off, G.VOICES_OFF.voices.length, G.voicesOff(G.VOICES_OFF), G.voicesOff({ voices: [] }), G.voicesOff(null),
    /\blet off\b/.test(hook)], [true, 0, true, false, false, false]);
}
eq("next.config: /api/voice ships ffmpeg", /"\/api\/voice": \["\.\/node_modules\/ffmpeg-static\/ffmpeg"\]/.test(src("next.config.ts")), true);
eq(".gitignore: the local store", /^\/\.voice-store\/$/m.test(src(".gitignore")), true);
const vendored = readdirSync("src/lib/voice-engine", { recursive: true }).map(String).filter((f) => f.endsWith(".ts"));
eq("vendored engine: no .ts import left", vendored.filter((f) => /from "\.{1,2}\/[^"]*\.ts"/.test(src(`src/lib/voice-engine/${f}`))), []);

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);
