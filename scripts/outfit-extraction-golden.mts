// SV5 — the Studio's "Save to Library" for an extracted outfit (2026-12-06, Adam; docs/changes/2026-12-06-sv5-outfit-to-library.md).
// Offline, free, NO network: the detection is pure; the filing core (src/lib/wardrobeFromOutputs.ts) runs on memory deps.
//   A  isOutfitExtraction: Adam's two prompts and other extractions → true; ordinary content prompts → false; the template's name
//   B  the words: the destination line, the buttons
//   C  readFromOutputsBody: urls 1–50 https (deduped), the character a UUID (404), the path in her Clean only (400)
//      SV-U: character_id null (explicit) → characterId null at "clean" only (a folder → 400); missing / not a UUID → 404
//   D  ownPictureOf / outfitCopyKey: the account's own file (any of its owner ids), never the shared trending copies, a picture only;
//      the copy's key named by the source
//   E  fileOutputsToLibrary: a COPY (never a move or a delete) into wardrobe/{account}/outfit/, one row (outfit, "outfits"), one link
//      write at her path; the same output again → its row, nothing copied or recorded; the copy already in the bucket → no second
//      copy; any url not one of the account's generations / not its file / not a picture → refused, nothing written; another
//      account's character → 404; a source gone → 404
//   F  the wiring: the route (ownership through saved/store rowIdsOfUrls, copyInR2, no delete), the Studio's two Save places, no
//      native dialogs or <select>, every button titled, the npm script
//                                                                     npm run outfit:golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}\n  got  ${g?.slice(0, 900)}\n  want ${w?.slice(0, 900)}`);
  }
}
const section = (s: string) => console.log(`· ${s}`);

const { isOutfitExtraction, outfitDestination, OUTFIT_SAVE_WORDS } = await import("@/lib/studio/outfitExtraction");
const FO = await import("@/lib/wardrobeFromOutputs");
const { storageBase } = await import("@/lib/brand");

// ── A ──
section("A isOutfitExtraction");
const yes: [string, string | null][] = [
  ["Extract this outfit as if worn by an invisible person. White background.", null],
  [
    "Product photography of the exact outfit from the reference image, displayed on an invisible ghost mannequin (hollow man effect), front view, seamless pure white background, soft even studio lighting, e-commerce catalog style, high detail on fabric texture and stitching.",
    null,
  ],
  ["Flat lay of the clothes from picture 1 on a white background", null],
  ["Isolate the outfit on a plain white background, no person", null],
  ["Ghost mannequin shot of this outfit", null],
  ["Remove the person and keep only the clothing, pure white background", null],
  ["the garment extracted and centered, white backdrop", null],
  ["Packshot of the apparel, seamless white", null],
  ["Make it a product photo of her outfit on a white background", null],
  ["", "Outfit extraction"],
  ["Use picture 1.", "Extract outfit"],
  ["front view, white background", "Ghost mannequin"],
];
for (const [p, t] of yes) check(`A true: ${JSON.stringify(p).slice(0, 70)}${t ? ` · template "${t}"` : ""}`, isOutfitExtraction(p, t), true);
const no: [string, string | null][] = [
  ["Elena wearing a red dress at the beach", null],
  ["Anna in a white outfit, standing against a white background, studio lighting", null],
  ["Product photography of a perfume bottle on a white background", null],
  ["Elena wearing this outfit, e-commerce catalog style, full body", null],
  ["Extract her face and put her in the outfit from picture 2", null],
  ["Change her clothes to a black hoodie, mirror selfie", null],
  ["Remove the background, keep her outfit", null],
  ["A girl taking a mirror selfie in her gym outfit", null],
  ["Isolate the person from the background", null],
  ["Valentine posing in the outfit from picture 1 for a catalog shoot", null],
  ["@her in this outfit, golden hour, iPhone photo", null],
  ["", null],
  ["Make her smile", "Beach reels"],
  ["Make her smile", ""],
];
for (const [p, t] of no) check(`A false: ${JSON.stringify(p).slice(0, 70)}${t ? ` · template "${t}"` : ""}`, isOutfitExtraction(p, t), false);
check("A null / undefined prompt, no template → false", [isOutfitExtraction(null), isOutfitExtraction(undefined, null)], [false, false]);

// ── B ──
section("B the words");
check("B destination", [outfitDestination("Anna", "clean"), outfitDestination("Anna", "clean/gym girl"), outfitDestination(null, "clean")], ["Library › Anna › Clean", "Library › Anna › Clean › gym girl", "Library › her › Clean"]);
check("B buttons", [OUTFIT_SAVE_WORDS.button, OUTFIT_SAVE_WORDS.buttonN(3), OUTFIT_SAVE_WORDS.instead, OUTFIT_SAVE_WORDS.done], ["Save to Library", "Save 3 to Library", "Save to folders instead…", "Saved to the Library"]);

// ── C ──
section("C readFromOutputsBody");
const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const HER = "33333333-3333-4333-8333-333333333333";
const B = storageBase();
const out1 = `${B}/generations/${ME}/run-a/output_0.png`;
const out2 = `${B}/characters/${ME}/${HER}/images/run-b/output_0.jpg`;
check("C ok: deduped, path defaults to clean, the id lowercased", FO.readFromOutputsBody({ urls: [out1, out1, out2], character_id: HER.toUpperCase() }), { ok: { urls: [out1, out2], characterId: HER, path: "clean" } });
check("C ok: a folder under her Clean", FO.readFromOutputsBody({ urls: [out1], character_id: HER, path: "clean/gym girl" }), { ok: { urls: [out1], characterId: HER, path: "clean/gym girl" } });
check("C 400: no body / no urls / 51 urls / http / not a string", [
  FO.readFromOutputsBody(null),
  FO.readFromOutputsBody({ urls: [], character_id: HER }),
  FO.readFromOutputsBody({ urls: Array.from({ length: 51 }, (_, i) => `${B}/generations/${ME}/r/${i}.png`), character_id: HER }),
  FO.readFromOutputsBody({ urls: ["http://x.com/a.png"], character_id: HER }),
  FO.readFromOutputsBody({ urls: [3], character_id: HER }),
].map((r) => ("status" in r ? r.status : "ok")), [400, 400, 400, 400, 400]);
check("C 400: a path in her Raw / not a path", [FO.readFromOutputsBody({ urls: [out1], character_id: HER, path: "raw" }), FO.readFromOutputsBody({ urls: [out1], character_id: HER, path: "../x" })], [
  { error: FO.FROM_OUTPUTS_ERR.badPath, status: 400 },
  { error: FO.FROM_OUTPUTS_ERR.badPath, status: 400 },
]);
check("C 404: a character id that is not a UUID", FO.readFromOutputsBody({ urls: [out1], character_id: "anna" }), { error: FO.FROM_OUTPUTS_ERR.character, status: 404 });
check("C SV-U: character_id null → no model, at clean (absent or given)", [
  FO.readFromOutputsBody({ urls: [out1, out1], character_id: null }),
  FO.readFromOutputsBody({ urls: [out1], character_id: null, path: "clean" }),
], [{ ok: { urls: [out1], characterId: null, path: "clean" } }, { ok: { urls: [out1], characterId: null, path: "clean" } }]);
check("C SV-U: no model + a Clean folder / Raw → 400; character_id missing / undefined / empty / a number → 404 as before", [
  FO.readFromOutputsBody({ urls: [out1], character_id: null, path: "clean/gym girl" }),
  FO.readFromOutputsBody({ urls: [out1], character_id: null, path: "raw" }),
  FO.readFromOutputsBody({ urls: [out1] }),
  FO.readFromOutputsBody({ urls: [out1], character_id: undefined }),
  FO.readFromOutputsBody({ urls: [out1], character_id: "" }),
  FO.readFromOutputsBody({ urls: [out1], character_id: 0 }),
], [
  { error: FO.FROM_OUTPUTS_ERR.badPath, status: 400 },
  { error: FO.FROM_OUTPUTS_ERR.badPath, status: 400 },
  { error: FO.FROM_OUTPUTS_ERR.character, status: 404 },
  { error: FO.FROM_OUTPUTS_ERR.character, status: 404 },
  { error: FO.FROM_OUTPUTS_ERR.character, status: 404 },
  { error: FO.FROM_OUTPUTS_ERR.character, status: 404 },
]);

// ── D ──
section("D ownPictureOf / outfitCopyKey");
const own = FO.ownPictureOf(out1, [ME]);
check("D the account's generation picture → its key, ext, type", own, { key: `generations/${ME}/run-a/output_0.png`, ext: "png", type: "image/png" });
check("D a moved file under a former owner id of the account → its own", "key" in FO.ownPictureOf(`${B}/generations/${OTHER}/r/output_0.webp`, [ME, OTHER]), true);
check("D refused: another account's · a shared trending copy · a foreign host · a traversal", [
  FO.ownPictureOf(`${B}/generations/${OTHER}/r/output_0.png`, [ME]),
  FO.ownPictureOf(`${B}/trending/instagram/abc/0.jpg`, [ME]),
  FO.ownPictureOf(`https://example.com/generations/${ME}/r/output_0.png`, [ME]),
  FO.ownPictureOf(`${B}/generations/${ME}/%2e%2e/${OTHER}/output_0.png`, [ME]),
].map((r) => ("status" in r ? r.status : "ok")), [404, 404, 404, 404]);
check("D a video → 400 not a picture", FO.ownPictureOf(`${B}/generations/${ME}/r/output_0.mp4`, [ME]), { error: FO.FROM_OUTPUTS_ERR.notPicture, status: 400 });
const k1 = FO.outfitCopyKey(ME, `generations/${ME}/run-a/output_0.png`, "png");
check("D the copy's key: wardrobe/{account}/outfit/studio-<16 hex>.<ext>, the same source → the same key, another → another", [
  /^wardrobe\/11111111-1111-4111-8111-111111111111\/outfit\/studio-[0-9a-f]{16}\.png$/.test(k1),
  k1 === FO.outfitCopyKey(ME, `generations/${ME}/run-a/output_0.png`, "png"),
  k1 === FO.outfitCopyKey(ME, `generations/${ME}/run-b/output_0.png`, "png"),
  FO.outfitCopyKey(ME, "x/y.jpeg", "JPEG").endsWith(".jpg"),
], [true, true, false, true]);

// ── E ──
section("E fileOutputsToLibrary");
type Item = { id: string; url: string; kind: string; folder: string; width: number | null; height: number | null };
function memory(opts: { ownUrls?: string[]; bucket?: string[]; rows?: Item[]; characters?: string[] } = {}) {
  const log: string[] = [];
  const bucket = new Set(opts.bucket ?? [`generations/${ME}/run-a/output_0.png`, `characters/${ME}/${HER}/images/run-b/output_0.jpg`]);
  const rows: Item[] = [...(opts.rows ?? [])];
  const links: { ids: string[]; character: string; path: string }[] = [];
  const own = new Set(opts.ownUrls ?? [out1, out2]);
  const chars = new Set(opts.characters ?? [HER]);
  let n = 0;
  const deps = {
    character: async (id: string) => (chars.has(id) ? { id, name: "Anna" } : null),
    ownOutputs: async (urls: readonly string[]) => new Set(urls.filter((u) => own.has(u))),
    head: async (key: string) => (bucket.has(key) ? { etag: `etag-${key.length}`, contentType: "image/png" } : null),
    copy: async (s: string, d: string, o: { contentType: string; ifMatch?: string | null }) => {
      log.push(`copy ${s} → ${d} (${o.contentType}, ${o.ifMatch ? "pinned" : "unpinned"})`);
      bucket.add(d);
      return { url: `${B}/${d}` };
    },
    findByUrl: async (url: string) => (rows.find((r) => r.url === url) as never) ?? null,
    size: async () => ({ width: 1024, height: 1536 }),
    insert: async (r: { url: string; width: number | null; height: number | null }) => {
      const it: Item = { id: `00000000-0000-4000-8000-00000000000${++n}`, url: r.url, kind: "outfit", folder: FO.FROM_OUTPUTS_FOLDER, width: r.width, height: r.height };
      rows.push(it);
      log.push(`insert ${r.url.slice(B.length + 1)}`);
      return it as never;
    },
    link: async (ids: readonly string[], character: string, path: string) => {
      links.push({ ids: [...ids], character, path });
      return { items: ids.map((id) => ({ id, characters: [character], paths: { [character]: path } })) };
    },
  };
  return { deps, log, bucket, rows, links };
}
{
  const m = memory();
  const r = await FO.fileOutputsToLibrary(m.deps as never, ME, [ME], { urls: [out1, out2], characterId: HER, path: "clean/gym girl" });
  const ok = !("error" in r) ? r : null;
  check("E filed: 2 copied, 0 already, her name, the path", ok && [ok.copied, ok.already, ok.character, ok.path, ok.items.length], [2, 0, { id: HER, name: "Anna" }, "clean/gym girl", 2]);
  check("E the copies: server-side, pinned to the source's ETag, into wardrobe/{account}/outfit/ — the sources still there", [
    m.log.filter((l) => l.startsWith("copy")).length,
    m.log.every((l) => !l.startsWith("copy") || (/→ wardrobe\/11111111-1111-4111-8111-111111111111\/outfit\/studio-[0-9a-f]{16}\.(png|jpg) \(image\/(png|jpeg), pinned\)$/.test(l))),
    m.bucket.has(`generations/${ME}/run-a/output_0.png`) && m.bucket.has(`characters/${ME}/${HER}/images/run-b/output_0.jpg`),
  ], [2, true, true]);
  check("E the rows: kind outfit, folder outfits, the copy's url, the size read", m.rows.map((x) => [x.kind, x.folder, x.url.includes("/wardrobe/"), x.width, x.height]), [["outfit", "outfits", true, 1024, 1536], ["outfit", "outfits", true, 1024, 1536]]);
  check("E ONE link write, every picture, her, the path", m.links, [{ ids: m.rows.map((x) => x.id), character: HER, path: "clean/gym girl" }]);
  check("E the items carry their links", ok?.items.map((it) => (it as unknown as { paths: Record<string, string> }).paths[HER]), ["clean/gym girl", "clean/gym girl"]);
  // the same again → their rows, nothing copied, nothing recorded; linked again (a link already there moves to the path)
  const before = m.log.length;
  const r2 = await FO.fileOutputsToLibrary(m.deps as never, ME, [ME], { urls: [out1, out2], characterId: HER, path: "clean" });
  check("E the same outputs again → 0 copied, 2 already, no copy, no insert, linked at the new path", !("error" in r2) ? [r2.copied, r2.already, m.log.length - before, m.rows.length, m.links.at(-1)?.path] : r2, [0, 2, 0, 2, "clean"]);
}
{
  // SV-U: the route's null (no model) → no character read, no link written, character null, the items unlinked
  const m = memory();
  let reads = 0;
  const deps = { ...m.deps, character: async (id: string) => (reads++, m.deps.character(id)) };
  const r = await FO.fileOutputsToLibrary(deps as never, ME, [ME], { urls: [out1, out2], characterId: null, path: "clean" });
  check("E SV-U no model: 2 copied, character null, no character read, no link, the items with no links", "error" in r ? r : [
    r.copied, r.character, r.path, reads, m.links.length, r.items.map((it) => [(it as unknown as { characters: string[] }).characters, (it as unknown as { paths: Record<string, string> }).paths]),
  ], [2, null, "clean", 0, 0, [[[], {}], [[], {}]]]);
}
{
  // RD1c: the route's batched deps (findByUrls: one read, insertMany: one insert) file the same way
  const m = memory();
  const { findByUrl, insert, ...rest } = m.deps;
  void findByUrl;
  let inserts = 0;
  const deps = {
    ...rest,
    findByUrls: async (urls: readonly string[]) => new Map(urls.flatMap((u) => m.rows.filter((x) => x.url === u).slice(0, 1).map((x) => [u, x] as const))),
    insertMany: async (rows: { url: string; width: number | null; height: number | null }[]) => {
      inserts++;
      const out: Awaited<ReturnType<typeof insert>>[] = [];
      for (const r of rows) out.push(await insert(r));
      return out;
    },
  };
  const r = await FO.fileOutputsToLibrary(deps as never, ME, [ME], { urls: [out1, out2], characterId: HER, path: "clean" });
  const r2 = await FO.fileOutputsToLibrary(deps as never, ME, [ME], { urls: [out1, out2], characterId: HER, path: "clean" });
  check("E RD1c batched deps: 2 copied in ONE insert, the rows in order; again → 2 already, no insert", [
    "error" in r ? r : [r.copied, r.already, r.items.map((it) => it.id)],
    "error" in r2 ? r2 : [r2.copied, r2.already, r2.items.map((it) => it.id)],
    inserts,
  ], [[2, 0, m.rows.map((x) => x.id)], [0, 2, m.rows.map((x) => x.id)], 1]);
}
{
  // RD1c: one source gone among several → 404 before ANY write (every HEAD read first)
  const m = memory({ bucket: [`generations/${ME}/run-a/output_0.png`] });
  const r = await FO.fileOutputsToLibrary(m.deps as never, ME, [ME], { urls: [out1, out2], characterId: HER, path: "clean" });
  check("E RD1c one source gone among two → 404, nothing copied, recorded or linked", [r, m.log, m.links.length], [{ error: FO.FROM_OUTPUTS_ERR.gone, status: 404 }, [], 0]);
}
{
  // the copy already in the bucket (a row deleted since) → no second copy, a new row
  const dst = FO.outfitCopyKey(ME, `generations/${ME}/run-a/output_0.png`, "png");
  const m = memory({ bucket: [`generations/${ME}/run-a/output_0.png`, dst] });
  const r = await FO.fileOutputsToLibrary(m.deps as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
  check("E the copy already there → no copy, one row", [!("error" in r) && r.copied, m.log], [1, [`insert ${dst}`]]);
}
{
  const cases: [string, Parameters<typeof memory>[0], { urls: string[]; characterId: string; path: string }, unknown][] = [
    ["not one of the account's generations (its file is, the row is not)", { ownUrls: [out1] }, { urls: [out1, out2], characterId: HER, path: "clean" }, { error: FO.FROM_OUTPUTS_ERR.notYours, status: 404 }],
    ["another account's file (even listed as an output)", { ownUrls: [`${B}/generations/${OTHER}/r/output_0.png`] }, { urls: [`${B}/generations/${OTHER}/r/output_0.png`], characterId: HER, path: "clean" }, { error: FO.FROM_OUTPUTS_ERR.notYours, status: 404 }],
    ["a shared trending copy", {}, { urls: [`${B}/trending/instagram/abc/0.jpg`], characterId: HER, path: "clean" }, { error: FO.FROM_OUTPUTS_ERR.notYours, status: 404 }],
    ["a video output", { ownUrls: [`${B}/generations/${ME}/r/output_0.mp4`] }, { urls: [`${B}/generations/${ME}/r/output_0.mp4`], characterId: HER, path: "clean" }, { error: FO.FROM_OUTPUTS_ERR.notPicture, status: 400 }],
    ["a character not the account's", {}, { urls: [out1], characterId: OTHER, path: "clean" }, { error: FO.FROM_OUTPUTS_ERR.character, status: 404 }],
  ];
  for (const [name, o, body, want] of cases) {
    const m = memory(o);
    const r = await FO.fileOutputsToLibrary(m.deps as never, ME, [ME], body);
    check(`E refused, nothing written: ${name}`, [r, m.log, m.links.length], [want, [], 0]);
  }
  const m = memory({ bucket: [] });
  const r = await FO.fileOutputsToLibrary(m.deps as never, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
  check("E the source gone from storage → 404, nothing copied or linked", [r, m.log, m.links.length], [{ error: FO.FROM_OUTPUTS_ERR.gone, status: 404 }, [], 0]);
}

// ── F ──
section("F the wiring");
const route = (src("src/app/api/wardrobe/from-outputs/route.ts") + src("src/lib/wardrobeFromOutputsServer.ts")) /* RD2a repin: the deps moved to the server module */;
check("F the route: session, the body reader, ownership by rowIdsOfUrls, copyInR2 + headR2, the links' 503, never a delete", [
  /requireActiveUser\(\)/.test(route),
  /readFromOutputsBody\(/.test(route),
  /saved\.rowIdsOfUrls\(user\.id, urls\)/.test(route),
  /copy: copyInR2/.test(route) && /head: headR2/.test(route),
  /LinksNotSetUp \|\| e instanceof PathsNotSetUp\) return NextResponse\.json\(\{ error: e\.message \}, \{ status: 503 \}\)/.test(route),
  /delete|deleteKeys|DeleteObject/i.test(route.replace(/\/\/.*$/gm, "")),
  /kind: "outfit", folder: FROM_OUTPUTS_FOLDER/.test(route),
], [true, true, true, true, true, false, true]);
const lib = src("src/lib/wardrobeFromOutputs.ts");
check("F the core: no next/*, no storage / database client of its own", [/from "next\//.test(lib), /@\/lib\/r2"|supabase/.test(lib.replace(/\/\/.*$/gm, ""))], [false, false]);
const play = src("src/components/studio/play/StudioPlay.tsx");
check("F StudioPlay: the try's header and Select's bar use SaveToLibraryButton when it is an outfit try; else Save as before", [
  /isOutfitTry\(shown, shown\.prompt \?\? shownUsed\?\.prompt\) \? \(\s*<SaveToLibraryButton urls=\{\[outUrl\]\}/.test(play),
  // RD1b repin: + refs (the picked tries' reference pictures — whose Raw decides the pre-pick)
  /\{outfitPick \? \(\s*<SaveToLibraryButton urls=\{pickedFiles\.map\(\(f\) => f\.url\)\} herId=\{outfitPickHer\} characters=\{characters\} n=\{picked\.size\} refs=\{pickedTiles\.flatMap\(\(t\) => t\.refs \?\? \[\]\)\} \/>/.test(play),
  /pickedTiles\.every\(\(t\) => isOutfitTry\(t\)\)/.test(play),
  /<SaveButton urls=\{\[outUrl\]\} \/>/.test(play),
  /title="Save the picked tries to a folder in Saved"/.test(play),
], [true, true, true, true, true]);
const comp = src("src/components/studio/play/session/SaveToLibrary.tsx");
const buttons = comp.match(/<button\b[^>]*>/g) ?? [];
check("F the popover: AnchoredPop, no native dialogs / <select>, every button titled, the Saved picker instead, the Library link", [
  /<AnchoredPop /.test(comp),
  /\b(?:window\.)?(?:alert|confirm|prompt)\(|<select\b/.test(comp),
  // RD1b repin: the folder rows are the Library rail's TreeRow (each given its title) — 3 own buttons + the TreeRow
  buttons.length >= 3 && buttons.every((b) => /\btitle=/.test(b)) && /<TreeRow\b[^>]*?\btitle=\{/.test(comp),
  /saved\.save\(urls, at\)/.test(comp),
  /\/library\?\$\{librarySearch\(\{ folder: characterFolderOf\(out\.character\.id, out\.path\)/.test(comp),
], [true, false, true, true, true]);
// OP9 A2 repin: tryOfRun moved into lib/studio/stripRead.ts (useStudioRuns re-exports it)
const runs = src("src/lib/studio/stripRead.ts");
check("F a try carries its stamp's prompt and character", /\.\.\.\(typeof prompt === "string" && prompt \? \{ prompt \} : \{\}\)/.test(runs) && /\.\.\.\(typeof her === "string" && her \? \{ characterId: her \} : \{\}\)/.test(runs), true);
check("F package.json: npm run outfit:golden", JSON.parse(src("package.json")).scripts["outfit:golden"], "tsx scripts/outfit-extraction-golden.mts");

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
process.exit(0);
