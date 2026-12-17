// AM1 (2026-12-14) golden — the Studio's "Already made for <her>" line (docs/changes/2026-12-14-am1-already-made.md).
// Offline: no database, no storage; the reads run over a small fake. `npm run already-made:golden`.
//   A  a file's key: the path, the content hash, the query and the host left out   B  which pictures of the bar are sources
//   C  the words   D  the route's body   E  the reads: what counts, her folders only, a batch's children, a failure
//   F  the wiring: the upload's hash, the one place in the bar, Generate untouched
//   G  AM2: the badge's count, AM1's line and the page say the same number   H  AM2: each photo's own mark in a bulk
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileKeyOf, isFileKey, madeNoticeOf, needleOf, placeOf, readMadeBody, sourceKeyOf, sourcesOf, type MadeRun, type MadeSource } from "@/lib/studio/alreadyMade";
import { engineOfRun, readAlreadyMade } from "@/lib/studio/alreadyMadeServer";
import { herFolders, outputsOfGeneration, outputsOfRow, shownRows } from "@/lib/madeOutputs";
import { countOutputs } from "@/lib/madeOutputsServer";
import type { GenRow } from "@/lib/jobs";
import { HASH_MAX_BYTES, UPLOAD_HASH_RE, hashOfPath, hashOfPicture, uploadHashPart } from "@/lib/uploadHash";
import { swapBody } from "@/lib/studio/characterSwap";
import type { StudioPic } from "@/lib/studio/play";

let n = 0;
let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  n++;
  if (JSON.stringify(got) === JSON.stringify(want)) return;
  fail++;
  console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`);
};

const S = "https://storage.ascensuslab.com";
const ACC = "11111111-1111-4111-8111-111111111111";
const HER = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const H = createHash("sha256").update("the same photo").digest("hex");
const up = (ms: number, hash = true) => `${S}/uploads/${ACC}/${ms}-0a1b2c3d${hash ? `-${uploadHashPart(H)}` : ""}.jpg`;
const K2 = "custom:krea2";

// ── A ──
eq("A1 an older upload is its path", fileKeyOf(`${up(1765700000000, false)}?v=2`), `uploads/${ACC}/1765700000000-0a1b2c3d.jpg`);
eq("A2 the host does not count", fileKeyOf(up(1765700000000, false).replace("ascensuslab.com", "realstagram.ai")), fileKeyOf(up(1765700000000, false)));
eq("A3 the same file uploaded twice is one key", fileKeyOf(up(1765700000000)), fileKeyOf(up(1765700099999)));
eq("A4 its key is the hash", fileKeyOf(up(1765700000000)), `h:${H.slice(0, 32)}`);
eq("A5 a frame's, a cut's and a candid's path carry no hash", [`uploads/a/frame-1765700000000-0a1b2c3d.png`, `uploads/a/trim-${H.slice(0, 32)}.mp4`, `characters/${ACC}/${HER}/refs/1765700000000-0a1b2c3d.jpg`].map(hashOfPath), [null, null, null]);
eq("A6 a path the query could not carry is not recognised", [`${S}/uploads/a/b,c).jpg`, `${S}/uploads/a/b*.jpg`, `${S}/x.jpg`].map(fileKeyOf), [null, null, null]);
eq("A7 what the route looks for", [needleOf(`h:${H.slice(0, 32)}`), needleOf("uploads/a/1.jpg")], [`-h${H.slice(0, 32)}.`, "uploads/a/1.jpg"]);
eq("A8 an upload's needle finds the same file's earlier upload", up(1765700000000).includes(needleOf(fileKeyOf(up(1765700000001))!)), true);
eq("A9 the hash is 64 hex, lower case, nothing else", [H, H.slice(1), `${H}0`, H.toUpperCase(), `${H.slice(0, 63)}/`, `${H}\n`].map((x) => UPLOAD_HASH_RE.test(x)), [true, false, false, false, false, false]);
eq("A10 the browser's hash is the file's", await hashOfPicture(new Blob(["the same photo"], { type: "image/jpeg" })), H);
eq("A11 a video has none", await hashOfPicture(new Blob(["x"], { type: "video/mp4" })), null);
eq("A12 a picture over the cap has none, and is not read", await hashOfPicture({ type: "image/png", size: HASH_MAX_BYTES + 1, arrayBuffer: () => Promise.reject(new Error("read")) } as unknown as Blob), null);
eq("A13 a failure is no hash", await hashOfPicture({ type: "image/png", size: 5, arrayBuffer: () => Promise.reject(new Error("read")) } as unknown as Blob), null);

// ── B ──
const pic = (url: string, x: Partial<StudioPic> = {}): StudioPic => ({ url, kind: "image", label: "", from: "", ...x });
const trend = pic(`${S}/trending/instagram/ABC/2.jpg`, { from: "Trending" });
const upload = pic(up(1765700000000), { from: "Upload" });
const candidUrl = `${S}/characters/${ACC}/${HER}/refs/ct-1.jpg`;
const candid = pic(candidUrl, { from: "Katzu", her: { id: HER, ref: "candid:9" } });
const sheet = pic(`${S}/characters/${ACC}/${HER}/refs/s1.jpg`, { from: "Katzu", her: { id: HER, ref: "slot:1" } });
const outfit = pic(`${S}/wardrobe/${ACC}/outfit/1-a.jpg`, { from: "Library", lib: "outfit" });
const libRef = pic(up(1765700000000, false), { from: "Library" });
const tried = pic(`${S}/generations/x/y.png`, { from: "Krea 2", label: "Try 3" });
const PLAIN = "bytedance/seedream-v5.5/edit";
const urls = (e: string, p: StudioPic[], c: string[] = []) => sourcesOf(e, p, c).map((s) => s.url);
eq("B1 a plain model: Trending, uploads, her candid photos", urls(PLAIN, [trend, upload, candid, sheet, outfit, libRef, tried]), [trend.url, upload.url, candidUrl]);
eq("B2 a kept draft's candid photo has lost its ref: her list says it", urls(PLAIN, [pic(candidUrl, { from: "Katzu" })], [candidUrl]), [candidUrl]);
eq("B3 … and without it, it is one of her pictures", urls(PLAIN, [pic(candidUrl, { from: "Katzu" })]), []);
eq("B4 a place takes its picture whatever it comes from, but her sheet", urls(K2, [outfit, libRef, tried, sheet, candid]), [outfit.url, libRef.url, tried.url, candidUrl]);
eq("B5 a picture switched off does not count", urls(PLAIN, [{ ...trend, off: true }, upload]), [upload.url]);
eq("B6 a tool asks nothing", urls("tool:cutout", [trend, upload]), []);
eq("B7 the places by engine", [K2, "custom:character-swap", "custom:carousel", PLAIN].map(placeOf), ["image", "image", "image", null]);
eq("B8 a reel's place leaves the pictures out", urls("custom:character-swap-video", [upload]), placeOf("custom:character-swap-video") === "video" ? [] : [upload.url]);
const [st, sf] = [sourcesOf(PLAIN, [trend])[0], sourcesOf(PLAIN, [pic(`${S}/uploads/${ACC}/frame-1765700000000-0a1b2c3d.png`, { from: "Trending", origin: { id: "-100:7", n: 0 } })])[0]];
eq("B9 a Trending copy is its original alone", [st.origin, st.file], [{ id: "ABC", n: 2 }, null]);
eq("B10 a reel's frame is its original, and its file", [sf.origin, sf.file], [{ id: "-100:7", n: 0 }, `uploads/${ACC}/frame-1765700000000-0a1b2c3d.png`]);
eq("B11 the same file twice in the bar is one source", sourcesOf(PLAIN, [upload, pic(up(1765700099999), { from: "Upload" })]).length, 1);
eq("B12 Character swap stamps its picture's original", (swapBodyPic() as StudioPic | undefined)?.origin, { id: "-100:7", n: 0 });
function swapBodyPic(): unknown {
  const b = swapBody({ id: "x", place: pic("https://a/b.jpg", { origin: { id: "-100:7", n: 0 } }), characterId: HER, her: {}, size: "2048*2048", tries: 1, settings: { quality: "2K", shape: "picture", match: "body" } } as unknown as Parameters<typeof swapBody>[0]);
  return b.studio.pictures[0];
}

// ── C ──
const names: Record<string, string> = { [K2]: "Krea 2", "custom:character-swap": "Character swap" };
const run = (id: string, x: Partial<MadeRun> = {}): MadeRun => ({ id, at: "2026-12-12T10:00:00Z", by: "p1", engine: K2, name: "Workflow", live: false, outputs: 1, saved: 0, files: [], ...x });
const src = (file: string, x: Partial<MadeSource> = {}): MadeSource => ({ key: file, url: `${S}/${file}`, video: false, label: "", origin: null, file, ...x });
const say = (sources: MadeSource[], runs: MadeRun[], engine = K2, who = true) =>
  madeNoticeOf({ engine, sources, runs, runsOfSource: (s) => (s.origin ? runs.filter((r) => !r.files.length).map((r) => r.id) : []), her: "Katzu", labelOf: (e) => names[e] ?? e, whoOf: (b) => (who && b ? "Daniel" : null), dayOf: (d) => `${Number(d.slice(8, 10))} Dec` });
const a = src("uploads/a/1.jpg");
const b = src("uploads/a/2.jpg");
const on = (...s: MadeSource[]) => ({ files: s.map((x) => x.file!) });
eq("C1 the same engine", say([a], [run("1", { ...on(a), outputs: 2, saved: 1 })])?.text, "Already made for Katzu with Krea 2 · 2 outputs, 1 saved");
eq("C2 nothing saved is not said", say([a], [run("1", on(a))])?.text, "Already made for Katzu with Krea 2 · 1 output");
eq("C3 only another engine", say([a], [run("1", { ...on(a), engine: "custom:character-swap" })])?.text, "Already made for Katzu with Character swap · 1 output");
const both = say([a], [run("1", { ...on(a), engine: "custom:character-swap", at: "2026-12-13T10:00:00Z" }), run("2", { ...on(a), outputs: 3 })]);
eq("C4 both: the bar's engine first, the other in the hover", [both?.text, both?.title], ["Already made for Katzu with Krea 2 · 3 outputs", "Krea 2 · 3 outputs · by Daniel, 12 Dec\nCharacter swap · 1 output · by Daniel, 13 Dec"]);
eq("C5 running now", say([a], [run("1", { ...on(a), outputs: 0, live: true })]), { text: "Being made for Katzu with Krea 2 now", title: "Krea 2 · being made now · by Daniel, 12 Dec", runs: [], sources: [], photos: [] });
eq("C6 made, and being made again", say([a], [run("1", { ...on(a), outputs: 2 }), run("2", { ...on(a), outputs: 0, live: true })])?.text, "Already made for Katzu with Krea 2 · 2 outputs · more being made");
const five = [a, b, src("uploads/a/3.jpg"), src("uploads/a/4.jpg"), src("uploads/a/5.jpg")];
const many = say(five, [run("1", { ...on(a), outputs: 2, saved: 1 }), run("2", { ...on(b), outputs: 1 }), run("3", { ...on(five[2]), outputs: 1, saved: 1, engine: "custom:character-swap" })]);
eq("C7 several photos", many?.text, "3 of 5 photos already made for Katzu · 4 outputs, 2 saved");
eq("C8 View opens them", [many?.runs, many?.sources.map((s) => s.key)], [["1", "2", "3"], five.slice(0, 3).map((s) => s.key)]);
eq("C9 one run given two of them made its outputs once", say([a, b], [run("1", { ...on(a, b), outputs: 2 })])?.text, "2 of 2 photos already made for Katzu · 2 outputs");
eq("C10 several being made", say([a, b], [run("1", { ...on(a), outputs: 0, live: true })])?.text, "1 of 2 photos being made for Katzu now");
eq("C11 reels are reels", say([{ ...a, video: true }, { ...b, video: true }], [run("1", on(a))])?.text, "1 of 2 reels already made for Katzu · 1 output");
eq("C12 a run that made nothing says nothing", say([a], [run("1", { ...on(a), outputs: 0 })]), null);
eq("C13 another photo's run says nothing", say([a], [run("1", on(b))]), null);
eq("C14 a Trending original by the runs the browser knows", say([src("x", { file: null, origin: { id: "ABC", n: 0 } })], [run("1")])?.text, "Already made for Katzu with Krea 2 · 1 output");
eq("C15 a run without a Studio stamp: its workflow's name", say([a], [run("1", { ...on(a), engine: null, name: "Reel remix" })])?.text, "Already made for Katzu with Reel remix · 1 output");
eq("C16 no person (one person's account): the day alone", say([a], [run("1", on(a))], K2, false)?.title, "Krea 2 · 1 output · 12 Dec");

// ── D ──
const R1 = "aaaaaaaa-0000-4000-8000-000000000001";
eq("D1 a question read back", readMadeBody({ characterId: HER.toUpperCase(), runs: [R1, R1], files: ["uploads/a/1.jpg"] }), { characterId: HER, runs: [R1], files: ["uploads/a/1.jpg"], find: true });
eq("D2 refused", [null, {}, { characterId: "x" }, { characterId: HER, runs: ["x"] }, { characterId: HER, files: ["a,b)/c.jpg"] }, { characterId: HER, files: "x" }, { characterId: HER, runs: Array(101).fill(R1) }].map(readMadeBody), Array(7).fill(null));
eq("D3 a key never carries PostgREST's signs", ["uploads/a/1*.jpg", "uploads/a/1%.jpg", 'uploads/a/1".jpg', "h:12", `h:${H.slice(0, 32)}`].map(isFileKey), [false, false, false, false, true]);

// ── E ──
type Obj = Record<string, unknown>;
const at = (row: Obj, path: string) => path.split(/->>|->/).reduce<unknown>((v, p) => (v && typeof v === "object" ? (v as Obj)[p] : undefined), row);
const reads: string[] = [];
function fake(tables: Record<string, Obj[]>, broken = "") {
  return {
    from(table: string) {
      let rows = tables[table] ?? [];
      let cols = "";
      const keep = (f: (r: Obj) => boolean) => ((rows = rows.filter(f)), q);
      const q = {
        select: (c: string) => ((cols = c), q),
        eq: (c: string, v: unknown) => keep((r) => at(r, c) === v),
        in: (c: string, v: unknown[]) => keep((r) => v.includes(at(r, c))),
        is: (c: string) => keep((r) => at(r, c) == null),
        not: (c: string, op: string, v: unknown) => keep((r) => (op === "is" ? at(r, c) != null : !String(v).includes(String(at(r, c))))),
        gte: (c: string, v: string) => keep((r) => String(at(r, c)) >= v),
        or: (f: string) => {
          const alts = f.split(",").map((x) => x.split(".like."));
          return keep((r) => alts.some(([c, like]) => JSON.stringify(at(r, c) ?? "").includes(like.replace(/^\*|\*$/g, ""))));
        },
        order: (c: string) => ((rows = [...rows].sort((x, y) => (c === "id" ? (String(x.id) > String(y.id) ? 1 : -1) : String(x.created_at) < String(y.created_at) ? 1 : -1))), q),
        range: (from: number, to: number) => ((rows = rows.slice(from, to + 1)), q),
        limit: (k: number) => ((rows = rows.slice(0, k)), q),
        then: (ok: (a: unknown) => unknown, no?: (e: unknown) => unknown) => {
          reads.push(table);
          const data = rows.map((r) => Object.fromEntries(cols.split(",").map((c) => c.trim()).map((c) => (c.includes(":") ? [c.split(":")[0], at(r, c.split(":")[1]) ?? null] : [c, r[c] ?? null]))));
          return Promise.resolve(table === broken ? { data: null, error: { message: "down" } } : { data, error: null }).then(ok, no);
        },
      };
      return q;
    },
  } as unknown as Parameters<typeof readAlreadyMade>[0];
}
const NOW = Date.parse("2026-12-14T12:00:00Z");
const fileRun = (id: string, x: Obj = {}, studio: Obj = {}): Obj => ({
  id, user_id: ACC, parent_run_id: null, created_at: "2026-12-12T10:00:00Z", status: "done", started_by: "p1", workflow_slug: "krea2-i2i", definition: { name: "Krea 2" }, inputs: {},
  params: { source: "studio", characterId: HER, studio: { v: 1, model: K2, prompt: "", pictures: [{ url: up(1765500000000), kind: "image", label: "", from: "Upload" }], settings: {}, characterId: HER, ...studio } },
  ...x,
});
const gen = (id: string, run_id: string, x: Obj = {}, final: boolean | null = true): Obj => ({
  id, user_id: ACC, run_id, created_at: "2026-12-12T10:01:00Z", status: "completed", mode: "model", image_urls: [`${S}/g/${id}.png`], archived_at: null, dismissed_at: null, trashed_at: null,
  params: { run: { kind: "image" }, workflow: { runId: run_id, stepId: "s", key: "k", ...(final === null ? {} : { final }) } }, ...x,
});
const folders: Obj[] = [
  { id: "top", parent_id: null, character_id: HER }, { id: "gens", parent_id: "top", character_id: null },
  { id: "fails", parent_id: null, character_id: null }, { id: "elena", parent_id: null, character_id: OTHER }, { id: "in-elena", parent_id: "elena", character_id: null },
].map((f) => ({ ...f, user_id: ACC }));
const key = fileKeyOf(up(1765700000000))!;
const ask = (x: Partial<Parameters<typeof readAlreadyMade>[2]> = {}) => ({ characterId: HER, runs: [], files: [key], find: true, ...x });
const tables = {
  workflow_runs: [
    fileRun("same"),
    fileRun("failed"),
    fileRun("live", { status: "running", created_at: "2026-12-11T10:00:00Z" }),
    fileRun("paused", { status: "paused" }),
    fileRun("foreign", { user_id: "someone" }),
    fileRun("old", { created_at: "2026-09-01T10:00:00Z" }),
    fileRun("hers-not", { params: { ...(fileRun("x").params as Obj), characterId: OTHER } }),
    fileRun("off", {}, { pictures: [{ url: up(1765500000000), kind: "image", label: "", from: "", off: true }] }),
    fileRun("outfit", {}, { model: PLAIN, prompt: "Extract the outfit from the photo: ghost mannequin product shot, no person" }),
    fileRun("tool", {}, { page: "helper", tool: "cutout" }),
    fileRun("batch", { params: { characterId: HER, originals: ["ABC#2"] }, workflow_slug: "reel", definition: { name: "Reel remix" } }),
    { id: "kid-1", user_id: ACC, parent_run_id: "batch", created_at: "2026-12-12T10:00:00Z", params: {} },
    { id: "kid-2", user_id: ACC, parent_run_id: "batch", created_at: "2026-12-12T10:00:00Z", params: {} },
  ],
  generations: [
    gen("g1", "same"), gen("g2", "same"), gen("depth", "same", {}, false), gen("trashed", "same", { trashed_at: "2026-12-13T00:00:00Z" }), gen("g-bad", "failed", { status: "failed", image_urls: null }),
    gen("g3", "hers-not"), gen("g4", "off"), gen("g5", "outfit"), gen("g6", "tool"), gen("k1", "kid-1", {}, null), gen("k2", "kid-2", {}, null), gen("o1", "old"), gen("f1", "foreign"),
  ],
  saved_folders: folders,
  saved_items: [["g1", "gens"], ["g1", "top"], ["g2", "fails"], ["g2", "in-elena"], ["k1", "fails"]].map(([generation_id, folder_id]) => ({ generation_id, folder_id, user_id: ACC })),
};
const short = (r: MadeRun[]) => r.map((x) => [x.id, x.outputs, x.saved, x.live, x.files.length]);
const found = await readAlreadyMade(fake(tables), ACC, ask(), {}, NOW);
eq("E1 the same file's runs: made or running; failed, paused, old, another's, switched off, outfit and tool runs do not count", short(found), [["same", 2, 1, false, 1], ["live", 0, 0, true, 1]]);
eq("E2 saved = in her tree, once (Fails and another character's do not count)", found[0].saved, 1);
eq("E3 the engine is the stamp's, who and when", [found[0].engine, found[0].by, found[0].at], [K2, "p1", "2026-12-12T10:00:00Z"]);
reads.length = 0;
eq("E4 the runs named: a batch counts its children's outputs, a run without a stamp keeps its name", (await readAlreadyMade(fake(tables), ACC, ask({ runs: ["batch"], files: [] }), {}, NOW)).map((r) => [r.id, r.engine, r.name, r.outputs, r.saved]), [["batch", null, "Reel remix", 2, 0]]);
eq("E5 its reads", reads.join(" "), "workflow_runs generations workflow_runs saved_folders generations saved_items");
reads.length = 0;
eq("E6 find off: only the runs named are read", [short(await readAlreadyMade(fake(tables), ACC, ask({ runs: ["same"], find: false }), {}, NOW)), reads.filter((t) => t === "workflow_runs").length], [[["same", 2, 1, false, 1]], 2]);
reads.length = 0;
eq("E7 nothing found: one read, nothing more", [await readAlreadyMade(fake(tables), ACC, ask({ files: ["uploads/a/never-used.jpg"] }), {}, NOW), reads], [[], ["workflow_runs"]]);
eq("E8 a read that fails throws (the route's 500, the bar's silence)", await readAlreadyMade(fake(tables, "saved_items"), ACC, ask(), {}, NOW).then(() => "answered", () => "threw"), "threw");
eq("E9 her folders are her tree", [...herFolders(folders as unknown as Parameters<typeof herFolders>[0], HER)].sort(), ["gens", "top"]);
// AM2 repin: two pictures are two for a swap's row (each has its tile) and one for any other (the tile shows the first),
// so the line says what "Made from this" shows. PN1 repin (2026-12-17): a model run's two pictures are two as well (its
// N from one press, each its tile now); a row of another kind still one
eq("E10 a sound is no output; a row's two pictures are two outputs for a swap or a model run", [outputsOfRow({ mode: "model", image_urls: ["a.mp3"], workflow: null, kind: "audio", swap: null, swapOutputs: null }), outputsOfRow({ mode: "model", image_urls: ["a.png", "b.png"], workflow: null, kind: "image", swap: null, swapOutputs: null }), outputsOfRow({ mode: "swap", image_urls: ["a.png", "b.png"], workflow: null, kind: null, swap: null, swapOutputs: null }), outputsOfRow({ mode: "video", image_urls: ["a.mp4", "a.jpg"], workflow: null, kind: null, swap: null, swapOutputs: null })], [0, 2, 2, 1]);
eq("E11 a run without a stamp has no engine", engineOfRun({ id: "x", created_at: "2026-12-12T10:00:00Z", model: null, studio: null }), { engine: null });

// ── F ──
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const page = read("src/components/studio/play/StudioPlay.tsx");
const line = read("src/components/studio/play/made/AlreadyMade.tsx");
const presign = read("src/app/api/upload/presign/route.ts");
const route = read("src/app/api/studio/already-made/route.ts");
eq("F1 one line, between the pictures and every engine's foot", [page.split("<AlreadyMade ").length - 1, page.indexOf("<AlreadyMade ") < page.indexOf("<ToolFoot"), /<\/div>\s*\{\/\* AM1[^\n]*\n\s*<AlreadyMade [^\n]*\n\s*\{toolOn \?/.test(page)], [1, true, true]);
eq("F2 Generate never reads it", /madeSources|AlreadyMade/.test(page.slice(page.indexOf("const generate = async"), page.indexOf("const press = useCallback"))), false);
eq("F3 no dialog, no confirm", /confirm\(|Dialog/.test(line), false);
eq("F4 an answer is shown only for its own question", line.includes("got?.base === base ?"), true);
eq("F5 the route: the gate, the account, the measure", [route.includes("requireActiveUser()"), route.includes("user.id, ask, t"), route.includes('"Server-Timing": timingOf(')], [true, true, true]);
eq("F6 presign: the hash is checked whole, the key stays new", [presign.includes("!UPLOAD_HASH_RE.test(hash)"), presign.includes("${Date.now()}-${crypto.randomUUID().slice(0, 8)}${same}.")], [true, true]);

// ── G ── (AM2) one rule for three numbers
const all = ["same", "failed", "live", "batch", "old"];
const counted = await countOutputs(fake(tables), ACC, all);
eq("G1 the badge: finished, not a step, not in Trash, a batch's children included; a failed run is 0", counted.outputs, { same: 2, failed: 0, live: 0, batch: 2, old: 1 });
eq("G2 it says whose children it met", counted.kids, { "kid-1": "batch", "kid-2": "batch" });
const line1 = await readAlreadyMade(fake(tables), ACC, ask({ runs: all, files: [] }), {}, NOW);
eq("G3 AM1's line counts the same for the same runs", line1.filter((x) => x.outputs).map((x) => [x.id, x.outputs, counted.outputs[x.id]]).filter(([, a1, b1]) => a1 !== b1), []);
const { outputItemsOf } = await import("@/components/originals/OriginalBox");
const pageOf = async (t: typeof tables, runs: string[]) => {
  const ids = [...runs, ...t.workflow_runs.filter((x) => runs.includes(String(x.parent_run_id))).map((x) => String(x.id))];
  const q = shownRows((fake(t) as unknown as { from: (x: string) => { select: (c: string) => { in: (c: string, v: string[]) => unknown } } }).from("generations").select("id, mode, status, image_urls, params, created_at").in("run_id", ids), true);
  const { data } = (await (q as PromiseLike<{ data: unknown }>)) as { data: GenRow[] };
  return outputItemsOf(data.filter((x) => outputsOfGeneration(x) > 0));
};
const sum = (o: Record<string, number>) => Object.values(o).reduce((x, y) => x + y, 0);
eq("G4 the page shows as many tiles as the badge says", (await pageOf(tables, all)).length, sum(counted.outputs));
const odd = {
  ...tables,
  generations: [
    gen("w2", "same", { mode: "swap", image_urls: [`${S}/a.png`, `${S}/b.png`], params: {} }), gen("two-files", "same", { image_urls: [`${S}/c.png`, `${S}/d.png`] }),
    gen("archived", "same", { archived_at: "2026-12-13T00:00:00Z" }), gen("cleared", "same", { dismissed_at: "2026-12-13T00:00:00Z" }), gen("sound", "same", { image_urls: [`${S}/a.mp3`], params: { run: { kind: "audio" } } }),
    gen("running", "same", { status: "running", image_urls: null }), gen("kid-out", "kid-1", {}, null), gen("kid-step", "kid-2", {}, false), gen("vid", "failed", { image_urls: [`${S}/v.mp4`], params: { run: { kind: "video" } } }),
  ],
};
const oddCount = await countOutputs(fake(odd), ACC, all);
// PN1 repin (2026-12-17): a model run's row of two files is two tiles (GPT Image's N from one press — Adam's N = 5 try
// showed one picture), as All generations now draws it; before, one
eq("G5 the odd rows: a swap's two pictures, a model run's two files; archived, cleared, running, a sound, a child's step: none", oddCount.outputs, { same: 4, failed: 1, live: 0, batch: 1, old: 0 });
eq("G6 … the page and AM1 agree", [(await pageOf(odd, all)).length, sum(Object.fromEntries((await readAlreadyMade(fake(odd), ACC, ask({ runs: all, files: [] }), {}, NOW)).map((x) => [x.id, x.outputs])))], [6, 6]);
reads.length = 0;
await countOutputs(fake(tables), ACC, ["same", "failed"]);
eq("G7 the reads of 100 runs: their rows, their batches' children", [...reads].sort(), ["generations", "workflow_runs"]);
eq("G8 another account's outputs are never counted", (await countOutputs(fake(tables), "someone", ["same"])).outputs, { same: 0 });
eq("G9 a read that fails throws", await countOutputs(fake(tables, "generations"), ACC, ["same"]).then(() => "answered", () => "threw"), "threw");
const full = { ...tables, generations: Array.from({ length: 1203 }, (_, i) => gen(`n${String(i).padStart(4, "0")}`, "same")) };
eq("G10 a read's page is read on", (await countOutputs(fake(full), ACC, ["same"])).outputs, { same: 1203 });

// ── H ── (AM2) a bulk: each photo's own mark
eq("H1 one photo: no mark", say([a], [run("1", on(a))])?.photos, []);
eq("H2 several: each one already made, its own runs and number", many?.photos.map((x) => [x.source.key, x.runs, x.outputs]), [[a.key, ["1"], 2], [b.key, ["2"], 1], [five[2].key, ["3"], 1]]);
eq("H3 its hover: every engine's line", say([a, b], [run("1", on(a)), run("2", { ...on(a), engine: "custom:character-swap", saved: 1 })])?.photos[0].title, "Already made for Katzu\nKrea 2 · 1 output · by Daniel, 12 Dec\nCharacter swap · 1 output, 1 saved · by Daniel, 12 Dec\nClick to see it");
eq("H4 a run still going, or that made nothing, marks nothing", say([a, b], [run("1", { ...on(a), outputs: 0, live: true }), run("2", { ...on(b), outputs: 0 })])?.photos, []);
eq("H5 a run given two of them: both marked, each opens it", say([a, b], [run("1", { ...on(a, b), outputs: 2 })])?.photos.map((x) => [x.runs, x.outputs]), [[["1"], 2], [["1"], 2]]);
eq("H6 a tile finds its photo: the source's own key (a Trending copy, a frame of one, an upload, a candid photo)", [trend, pic(`${S}/uploads/${ACC}/frame-1765700000000-0a1b2c3d.png`, { origin: { id: "-100:7", n: 0 }, from: "Trending" }), upload, candid].map((x) => sourceKeyOf(x) === sourcesOf(PLAIN, [x])[0]?.key), [true, true, true, true]);
eq("H7 no address, no key", sourceKeyOf(pic("")), null);
const panel = read("src/components/studio/play/composer/PicsPanel.tsx");
const mark = read("src/components/studio/play/made/MadeMark.tsx");
eq("H8 one touch point: the tile every engine's panel draws", [panel.split("<MadeMark ").length - 1, /function Tile\([\s\S]*?<MadeMark pic=\{pic\} \/>[\s\S]*?\n\}/.test(panel)], [1, true]);
eq("H9 a click opens it and is not the tile's; a drag never starts from it; left out = no mark", [/onClick=\{\(e\) => \{\s*e\.stopPropagation\(\);\s*mark\.open\(\);/.test(mark), /draggable\s+onDragStart=\{\(e\) => \{\s*e\.preventDefault\(\);\s*e\.stopPropagation\(\);/.test(mark), mark.includes("pic.off ? null : sourceKeyOf(pic)")], [true, true, true]);
eq("H10 the marks go with the line, and open that photo alone", [line.includes("return putMarks("), line.includes("setView({ sources: [x.source], runs: x.runs })")], [true, true]);
const madeCss = read("src/components/studio/play/made/made.css");
eq("H11 the line: the design's own tint and ink, the same height", /\.am-line\{[^}]*min-height:32px[^}]*background:var\(--m-sel\)[^}]*color:var\(--m-ink\)\}/.test(madeCss), true);

console.log(`already-made: ${n - fail}/${n} passed`);
process.exit(fail ? 1 : 0);
