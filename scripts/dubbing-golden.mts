// Dubbing golden (DB1 → DB2, 2026-12-12 — docs/changes/2026-12-12-dubbing.md): the Dubbing v2 languages, the price,
// the link labels of the history, the body check, the project's form, the status words (v2 and v1), the history, the
// error words, the client's answers, the server's start / refresh / remove on a memory store with a fake ElevenLabs and
// fake video work (no network, no ffmpeg, nothing paid) — a v1 dub of the history included —, and the routes' source
// (the RV gate first, 404 off it).   npm run dubbing:golden
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ffmpegPath from "ffmpeg-static";
import { FsStore, MemoryStore } from "@/lib/voice-engine/store/fs-store";
import { storageBase } from "@/lib/brand";
import { DEFAULT_DUB_TARGET, DUB_LANGUAGES, DUB_SOURCE_LANGUAGES, DUB_TARGET_LANGUAGES, ELEVENLABS_DUB_ORDER, dubLanguageGroups, dubLanguageName, isDubLanguage, isDubSourceLanguage } from "@/lib/dubbing/languages";
import {
  DUB_HISTORY_MAX,
  DUB_MODEL,
  DUB_SIMILARITY_API_DEFAULT,
  DUB_SIMILARITY_DEFAULT,
  DUB_WORDS,
  dubErrorWords,
  dubExtOf,
  dubFailureOf,
  dubFileKey,
  dubFilename,
  dubIndexKey,
  dubLanguageBodyOf,
  dubProjectFormOf,
  dubStateOf,
  dubV2StateOf,
  findDub,
  isDubId,
  isWholeVideo,
  linkKindOf,
  patchDub,
  readDubBody,
  readDubs,
  withDub,
  withoutDub,
  type DubItem,
  type DubRequest,
} from "@/lib/dubbing/model";
import { DUB_CREDIT_USD, DUB_V2_CREDITS_PER_SEC, dubCredits, dubMoney, dubPartSeconds, dubPriceOf, dubPriceText, dubUsd } from "@/lib/dubbing/price";
import { dubView } from "@/lib/dubbing/view";
import { ElevenDubbing, elLanguageOf, elProjectOf, elRefusalText } from "@/lib/dubbing/eleven";
import { dubDemuxerOf, dubPartKey, layDubbedTrack } from "@/lib/dubbing/media";
import { DubNotFound, listDubs, refreshDub, removeDub, startDub, type DubMedia } from "@/lib/dubbing/server";

process.env.VOICE_STORE = "local"; // the server's copy goes through the store given (a MemoryStore here)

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
const src = (p: string) => readFileSync(p, "utf8");

// ── the languages (Dubbing v2's BCP-47 tags) ──
eq("languages: unique tags, a base tag or a listed dialect", [new Set(DUB_LANGUAGES.map((l) => l.code)).size === DUB_LANGUAGES.length, DUB_LANGUAGES.every((l) => /^[a-z]{2,3}(-[A-Z]{2})?$/.test(l.code))], [true, true]);
eq("languages: 108 tags (94 languages + 14 dialects)", [DUB_LANGUAGES.length, DUB_SOURCE_LANGUAGES.length], [108, 94]);
eq("languages: A–Z by name", DUB_LANGUAGES.map((l) => l.name).join("|"), [...DUB_LANGUAGES].map((l) => l.name).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())).join("|"));
eq("languages: ElevenLabs' order is all real tags, no repeat; the default = American English", [ELEVENLABS_DUB_ORDER.every(isDubLanguage) && new Set(ELEVENLABS_DUB_ORDER).size === ELEVENLABS_DUB_ORDER.length, DEFAULT_DUB_TARGET, dubLanguageName(DEFAULT_DUB_TARGET)], [true, "en-US", "American English"]);
eq("languages: es, en-US, es-MX, pt-BR in; ES, en-us, de-AT, auto, '' out", [isDubLanguage("es"), isDubLanguage("en-US"), isDubLanguage("es-MX"), isDubLanguage("pt-BR"), isDubLanguage("ES"), isDubLanguage("en-us"), isDubLanguage("de-AT"), isDubLanguage("auto"), isDubLanguage("")], [true, true, true, true, false, false, false, false, false]);
eq("source languages: base tags only", [isDubSourceLanguage("en"), isDubSourceLanguage("en-US"), isDubSourceLanguage("auto")], [true, false, false]);
eq("language names (a v1 tag v2 lacks → its English name)", [dubLanguageName("es"), dubLanguageName("auto"), dubLanguageName(null), dubLanguageName("pt-BR"), dubLanguageName("ast"), dubLanguageName("xx-QQ")], ["Spanish", "Auto-detect", "Auto-detect", "Brazilian Portuguese", "Asturian", "XX-QQ"]);
eq("menu groups: target = one flat list of all 108; source = All base", [dubLanguageGroups().map((g) => [g.group, g.items.length]), dubLanguageGroups("source").map((g) => [g.group, g.items.length])], [[["All languages", DUB_LANGUAGES.length]], [["All languages", 94]]]);
eq("target menu: ElevenLabs' order (103 of their 104, Tagalog unmapped), then ours they lack A–Z", [ELEVENLABS_DUB_ORDER.length, DUB_TARGET_LANGUAGES.slice(0, 12).map((l) => l.code).join(" "), DUB_TARGET_LANGUAGES.slice(-5).map((l) => l.code).join(" "), new Set(DUB_TARGET_LANGUAGES.map((l) => l.code)).size], [103, "en-US en-AU en-CA en-GB af ak sq am ar ar-EG hy as", "en fil fr pt es", 108]);
eq("target menu: dialects follow their language in the site's order", ["fr-FR fr-CA", "pt-PT pt-BR", "es-ES es-AR es-CL es-MX"].map((run) => DUB_TARGET_LANGUAGES.map((l) => l.code).join(" ").includes(run)), [true, true, true]);

// ── the price ──
eq("price: 225 credits a second, the plan's credit value", [DUB_V2_CREDITS_PER_SEC, DUB_CREDIT_USD.toFixed(8)], [225, (22 / 121000).toFixed(8)]);
eq("price: the measured dub (17.53 s → 3,937 credits on the site) within 0.2 %", Math.abs(dubCredits(17.53) - 3937) / 3937 < 0.002, true);
eq("price: 10 s", [dubPriceOf(10).credits, dubMoney(dubPriceOf(10).usd), dubPriceText(dubPriceOf(10), true), dubPriceText(dubPriceOf(60), false)], [2250, "$0.41", "≈ 2,250 credits · $0.41", "13,500 credits · $2.45"]);
eq("price: the part From / To", [dubPartSeconds(30, null, null), dubPartSeconds(30, 5, null), dubPartSeconds(30, 5, 15), dubPartSeconds(30, 5, 99), dubPartSeconds(null, 5, 15), dubPartSeconds(null, 5, null), dubPartSeconds(30, 40, null)], [30, 25, 10, 25, 10, null, null]);
eq("money form", [dubMoney(2.4545), dubMoney(0.041), dubMoney(0.004)], ["$2.45", "$0.041", "$0.004"]);

// ── the link (the history's v1 labels) ──
eq("link sites", [
  linkKindOf("https://www.youtube.com/watch?v=abc"),
  linkKindOf("https://youtu.be/abc"),
  linkKindOf("https://www.tiktok.com/@a/video/1"),
  linkKindOf("https://www.instagram.com/reel/abc/"),
  linkKindOf("https://x.com/a/status/1"),
  linkKindOf("https://storage.ascensuslab.com/uploads/u/1.mp4"),
], ["youtube", "youtube", "tiktok", "instagram", "x", "file"]);
eq("not links", [linkKindOf("hello"), linkKindOf("ftp://a.com/x.mp4"), linkKindOf("javascript:alert(1)"), linkKindOf(""), linkKindOf("https://u:p@a.com/x"), linkKindOf(42)], [null, null, null, null, null, null]);

// ── the body ──
const upUrl = `${storageBase()}/uploads/u1/1-ab.mp4`;
const okUp = readDubBody({ source: { kind: "upload", url: upUrl, filename: "My clip.mp4" }, target: "en-US", durationSec: 17.53 });
eq("body: an upload with the site's defaults", okUp, {
  source: { kind: "upload", url: upUrl, filename: "My clip.mp4" },
  target: "en-US",
  sourceLang: "auto",
  similarity: 10,
  start: null,
  end: null,
  durationSec: 17.53,
  name: "My clip.mp4",
});
const up = readDubBody({ source: { kind: "upload", url: upUrl, filename: "My clip.mp4" }, target: "fr", sourceLang: "en", similarity: 3, start: "3", end: 12.7, durationSec: "x" });
eq("body: every option", up, {
  source: { kind: "upload", url: upUrl, filename: "My clip.mp4" },
  target: "fr",
  sourceLang: "en",
  similarity: 3,
  start: 3,
  end: 12,
  durationSec: null,
  name: "My clip.mp4",
});
eq("body: a link is refused in words (v2 dubs an upload)", readDubBody({ source: { kind: "link", url: "https://youtu.be/abc" }, target: "es" }), { error: DUB_WORDS.uploadOnly });
const up2 = (extra: Record<string, unknown>) => readDubBody({ source: { kind: "upload", url: upUrl }, target: "es", ...extra });
const refusals = [
  readDubBody(null),
  readDubBody({ target: "es" }),
  readDubBody({ source: { kind: "upload", url: "https://evil.com/a.mp4" }, target: "es" }),
  up2({ target: "xx" }),
  up2({ sourceLang: "zz" }),
  up2({ sourceLang: "en-US" }),
  up2({ sourceLang: "es" }),
  up2({ similarity: 11 }),
  up2({ similarity: 2.5 }),
  up2({ start: -1 }),
  up2({ start: 10, end: 5 }),
  up2({ start: 40, durationSec: 30 }),
];
eq("body: every refusal is a sentence", refusals.map((r) => "error" in r && typeof r.error === "string" && r.error.length > 10), refusals.map(() => true));
eq("body: en → en-US (a dialect) is allowed", "error" in up2({ target: "en-US", sourceLang: "en" }), false);
eq("body: the name is cleaned and capped", (up2({ name: "  a\u0000b   c " + "x".repeat(200) }) as DubRequest).name.length, 80);
eq("body: whole video", [isWholeVideo(okUp as DubRequest), isWholeVideo(up as DubRequest), isWholeVideo({ start: 0, end: null })], [true, false, true]);

// ── the form (POST /v1/dubbing/project) ──
eq("form: the site's defaults (auto source → no source_language; similarity 10 → the target goes in the language call, with it)", [dubProjectFormOf(okUp as DubRequest, upUrl), dubLanguageBodyOf(okUp as DubRequest)], [
  [
    ["source_url", upUrl],
    ["model_id", "dubbing_v2"],
    ["reference", "My clip.mp4"],
  ],
  { target_language: "en-US", voice_settings: { cloning_strength: 10 } },
]);
const at7 = up2({ similarity: 7 }) as DubRequest;
eq("form: similarity 7 (ElevenLabs' own default) → the target rides along the create, no language call", [dubProjectFormOf(at7, upUrl).at(-1), dubLanguageBodyOf(at7)], [["target_language", "es"], null]);
eq("form: a chosen source; another similarity → the target goes in the language call", [dubProjectFormOf(up as DubRequest, "https://cut").slice(3), dubLanguageBodyOf(up as DubRequest)], [
  [["source_language", "en"]],
  { target_language: "fr", voice_settings: { cloning_strength: 3 } },
]);
eq("model + similarity constants (the Lab's default = the site's 10; ElevenLabs' own = 7)", [DUB_MODEL, DUB_SIMILARITY_DEFAULT, DUB_SIMILARITY_API_DEFAULT], ["dubbing_v2", 10, 7]);

// ── the status ──
eq("v1 status words", [dubStateOf("dubbed"), dubStateOf("failed"), dubStateOf("dubbing"), dubStateOf("queued"), dubStateOf(""), dubStateOf("cloning", "boom"), dubStateOf("dubbing", "partial")], ["done", "failed", "working", "working", "working", "failed", "working"]);
eq("v2 status words", [dubV2StateOf("queued", null), dubV2StateOf("preparing", "queued"), dubV2StateOf("ready", "processing"), dubV2StateOf("ready", "completed"), dubV2StateOf("ready", "stale"), dubV2StateOf("failed", null), dubV2StateOf("ready", "failed")], ["working", "working", "working", "done", "done", "failed", "failed"]);
eq("file type", [dubExtOf("video/mp4"), dubExtOf("audio/mpeg"), dubExtOf(null)], ["mp4", "mp3", "mp4"]);

// ── the history ──
const item = (id: string, at: string, extra: Partial<DubItem> = {}): DubItem => ({
  id,
  name: "n",
  source: { kind: "link", url: "https://youtu.be/a", site: "youtube" },
  sourceLang: "auto",
  detectedLang: null,
  target: "es",
  options: { speakers: 0, keepBackground: true, highestResolution: false, watermark: false, start: null, end: null },
  state: "working",
  status: "dubbing",
  error: null,
  expectedSec: 30,
  durationSec: null,
  ext: null,
  created_at: at,
  finished_at: null,
  by: "actor",
  ...extra,
});
const h1 = withDub(null, item("aaaaaa1", "2026-12-12T10:00:00Z"));
const h2 = withDub(h1, item("bbbbbb2", "2026-12-12T11:00:00Z"));
eq("history: newest first, a repeat replaced", withDub(h2, item("aaaaaa1", "2026-12-12T10:00:00Z", { name: "again" })).map((d) => [d.id, d.name]), [["bbbbbb2", "n"], ["aaaaaa1", "again"]]);
eq("history: bad rows dropped", readDubs([{ id: "x" }, null, 3, ...h2]).length, 2);
eq("history: not an array → []", readDubs({ a: 1 }), []);
eq("history: capped", withDub(Array.from({ length: DUB_HISTORY_MAX + 5 }, (_, i) => item(`id${String(i).padStart(5, "0")}`, `2026-01-01T00:00:${String(i % 60).padStart(2, "0")}Z`)), item("newest1", "2027-01-01T00:00:00Z")).length, DUB_HISTORY_MAX);
eq("history: patch / without / find", [patchDub(h2, "aaaaaa1", { state: "done" }).find((d) => d.id === "aaaaaa1")?.state, withoutDub(h2, "aaaaaa1").map((d) => d.id), findDub(h2, "zzzzzz9")], ["done", ["bbbbbb2"], null]);
eq("keys", [dubIndexKey("u-1"), dubFileKey("u/../x", "abcdef", "mp4"), isDubId("abc_DEF-123"), isDubId("proj_01KABCDEF"), isDubId("../x"), isDubId("ab")], ["generations/u-1/dubbing/index.json", "generations/u____x/dubbing/abcdef.mp4", true, true, false, false]);
eq("file name", [dubFilename({ name: "My clip.mp4", target: "es", ext: "mp4", id: "x" }), dubFilename({ name: "\"a/b\"", target: "en-US", ext: null, id: "x" })], ["My clip - es.mp4", "a b - en-US.mp4"]);
eq("view: the file only once done and copied", [dubView(item("aaaaaa1", "t")).fileUrl, dubView(item("aaaaaa1", "t", { state: "done", ext: "mp4" })).downloadUrl], [null, "/api/voice/dubbing/aaaaaa1/file?download=1"]);

// ── the error words ──
eq("failures", [
  dubFailureOf(new Error("ELEVENLABS_API_KEY is not configured.")).code,
  dubFailureOf(new Error("ElevenLabs 401 [quota_exceeded]: This request exceeds your quota of 100.")).code,
  dubFailureOf(new Error("ElevenLabs 401 [invalid_api_key]: Invalid API key")).code,
  dubFailureOf(new Error("ElevenLabs 401 [missing_permissions]: The API key you used is missing the permission dubbing_write to execute this operation.")).code,
  dubFailureOf(new Error("ElevenLabs 429: busy")).code,
  dubFailureOf(new Error("ElevenLabs 400: The file duration is longer than the maximum allowed of 45 minutes")).code,
  dubFailureOf(new Error("ElevenLabs 400: Could not download the video from the url")).code,
  dubFailureOf(new Error("ElevenLabs 500: oops")).code,
  dubFailureOf(new Error("ElevenLabs did not answer in 110s.")).code,
  dubFailureOf(new Error("something else")).code,
], ["not_configured", "quota", "elevenlabs_refused", "missing_permissions", "elevenlabs_busy", "too_long", "unsupported_link", "elevenlabs_failed", "elevenlabs_timeout", "failed"]);
eq("failure status (quota)", dubFailureOf(new Error("ElevenLabs 401 [quota_exceeded]: x")).status, 402);
eq("a failed dub's words", [dubErrorWords(null), dubErrorWords("Insufficient credits"), dubErrorWords("weird")], [DUB_WORDS.failed, DUB_WORDS.quota, "ElevenLabs couldn't dub it: weird"]);
eq("ElevenLabs refusal bodies", [
  elRefusalText(JSON.stringify({ detail: { status: "quota_exceeded", message: "no credits" } })),
  elRefusalText(JSON.stringify({ detail: [{ msg: "field required" }, { msg: "bad" }] })),
  elRefusalText(JSON.stringify({ detail: "plain" })),
  elRefusalText("<html>"),
], [{ code: "quota_exceeded", message: "no credits" }, { code: null, message: "field required; bad" }, { code: null, message: "plain" }, { code: null, message: "<html>" }]);
eq("v2 answers read", [
  elProjectOf({ project_id: "proj_A", status: "ready", source_language: "en", media: { duration_s: 10.02, has_video: true }, language_ids: ["lang_1"], error: null }, "x"),
  elLanguageOf({ language_id: "lang_1", target_language: "es", status: "completed", outputs: { lossless_audio: "https://cdn.el/a.flac", subtitles: null } }, "x"),
  elLanguageOf({ status: "queued", outputs: { lossless_audio: "http://insecure/a.flac" } }, "lang_2").lossless_audio,
], [
  { project_id: "proj_A", status: "ready", source_language: "en", media: { duration_s: 10.02, has_video: true }, language_ids: ["lang_1"], error: null },
  { language_id: "lang_1", target_language: "es", status: "completed", lossless_audio: "https://cdn.el/a.flac", error: null },
  null,
]);

// ── the server, on a memory store, a fake ElevenLabs and fake video work ──
type Call = { method: string; path: string; form?: Record<string, string>; json?: unknown; key?: string };
const calls: Call[] = [];
let projStatus = "preparing";
let langStatus = "queued";
let deleteAnswer = 200;
let transcriptAnswer = 200;
const fakeFetch = async (url: string, init?: RequestInit): Promise<Response> => {
  const u = new URL(url);
  const method = (init?.method ?? "GET").toUpperCase();
  const key = ((init?.headers as Record<string, string>) ?? {})["xi-api-key"];
  const form = init?.body instanceof FormData ? Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, String(v)])) : undefined;
  const json = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
  calls.push({ method, path: u.host === "cdn.el" ? `cdn:${u.pathname}` : u.pathname, form, json, key });
  if (u.host === "cdn.el") return new Response(new Uint8Array([9, 9]), { headers: { "content-type": "audio/flac" } });
  if (method === "POST" && u.pathname === "/v1/dubbing/project") return Response.json({ project_id: "proj_TEST01", status: "queued", language_ids: form?.target_language ? ["lang_A"] : [], revision: 0, created_at: "t", updated_at: "t" });
  if (method === "POST" && u.pathname === "/v1/dubbing/project/proj_TEST01/language") return Response.json({ language_id: "lang_B", project_id: "proj_TEST01", target_language: json?.target_language, status: "queued" });
  if (method === "GET" && u.pathname === "/v1/dubbing/project/proj_TEST01") return Response.json({ project_id: "proj_TEST01", status: projStatus, source_language: null, media: { duration_s: 10.02, has_video: true }, language_ids: ["lang_A"], error: projStatus === "failed" ? { code: "source_unreadable", message: "Could not download the source", retryable: false } : null });
  if (method === "GET" && u.pathname === "/v1/dubbing/project/proj_TEST01/transcript") return transcriptAnswer === 200 ? Response.json({ language: "es", segments: [], revision: 0 }) : Response.json({ detail: "nope" }, { status: transcriptAnswer });
  if (method === "GET" && /^\/v1\/dubbing\/project\/proj_TEST01\/language\/lang_[AB]$/.test(u.pathname)) return Response.json({ language_id: u.pathname.slice(-6), target_language: "en-US", status: langStatus, outputs: langStatus === "completed" ? { lossless_audio: "https://cdn.el/a.flac?sig=1", subtitles: null } : null });
  if (method === "GET" && u.pathname === "/v1/dubbing/dub_V1OLD") return Response.json({ dubbing_id: "dub_V1OLD", status: "dubbed", source_language: "en", target_languages: ["es"], media_metadata: { content_type: "video/mp4", duration: 13.4 }, error: null });
  if (method === "GET" && u.pathname === "/v1/dubbing/dub_V1OLD/audio/es") return new Response(new Uint8Array([1, 2, 3, 4]), { headers: { "content-type": "video/mp4" } });
  if (method === "DELETE") return deleteAnswer === 200 ? Response.json({ status: "ok" }) : Response.json({ detail: { status: "not_found", message: "gone" } }, { status: 404 });
  return Response.json({ detail: "unexpected" }, { status: 500 });
};
const el = new ElevenDubbing({ apiKey: "test-key", baseUrl: "https://el.test", fetch: fakeFetch });
const store = new MemoryStore();
const at = () => new Date("2026-12-12T12:00:00Z");
const media: { cuts: unknown[]; lays: { videoUrl: string; hasVideo: boolean; track: number[] }[] } = { cuts: [], lays: [] };
const tmpOut = join(tmpdir(), `dub-golden-${process.pid}.mp4`);
const fakeMedia: DubMedia = {
  cutPart: async (o) => {
    media.cuts.push(o);
    return { url: `${storageBase()}/uploads/owner-1/dubpart-x.mp4`, seconds: 9 };
  },
  layDubbedTrack: async (o) => {
    media.lays.push({ videoUrl: o.videoUrl, hasVideo: o.hasVideo, track: [...readFileSync(o.trackPath)] });
    writeFileSync(tmpOut, Buffer.from([7, 7, 7]));
    return { path: tmpOut, ext: "mp4" };
  },
};

const made = await startDub({ store, ownerId: "owner-1", actorId: "actor-1", req: okUp as DubRequest, el, media: fakeMedia, now: at });
eq("start: POST /v1/dubbing/project (v2, the upload itself, the key; no cut) then the language at similarity 10", [calls.map((c) => `${c.method} ${c.path}`), calls[0].form?.model_id, calls[0].form?.target_language, calls[0].form?.source_url, "source_language" in (calls[0].form ?? {}), calls[0].key, calls[1].json, media.cuts.length], [["POST /v1/dubbing/project", "POST /v1/dubbing/project/proj_TEST01/language"], "dubbing_v2", undefined, upUrl, false, "test-key", { target_language: "en-US", voice_settings: { cloning_strength: 10 } }, 0]);
eq("start: filed in front, working, v2, its estimate from the browser's length", [made.id, made.engine, made.languageId, made.state, made.price, (await listDubs(store, "owner-1")).map((d) => d.id)], ["proj_TEST01", "v2", "lang_B", "working", { credits: 3944, usd: dubUsd(3944), estimated: true }, ["proj_TEST01"]]);
eq("another account sees none of it", await listDubs(store, "owner-2"), []);

const still = await refreshDub({ store, ownerId: "owner-1", id: "proj_TEST01", el, media: fakeMedia, now: at });
eq("refresh while preparing: working, the language asked, nothing laid; ElevenLabs' length re-prices; no language detected yet (transcript not asked)", [still.state, still.status, still.ext, still.detectedLang, still.durationSec, still.price?.credits, media.lays.length, calls.some((c) => c.path.endsWith("/transcript"))], ["working", "queued", null, null, 10.02, dubCredits(10.02), 0, false]);

projStatus = "ready";
langStatus = "completed";
const done = await refreshDub({ store, ownerId: "owner-1", id: "proj_TEST01", el, media: fakeMedia, now: at });
const flac = calls.find((c) => c.path.startsWith("cdn:"));
eq("refresh once completed: the FLAC fetched without the key, laid on the upload, stored", [done.state, done.ext, flac?.key, media.lays, [...(store.files.get(dubFileKey("owner-1", "proj_TEST01", "mp4")) ?? [])], done.price?.estimated], ["done", "mp4", undefined, [{ videoUrl: upUrl, hasVideo: true, track: [9, 9] }], [7, 7, 7], true]);
eq("the laid temp file is removed", existsSync(tmpOut), false);
eq("auto-detect: the project's source_language is null, the source transcript's language fills detectedLang (read once)", [done.detectedLang, calls.filter((c) => c.path === "/v1/dubbing/project/proj_TEST01/transcript").length], ["es", 1]);
const n = calls.length;
await refreshDub({ store, ownerId: "owner-1", id: "proj_TEST01", el, media: fakeMedia, now: at });
eq("refresh when done: answered from the history (no call)", calls.length, n);

let refused = "";
try {
  await refreshDub({ store, ownerId: "owner-2", id: "proj_TEST01", el });
} catch (e) {
  refused = e instanceof DubNotFound ? "not found" : String(e);
}
eq("another account's dub: not found, ElevenLabs never asked", [refused, calls.length], ["not found", n]);

deleteAnswer = 404; // already gone at ElevenLabs = fine
await removeDub({ store, ownerId: "owner-1", id: "proj_TEST01", el });
eq("remove: DELETE the project, out of the list, the local copy deleted", [calls.at(-1)?.method, calls.at(-1)?.path, await listDubs(store, "owner-1"), store.files.has(dubFileKey("owner-1", "proj_TEST01", "mp4"))], ["DELETE", "/v1/dubbing/project/proj_TEST01", [], false]);

// a part (From / To) + a similarity off the default
calls.length = 0;
const part = await startDub({ store, ownerId: "owner-1", actorId: "actor-1", req: up as DubRequest, el, media: fakeMedia, now: at });
eq("a part: cut first, ElevenLabs given the cut; the language added with the similarity; priced on the cut's length", [
  media.cuts,
  calls.map((c) => `${c.method} ${c.path}`),
  calls[0].form?.source_url,
  "target_language" in (calls[0].form ?? {}),
  calls[1].json,
  part.languageId,
  part.partUrl,
  part.price?.credits,
], [
  [{ ownerId: "owner-1", url: upUrl, start: 3, end: 12 }],
  ["POST /v1/dubbing/project", "POST /v1/dubbing/project/proj_TEST01/language"],
  `${storageBase()}/uploads/owner-1/dubpart-x.mp4`,
  false,
  { target_language: "fr", voice_settings: { cloning_strength: 3 } },
  "lang_B",
  `${storageBase()}/uploads/owner-1/dubpart-x.mp4`,
  2025,
]);
await removeDub({ store, ownerId: "owner-1", id: "proj_TEST01", el });

// the transcript refused: the dub still finishes, the language stays unknown
transcriptAnswer = 403;
await startDub({ store, ownerId: "owner-1", actorId: "actor-1", req: okUp as DubRequest, el, media: fakeMedia, now: at });
const noLang = await refreshDub({ store, ownerId: "owner-1", id: "proj_TEST01", el, media: fakeMedia, now: at });
eq("auto-detect: a refused transcript never stops the dub (language unknown)", [noLang.state, noLang.detectedLang], ["done", null]);
await removeDub({ store, ownerId: "owner-1", id: "proj_TEST01", el });
transcriptAnswer = 200;

// a failed project
projStatus = "failed";
await startDub({ store, ownerId: "owner-1", actorId: "actor-1", req: okUp as DubRequest, el, media: fakeMedia, now: at });
const bad = await refreshDub({ store, ownerId: "owner-1", id: "proj_TEST01", el, media: fakeMedia, now: at });
eq("a failed dub: failed, in words", [bad.state, bad.error], ["failed", DUB_WORDS.badLink]);

// a Dubbing v1 dub of the history: still followed, copied and deleted the v1 way
calls.length = 0;
await store.updateJson<unknown>(dubIndexKey("owner-1"), (cur) => withDub(cur, item("dub_V1OLD", "2026-12-12T09:00:00Z")));
const old = await refreshDub({ store, ownerId: "owner-1", id: "dub_V1OLD", el, media: fakeMedia, now: at });
eq("v1 dub: refreshed through /v1/dubbing, its MP4 copied", [old.state, old.ext, calls.map((c) => c.path), [...(store.files.get(dubFileKey("owner-1", "dub_V1OLD", "mp4")) ?? [])]], ["done", "mp4", ["/v1/dubbing/dub_V1OLD", "/v1/dubbing/dub_V1OLD/audio/es"], [1, 2, 3, 4]]);
deleteAnswer = 200;
await removeDub({ store, ownerId: "owner-1", id: "dub_V1OLD", el });
eq("v1 dub: deleted through DELETE /v1/dubbing/{id}", [calls.at(-1)?.method, calls.at(-1)?.path], ["DELETE", "/v1/dubbing/dub_V1OLD"]);

// a refusal at the start files nothing; no key → nothing cut, nothing sent
const refusing = new ElevenDubbing({ apiKey: "k", baseUrl: "https://el.test", fetch: async () => Response.json({ detail: { status: "quota_exceeded", message: "This request exceeds your quota" } }, { status: 401 }) });
const s2 = new MemoryStore();
let code = "";
try {
  await startDub({ store: s2, ownerId: "o", actorId: "a", req: okUp as DubRequest, el: refusing, media: fakeMedia });
} catch (e) {
  code = dubFailureOf(e).code;
}
eq("a refused start: quota, nothing filed", [code, await listDubs(s2, "o")], ["quota", []]);
let nokey = "";
const cutsBefore = media.cuts.length;
try {
  await startDub({ store: s2, ownerId: "o", actorId: "a", req: up as DubRequest, el: new ElevenDubbing({ apiKey: "", fetch: fakeFetch }), media: fakeMedia });
} catch (e) {
  nokey = dubFailureOf(e).code;
}
eq("no key: not_configured, nothing cut", [nokey, media.cuts.length - cutsBefore], ["not_configured", 0]);
eq("media: the demuxer is forced from the extension", [dubDemuxerOf("https://s/a.mp4"), dubDemuxerOf("https://s/a.MOV?x=1"), dubDemuxerOf("https://s/a.webm"), dubDemuxerOf("https://s/a")], ["mov,mp4,m4a,3gp,3g2,mj2", "mov,mp4,m4a,3gp,3g2,mj2", "matroska,webm", "mov,mp4,m4a,3gp,3g2,mj2"]);
eq("media: the part's key is the account's own upload folder", dubPartKey("u/1", "https://s/a.mp4", 3, null).startsWith("uploads/u_1/dubpart-"), true);

// ── wave 4 (12-12, docs/changes/2026-12-12-wave4-dubbing.md): the audit's findings A4, A7, A8 on Adam's dubbing ──
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
{
  // A4: a reload (or a second tab) while the dubbed track is laid — the first refresh still runs on the server, the
  // page's new poll asks again. One lay, one upload; the second poll answers "working" at once. FsStore = the local
  // store (updateJson serialized per key; R2's is If-Match), so the claim is the store's own atomic update.
  const root = mkdtempSync(join(tmpdir(), "dub-claim-"));
  const fs = new FsStore(root);
  let lays = 0;
  let open: () => void = () => {};
  const gate = new Promise<void>((r) => (open = r));
  const out4 = join(root, "laid.mp4");
  const slow: DubMedia = {
    cutPart: fakeMedia.cutPart,
    layDubbedTrack: async () => {
      lays++;
      await gate;
      writeFileSync(out4, Buffer.from([7]));
      return { path: out4, ext: "mp4" };
    },
  };
  projStatus = "preparing";
  langStatus = "queued";
  await startDub({ store: fs, ownerId: "owner-4", actorId: "a", req: okUp as DubRequest, el, media: slow, now: at });
  projStatus = "ready";
  langStatus = "completed";
  const first = refreshDub({ store: fs, ownerId: "owner-4", id: "proj_TEST01", el, media: slow, now: at });
  for (let i = 0; i < 400 && lays === 0; i++) await pause(5);
  const second = refreshDub({ store: fs, ownerId: "owner-4", id: "proj_TEST01", el, media: slow, now: at });
  const early = await Promise.race([second.then((d) => d.state), pause(400).then(() => "still laying")]);
  open();
  const [a, b] = await Promise.all([first, second]);
  eq("A4 two polls while the track is laid: one lay; the second answers working at once; the first files it done", [lays, early, a.state, a.ext, b.state], [1, "working", "done", "mp4", "working"]);
  const c = await refreshDub({ store: fs, ownerId: "owner-4", id: "proj_TEST01", el, media: slow, now: at });
  eq("A4 the next poll: answered from the history, done, no lay", [c.state, c.ext, lays], ["done", "mp4", 1]);

  // the claim never outlives a failed lay (the next poll lays again), and a claim left by a killed function expires
  let tries = 0;
  const failing: DubMedia = { cutPart: fakeMedia.cutPart, layDubbedTrack: async () => (tries++, Promise.reject(new Error("ffmpeg failed: boom"))) };
  await startDub({ store: fs, ownerId: "owner-5", actorId: "a", req: okUp as DubRequest, el, media: failing, now: at });
  const threw: string[] = [];
  for (let i = 0; i < 2; i++) await refreshDub({ store: fs, ownerId: "owner-5", id: "proj_TEST01", el, media: failing, now: at }).catch((e) => threw.push(String((e as Error).message)));
  eq("A4 a failed lay: thrown, and the next poll tries again (no stale claim)", [threw, tries], [["ffmpeg failed: boom", "ffmpeg failed: boom"], 2]);
  const stale = { lay: { until: "2026-12-12T11:00:00.000Z", token: "dead" } }; // a function killed mid-lay an hour ago
  await fs.updateJson<unknown>(dubIndexKey("owner-5"), (cur) => patchDub(cur, "proj_TEST01", stale as Partial<DubItem>));
  const after = await refreshDub({ store: fs, ownerId: "owner-5", id: "proj_TEST01", el, media: fakeMedia, now: at });
  eq("A4 an expired claim (the function died): the next poll lays it", [after.state, after.ext], ["done", "mp4"]);
  rmSync(root, { recursive: true, force: true });
}
{
  // A8: the dub deleted at ElevenLabs (its 404 on the project, the language, or a v1 dub) — was "working" for ever,
  // the page polling it every 5 s; now failed in words, never asked again. A 5xx is still a passing refusal.
  const gone = new MemoryStore();
  const asked: string[] = [];
  const goneFetch = async (url: string): Promise<Response> => {
    const p = new URL(url).pathname;
    asked.push(p);
    if (p === "/v1/dubbing/project/proj_LANG01") return Response.json({ project_id: "proj_LANG01", status: "ready", source_language: "es", media: { duration_s: 5, has_video: true }, language_ids: ["lang_X"], error: null });
    if (p.startsWith("/v1/dubbing/project/proj_GONE01") || p.startsWith("/v1/dubbing/project/proj_YOUNG1") || p === "/v1/dubbing/project/proj_LANG01/language/lang_X" || p === "/v1/dubbing/dub_GONE01" || p === "/v1/dubbing/dub_YOUNG1" || p === "/v1/dubbing/dub_NODATE") return Response.json({ detail: { status: "dubbing_not_found", message: "Dubbing not found" } }, { status: 404 });
    return Response.json({ detail: "busy" }, { status: 503 });
  };
  const elGone = new ElevenDubbing({ apiKey: "k", baseUrl: "https://el.test", fetch: goneFetch });
  const v2 = (id: string) => item(id, "2026-12-12T11:00:00Z", { engine: "v2", languageId: id === "proj_LANG01" ? "lang_X" : "lang_A", partUrl: upUrl, status: "queued" });
  // the audit's read of a4b44a3: a 404 right after the dub was made can be ElevenLabs not having it readable yet — so
  // a 404 is "gone" only once the dub is 2 minutes old; younger, it stays working (the page polls again)
  const young = "2026-12-12T11:59:30Z"; // 30 s before `at`
  const youngV2 = { ...v2("proj_YOUNG1"), created_at: young };
  for (const d of [v2("proj_GONE01"), v2("proj_LANG01"), v2("proj_BUSY01"), item("dub_GONE01", "2026-12-12T10:00:00Z"), youngV2, item("dub_YOUNG1", young), item("dub_NODATE", "not a date")]) await gone.updateJson<unknown>(dubIndexKey("o8"), (cur) => withDub(cur, d));
  const goneWords = "ElevenLabs no longer has this dub (it was deleted there) — delete it here and dub it again.";
  const look = async (id: string, now: () => Date = at) => {
    try {
      const d = await refreshDub({ store: gone, ownerId: "o8", id, el: elGone, now });
      return [d.state, d.error, d.finished_at];
    } catch (e) {
      return ["thrown", String((e as Error).message).slice(0, 40), null];
    }
  };
  const done8 = at().toISOString();
  eq("A8 a v2 project ElevenLabs no longer has (404): failed in words", await look("proj_GONE01"), ["failed", goneWords, done8]);
  eq("A8 its language target gone (404): failed in words", await look("proj_LANG01"), ["failed", goneWords, done8]);
  eq("A8 a v1 dub gone (404): failed in words", await look("dub_GONE01"), ["failed", goneWords, done8]);
  const n8 = asked.length;
  eq("A8 then answered from the history (ElevenLabs not asked again)", [await look("proj_GONE01"), asked.length - n8], [["failed", goneWords, done8], 0]);
  eq("A8 a 5xx is not a 404: still thrown (the page shows it and polls again)", (await look("proj_BUSY01"))[0], "thrown");
  const n8b = asked.length;
  eq("A8 a v2 dub made 30 s ago answers 404 (not readable yet): still working, no error", await look("proj_YOUNG1"), ["working", null, null]);
  eq("A8 a v1 dub made 30 s ago answers 404: still working, no error", await look("dub_YOUNG1"), ["working", null, null]);
  eq("A8 the young ones: ElevenLabs asked again on the next poll", [await look("proj_YOUNG1"), await look("dub_YOUNG1"), asked.length - n8b > 2], [["working", null, null], ["working", null, null], true]);
  const later = () => new Date("2026-12-12T12:01:31Z"); // the dubs now 2 min 1 s old
  const doneLater = later().toISOString();
  eq("A8 a 404 on a dub whose made-at can't be read: counted as old — failed in words (never working for good)", await look("dub_NODATE"), ["failed", goneWords, done8]);
  eq("A8 still 404 once 2 minutes old: failed in words (v2, v1)", [await look("proj_YOUNG1", later), await look("dub_YOUNG1", later)], [["failed", goneWords, doneLater], ["failed", goneWords, doneLater]]);
}
{
  // A7: ffmpeg stopped mid-way (its 250 s timeout SIGKILLs it) — the partial output was left in the temp folder of a
  // warm function; now removed before the error is thrown. A real ffmpeg on a 10-minute tone, killed once it writes.
  const tdir = mkdtempSync(join(tmpdir(), "dubtmp-"));
  const long = join(tdir, "long.flac");
  spawnSync(ffmpegPath as unknown as string, ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100:duration=600", "-ac", "2", "-c:a", "flac", long]);
  const tmpBefore = process.env.TMPDIR;
  process.env.TMPDIR = tdir; // os.tmpdir() reads it at each call: media.ts's temp files land here
  const run = layDubbedTrack({ videoUrl: "", trackPath: long, hasVideo: false }).then(
    () => "finished",
    (e) => String((e as Error).message).slice(0, 13),
  );
  const partial = () => readdirSync(tdir).filter((f) => f.startsWith("dub-"));
  for (let i = 0; i < 800 && !partial().length; i++) await pause(5);
  const seen = partial().length;
  try {
    execFileSync("pkill", ["-KILL", "-f", `${tdir}/dub-`]);
  } catch {
    /* nothing left to kill */
  }
  const res = await run;
  process.env.TMPDIR = tmpBefore;
  if (tmpBefore === undefined) delete process.env.TMPDIR;
  eq("A7 an ffmpeg killed mid-way: thrown, and its partial output removed", [seen, res, partial()], [1, "ffmpeg failed", []]);
  rmSync(tdir, { recursive: true, force: true });
  const cutBody = src("src/lib/dubbing/media.ts").split("export async function cutPart")[1]?.split("\n}\n")[0] ?? "";
  eq("A7 cutPart: its temp file removed before it answers (the unlink awaited)", [cutBody.length > 200, /\} finally \{\s*await unlink\(out\)\.catch\(\(\) => \{\}\);\s*\}\s*$/.test(cutBody)], [true, true]);
}

// ── the routes' source ──
for (const r of ["dubbing/route.ts", "dubbing/[id]/route.ts", "dubbing/[id]/file/route.ts"]) {
  const s = src(`src/app/api/voice/${r}`);
  const handlers = s.match(/export async function (GET|POST|DELETE)\([^)]*\) \{\s*const \{ user, refusal \} = await requireVoiceUser\(\);\s*if \(!user\) return refusal;/g) ?? [];
  const all = s.match(/export async function (GET|POST|DELETE)/g) ?? [];
  eq(`route ${r}: every handler starts with the RV gate`, [all.length > 0, handlers.length === all.length], [true, true]);
}
eq("routes: maxDuration 300 (the cut; the track laid on the video)", [/export const maxDuration = 300;/.test(src("src/app/api/voice/dubbing/route.ts")), /export const maxDuration = 300;/.test(src("src/app/api/voice/dubbing/[id]/route.ts"))], [true, true]);
eq("next.config: ffmpeg traced into /api/voice (the dubbing routes spawn it)", /"\/api\/voice": \["\.\/node_modules\/ffmpeg-static\/ffmpeg"\]/.test(src("next.config.ts")), true);
// repinned RV-OWN 12-12: the page gates through ownerGate.ts (the list OR an agency owner) — was rvAllowed(email, …)
eq("page: gated on rvAllowedFor → notFound()", /if \(!\(await rvAllowedFor\(email, personId\)\)\) notFound\(\);/.test(src("src/app/(app)/dubbing/page.tsx")), true);
eq("account menu: Dubbing only when `dubbing`", /\{dubbing && \(\s*<Link href="\/dubbing"/.test(src("src/components/shell/AccountMenu.tsx")), true);

// ── the page and the menu, rendered (no browser: the first paint) ──
const { default: DubbingPage } = await import("@/components/dubbing/DubbingPage");
const page = renderToStaticMarkup(h(DubbingPage));
eq("page: title, the upload only, Dub into American English, Spoken in Auto-detect, the price rule, Dub off until an upload", [
  page.includes(">Dubbing</h1>"),
  page.includes("data-db-drop") && !page.includes("data-db-kind") && !page.includes("data-db-link"),
  /data-db-lang="en-US"[^>]*><span class="v">American English</.test(page),
  /data-db-lang="auto"[^>]*><span class="v">Auto-detect</.test(page),
  page.includes("225 credits ($0.041) a second"),
  /<button[^>]*disabled=""[^>]*data-db-go/.test(page) || /data-db-go[^>]*disabled/.test(page),
  page.includes("data-db-adv"),
  /Highest resolution|Watermark|Keep background|Speakers</.test(page),
], [true, true, true, true, true, true, false, false]);
const { MenuView } = await import("@/components/shell/AccountMenu");
const menuOf = (dubbing?: boolean) => renderToStaticMarkup(h(MenuView as never, { name: "adam", email: null, spend: "$—", keyLast4: null, themePref: "system", ...(dubbing === undefined ? {} : { dubbing }) } as never));
eq("account menu: the Dubbing row only on the gate", [menuOf(true).includes('href="/dubbing"'), menuOf(false).includes("/dubbing"), menuOf().includes("/dubbing")], [true, false, false]);

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);
