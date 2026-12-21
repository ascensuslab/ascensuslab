// CV1 (2026-12-20, docs/changes/2026-12-20-crm-shared-voices.md): the character Voice tab = the CRM's marketing voice
// studio. Pins: the readers of the CRM's answers, her models from her agency names, the history's tabs and actions, the
// engine wording, Reuse, the server calls (key missing → not connected with no fetch; timeouts; the key never leaves the
// server; the CRM's errors), the route's allow-list (no import from the browser; member set on the server), the WAV
// encoder, the import plan. fetch is STUBBED: nothing reaches the CRM, nothing is generated.
//   npm run crm-voices:golden
import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement as h } from "react";
import {
  applyRowAction,
  defaultVoiceOf,
  engineInUse,
  engineNote,
  enginePill,
  isNotConnected,
  mergePages,
  modelsForCharacter,
  readHistoryPage,
  readLine,
  readModels,
  readOptions,
  settingsBody,
  settingsOfRow,
  splitHistory,
  firstHistoryTab,
  tagsAllowed,
  withRow,
  DEFAULT_SETTINGS,
  EFFECTS_NONE,
  downloadName,
} from "@/lib/crmVoices/model";
import { crmVoicesBase, crmVoicesCall, crmVoicesKey, forwardBody, forwardQuery, GET_ROUTES, POST_ROUTES } from "@/lib/crmVoices/server";
import { batches, modelOfLine, ownerOfIndexKey, planImport } from "@/lib/crmVoices/importPlan";
import { encodeWav } from "@/components/characters/voiceStudio/crmClient";
import StudioMod from "@/components/characters/voiceStudio/CharacterVoiceStudio";
import HistoryMod from "@/components/characters/voiceStudio/HistoryCard";
import SamplesMod, { SAMPLE_COPY, sampleVoices } from "@/components/characters/voiceStudio/VoiceSamples";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got:  ${g}\n  want: ${w}`);
  }
}

// ── the CRM's answers (the contract's shapes; test values only) ──
const MODELS = {
  models: [
    {
      model: "Anna", market: "US", photo_url: "https://crm.test/anna.jpg", default_voice_id: "v2",
      voices: [
        { voice_id: "v1", voice_name: "Anna Soft", tags: ["Marketing"], orb_family: "rose", sample_url: "https://crm.test/v1.mp3", default_engine: { english: { engine: "eleven_v4", reason: "native-english", accent: "American" }, other_languages: { engine: "eleven_v3", reason: "line-not-english", accent: "American" } } },
        { voice_id: "v2", voice_name: "Anna Hooks", tags: [], sample_url: "http://insecure/x.mp3" },
      ],
    },
    { model: "Valentine", market: "FR", default_voice_id: null, voices: [{ voice_id: "v9", voice_name: "Valentine v2" }] },
    { model: "Ghost", voices: [] },
    { model: "", voices: [{ voice_id: "x" }] },
    "junk",
  ],
};
const models = readModels(MODELS);
check("readModels: bad rows and models without a voice dropped; fields kept; http sample dropped; engines read", [
  models.map((m) => m.model), models[0].voices.map((v) => [v.voice_id, v.sample_url]), models[0].voices[0].default_engine.english?.engine, models[1].voices[0].default_engine,
], [["Anna", "Valentine"], [["v1", "https://crm.test/v1.mp3"], ["v2", null]], "eleven_v4", { english: null, other_languages: null }]);
check("modelsForCharacter: her agency names (case aside, trimmed, her order, no repeat); none → []", [
  modelsForCharacter(models, [" valentine ", "ANNA", "anna", "Belle"]).map((m) => m.model), modelsForCharacter(models, []), modelsForCharacter(models, null), modelsForCharacter(models, ["Ghost"]),
], [["Valentine", "Anna"], [], [], []]);
check("defaultVoiceOf: default_voice_id when hers, else her first", [defaultVoiceOf(models[0])?.voice_id, defaultVoiceOf(models[1])?.voice_id, defaultVoiceOf(null)], ["v2", "v9", null]);

const opts = readOptions({
  tones: [{ key: "natural", label: "Natural", hint: "h", stability: 0.5 }],
  realvoice: { default: "off", options: { filters: [{ id: "smartphone", label: "Smartphone" }], spaces: [{ id: "bedroom", label: "Bedroom" }], distances: [], noises: [{ id: "fan", label: "Fan" }] } },
  realvoice_unavailable: false,
  tag_engines: ["eleven_v4", "eleven_v3"],
  v3_tags: ["whispers", "laughs"],
  languages: [{ code: "fr", label: "French" }],
  limits: { voice_note_chars: 600, tts_chars: 600, recording_seconds: 60, per_member_per_day: 80 },
  credits: { line: "≈ 1 ElevenLabs credit per character" },
});
check("readOptions: tones, RealVoice choices, tags, languages, limits", [opts.tones.length, opts.realvoice?.filters[0].id, opts.realvoice?.noises.length, opts.v3_tags, opts.languages[0].code, opts.limits.recording_seconds], [1, "smartphone", 1, ["whispers", "laughs"], "fr", 60]);
check("readOptions: RealVoice unavailable → null; nothing → the defaults", [readOptions({ realvoice_unavailable: true, realvoice: { options: {} } }).realvoice, readOptions(null).limits], [null, { voice_note_chars: 600, tts_chars: 600, recording_seconds: 90, per_member_per_day: 80 }]);

const row = (id: string, kind: string, at: string, extra: Record<string, unknown> = {}) => ({ id, kind, model: "Anna", voice_id: "v1", voice_name: "Anna Soft", text: `t ${id}`, chars: 3, engine: "eleven_v4", url: `https://crm.test/${id}.mp3`, created_at: at, by: "Lab User", by_email: "Lab.User@Example.com", source: "lab", trashed_at: null, trashed_by: null, lab_id: null, ...extra });
const page = readHistoryPage({
  items: [
    row("a", "tts", "2026-12-20T10:00:00.000Z"),
    row("b", "voice_note", "2026-12-20T11:00:00.000Z"),
    row("c", "sound_effect", "2026-12-19T10:00:00.000Z"),
    row("d", "tts", "2026-12-18T10:00:00.000Z", { trashed_at: "2026-12-20T09:00:00.000Z", trashed_by: "Adam" }),
    row("e", "chat", "2026-12-18T10:00:00.000Z"),
    row("f", "tts", "2026-12-18T10:00:00.000Z", { url: "http://x/f.mp3" }),
  ],
  next_cursor: "cur1",
});
const split = splitHistory(page.items);
check("readHistoryPage: a bad kind / http url dropped; email lower-cased; the cursor kept", [page.items.map((r) => r.id), page.items[0].by_email, page.next_cursor], [["a", "b", "c", "d"], "lab.user@example.com", "cur1"]);
check("splitHistory: Voice notes · Text to speech (+ sounds) · Trash, newest first", [split.notes.map((r) => r.id), split.tts.map((r) => r.id), split.trash.map((r) => r.id)], [["b"], ["a", "c"], ["d"]]);
// CV1 follow-up (2026-12-20): the history opens on the first tab with rows (Voice notes, else Text to speech), never the Trash
check("firstHistoryTab: notes when it has rows; else tts when it has rows; else notes", [
  firstHistoryTab(split), firstHistoryTab({ notes: [], tts: split.tts }), firstHistoryTab({ notes: [], tts: [] }), firstHistoryTab(splitHistory([page.items[3]])),
], ["notes", "tts", "notes", "notes"]);
{
  const History = (typeof HistoryMod === "function" ? HistoryMod : (HistoryMod as unknown as { default: typeof HistoryMod }).default);
  const histOf = (rows: typeof page.items) => renderToStaticMarkup(h(History, { state: { rows, status: "ready", error: null, cursor: null, more: false }, me: null, models: ["Anna"], onRetry: () => {}, onMore: () => {}, onAction: async () => null, onReuse: () => {} }));
  const sel = (x: string) => /aria-selected="true" data-history-tab="([a-z]+)"/.exec(x)?.[1];
  check("HistoryCard: opens on Text to speech when Voice notes is empty; on Voice notes when it has rows; on Voice notes when both are empty", [
    sel(histOf(page.items.filter((r) => r.kind !== "voice_note"))), sel(histOf(page.items)), sel(histOf([page.items[3]])),
  ], ["tts", "notes", "notes"]);
  // VM1 (2026-12-20): the Model filter is Lab's menu (a button + the popup glass), not the browser's select
  const two = renderToStaticMarkup(h(History, { state: { rows: page.items, status: "ready", error: null, cursor: null, more: false }, me: null, models: ["Anna", "Valentine"], onRetry: () => {}, onMore: () => {}, onAction: async () => null, onReuse: () => {} }));
  check("HistoryCard: the Model filter = Lab's menu button (closed: no list in the page), All her models shown; no native select", [
    /<button type="button" class="rv-menu cv-pick" aria-haspopup="menu" aria-expanded="false" aria-label="Model: All her models"/.test(two), two.includes('<span class="v">All her models</span>'), /<select|<option/.test(two),
  ], [true, true, false]);
}
// VM1: no native <select> / <option> anywhere in the Voice tab: every pick is parts.tsx Pick (ui/AnchoredPop, .rv-pop)
{
  const dir = "src/components/characters/voiceStudio";
  const files = readdirSync(dir).filter((f) => /\.(tsx?|css)$/.test(f));
  const natives = files.filter((f) => /<select\b|<option\b|createElement\(\s*["']select["']|\.cv-select\b/.test(readFileSync(`${dir}/${f}`, "utf8")));
  const partsSrc = readFileSync(`${dir}/parts.tsx`, "utf8");
  check("the Voice tab: no native select in voiceStudio/*; Pick = AnchoredPop with the keyboard (keys) and the Place menu's rows", [
    files.length > 5, natives, /export function Pick\([\s\S]*?<AnchoredPop anchor=\{btn\}[^\n]*className="rv-pop cv-pickpop" role="menu"[^\n]*\bkeys>/.test(partsSrc), /role="menuitemradio"/.test(partsSrc),
  ], [true, [], true, true]);
}
const t1 = applyRowAction(page.items, "a", "trash", "Lab User", "2026-12-20T12:00:00.000Z");
check("applyRowAction: trash marks it, restore clears it, delete removes it", [
  t1.find((r) => r.id === "a")?.trashed_by, applyRowAction(t1, "a", "restore", "x", "y").find((r) => r.id === "a")?.trashed_at, applyRowAction(t1, "d", "delete_forever", "x", "y").map((r) => r.id),
], ["Lab User", null, ["a", "b", "c"]]);
check("withRow / mergePages: a new row in front (its repeat replaced); pages merged without repeats", [withRow(page.items, page.items[2]).map((r) => r.id), mergePages(page.items.slice(0, 2), page.items.slice(1)).map((r) => r.id)], [["c", "a", "b", "d"], ["a", "b", "c", "d"]]);
check("downloadName: the CRM's names", [downloadName(page.items[0]), downloadName(page.items[1]), downloadName({ model: null, id: "z", kind: "tts" })], ["anna-a.mp3", "anna-voice-b.mp3", "voice-z.mp3"]);

// ── the engine (Auto = the CRM's default for the voice and line; by hand overrides) ──
const lineEn = readLine({ engine: "eleven_v4", reason: "native-english", accent: "American", line_language: "en", language_known: true, english: { engine: "eleven_v4", reason: "native-english", accent: "American" }, credits: { chars: 5, max_chars: 600, estimate: 5, over_limit: false } });
const lineUnknown = readLine({ engine: "eleven_v4", reason: "native-english", accent: "American", language_known: false, english: { engine: "eleven_v4", reason: "native-english", accent: "American" } });
check("engineInUse: auto → the CRM's default (v3 until known); by hand wins", [engineInUse("auto", "eleven_v4"), engineInUse("auto", null), engineInUse("eleven_multilingual_v2", "eleven_v4")], ["eleven_v4", "eleven_v3", "eleven_multilingual_v2"]);
check("engineNote / enginePill: the CRM's wording", [
  engineNote("auto", lineEn, "Anna Soft"), engineNote("eleven_v3", lineEn, "Anna Soft").byHand, engineNote("auto", lineUnknown, "Anna Soft").auto,
  enginePill("auto", lineEn), enginePill("auto", lineUnknown), enginePill("eleven_v3", lineEn), readLine({ engine: "nope" }),
], [
  { byHand: null, auto: "Auto: Eleven v4 — Anna Soft speaks English with a native accent (American)" }, "Set by hand. Default for this voice: Eleven v4.",
  "Auto: Eleven v4 if the line is in English (Anna Soft speaks English with a native accent, American), Eleven v3 otherwise",
  "Eleven v4 · Auto", "Auto · v4 in English, v3 otherwise", "Eleven v3 · set by hand", null,
]);
check("tagsAllowed: v4 / v3 only", [tagsAllowed("eleven_v4", opts.tag_engines), tagsAllowed("eleven_multilingual_v2", opts.tag_engines), tagsAllowed("eleven_v3", [])], [true, false, true]);
check("settingsBody: the CRM's field names; effects only when one is on; language only when set", [
  settingsBody(DEFAULT_SETTINGS, "auto", "", EFFECTS_NONE),
  Object.keys(settingsBody(DEFAULT_SETTINGS, "eleven_v3", "fr", { ...EFFECTS_NONE, filter: "smartphone" })),
], [{ engine: "auto", stability: 0.5, similarity: 0.75, style: 0, speaker_boost: true, speed: 1 }, ["engine", "language", "stability", "similarity", "style", "speaker_boost", "speed", "effects"]]);
const reuse = settingsOfRow({ ...page.items[1], settings: { engineChoice: "auto", language: "fr", stability: 0.2, speed: 1.1, speaker_boost: false, effects: { filter: "smartphone", noises: ["a", "b", "c", "d"], level: "medium" } } });
check("settingsOfRow (Reuse): what can be read, the rest the defaults; ≤ 3 noises", [reuse.engine, reuse.language, reuse.voice, reuse.effects], [
  "auto", "fr", { stability: 0.2, similarity: 0.75, style: 0, speed: 1.1, speakerBoost: false }, { filter: "smartphone", noises: ["a", "b", "c"], space: null, distance: null, level: "medium" },
]);
check("settingsOfRow: no settings → the row's engine, else Auto", [settingsOfRow({ ...page.items[0], settings: null }).engine, settingsOfRow({ ...page.items[0], engine: null, settings: null }).engine], ["eleven_v4", "auto"]);
check("isNotConnected: the three not-connected codes only", [isNotConnected("not_connected"), isNotConnected("crm_not_configured"), isNotConnected("key_refused"), isNotConnected("timeout"), isNotConnected(null)], [true, true, true, false, false]);

// ── the server calls (fetch stubbed) ──
{
  const calls: { url: string; init: RequestInit }[] = [];
  let answer: () => Response | Promise<Response> = () => new Response(JSON.stringify({ models: [] }), { status: 200 });
  const fetchImpl = (async (u: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(u), init: init ?? {} });
    return answer();
  }) as typeof fetch;
  const env = { CRM_LAB_VOICES_KEY: "golden-key" };
  const none = await crmVoicesCall({ method: "GET", path: "", timeoutMs: 50 }, { env: {}, fetchImpl });
  check("no key → 503 not_connected, no call at all", [none.status, none.body.code, calls.length], [503, "not_connected", 0]);
  check("the key: CRM_LAB_VOICES_KEY, LAB_VOICES_API_KEY as a fallback; blank = none", [crmVoicesKey({ CRM_LAB_VOICES_KEY: " k " }), crmVoicesKey({ LAB_VOICES_API_KEY: "k2" }), crmVoicesKey({ CRM_LAB_VOICES_KEY: " " })], ["k", "k2", null]);
  check("the base: https://ascensusagency.com by default; https only, http only on localhost", [
    crmVoicesBase({}), crmVoicesBase({ CRM_LAB_VOICES_URL: "https://crm.test/x" }), crmVoicesBase({ CRM_LAB_VOICES_URL: "http://localhost:4010" }), crmVoicesBase({ CRM_LAB_VOICES_URL: "http://evil.test" }), crmVoicesBase({ CRM_LAB_VOICES_URL: "nope" }),
  ], ["https://ascensusagency.com", "https://crm.test", "http://localhost:4010", null, null]);
  const ok = await crmVoicesCall({ method: "GET", path: "/history", query: new URLSearchParams({ model: "Anna" }), timeoutMs: 1000 }, { env, fetchImpl });
  const auth = new Headers(calls[0].init.headers).get("authorization");
  check("a GET: the marketing path + query, the bearer in the header, no-store, no redirect followed, a timeout signal", [ok.status, calls[0].url, auth, calls[0].init.cache, calls[0].init.redirect, calls[0].init.signal instanceof AbortSignal], [200, "https://ascensusagency.com/api/v1/voices/marketing/history?model=Anna", "Bearer golden-key", "no-store", "error", true]);
  answer = () => new Response(JSON.stringify({ error: "nope" }), { status: 401 });
  const r401 = await crmVoicesCall({ method: "GET", path: "", timeoutMs: 1000 }, { env, fetchImpl });
  answer = () => new Response(JSON.stringify({ error: "x", code: "not_configured" }), { status: 503 });
  const r503 = await crmVoicesCall({ method: "GET", path: "", timeoutMs: 1000 }, { env, fetchImpl });
  answer = () => new Response(JSON.stringify({ error: "You made 80 today." }), { status: 429 });
  const r429 = await crmVoicesCall({ method: "POST", path: "/tts", body: { a: 1 }, timeoutMs: 1000 }, { env, fetchImpl });
  answer = () => new Response(JSON.stringify({ error: "Not publishable", unsafe: true }), { status: 400 });
  const r400 = await crmVoicesCall({ method: "POST", path: "/tts", body: { a: 1 }, timeoutMs: 1000 }, { env, fetchImpl });
  answer = () => new Response("<html>", { status: 500 });
  const rHtml = await crmVoicesCall({ method: "GET", path: "", timeoutMs: 1000 }, { env, fetchImpl });
  answer = () => Promise.reject(new TypeError("fetch failed"));
  const rDown = await crmVoicesCall({ method: "GET", path: "", timeoutMs: 1000 }, { env, fetchImpl });
  answer = () => Promise.reject(Object.assign(new Error("t"), { name: "TimeoutError" }));
  const rSlow = await crmVoicesCall({ method: "GET", path: "", timeoutMs: 1000 }, { env, fetchImpl });
  check("the CRM's answers: 401 → 502 key_refused (never a 401 to the browser); 503 not_configured → crm_not_configured; 429 / 400 (unsafe) passed on with the CRM's words; not JSON → 502; unreachable → 502; timeout → 504", [
    [r401.status, r401.body.code], [r503.status, r503.body.code], [r429.status, r429.body.error], [r400.status, r400.body.unsafe], [rHtml.status, rHtml.body.code], [rDown.status, rDown.body.code], [rSlow.status, rSlow.body.code],
  ], [[502, "key_refused"], [503, "crm_not_configured"], [429, "You made 80 today."], [400, true], [502, "bad_answer"], [502, "unreachable"], [504, "timeout"]]);
  const post = calls.find((c) => c.init.method === "POST");
  check("a POST: JSON body, the key never in the body or the URL", [new Headers(post?.init.headers).get("content-type"), String(post?.init.body).includes("golden-key"), String(post?.url).includes("golden-key")], ["application/json", false, false]);
  check("no answer ever carries the key", [[ok, r401, r503, r429, r400, rHtml, rDown, rSlow].some((r) => JSON.stringify(r).includes("golden-key"))], [false]);
}

check("the allow-list: GET models / options / line / history; POST transcribe / voice-note / tts / history — NO import from the browser", [Object.keys(GET_ROUTES), Object.keys(POST_ROUTES), "import" in POST_ROUTES], [["", "options", "line", "history"], ["transcribe", "voice-note", "tts", "history"], false]);
check("forwardQuery: only the allowed params, capped", [forwardQuery(new URLSearchParams({ model: "Anna", member: "x@y", trash: "include", evil: "1" }), GET_ROUTES.history.params).toString(), forwardQuery(new URLSearchParams({ text: "a".repeat(2000) }), ["text"]).get("text")?.length], ["model=Anna&trash=include", 1000]);
const me = { email: "lab.user@example.com", name: "Lab User" };
check("forwardBody: member is ALWAYS the signed-in person (the browser's dropped); a history action outside the four refused; not an object refused", [
  forwardBody("tts", { text: "hi", member: { email: "someone@else" } }, me), forwardBody("history", { action: "trash", id: "a" }, me)?.member, forwardBody("history", { action: "import" }, me), forwardBody("tts", [1], me), forwardBody("tts", null, me),
], [{ text: "hi", member: me }, me, null, null, null]);

const routeSrc = readFileSync("src/app/api/crm-voices/[[...path]]/route.ts", "utf8");
check("the route: the session gate first, client accounts → 404, member from the session, never cached; the key never read in the route", [
  /const \{ user, refusal \} = await requireActiveUser\(\);/.test(routeSrc), /isClientEmail\(user\.email/.test(routeSrc), /forwardBody\(name, raw, \{ email, name:/.test(routeSrc), (routeSrc.match(/NO_STORE/g) ?? []).length >= 4, /process\.env|crmVoicesKey\(/.test(routeSrc),
], [true, true, true, true, false]);
check("the route: not connected is a state — 200 { off: true } (no red console line); the client reads off as not connected", [
  /isNotConnected\(out\.body\.code\)\s*\?\s*NextResponse\.json\(\{ \.\.\.body, off: true \}, \{ status: 200/.test(routeSrc), (routeSrc.match(/return answer\(out/g) ?? []).length,
], [true, 2]);
const clientSrc = ["crmClient.ts", "CharacterVoiceStudio.tsx", "VoiceNoteCard.tsx", "TtsCard.tsx", "HistoryCard.tsx", "parts.tsx"].map((f) => readFileSync(`src/components/characters/voiceStudio/${f}`, "utf8")).join("\n");
check("the browser side: only /api/crm-voices (never the CRM's host, never a key); every call through crmVoices (a timeout each)", [/ascensusagency\.com|CRM_LAB_VOICES_KEY|LAB_VOICES_API_KEY|Bearer/.test(clientSrc), /fetch\(`\/api\/crm-voices/.test(clientSrc), /signal: AbortSignal\.timeout\(timeoutMs\)/.test(clientSrc), /"\/import"/.test(clientSrc), /const off = data\?\.off === true;\s*if \(!res\.ok \|\| !data \|\| off\)/.test(clientSrc)], [false, true, true, false, true]);
const pageSrc = readFileSync("src/components/characters/CharacterPage.tsx", "utf8");
check("the Character page: the Voice tab is the studio (her agency names), the old tiles and Make her say gone", [/tab === "voice" && <CharacterVoiceStudio key=\{c\.id\} agencyNames=\{myNames\} \/>/.test(pageSrc), /VoiceTile|RealVoicePanel|VoiceSection|useAgencyVoices/.test(pageSrc)], [true, false]);

// ── the first render: Loading (never a blank tab) ──
const Studio = (typeof StudioMod === "function" ? StudioMod : (StudioMod as unknown as { default: typeof StudioMod }).default);
const html = renderToStaticMarkup(h(Studio, { agencyNames: ["Anna"] }));
check("the first render: the Voice title, the shared line, Loading", [html.includes('data-voice-studio="loading"'), html.includes("Shared with the CRM — Model voices › Marketing"), html.includes("Loading her voices…")], [true, true, true]);

// ── her voice: the samples (the old Voice tab's tiles, on the CRM's voices) ──
{
  check("sampleVoices: each model's default voice first, then the CRM's order; the default marked", sampleVoices(models).map((x) => [x.model, x.voice.voice_id, x.isDefault]), [["Anna", "v2", true], ["Anna", "v1", false], ["Valentine", "v9", false]]);
  const Samples = (typeof SamplesMod === "function" ? SamplesMod : (SamplesMod as unknown as { default: typeof SamplesMod }).default);
  const sm = renderToStaticMarkup(h(Samples, { models: [models[0]], allVoiceIds: ["v1", "v2", "v9"] }));
  check("VoiceSamples: one tile per voice (name, Default, tags), ONE <audio preload=\"none\"> for the https sample and none without; \"No sample in the CRM\" where none; no model name for one model", [
    [...sm.matchAll(/<span class="vn">([^<]*)<\/span>/g)].map((m) => m[1]), (sm.match(/<span class="cv-def">Default<\/span>/g) ?? []).length, (sm.match(/<audio/g) ?? []).length,
    sm.includes('<audio preload="none" src="https://crm.test/v1.mp3"'), (sm.match(new RegExp(`data-no-sample="">${SAMPLE_COPY.none}</span>`, "g")) ?? []).length, [...sm.matchAll(/data-play="([a-z]+)"/g)].map((m) => m[1]), sm.includes('<span class="vs">Marketing</span>'),
  ], [["Anna Hooks", "Anna Soft"], 1, 1, true, 1, ["none", "idle"], true]);
  const two = renderToStaticMarkup(h(Samples, { models, allVoiceIds: [] }));
  check("VoiceSamples: several models → the model's name on each tile; no voice → nothing", [two.includes('<span class="vs">Valentine</span>'), renderToStaticMarkup(h(Samples, { models: [], allVoiceIds: [] }))], [true, ""]);
  const studioSrc = readFileSync("src/components/characters/voiceStudio/CharacterVoiceStudio.tsx", "utf8");
  check("the studio: her voice's samples at the top (before the Voice note card)", [studioSrc.indexOf("<VoiceSamples models={mine}") > 0 && studioSrc.indexOf("<VoiceSamples") < studioSrc.indexOf("<VoiceNoteCard")], [true]);
  const css = readFileSync("src/components/characters/voiceStudio/voiceStudio.css", "utf8");
  check("the CSS: the studio takes the section's full width (no 1180 cap on the line, the Voice note card or the grid)", [/max-width:1180px/.test(css), /\.cv-grid\{display:grid;grid-template-columns:400px minmax\(0,1fr\)/.test(css)], [false, true]);
  const samplesSrc = readFileSync("src/components/characters/voiceStudio/VoiceSamples.tsx", "utf8");
  check("the CSS: Her voice's title block straight in the column card hugs its two lines (no 260 px basis as its height); the other cards' titles sit in a .cv-cardh row", [/<section className="cv-card cv-samples"[^>]*>\s*<div className="cv-titles">/.test(samplesSrc), /\.cv-card>\.cv-titles\{flex:none\}/.test(css), /\.cv-titles\{[^}]*flex:1 1 260px/.test(css), /\.cv-cardh\{display:flex;flex-wrap:wrap/.test(css), /<div className="cv-cardh">\s*<div className="cv-titles">/.test(clientSrc)], [true, true, true, true, true]);
}

// ── the WAV encoder (the CRM's: 16 kHz mono 16-bit) ──
{
  const wav = encodeWav([new Float32Array(4800).fill(0.5)], 48_000);
  const buf = new DataView(await wav.arrayBuffer());
  const tag = (o: number) => String.fromCharCode(buf.getUint8(o), buf.getUint8(o + 1), buf.getUint8(o + 2), buf.getUint8(o + 3));
  check("encodeWav: RIFF/WAVE, PCM mono 16 kHz 16-bit, 0.1 s → 1 600 samples, the level kept", [tag(0), tag(8), buf.getUint16(20, true), buf.getUint16(22, true), buf.getUint32(24, true), buf.getUint16(34, true), buf.getUint32(40, true) / 2, Math.round((buf.getInt16(44, true) / 0x7fff) * 100) / 100, wav.type], ["RIFF", "WAVE", 1, 1, 16000, 16, 1600, 0.5, "audio/wav"]);
}

// ── the import plan ──
{
  const owner = "561c2781-0000-4000-8000-000000000001";
  const line = (id: string, extra: Record<string, unknown> = {}) => ({ id, characterId: "c1", voiceId: "v1", text: "typed", spoken: "said [laughs]", preset: "voice_note", place: null, placeAuto: false, engine: "eleven_v3", chars: 13, seconds: 2, created_at: "2026-12-06T10:00:00.000Z", by: "actor1", ...extra });
  const index = [line("aaaaaa1"), line("aaaaaa2", { preset: "video", spoken: "" }), line("aaaaaa3", { characterId: "gone" }), line("aaaaaa4", { characterId: "c2" }), line("aaaaaa5", { by: "nobody" }), { bad: true }];
  const plan = planImport({
    owner, index,
    characters: new Map([["c1", ["Isa", "Anna"]], ["c2", []]]),
    people: new Map([["actor1", { email: "Adam@Example.com", name: null }]]),
    crmVoices: new Map([["anna", new Set(["v1"])], ["Isa", new Set(["v7"])]]),
  });
  check("planImport: lab_id = the line's id; voice_note / tts; the agency name whose CRM model has the voice; what she said (else typed); the public MP3 on storage.realstagram.ai; the original date; the person's email", [
    plan.lines, plan.items.map((i) => [i.lab_id, i.kind, i.model, i.text]), plan.items[0].audio_url, plan.items[0].created_at, plan.items[0].member, plan.items[0].voice_id, plan.items[0].engine,
  ], [5, [["aaaaaa1", "voice_note", "Anna", "said [laughs]"], ["aaaaaa2", "tts", "Anna", "typed"]], `https://storage.realstagram.ai/generations/${owner}/voice/aaaaaa1.mp3`, "2026-12-06T10:00:00.000Z", { email: "adam@example.com", name: "adam@example.com" }, "v1", "eleven_v3"]);
  check("planImport: left out, with why (no character, no agency name, no email)", plan.skipped.map((s) => [s.id, s.why]), [["aaaaaa3", "no character"], ["aaaaaa4", "no agency name"], ["aaaaaa5", "no email"]]);
  check("modelOfLine: no CRM list → her first name; a known model without the voice → that one", [modelOfLine(["Isa", "Anna"], "v1"), modelOfLine(["Belle", "Isa"], "zz", new Map([["isa", new Set<string>()]])), modelOfLine([" "], "v1")], ["Isa", "Isa", null]);
  check("batches: ≤ 25 per call", [batches(Array.from({ length: 51 }, (_, i) => i)).map((b) => b.length)], [[25, 25, 1]]);
  check("ownerOfIndexKey: only generations/<owner>/voice/index.json", [ownerOfIndexKey(`generations/${owner}/voice/index.json`), ownerOfIndexKey(`generations/${owner}/voice/a.mp3`), ownerOfIndexKey("generations/../voice/index.json")], [owner, null, null]);
  const runner = readFileSync("scripts/crm-voices-import.mts", "utf8");
  check("the import runner: a dry run unless --send; nothing deleted", [/const send = process\.argv\.includes\("--send"\);/.test(runner), /if \(!send\) \{[\s\S]*process\.exit\(0\);/.test(runner), /deleteKeys|DeleteObject|\.delete\(/.test(runner)], [true, true, false]);
}

console.log(`${pass}/${pass + fail} ${fail ? "FAIL" : "OK"}`);
process.exit(fail ? 1 : 0);
