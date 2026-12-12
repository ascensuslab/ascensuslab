// Dubbing golden (DB1, 2026-12-12 — docs/changes/2026-12-12-dubbing.md): the languages, the link sites, the body check,
// the ElevenLabs form, the status words, the history, the error words, the client's refusal parsing, the server's
// start / refresh / remove on a memory store with a fake ElevenLabs (no network, nothing paid), and the routes' source
// (the RV gate first, 404 off it).   npm run dubbing:golden
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryStore } from "@/lib/voice-engine/store/fs-store";
import { storageBase } from "@/lib/brand";
import { COMMON_DUB_CODES, DEFAULT_DUB_TARGET, DUB_LANGUAGES, dubLanguageGroups, dubLanguageName, isDubLanguage } from "@/lib/dubbing/languages";
import {
  DUB_HISTORY_MAX,
  DUB_WORDS,
  dubErrorWords,
  dubExtOf,
  dubFailureOf,
  dubFileKey,
  dubFilename,
  dubFormOf,
  dubIndexKey,
  dubStateOf,
  findDub,
  isDubId,
  linkKindOf,
  patchDub,
  readDubBody,
  readDubs,
  withDub,
  withoutDub,
  type DubItem,
  type DubRequest,
} from "@/lib/dubbing/model";
import { dubView } from "@/lib/dubbing/view";
import { ElevenDubbing, elRefusalText } from "@/lib/dubbing/eleven";
import { DubNotFound, listDubs, refreshDub, removeDub, startDub } from "@/lib/dubbing/server";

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

// ── the languages ──
eq("languages: unique codes, lowercase base tags", [new Set(DUB_LANGUAGES.map((l) => l.code)).size === DUB_LANGUAGES.length, DUB_LANGUAGES.every((l) => /^[a-z]{2,3}$/.test(l.code))], [true, true]);
eq("languages: A–Z by name", DUB_LANGUAGES.map((l) => l.name).join("|"), [...DUB_LANGUAGES].map((l) => l.name).sort((a, b) => a.localeCompare(b)).join("|"));
eq("languages: the common ones and the default are all real", [COMMON_DUB_CODES.every(isDubLanguage), isDubLanguage(DEFAULT_DUB_TARGET)], [true, true]);
eq("languages: es, fr, en in; es-MX, ES, auto, '' out", [isDubLanguage("es"), isDubLanguage("fr"), isDubLanguage("en"), isDubLanguage("es-MX"), isDubLanguage("ES"), isDubLanguage("auto"), isDubLanguage("")], [true, true, true, false, false, false, false]);
eq("language names", [dubLanguageName("es"), dubLanguageName("auto"), dubLanguageName(null), dubLanguageName("pt-BR"), dubLanguageName("xx")], ["Spanish", "Auto-detect", "Auto-detect", "Portuguese", "XX"]);
eq("menu groups: Common (its order) then All", dubLanguageGroups().map((g) => [g.group, g.items.length]), [["Common", COMMON_DUB_CODES.length], ["All languages", DUB_LANGUAGES.length]]);

// ── the link ──
eq("link sites", [
  linkKindOf("https://www.youtube.com/watch?v=abc"),
  linkKindOf("https://youtu.be/abc"),
  linkKindOf("https://m.youtube.com/shorts/abc"),
  linkKindOf("https://www.tiktok.com/@a/video/1"),
  linkKindOf("https://vm.tiktok.com/xyz"),
  linkKindOf("https://www.instagram.com/reel/abc/"),
  linkKindOf("https://x.com/a/status/1"),
  linkKindOf("https://twitter.com/a/status/1"),
  linkKindOf("https://storage.ascensuslab.com/uploads/u/1.mp4"),
], ["youtube", "youtube", "youtube", "tiktok", "tiktok", "instagram", "x", "x", "file"]);
eq("not links", [linkKindOf("hello"), linkKindOf("ftp://a.com/x.mp4"), linkKindOf("javascript:alert(1)"), linkKindOf(""), linkKindOf("https://u:p@a.com/x"), linkKindOf("https://notyoutube.com/x"), linkKindOf(42)], [null, null, null, null, null, "file", null]);

// ── the body ──
const okLink = readDubBody({ source: { kind: "link", url: " https://youtu.be/abc " }, target: "es" });
eq("body: a link with the defaults", okLink, {
  source: { kind: "link", url: "https://youtu.be/abc", site: "youtube" },
  target: "es",
  sourceLang: "auto",
  speakers: 0,
  keepBackground: true,
  highestResolution: false,
  watermark: false,
  start: null,
  end: null,
  name: "YouTube video",
});
const upUrl = `${storageBase()}/uploads/u1/1-ab.mp4`;
const up = readDubBody({ source: { kind: "upload", url: upUrl, filename: "My clip.mp4" }, target: "fr", sourceLang: "en", speakers: 2, keepBackground: false, highestResolution: true, watermark: true, start: "3", end: 12.7 });
eq("body: an upload with every option", up, {
  source: { kind: "upload", url: upUrl, filename: "My clip.mp4" },
  target: "fr",
  sourceLang: "en",
  speakers: 2,
  keepBackground: false,
  highestResolution: true,
  watermark: true,
  start: 3,
  end: 12,
  name: "My clip.mp4",
});
const refusals = [
  readDubBody(null),
  readDubBody({ target: "es" }),
  readDubBody({ source: { kind: "upload", url: "https://evil.com/a.mp4" }, target: "es" }),
  readDubBody({ source: { kind: "link", url: "nope" }, target: "es" }),
  readDubBody({ source: { kind: "link", url: "https://youtu.be/a" }, target: "xx" }),
  readDubBody({ source: { kind: "link", url: "https://youtu.be/a" }, target: "es", sourceLang: "zz" }),
  readDubBody({ source: { kind: "link", url: "https://youtu.be/a" }, target: "es", sourceLang: "es" }),
  readDubBody({ source: { kind: "link", url: "https://youtu.be/a" }, target: "es", speakers: 12 }),
  readDubBody({ source: { kind: "link", url: "https://youtu.be/a" }, target: "es", start: -1 }),
  readDubBody({ source: { kind: "link", url: "https://youtu.be/a" }, target: "es", start: 10, end: 5 }),
];
eq("body: every refusal is a sentence", refusals.map((r) => "error" in r && typeof r.error === "string" && r.error.length > 10), refusals.map(() => true));
eq("body: the name is cleaned and capped", (readDubBody({ source: { kind: "link", url: "https://youtu.be/a" }, target: "es", name: "  a\u0000b   c " + "x".repeat(200) }) as DubRequest).name.length, 80);

// ── the form ──
eq("form: the defaults", dubFormOf(okLink as DubRequest), [
  ["name", "YouTube video"],
  ["source_url", "https://youtu.be/abc"],
  ["source_lang", "auto"],
  ["target_lang", "es"],
  ["num_speakers", "0"],
  ["watermark", "false"],
  ["highest_resolution", "false"],
  ["drop_background_audio", "false"],
  ["mode", "automatic"],
]);
eq("form: every option (background kept = not dropped; the part in seconds)", dubFormOf(up as DubRequest).slice(2), [
  ["source_lang", "en"],
  ["target_lang", "fr"],
  ["num_speakers", "2"],
  ["watermark", "true"],
  ["highest_resolution", "true"],
  ["drop_background_audio", "true"],
  ["mode", "automatic"],
  ["start_time", "3"],
  ["end_time", "12"],
]);

// ── the status ──
eq("status words", [dubStateOf("dubbed"), dubStateOf("failed"), dubStateOf("dubbing"), dubStateOf("queued"), dubStateOf("preparing"), dubStateOf(""), dubStateOf("cloning", "boom"), dubStateOf("dubbing", "partial")], ["done", "failed", "working", "working", "working", "working", "failed", "working"]);
eq("file type", [dubExtOf("video/mp4"), dubExtOf("audio/mpeg"), dubExtOf(null), dubExtOf("application/octet-stream")], ["mp4", "mp3", "mp4", "mp4"]);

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
eq("keys", [dubIndexKey("u-1"), dubFileKey("u/../x", "abcdef", "mp4"), isDubId("abc_DEF-123"), isDubId("../x"), isDubId("ab")], ["generations/u-1/dubbing/index.json", "generations/u____x/dubbing/abcdef.mp4", true, false, false]);
eq("file name", [dubFilename({ name: "My clip.mp4", target: "es", ext: "mp4", id: "x" }), dubFilename({ name: "\"a/b\"", target: "fr", ext: null, id: "x" })], ["My clip - es.mp4", "a b - fr.mp4"]);
eq("view: the file only once done and copied", [dubView(item("aaaaaa1", "t")).fileUrl, dubView(item("aaaaaa1", "t", { state: "done", ext: "mp4" })).downloadUrl], [null, "/api/voice/dubbing/aaaaaa1/file?download=1"]);

// ── the error words ──
eq("failures", [
  dubFailureOf(new Error("ELEVENLABS_API_KEY is not configured.")).code,
  dubFailureOf(new Error("ElevenLabs 401 [quota_exceeded]: This request exceeds your quota of 100.")).code,
  dubFailureOf(new Error("ElevenLabs 401 [invalid_api_key]: Invalid API key")).code,
  dubFailureOf(new Error("ElevenLabs 401 [missing_permissions]: The API key you used is missing the permission dubbing_write to execute this operation.")).code,
  dubFailureOf(new Error("ElevenLabs 429: busy")).code,
  dubFailureOf(new Error("ElevenLabs 400: Free and Starter plans must use a watermark for video dubbing")).code,
  dubFailureOf(new Error("ElevenLabs 400: The file duration is longer than the maximum allowed of 45 minutes")).code,
  dubFailureOf(new Error("ElevenLabs 400: Could not download the video from the url")).code,
  dubFailureOf(new Error("ElevenLabs 500: oops")).code,
  dubFailureOf(new Error("ElevenLabs did not answer in 110s.")).code,
  dubFailureOf(new Error("something else")).code,
], ["not_configured", "quota", "elevenlabs_refused", "missing_permissions", "elevenlabs_busy", "watermark_required", "too_long", "unsupported_link", "elevenlabs_failed", "elevenlabs_timeout", "failed"]);
eq("failure statuses", [dubFailureOf(new Error("ElevenLabs 401 [quota_exceeded]: x")).status, dubFailureOf(new Error("ElevenLabs 400: watermark required")).status], [402, 400]);
eq("a failed dub's words", [dubErrorWords(null), dubErrorWords("Insufficient credits"), dubErrorWords("weird")], [DUB_WORDS.failed, DUB_WORDS.quota, "ElevenLabs couldn't dub it: weird"]);
eq("ElevenLabs refusal bodies", [
  elRefusalText(JSON.stringify({ detail: { status: "quota_exceeded", message: "no credits" } })),
  elRefusalText(JSON.stringify({ detail: [{ msg: "field required" }, { msg: "bad" }] })),
  elRefusalText(JSON.stringify({ detail: "plain" })),
  elRefusalText("<html>"),
], [{ code: "quota_exceeded", message: "no credits" }, { code: null, message: "field required; bad" }, { code: null, message: "plain" }, { code: null, message: "<html>" }]);

// ── the server, on a memory store and a fake ElevenLabs ──
type Call = { method: string; path: string; form?: Record<string, string>; key?: string };
const calls: Call[] = [];
let elStatus = "dubbing";
let deleteAnswer = 200;
const fakeFetch = async (url: string, init?: RequestInit): Promise<Response> => {
  const u = new URL(url);
  const method = (init?.method ?? "GET").toUpperCase();
  const key = (init?.headers as Record<string, string>)["xi-api-key"];
  const form = init?.body instanceof FormData ? Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, String(v)])) : undefined;
  calls.push({ method, path: u.pathname, form, key });
  if (method === "POST" && u.pathname === "/v1/dubbing") return Response.json({ dubbing_id: "dub_TEST01", expected_duration_sec: 42 });
  if (method === "GET" && u.pathname === "/v1/dubbing/dub_TEST01") return Response.json({ dubbing_id: "dub_TEST01", status: elStatus, source_language: "en", target_languages: ["es"], media_metadata: { content_type: "video/mp4", duration: 13.4 }, error: elStatus === "failed" ? "Could not download the video" : null });
  if (method === "GET" && u.pathname === "/v1/dubbing/dub_TEST01/audio/es") return new Response(new Uint8Array([1, 2, 3, 4]), { headers: { "content-type": "video/mp4" } });
  if (method === "DELETE") return deleteAnswer === 200 ? Response.json({ status: "ok" }) : Response.json({ detail: { status: "not_found", message: "gone" } }, { status: 404 });
  return Response.json({ detail: "unexpected" }, { status: 500 });
};
const el = new ElevenDubbing({ apiKey: "test-key", baseUrl: "https://el.test", fetch: fakeFetch });
const store = new MemoryStore();
const at = () => new Date("2026-12-12T12:00:00Z");

const made = await startDub({ store, ownerId: "owner-1", actorId: "actor-1", req: okLink as DubRequest, el, now: at });
eq("start: one POST with the form and the key", [calls.length, calls[0].method, calls[0].path, calls[0].form?.target_lang, calls[0].form?.source_url, calls[0].key], [1, "POST", "/v1/dubbing", "es", "https://youtu.be/abc", "test-key"]);
eq("start: filed in front, working", [made.id, made.state, made.expectedSec, (await listDubs(store, "owner-1")).map((d) => d.id)], ["dub_TEST01", "working", 42, ["dub_TEST01"]]);
eq("another account sees none of it", await listDubs(store, "owner-2"), []);

const still = await refreshDub({ store, ownerId: "owner-1", id: "dub_TEST01", el, now: at });
eq("refresh while dubbing: working, nothing copied", [still.state, still.ext, still.detectedLang, calls.filter((c) => c.path.includes("/audio/")).length], ["working", null, "en", 0]);

elStatus = "dubbed";
const done = await refreshDub({ store, ownerId: "owner-1", id: "dub_TEST01", el, now: at });
eq("refresh once dubbed: done, the file copied to the store", [done.state, done.ext, done.durationSec, [...(store.files.get(dubFileKey("owner-1", "dub_TEST01", "mp4")) ?? [])]], ["done", "mp4", 13.4, [1, 2, 3, 4]]);
const n = calls.length;
await refreshDub({ store, ownerId: "owner-1", id: "dub_TEST01", el, now: at });
eq("refresh when done: answered from the history (no call)", calls.length, n);

let refused = "";
try {
  await refreshDub({ store, ownerId: "owner-2", id: "dub_TEST01", el });
} catch (e) {
  refused = e instanceof DubNotFound ? "not found" : String(e);
}
eq("another account's dub: not found, ElevenLabs never asked", [refused, calls.length], ["not found", n]);
const zeroDur = new ElevenDubbing({ apiKey: "k", baseUrl: "https://el.test", fetch: async () => Response.json({ dubbing_id: "z", status: "dubbed", media_metadata: { content_type: "video/mp4", duration: 0 } }) });
eq("ElevenLabs' duration 0 (a real dub's answer) reads as unknown", (await zeroDur.get("z")).media_metadata?.duration, null);

deleteAnswer = 404; // already gone at ElevenLabs = fine
await removeDub({ store, ownerId: "owner-1", id: "dub_TEST01", el });
eq("remove: DELETE sent, out of the list, the local copy deleted", [calls.at(-1)?.method, await listDubs(store, "owner-1"), store.files.has(dubFileKey("owner-1", "dub_TEST01", "mp4"))], ["DELETE", [], false]);

// a failed dub
elStatus = "failed";
await startDub({ store, ownerId: "owner-1", actorId: "actor-1", req: okLink as DubRequest, el, now: at });
const bad = await refreshDub({ store, ownerId: "owner-1", id: "dub_TEST01", el, now: at });
eq("a failed dub: failed, in words", [bad.state, bad.error], ["failed", DUB_WORDS.badLink]);

// a refusal at the start files nothing
const refusing = new ElevenDubbing({ apiKey: "k", baseUrl: "https://el.test", fetch: async () => Response.json({ detail: { status: "quota_exceeded", message: "This request exceeds your quota" } }, { status: 401 }) });
const s2 = new MemoryStore();
let code = "";
try {
  await startDub({ store: s2, ownerId: "o", actorId: "a", req: okLink as DubRequest, el: refusing });
} catch (e) {
  code = dubFailureOf(e).code;
}
eq("a refused start: quota, nothing filed", [code, await listDubs(s2, "o")], ["quota", []]);
let nokey = "";
try {
  await new ElevenDubbing({ apiKey: "", fetch: fakeFetch }).get("dub_TEST01");
} catch (e) {
  nokey = dubFailureOf(e).code;
}
eq("no key: not_configured, nothing sent", nokey, "not_configured");

// ── the routes' source ──
for (const r of ["dubbing/route.ts", "dubbing/[id]/route.ts", "dubbing/[id]/file/route.ts"]) {
  const s = src(`src/app/api/voice/${r}`);
  const handlers = s.match(/export async function (GET|POST|DELETE)\([^)]*\) \{\s*const \{ user, refusal \} = await requireVoiceUser\(\);\s*if \(!user\) return refusal;/g) ?? [];
  const all = s.match(/export async function (GET|POST|DELETE)/g) ?? [];
  eq(`route ${r}: every handler starts with the RV gate`, [all.length > 0, handlers.length === all.length], [true, true]);
}
eq("route [id]: maxDuration 300 (the copy)", /export const maxDuration = 300;/.test(src("src/app/api/voice/dubbing/[id]/route.ts")), true);
// repinned RV-OWN 12-12: the page gates through ownerGate.ts (the list OR an agency owner) — was rvAllowed(email, …)
eq("page: gated on rvAllowedFor → notFound()", /if \(!\(await rvAllowedFor\(email, personId\)\)\) notFound\(\);/.test(src("src/app/(app)/dubbing/page.tsx")), true);
eq("account menu: Dubbing only when `dubbing`", /\{dubbing && \(\s*<Link href="\/dubbing"/.test(src("src/components/shell/AccountMenu.tsx")), true);

// ── the page and the menu, rendered (no browser: the first paint) ──
const { default: DubbingPage } = await import("@/components/dubbing/DubbingPage");
const page = renderToStaticMarkup(h(DubbingPage));
eq("page: title, Link | Upload, Dub into Spanish, Spoken in Auto-detect, Dub off until a link", [
  page.includes(">Dubbing</h1>"),
  /data-db-kind="link"[^>]*>Link</.test(page) && /data-db-kind="upload"[^>]*>Upload</.test(page),
  /data-db-lang="es"[^>]*><span class="v">Spanish</.test(page),
  /data-db-lang="auto"[^>]*><span class="v">Auto-detect</.test(page),
  /<button[^>]*disabled=""[^>]*data-db-go/.test(page) || /data-db-go[^>]*disabled/.test(page),
  page.includes("data-db-adv"),
], [true, true, true, true, true, false]);
const { MenuView } = await import("@/components/shell/AccountMenu");
const menuOf = (dubbing?: boolean) => renderToStaticMarkup(h(MenuView as never, { name: "adam", email: null, spend: "$—", keyLast4: null, themePref: "system", ...(dubbing === undefined ? {} : { dubbing }) } as never));
eq("account menu: the Dubbing row only on the gate", [menuOf(true).includes('href="/dubbing"'), menuOf(false).includes("/dubbing"), menuOf().includes("/dubbing")], [true, false, false]);

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);
