// NT1 (2026-12-12, docs/changes/2026-12-12-run-tray-nt1.md): the running-jobs tray's rules.
//   H  where a click goes: a Studio try → its show; Seedance creative's old Write → the engine on her; a carousel
//      slide again / a voice pass → the try they belong to; a bar step with no try → the Studio; anything else → History
//   T  the titles and what a run makes
//   L  the lines ("Running · 12 s", "Done · 3 min ago", "Failed · why", "Waiting for you")
//   R  what shows: moving + waiting first (newest first), then finished since `since`, the × honoured, stopped never
//   K  what the browser keeps: read defensively, `since` never in the future, old × forgotten
//   A  the route answer read defensively
//   P  TT1 (2026-12-14): a press of several Tries in one run (Character swap, Describe & generate, Krea 2) = one row
//      per take, its own state, its own × and a click to that take
//   (W, the Write hand-off, went with Seedance creative's Write — ET2, 2026-12-13: an old write run opens the engine)
//   D  DP1 (2026-12-14): a download's row — its line at each step, its bar, the failed files by name, the title, the
//      server zip's NDJSON lines read defensively, the ended rows kept
// `npm run run-tray:golden`.
import { strict as assert } from "node:assert";
import {
  TRAY_COPY, makesOf, readTrayAnswer, readTrayKept, spanOf, takeKeyOf, takeStateOf, takesOfRun, trayHrefOf, trayLineOf, trayRowsOf, trayTitleOf, withGone,
  type TrayRun, type TrayRunFacts,
} from "@/lib/runTray/model";
import { SC_ENGINE } from "@/lib/studio/seedanceCreative";
import { DL_KEEP_ENDED, dlFailedLineOf, dlFractionOf, dlLineOf, dlStatusOf, dlTitleOf, mbOf, newJob, readZipLine, splitLines, trimJobs, type DlJob } from "@/lib/downloads/model";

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
ok("Seedance creative's old Write (ET2: no Write any more) → the engine on her", () =>
  assert.equal(href({ page: "sc-step", model: SC_ENGINE, characterId: HER }), `/studio?kind=video&engine=seedance-creative&for=${HER}`));
ok("… without her when the run names nobody", () => assert.equal(href({ page: "sc-step", model: SC_ENGINE }), `/studio?kind=video&engine=seedance-creative`));
ok("a carousel slide again → the carousel's try", () => assert.equal(href({ page: "carousel-step", model: "custom:carousel", of: B.toUpperCase() }), `/studio?kind=image&show=${B}`));
ok("her voice on a video → the video's try", () => assert.equal(href({ page: "voice", model: "veed/lipsync", of: C }), `/studio?kind=video&show=${C}`));
ok("a Cut-out tool's try → on show", () => assert.equal(href({ page: "helper", tool: "cutout", model: "meta/sam-3/image-segmentation" }), `/studio?kind=image&show=${A}`));
ok("TB1 the Prompt tool's try → on show (its inputs back in its bar); the Meta prompt again → the Studio", () => {
  assert.equal(href({ page: "helper", tool: "prompt", model: "x" }), `/studio?kind=image&show=${A}`);
  assert.equal(href({ page: "swap-step", model: "custom:character-swap" }), "/studio?kind=image");
});
ok("TB1 an Enhance prompt → the Studio it was pressed in, its bar back with the enhanced prompt (`show`), a text step", () => {
  assert.equal(href({ page: "enhance", tool: "video", model: "google/gemini-3.8-flash" }), `/studio?kind=video&show=${A}`);
  assert.equal(href({ page: "enhance", tool: "image", model: "deepseek/deepseek-v4.1-flash-1017" }), `/studio?kind=image&show=${A}`);
  assert.equal(makesOf({ page: "enhance", tool: "video", model: "google/gemini-3.8-flash" }), "text");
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
const run = (p: Partial<TrayRun>): TrayRun => ({ key: p.take ? takeKeyOf(p.id ?? A, p.take) : (p.id ?? A), take: null, id: A, status: "running", title: "x", makes: "image", characterName: null, still: null, href: "/studio", createdAt: new Date(T0 - 60_000).toISOString(), startedAt: null, finishedAt: null, error: null, ...p });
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
ok("TT1: a row from an older build (no key) is its run's; a take's key is <run>#<take>", () => {
  const { key: _k, take: _t, ...old } = run({ id: B });
  void _k;
  void _t;
  assert.deepEqual(readTrayAnswer({ runs: [old] }).runs.map((r) => [r.key, r.take]), [[B, null]]);
  assert.deepEqual(readTrayAnswer({ runs: [{ ...run({ id: B }), take: 2 }, { ...run({ id: C }), take: 12 }] }).runs.map((r) => [r.key, r.take]), [[`${B}#2`, 2], [C, null]]);
});

console.log("P · a press of several tries (TT1)");
ok("the take engines' Studio tries are as many rows as their Tries; the rest one", () => {
  assert.equal(takesOfRun({ source: "studio", model: "custom:describe", page: null }, "2"), 2);
  assert.equal(takesOfRun({ source: "studio", model: "custom:character-swap", page: null }, 4), 4);
  assert.equal(takesOfRun({ source: "studio", model: "custom:krea2", page: null }, "3"), 3);
  assert.equal(takesOfRun({ source: "studio", model: "custom:carousel", page: null }, "2"), 2); // CB1: a carousel run with a swap stamp
  assert.equal(takesOfRun({ source: "studio", model: "custom:describe", page: null }, null), 1);
  assert.equal(takesOfRun({ source: "studio", model: "custom:describe", page: null }, "9"), 4);
  assert.equal(takesOfRun({ source: "studio", model: "custom:happywan", page: null }, "2"), 1); // Motion control: a run per press
  assert.equal(takesOfRun({ source: "studio", model: "bytedance/seedream-v5.5/edit", page: null }, "2"), 1); // a run per try
  assert.equal(takesOfRun({ source: "studio", model: "custom:character-swap", page: "swap-step" }, "2"), 1); // a bar step
  assert.equal(takesOfRun({ source: "playground", model: "custom:describe", page: null }, "2"), 1);
});
ok("a take's click → that take on show", () => {
  const f = facts({ model: "custom:describe" });
  assert.equal(trayHrefOf(f, "image", 2), `/studio?kind=image&show=${A}&take=2`);
  assert.equal(trayHrefOf(f, "image"), `/studio?kind=image&show=${A}`);
});
ok("a take's state: its picture → done; its step failed / refused → failed; the run ended without it → failed; else the run's", () => {
  const r = (status: TrayRun["status"], error: string | null = null) => ({ status, error, finishedAt: status === "done" || status === "failed" ? "2026-12-14T10:07:17Z" : null });
  const url = "https://storage.ascensuslab.com/x.png";
  assert.deepEqual(takeStateOf(r("running"), { status: "done", error: null, url, finishedAt: "2026-12-14T10:06:33Z" }), { status: "done", error: null, finishedAt: "2026-12-14T10:06:33Z", url });
  assert.equal(takeStateOf(r("running"), { status: "running", error: null, url: null, finishedAt: null }).status, "running");
  assert.equal(takeStateOf(r("running"), undefined).status, "running");
  assert.equal(takeStateOf(r("queued"), undefined).status, "queued");
  assert.equal(takeStateOf(r("paused"), undefined).status, "paused");
  assert.deepEqual(takeStateOf(r("running"), { status: "skipped", error: 'Step "swaps": The model refused this picture', url: null, finishedAt: "2026-12-14T10:06:00Z" }), { status: "failed", error: "The model refused this picture", finishedAt: "2026-12-14T10:06:00Z", url: null });
  assert.equal(takeStateOf(r("running"), { status: "skipped", error: null, url: null, finishedAt: null }).status, "running");
  assert.equal(takeStateOf(r("failed", "No credit left"), undefined).error, "No credit left");
  assert.equal(takeStateOf(r("done"), { status: "skipped", error: null, url: null, finishedAt: null }).error, "It did not run.");
});
ok("each take its own row and its own ×; a run's × (before TT1) takes all its takes", () => {
  const t1 = run({ id: A, take: 1, createdAt: new Date(T0 - 60_000).toISOString() });
  const t2 = run({ id: A, take: 2, createdAt: new Date(T0 - 60_000).toISOString() });
  const b = run({ id: B, createdAt: new Date(T0 - 2 * 60_000).toISOString() });
  assert.deepEqual(trayRowsOf([t2, t1, b], kept0).map((x) => x.key), [`${A}#2`, `${A}#1`, B]);
  assert.deepEqual(trayRowsOf([t2, t1, b], withGone(kept0, [`${A}#2`], T0)).map((x) => x.key), [`${A}#1`, B]);
  assert.deepEqual(trayRowsOf([t2, t1, b], withGone(kept0, [A], T0)).map((x) => x.key), [B]);
  assert.deepEqual(Object.keys(readTrayKept(JSON.stringify({ since: T0, gone: { [`${A}#2`]: T0, [`${A}#x`]: T0 } }), T0).gone), [`${A}#2`]);
});

console.log("D · a download's row (DP1)");
{
  const MB = 1024 * 1024;
  const j = (p: Partial<DlJob>): DlJob => ({ ...newJob({ id: "dl-1", title: "All generations · 20 pictures", total: 20, where: "browser", now: T0 }), ...p });
  ok("the line at each step: ready · fetching N of M · zipping % · finishing · several zips", () => {
    assert.equal(dlLineOf(j({})), "Getting the files ready");
    assert.equal(dlLineOf(j({ prepare: "Copying 8 of 20 to our storage" })), "Copying 8 of 20 to our storage");
    assert.equal(dlLineOf(j({ phase: "fetch", done: 7, bytes: 34 * MB })), "Fetching 7 of 20 · 34 MB");
    assert.equal(dlLineOf(j({ phase: "fetch", where: "server", done: 7, bytes: 34 * MB, totalBytes: 98 * MB })), "Zipping 7 of 20 · 34 of 98 MB");
    assert.equal(dlLineOf(j({ phase: "zip", zipPct: 44.6 })), "Zipping 45%");
    assert.equal(dlLineOf(j({ phase: "finish", where: "server" })), "Finishing the zip");
    assert.equal(dlLineOf(j({ phase: "fetch", where: "server", total: 120, done: 57, zips: { at: 2, of: 3 } })), "Zip 2 of 3 · 57 of 120");
    assert.equal(dlLineOf(j({ phase: "fetch", done: 0, bytes: 0 })), "Fetching 0 of 20");
    assert.equal(dlLineOf(j({ phase: "fetch", where: "server", done: 0, bytes: 20_000, totalBytes: 115 * MB })), "Zipping 0 of 20 · 0 of 115 MB");
    assert.equal(dlLineOf(j({ phase: "fetch", done: 0, bytes: 20_000 })), "Fetching 0 of 20");
    assert.equal(dlLineOf(j({ phase: "fetch", done: 19, failed: [{ name: "x", why: "HTTP 404" }] })), "Fetching 20 of 20");
    assert.equal(dlLineOf(j({ phase: "fetch", where: "server", done: 1, bytes: 0.5 * MB, totalBytes: 1200 * MB })), "Zipping 1 of 20 · 0.5 MB of 1.2 GB");
  });
  ok("the end: what is in the zip and its size · some failed (N of M; the names on their own line) · nothing came (why) · the note on its own line", () => {
    assert.equal(dlLineOf(j({ phase: "done", done: 20, bytes: 98 * MB })), "Downloaded · 20 files · 98 MB");
    assert.equal(dlLineOf(j({ phase: "done", done: 1, bytes: 0.4 * MB })), "Downloaded · 1 file · 0.4 MB");
    assert.equal(dlLineOf(j({ phase: "done", done: 19, bytes: 94 * MB, failed: [{ name: "07_aria.png", why: "HTTP 404" }] })), "Downloaded 19 of 20 · 94 MB");
    assert.equal(dlLineOf(j({ phase: "done", done: 18, bytes: 90 * MB, note: "2 not finished, left out" })), "Downloaded · 18 files · 90 MB");
    assert.equal(dlLineOf(j({ phase: "failed", error: "none of the selected files could be fetched" })), "Failed · none of the selected files could be fetched");
    assert.equal(dlLineOf(j({ phase: "done", done: 3, zips: { at: 3, of: 3 } })), "Downloaded · 3 files");
  });
  ok("the dot: moving · done · failed (also when only some files failed)", () => {
    assert.deepEqual([j({ phase: "fetch" }), j({ phase: "done", done: 20 }), j({ phase: "done", done: 19, failed: [{ name: "a", why: "b" }] }), j({ phase: "failed" })].map(dlStatusOf), ["running", "done", "failed", "failed"]);
  });
  ok("the failed files by name: two shown + the rest counted; the hover lists each with its reason", () => {
    const f = dlFailedLineOf(j({ failed: [{ name: "03.png", why: "HTTP 404" }, { name: "07.png", why: "could not be fetched" }, { name: "09.png", why: "HTTP 403" }] }));
    assert.deepEqual(f, { line: "Not in the zip: 03.png, 07.png +1", all: "03.png — HTTP 404\n07.png — could not be fetched\n09.png — HTTP 403" });
    assert.equal(dlFailedLineOf(j({})), null);
  });
  ok("the bar: the browser's fetch 0–90 % (parts on their way counted), zipping 90–100 %; the server's by megabytes (else files) ≤ 96 %, finishing 98 %; ready 0, done 1", () => {
    const r = (x: number) => Math.round(x * 1000) / 1000;
    assert.equal(r(dlFractionOf(j({ phase: "fetch", done: 10, partial: 0 }))), 0.45);
    assert.equal(r(dlFractionOf(j({ phase: "fetch", done: 9, partial: 1 }))), 0.45);
    assert.equal(r(dlFractionOf(j({ phase: "fetch", done: 9, failed: [{ name: "x", why: "y" }] }))), 0.45);
    assert.equal(r(dlFractionOf(j({ phase: "zip", zipPct: 50 }))), 0.95);
    assert.equal(r(dlFractionOf(j({ phase: "fetch", where: "server", bytes: 49 * MB, totalBytes: 98 * MB, done: 2 }))), 0.48);
    assert.equal(r(dlFractionOf(j({ phase: "fetch", where: "server", done: 5 }))), 0.24);
    assert.deepEqual([dlFractionOf(j({})), dlFractionOf(j({ phase: "finish" })), dlFractionOf(j({ phase: "done" })), dlFractionOf(j({ phase: "fetch", where: "server", bytes: 200, totalBytes: 100 }))], [0, 0.98, 1, 0.96]);
  });
  ok("the title: the page, then what the files are (pictures · videos · files) by their names", () => {
    assert.equal(dlTitleOf("All generations", ["01_aria.png", "02_aria.jpg?x=1"]), "All generations · 2 pictures");
    assert.equal(dlTitleOf("Saved", ["a.mp4"]), "Saved · 1 video");
    assert.equal(dlTitleOf("Trending", ["a.mp4", "b.png"]), "Trending · 2 files");
    assert.deepEqual([mbOf(20_000), mbOf(0.4 * MB), mbOf(34.4 * MB), mbOf(1536 * MB)], ["0 MB", "0.4 MB", "34 MB", "1.5 GB"]);
  });
  ok("the server zip's lines read defensively; a growing text split into whole lines", () => {
    assert.deepEqual(readZipLine('{"t":"p","done":3,"bytes":15000000}'), { t: "p", done: 3, bytes: 15000000 });
    assert.deepEqual(readZipLine('{"t":"skip","name":"07_aria.png","why":"HTTP 404"}'), { t: "skip", name: "07_aria.png", why: "HTTP 404" });
    assert.deepEqual(readZipLine('{"t":"fin"}'), { t: "fin" });
    assert.deepEqual(readZipLine('{"t":"end","url":"https://storage.ascensuslab.com/exports/u/x.zip","files":20}'), { t: "end", url: "https://storage.ascensuslab.com/exports/u/x.zip", files: 20 });
    assert.deepEqual(readZipLine('{"t":"err"}'), { t: "err", error: "the zip failed" });
    assert.deepEqual(["", "<html>", '{"t":"p","done":-1,"bytes":0}', '{"t":"end","files":2}', "null"].map(readZipLine), [null, null, null, null, null]);
    assert.deepEqual(splitLines('{"a":1}\n{"b":'), { lines: ['{"a":1}'], rest: '{"b":' });
    assert.deepEqual(splitLines("x"), { lines: [], rest: "x" });
  });
  ok("the ended downloads kept: the newest DL_KEEP_ENDED; the moving never dropped", () => {
    const many = Array.from({ length: 12 }, (_, i) => j({ id: `e${i}`, phase: "done" }));
    const kept = trimJobs([j({ id: "m", phase: "fetch" }), ...many]);
    assert.equal(kept.length, 1 + DL_KEEP_ENDED);
    assert.deepEqual([kept[0].id, kept[kept.length - 1].id], ["m", `e${DL_KEEP_ENDED - 1}`]);
  });
}

console.log(`\nrun-tray golden: ${n}/${n} passed`);
