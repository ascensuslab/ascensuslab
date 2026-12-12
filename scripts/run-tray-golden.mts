// NT1 (2026-12-12, docs/changes/2026-12-12-run-tray-nt1.md): the running-jobs tray's rules.
//   H  where a click goes: a Studio try → its show; Seedance creative's Write → the write hand-off on her; a carousel
//      slide again / a voice pass → the try they belong to; a bar step with no try → the Studio; anything else → History
//   T  the titles and what a run makes
//   L  the lines ("Running · 12 s", "Done · 3 min ago", "Failed · why", "Waiting for you")
//   R  what shows: moving + waiting first (newest first), then finished since `since`, the × honoured, stopped never
//   K  what the browser keeps: read defensively, `since` never in the future, old × forgotten
//   A  the route answer read defensively
//   W  Seedance creative's write opened again (lib/studio/scWriteHandoff.ts): waits, lands with the text it replaced,
//      leaves the box alone when it holds it, says why on a failure; Undo only while the box holds the landed prompt
// `npm run run-tray:golden`.
import { strict as assert } from "node:assert";
import {
  TRAY_COPY, makesOf, readTrayAnswer, readTrayKept, spanOf, trayHrefOf, trayLineOf, trayRowsOf, trayTitleOf, withGone,
  type TrayRun, type TrayRunFacts,
} from "@/lib/runTray/model";
import { scPromptOf, scWriteLanding, scWriteUndo } from "@/lib/studio/scWriteHandoff";
import { SC_ENGINE, readScSettings, scSettingsValue, SC_DEFAULTS } from "@/lib/studio/seedanceCreative";
import { newDraft, type StudioDraft } from "@/lib/studio/play";

let n = 0;
const ok = (name: string, f: () => void) => {
  f();
  n++;
  console.log(`  ✓ ${name}`);
};

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const HER = "44444444-4444-4444-8444-444444444444";
const facts = (p: Partial<TrayRunFacts>): TrayRunFacts => ({ id: A, status: "running", slug: null, source: "studio", note: null, model: "bytedance/seedream-v5.5/edit", page: null, tool: null, of: null, ...p });
const href = (p: Partial<TrayRunFacts>, kind?: string | null) => {
  const f = facts(p);
  return trayHrefOf(f, makesOf(f, kind));
};

console.log("H · where a click goes");
ok("a picture try → the Studio, that try on show", () => assert.equal(href({}, "image"), `/studio?kind=image&show=${A}`));
ok("a video try → the Studio's video side, on show", () => assert.equal(href({ model: "alibaba/wan-3.0-prime/reference-to-video" }, "video"), `/studio?kind=video&show=${A}`));
ok("a custom engine's try → on show (Character swap video is a video)", () => assert.equal(href({ model: "custom:character-swap-video" }), `/studio?kind=video&show=${A}`));
ok("Seedance creative's Write → the write hand-off on her", () =>
  assert.equal(href({ page: "sc-step", model: SC_ENGINE, characterId: HER }), `/studio?kind=video&engine=seedance-creative&write=${A}&for=${HER}`));
ok("… without her when the run names nobody", () => assert.equal(href({ page: "sc-step", model: SC_ENGINE }), `/studio?kind=video&engine=seedance-creative&write=${A}`));
ok("a carousel slide again → the carousel's try", () => assert.equal(href({ page: "carousel-step", model: "custom:carousel", of: B.toUpperCase() }), `/studio?kind=image&show=${B}`));
ok("her voice on a video → the video's try", () => assert.equal(href({ page: "voice", model: "veed/lipsync", of: C }), `/studio?kind=video&show=${C}`));
ok("a Cut-out tool's try → on show", () => assert.equal(href({ page: "helper", tool: "cutout", model: "meta/sam-3/image-segmentation" }), `/studio?kind=image&show=${A}`));
ok("the Prompt tool's answer / the Meta prompt again → the Studio", () => {
  assert.equal(href({ page: "helper", tool: "prompt", model: "x" }), "/studio?kind=image");
  assert.equal(href({ page: "swap-step", model: "custom:character-swap" }), "/studio?kind=image");
});
ok("a step without the try it belongs to → the Studio", () => assert.equal(href({ page: "voice", model: "veed/lipsync", of: "nope" }), "/studio?kind=video"));
ok("not the Studio's (Playground, a clean outfit, raw sort) → History", () => {
  assert.equal(href({ source: "playground" }), `/history/${A}`);
  assert.equal(href({ source: "studio", model: null, slug: "outfit-clean" }), `/history/${A}`);
  assert.equal(href({ source: "library", slug: "raw-sort" }), `/history/${A}`);
});

console.log("T · titles and kinds");
ok("the note without the Studio's head", () => {
  assert.equal(trayTitleOf({ note: "Studio · Seedance creative · the prompt", slug: "seedance-creative" }), "Seedance creative · the prompt");
  assert.equal(trayTitleOf({ note: "Her voice · lip-sync", slug: null }), "Her voice · lip-sync");
});
ok("no note → the slug in words, else Run", () => {
  assert.equal(trayTitleOf({ note: null, slug: "builtin:outfit-clean" }), "Outfit clean");
  assert.equal(trayTitleOf({ note: "", slug: null }), "Run");
});
ok("what a run makes", () => {
  assert.equal(makesOf({ model: SC_ENGINE, page: "sc-step", tool: null }), "text");
  assert.equal(makesOf({ model: SC_ENGINE, page: null, tool: null }), "video");
  assert.equal(makesOf({ model: "custom:carousel", page: null, tool: null }), "image");
  assert.equal(makesOf({ model: "some/model", page: null, tool: null }, "video"), "video");
  assert.equal(makesOf({ model: "bytedance/seedance-2.5/reference-to-video", page: null, tool: null }), "video");
  assert.equal(makesOf({ model: "bytedance/seedream-v5.5/edit", page: null, tool: null }), "image");
});

console.log("L · the lines");
const T0 = Date.parse("2026-12-12T15:00:00Z");
const run = (p: Partial<TrayRun>): TrayRun => ({ id: A, status: "running", title: "x", makes: "image", characterName: null, still: null, href: "/studio", createdAt: new Date(T0 - 60_000).toISOString(), startedAt: null, finishedAt: null, error: null, ...p });
ok("spans", () => {
  assert.equal(spanOf(12_400), "12 s");
  assert.equal(spanOf(4 * 60_000 + 5_000), "4 min");
  assert.equal(spanOf(65 * 60_000), "1 h 5 min");
  assert.equal(spanOf(120 * 60_000), "2 h");
});
ok("running counts from its start", () => assert.equal(trayLineOf(run({ startedAt: new Date(T0 - 12_000).toISOString() }), T0), "Running · 12 s"));
ok("queued · waiting", () => {
  assert.equal(trayLineOf(run({ status: "queued" }), T0), "Queued");
  assert.equal(trayLineOf(run({ status: "paused" }), T0), TRAY_COPY.paused);
});
ok("done: just now, then ago", () => {
  assert.equal(trayLineOf(run({ status: "done", finishedAt: new Date(T0 - 10_000).toISOString() }), T0), "Done · just now");
  assert.equal(trayLineOf(run({ status: "done", finishedAt: new Date(T0 - 3 * 60_000).toISOString() }), T0), "Done · 3 min ago");
});
ok("failed names why", () => assert.equal(trayLineOf(run({ status: "failed", error: "No credit left" }), T0), "Failed · No credit left"));

console.log("R · what shows");
const kept0 = { since: T0 - 30 * 60_000, gone: {}, folded: false };
ok("moving first (newest first), then finished (newest end first); stopped never", () => {
  const rows = trayRowsOf(
    [
      run({ id: A, status: "done", finishedAt: new Date(T0 - 5 * 60_000).toISOString() }),
      run({ id: B, status: "running", createdAt: new Date(T0 - 2 * 60_000).toISOString() }),
      run({ id: C, status: "paused", createdAt: new Date(T0 - 60_000).toISOString() }),
      run({ id: HER, status: "cancelled" }),
    ],
    kept0,
  );
  assert.deepEqual(rows.map((r) => r.id), [C, B, A]);
});
ok("finished before `since` is no news; finished after it is", () => {
  const old = run({ id: A, status: "done", createdAt: new Date(T0 - 60 * 60_000).toISOString(), finishedAt: new Date(T0 - 40 * 60_000).toISOString() });
  const fresh = run({ id: B, status: "failed", createdAt: new Date(T0 - 60 * 60_000).toISOString(), finishedAt: new Date(T0 - 60_000).toISOString() });
  assert.deepEqual(trayRowsOf([old, fresh], kept0).map((r) => r.id), [B]);
});
ok("× takes a row away, running or finished", () => {
  const k = withGone(kept0, [A, B], T0);
  assert.deepEqual(trayRowsOf([run({ id: A }), run({ id: B, status: "done", finishedAt: new Date(T0).toISOString() }), run({ id: C })], k).map((r) => r.id), [C]);
});

console.log("K · what the browser keeps");
ok("nothing kept → since = now, nothing gone, the fold never chosen", () => assert.deepEqual(readTrayKept(null, T0), { since: T0, gone: {}, folded: null }));
ok("garbage, a future since, a bad id, an old × → dropped", () => {
  const k = readTrayKept(JSON.stringify({ since: T0 + 5_000, gone: { [A]: T0 - 1_000, nope: T0, [B]: T0 - 3 * 24 * 3_600_000 }, folded: true }), T0);
  assert.deepEqual(k, { since: T0, gone: { [A]: T0 - 1_000 }, folded: true });
  assert.deepEqual(readTrayKept("{not json", T0), { since: T0, gone: {}, folded: null });
});

console.log("A · the route answer");
ok("only well-formed runs pass", () => {
  const a = readTrayAnswer({ runs: [run({}), { ...run({}), href: "https://evil.example/" }, { ...run({}), status: "weird" }, { id: "x" }, null] });
  assert.equal(a.runs.length, 1);
  assert.deepEqual(readTrayAnswer("<html>"), { runs: [] });
});

console.log("W · Seedance creative's write opened again");
const sc = (p: Partial<typeof SC_DEFAULTS>): StudioDraft => ({ ...newDraft(), model: "bytedance/seedream-v5.5/edit", settings: { [SC_ENGINE]: scSettingsValue({ ...SC_DEFAULTS, ...p }) } });
const view = (status: string, prompt?: string, error: string | null = null) => ({ id: A, status, outputs: prompt === undefined ? null : { prompt }, error, steps: [] });
ok("still writing → the bar waits for it, on the engine", () => {
  const l = scWriteLanding(sc({}), view("running"));
  assert.equal(l.kind, "writing");
  if (l.kind !== "writing") return;
  assert.equal(l.draft.model, SC_ENGINE);
  assert.equal(readScSettings(l.draft.settings[SC_ENGINE]).writing, A);
});
ok("still writing and already waited for here, or another write in flight → nothing changes", () => {
  assert.equal(scWriteLanding(sc({ writing: A }), view("running")).kind, "same");
  assert.equal(scWriteLanding(sc({ writing: B }), view("queued")).kind, "same");
});
ok("written → its prompt in the box, the old text given back, the flight mark cleared", () => {
  const l = scWriteLanding(sc({ prompt: "my old words", writing: A, note: "keep me" }), view("done", "@Image1 dances"));
  assert.equal(l.kind, "landed");
  if (l.kind !== "landed") return;
  assert.equal(l.was, "my old words");
  const s = readScSettings(l.draft.settings[SC_ENGINE]);
  assert.equal(s.prompt, "@Image1 dances");
  assert.equal(s.writing, "");
  assert.equal(s.note, "keep me");
  assert.equal(scPromptOf(l.draft), "@Image1 dances");
});
ok("written and already in the box → nothing changes", () => assert.equal(scWriteLanding(sc({ prompt: "@Image1 dances" }), view("done", "@Image1 dances")).kind, "same"));
ok("written but empty / failed / stopped → why", () => {
  assert.deepEqual(scWriteLanding(sc({}), view("done", "  ")), { kind: "failed", why: "Neon gave no prompt." });
  assert.deepEqual(scWriteLanding(sc({}), { ...view("failed", undefined, "run error"), steps: [{ error: null }, { error: "Neon refused" }] }), { kind: "failed", why: "Neon refused" });
  assert.deepEqual(scWriteLanding(sc({}), view("failed", undefined, "run error")), { kind: "failed", why: "run error" });
  assert.deepEqual(scWriteLanding(sc({}), view("cancelled")), { kind: "failed", why: "The write was stopped." });
});
ok("Undo puts the old text back only while the box holds the landed prompt", () => {
  const d = sc({ prompt: "@Image1 dances" });
  assert.equal(scPromptOf(scWriteUndo(d, "@Image1 dances", "my old words")), "my old words");
  const typed = sc({ prompt: "typed since" });
  assert.equal(scWriteUndo(typed, "@Image1 dances", "my old words"), typed);
});

console.log(`\nrun-tray golden: ${n}/${n} passed`);
