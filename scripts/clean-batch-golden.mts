// RD2a — the Library's « Clean outfits (N) » (2026-12-07, Adam; docs/changes/2026-12-07-rd2-clean-batch.md): the account's
// outfit extraction template run on each picked Raw photo on the server, exactly like Generate in the Studio, each result
// saved to the Library by the server itself (Save to Library's own code), nothing lost, nothing launched twice.
//   A  readCleanBatchBody: ids 1–100 (deduped, lowercased), model / template / destination checked, clean_path in Clean only
//   B  the plan: raw (a Raw link, any model) → a pick; Done-only / Clean-only / a Studio copy / a general picture → not_raw;
//      RD5b: an intake raw → a pick; an unassigned raw already cleaned (the server's outfit index) → not_raw;
//      an unlinked raw (All outfits' Unassigned) → a pick; busy → running; unknown → not_found; the asked order kept
//   C  the stamp: cleanStampOf(cleanDraftOf(…)) === the Studio's own stampOf of the same press (RD1j's hand-off + the
//      template picked); Save to Library reads it as an extraction (extractionRefsOf → the photo); the character rule
//   D  the save's rules: saveDecisionOf (idempotent: saved → "saved"), saveTargetsOf (destination; every model in Raw; any
//      model; none → one unlinked save), followerLinkOf, outputUrlsOf
//   E  /active: cleanStateOf, cleanActiveOf (the newest run wins, done shown 10 min, the batches' counts), busyItemsOf
//   F  fileOutputsToLibrary with no character (memory deps): filed with NO link; the same output again → "already", nothing
//      copied or inserted twice; a character still asked → as before
//   G  the wiring: per-item params only from the server (never a body), the store merges them, the tick's catch-up, /active
//      saves after the answer, the worker imports none of it, the routes' reads scoped, the npm script
//   I  RD2c the engine's settings: the body's settings shape; the resolution choices (Seedream 5.5's 3:4 1K · 2K · 4K, a
//      K-name resolution, none); the default = 2K, never the max (else the highest under 2K); the engine's own check (an
//      unknown key, a value off its options → refused); the stamp carries them; the server's wiring
//   H  real data, READ-ONLY (skipped without .env.local): a dry run of the route's logic on 2 real Raw photos of Valentine
//      (every database write refused and counted: 0), and the auto-save called on an ALREADY saved extraction ("saved",
//      nothing written) + Save to Library's pipeline on that very output with its writes recorded ("already", no copy, no row);
//      the claim's / the catch-up's / /active's filters run as reads on the real table; OC1: the pair named, ≈ and "up
//      to" per photo, a request's model / settings ignored
//   J  OC1 (2026-12-07): each child = one « Clean outfit » run — the pair (readOutfitPair: Front + Front + back, else the
//      one extraction template twice) and its four prompts; the price (OC2 cleanPriceOf: a try at the dearer of Seedream /
//      GPT Image medium 1024×1536 — the outline's budgets; ≈ = read + one try + check, up to = read + 2 tries + 2 checks;
//      OC2 /active: review + why, the first try's engine from its row's model); the stamp's patch at the save
//      (cleanStampPatchOf: the template and engine used, the try counts for it, still an extraction of the photo); /active's
//      trace (withCleanTrace); runSystemFor = runSystemRoute's path + the server's params (428 without the OpenRouter key)
//                                                                     npm run clean-batch:golden   (exit 0 = N/N OK)
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as CB from "@/lib/wardrobeCleanBatch";
import * as FO from "@/lib/wardrobeFromOutputs";
import { handedDraft, libraryStudioHref, readLibraryHandoff } from "@/lib/studio/libraryHandoff";
import { normalizeTags } from "@/lib/studio/tags";
import { stampOf, studioKindOf, type StudioDraft, type StudioTemplate } from "@/lib/studio/play";
import { storageBase } from "@/lib/brand";

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
const strip = (s: string) => s.replace(/\/\/.*$/gm, "");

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
    console.log(`FAIL  ${name}\n   got:  ${g}\n   want: ${w}`);
  }
}
const section = (s: string) => console.log(`\n── ${s}`);
const J = JSON.stringify;

const S = storageBase();
const ME = "11111111-0000-4000-8000-000000000001";
const HER = "22222222-0000-4000-8000-000000000002";
const SHE2 = "33333333-0000-4000-8000-000000000003";
const id = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;
const rawUrl = (n: number) => `${S}/wardrobe/${ME}/outfit/raw-${n}.jpg`;

// ── A ──
section("A readCleanBatchBody");
check("A ok: deduped + lowercased in order, defaults", CB.readCleanBatchBody({ item_ids: [id(1).toUpperCase(), id(2), id(1)] }), {
  ok: { itemIds: [id(1), id(2)], model: null, templateId: null, destination: null, settings: null, dryRun: false },
});
check("A ok: a destination (clean by default; a folder under Clean), a model, a template, dry_run", [
  CB.readCleanBatchBody({ item_ids: [id(1)], destination: { character_id: HER }, model: "bytedance/seedream-v5.5/edit", template_id: id(9), dry_run: true }),
  CB.readCleanBatchBody({ item_ids: [id(1)], destination: { character_id: HER, clean_path: "clean/gym girl" } }),
], [
  { ok: { itemIds: [id(1)], model: "bytedance/seedream-v5.5/edit", templateId: id(9), destination: { character_id: HER, clean_path: "clean" }, settings: null, dryRun: true } },
  { ok: { itemIds: [id(1)], model: null, templateId: null, destination: { character_id: HER, clean_path: "clean/gym girl" }, settings: null, dryRun: false } },
]);
check("A refused: no ids, 101 ids, a non-uuid, a bad model, a bad template, dry_run not a boolean, a path outside Clean", [
  CB.readCleanBatchBody(null),
  CB.readCleanBatchBody({ item_ids: [] }),
  CB.readCleanBatchBody({ item_ids: Array.from({ length: 101 }, (_, i) => id(i)) }),
  CB.readCleanBatchBody({ item_ids: ["x"] }),
  CB.readCleanBatchBody({ item_ids: [id(1)], model: "no model" }),
  CB.readCleanBatchBody({ item_ids: [id(1)], template_id: "t" }),
  CB.readCleanBatchBody({ item_ids: [id(1)], dry_run: "yes" }),
  CB.readCleanBatchBody({ item_ids: [id(1)], destination: { character_id: HER, clean_path: "raw" } }),
].map((r) => ("error" in r ? r.status : "ok")), [400, 400, 400, 400, 400, 400, 400, 400]);

// ── B ──
section("B the plan");
{
  const cand = (n: number, links: { character: string; path: string }[], url = rawUrl(n)): CB.CleanCandidate => ({ id: id(n), url, links });
  const found = new Map<string, CB.CleanCandidate>([
    [id(1), cand(1, [{ character: HER, path: "raw" }])],
    [id(2), cand(2, [{ character: HER, path: "raw/done" }])],
    [id(3), cand(3, [{ character: HER, path: "clean" }])],
    [id(4), cand(4, [{ character: HER, path: "clean" }, { character: SHE2, path: "raw/beach" }])],
    [id(5), cand(5, [], `${S}/wardrobe/${ME}/outfit/studio-0123456789abcdef.png`)],
    [id(6), cand(6, [])],
    [id(7), cand(7, [])],
    [id(8), cand(8, [{ character: HER, path: "raw" }])],
  ]);
  const unlinked = new Set([id(6)]);
  const plan = CB.planCleanBatch([id(8), id(1), id(2), id(3), id(4), id(5), id(6), id(7), id(99)], found, new Set([id(8)]), unlinked);
  check("B picks: a Raw link, a Raw sub-folder of another model, an unlinked raw — in the asked order", plan.picks.map((p) => p.id), [id(1), id(4), id(6)]);
  check("B skips: running (busy) · not_raw (Done only, Clean only, a Studio copy, a general picture) · not_found", plan.skipped, [
    { id: id(8), reason: "running" },
    { id: id(2), reason: "not_raw" },
    { id: id(3), reason: "not_raw" },
    { id: id(5), reason: "not_raw" },
    { id: id(7), reason: "not_raw" },
    { id: id(99), reason: "not_found" },
  ]);
  // RD5b: an unassigned raw (no link) already cleaned — an outfit was extracted from it (the server's outfit index) — is
  // Done: skipped not_raw (never cleaned and paid for twice); an agency intake raw (…/outfit/raw-<16 hex>) is cleanable;
  // a raw a model holds in Raw is cleaned again on purpose (RD1p: its links decide)
  const intake = `${S}/wardrobe/${ME}/outfit/raw-0123456789abcdef.jpg`;
  const found2 = new Map<string, CB.CleanCandidate>([
    [id(20), cand(20, [], intake)],
    [id(21), cand(21, [], `${S}/wardrobe/${ME}/outfit/raw-fedcba9876543210.jpg`)],
    [id(22), cand(22, [])],
    [id(23), cand(23, [{ character: HER, path: "raw" }])],
  ]);
  const extracted = CB.extractedRawsOf([{ raw: id(21).toUpperCase() }, { raw: id(22) }, { raw: id(23) }]);
  const plan2 = CB.planCleanBatch([id(20), id(21), id(22), id(23)], found2, new Set(), new Set([id(22)]), extracted);
  check("B RD5b: an intake raw → a pick; an unassigned raw already cleaned (intake or unlinked) → not_raw; a linked raw in Raw → a pick (its links decide)", [
    plan2.picks.map((p) => p.id),
    plan2.skipped,
    [...extracted].sort(),
  ], [[id(20), id(23)], [{ id: id(21), reason: "not_raw" }, { id: id(22), reason: "not_raw" }], [id(21), id(22), id(23)].sort()]);
  check("B RD5b: without the index (the default) the plan is the RD2a one", CB.planCleanBatch([id(21), id(22)], found2, new Set(), new Set([id(22)])).picks.map((p) => p.id), [id(21), id(22)]);
}

// ── C ──
section("C the stamp = the Studio's");
{
  const tpl: StudioTemplate = { id: id(40), name: "Outfit extraction", prompt: "Extract the outfit from image 1 as a clean product shot on white", characters: [], engines: [], kind: "image", updatedAt: "2026-12-06T00:00:00Z" };
  const model = "bytedance/seedream-v5.5/edit";
  const pic = { url: rawUrl(1), name: null, description: "white ribbed cami, black shorts" };
  // the Studio's way: RD1j's hand-off link read back → handedDraft → the template picked (StudioPlay onPick) → stampOf
  const base: StudioDraft = { v: 1, model: "alibaba/wan-3.0-prime/reference-to-video", prompt: "", pictures: [], settings: {}, characterId: null, tries: 1, template: null };
  const href = libraryStudioHref({ url: pic.url, label: CB.cleanLabelOf(pic), characterId: HER, templateId: tpl.id, model });
  const hand = readLibraryHandoff(new URL(href, "https://x.test").search)!;
  const studio = handedDraft(base, hand, studioKindOf);
  const picked: StudioDraft = { ...studio, template: { id: tpl.id, name: tpl.name }, prompt: normalizeTags(tpl.prompt) };
  const studioStamp = stampOf(picked, tpl);
  const ours = CB.cleanStampOf(CB.cleanDraftOf(tpl, model, pic, HER), tpl);
  check("C cleanStampOf(cleanDraftOf) is byte-identical to the Studio's stampOf of the same press", JSON.stringify(ours), JSON.stringify(studioStamp));
  check("C the stamp: v 1, the template stamped (its text), not edited, the photo as a Library pick, her", [ours.v, ours.template, ours.edited, ours.pictures, ours.characterId], [
    1, { id: tpl.id, name: tpl.name }, false, [{ url: pic.url, kind: "image", label: "white ribbed cami, black shorts", from: "Library" }], HER,
  ]);
  check("C Save to Library reads it as an outfit extraction: extractionRefsOf → the photo (moveRawsToDone works)", FO.extractionRefsOf([ours]), [pic.url]);
  check("C the character: the destination; else her Raw; else the first model; else none", [
    CB.characterOfPick({ character_id: SHE2 }, [{ character: HER, path: "raw" }]),
    CB.characterOfPick(null, [{ character: SHE2, path: "clean" }, { character: HER, path: "raw/x" }]),
    CB.characterOfPick(null, [{ character: SHE2, path: "raw/done" }]),
    CB.characterOfPick(null, []),
  ], [SHE2, HER, SHE2, null]);
}

// ── D ──
section("D the save's rules");
{
  const now = Date.parse("2026-12-07T12:00:00Z");
  const ac = (x: Partial<CB.AutoClean> = {}): CB.AutoClean => ({ item_id: id(1), destination: null, ...x });
  check("D saveDecisionOf: done → save; saved → saved (idempotent); not done; a live lease; an expired lease → save; 5 tries → exhausted", [
    CB.saveDecisionOf("done", ac(), now),
    CB.saveDecisionOf("done", ac({ saved_at: "2026-12-07T11:59:00Z" }), now),
    CB.saveDecisionOf("running", ac(), now),
    CB.saveDecisionOf("failed", ac(), now),
    CB.saveDecisionOf("done", ac({ lease_until: "2026-12-07T12:01:00Z" }), now),
    CB.saveDecisionOf("done", ac({ lease_until: "2026-12-07T11:59:00Z", tries: 1 }), now),
    CB.saveDecisionOf("done", ac({ tries: CB.CLEAN_SAVE_TRIES }), now),
  ], ["save", "saved", "not_done", "not_done", "leased", "save", "exhausted"]);
  check("D saveTargetsOf: the destination's Clean; every model holding it in Raw; else any model; else one unlinked save", [
    CB.saveTargetsOf({ character_id: SHE2, clean_path: "clean/gym" }, [{ character: HER, path: "raw" }]),
    CB.saveTargetsOf(null, [{ character: HER, path: "raw" }, { character: SHE2, path: "raw/beach" }, { character: id(77), path: "clean" }]),
    CB.saveTargetsOf(null, [{ character: HER, path: "raw/done" }]),
    CB.saveTargetsOf(null, []),
  ], [
    [{ character: SHE2, path: "clean/gym" }],
    [{ character: HER, path: "clean" }, { character: SHE2, path: "clean" }],
    [{ character: HER, path: "clean" }],
    [{ character: null, path: "clean" }],
  ]);
  check("D followerLinkOf: the destination not holding the raw → her raw/done; holding it anywhere → nothing; no destination → nothing", [
    CB.followerLinkOf({ character_id: SHE2 }, [{ character: HER, path: "raw/done" }]),
    CB.followerLinkOf({ character_id: HER }, [{ character: HER, path: "raw/done" }]),
    CB.followerLinkOf(null, []),
  ], [{ character: SHE2, path: "raw/done" }, null, null]);
  check("D outputUrlsOf: every https picture of the outputs, each once (no video, no text)", CB.outputUrlsOf({ image: `${S}/generations/${ME}/a.png`, more: [`${S}/generations/${ME}/b.webp`, `${S}/generations/${ME}/a.png`], video: `${S}/x.mp4`, text: "hi" }), [
    `${S}/generations/${ME}/a.png`, `${S}/generations/${ME}/b.webp`,
  ]);
  check("D readAutoClean: a stored one read back; anything else → null", [
    CB.readAutoClean({ item_id: id(1).toUpperCase(), destination: { character_id: HER, clean_path: "clean" }, tries: 2, saved_at: "t", clean_item_ids: [id(3)], lease_until: null }),
    CB.readAutoClean({ item: 1 }),
    CB.readAutoClean(null),
  ], [{ item_id: id(1), destination: { character_id: HER, clean_path: "clean" }, saved_at: "t", clean_item_ids: [id(3)], tries: 2 }, null, null]);
}

// ── E ──
section("E /active");
{
  const now = Date.parse("2026-12-07T12:00:00Z");
  const at = (min: number) => new Date(now - min * 60_000).toISOString();
  const B1 = id(500);
  const B2 = id(501);
  const row = (n: number, item: number, status: string, created: number, batch: string, ac: Partial<CB.AutoClean> = {}, error: string | null = null): CB.CleanRunRow => ({
    id: id(100 + n), parent_run_id: batch, status, created_at: at(created), error, autoClean: { item_id: id(item), destination: null, ...ac },
  });
  const rows = [
    row(1, 1, "failed", 30, B1, {}, "The provider refused it."),
    row(2, 1, "running", 5, B2), // the retry: the newest wins
    row(3, 2, "done", 30, B1, { saved_at: at(20), clean_item_ids: [id(9)] }), // saved 20 min ago → hidden
    row(4, 3, "done", 6, B2, { saved_at: at(3), clean_item_ids: [id(8)] }),
    row(5, 4, "done", 6, B2, {}),
    row(6, 5, "done", 6, B2, { tries: CB.CLEAN_SAVE_TRIES, save_error: "storage down" }),
    row(7, 6, "queued", 5, B2),
    row(8, 7, "cancelled", 6, B2),
    { id: id(200), parent_run_id: null, status: "done", created_at: at(1), autoClean: null }, // not a clean run
  ];
  const a = CB.cleanActiveOf(rows, now);
  check("E items: the retry hides the old failure; done shown 10 min with its outfits; saving; failed save; queued; a cancelled run", a.items.map((i) => [i.item_id, i.state, i.error ?? null, i.clean_item_ids ?? null]), [
    [id(1), "running", null, null],
    [id(6), "queued", null, null],
    [id(3), "done", null, [id(8)]],
    [id(4), "saving", null, null],
    [id(5), "failed", "storage down", null],
    [id(7), "failed", "The run stopped.", null],
  ]);
  check("E batches: total / done / failed over every child, newest first", a.batches.map((b) => [b.batch_id, b.total, b.done, b.failed]), [[B2, 6, 1, 2], [B1, 2, 1, 1]]);
  check("E busyItemsOf: queued · running · saving only", [...CB.busyItemsOf(a)].sort(), [id(1), id(4), id(6)].sort());
  check("E a paused run → failed (retryable)", CB.cleanStateOf({ status: "paused" }, { item_id: id(1), destination: null }, now), { state: "failed", error: "The run is paused." });
}

// ── F ──
section("F Save to Library with no character (memory deps)");
{
  const out1 = `${S}/generations/${ME}/run/out-1.png`;
  const rows = new Map<string, { id: string; url: string }>();
  const calls = { character: 0, copy: 0, insert: 0, link: 0 };
  let n = 0;
  const deps: FO.FromOutputsDeps = {
    character: async (c) => (calls.character++, { id: c, name: "Her" }),
    ownOutputs: async (urls) => new Set(urls),
    head: async (key) => (key.startsWith("wardrobe/") ? (rows.size ? { etag: "d", contentType: "image/png" } : null) : { etag: "s", contentType: "image/png" }),
    copy: async (_s, dst) => (calls.copy++, { url: `${S}/${dst}` }),
    findByUrls: async (urls) => new Map([...rows.values()].filter((r) => urls.includes(r.url)).map((r) => [r.url, { ...r, kind: "outfit", folder: "outfits" } as never])),
    size: async () => ({ width: 10, height: 20 }),
    insertMany: async (rs) => rs.map((r) => (calls.insert++, rows.set(r.url, { id: id(900 + ++n), url: r.url }), { id: id(900 + n), url: r.url, kind: "outfit", folder: "outfits" } as never)),
    link: async (ids, c, path) => (calls.link++, { items: ids.map((x) => ({ id: x, characters: [c], paths: { [c]: path } })) }),
  };
  const a = await FO.fileOutputsToLibrary(deps, ME, [ME], { urls: [out1], characterId: null, path: "clean" });
  const b = await FO.fileOutputsToLibrary(deps, ME, [ME], { urls: [out1], characterId: null, path: "clean" });
  const show = (r: Awaited<ReturnType<typeof FO.fileOutputsToLibrary>>) => ("error" in r ? r : [r.copied, r.already, r.character, r.items.map((i) => [i.url.includes("/outfit/studio-"), i.characters, i.paths])]);
  check("F filed with NO link (no character read, no link write): the copy is a Studio copy url (All outfits' Unassigned)", show(a), [1, 0, null, [[true, [], {}]]]);
  check("F the same output again → already, nothing copied / inserted twice, still no link", [show(b), calls], [[0, 1, null, [[true, [], {}]]], { character: 0, copy: 1, insert: 1, link: 0 }]);
  const c = await FO.fileOutputsToLibrary(deps, ME, [ME], { urls: [out1], characterId: HER, path: "clean" });
  check("F a character asked → read and linked as before", [show(c), calls.character, calls.link], [[0, 1, { id: HER, name: "Her" }, [[true, [HER], { [HER]: "clean" }]]], 1, 1]);
}

// ── G ──
section("G the wiring");
{
  const h = src("src/app/api/workflows/_lib/handlers.ts");
  const st = src("src/lib/workflows/store.ts");
  const sv = src("src/lib/wardrobeCleanBatchServer.ts");
  const tick = src("src/app/api/workflows/tick/route.ts");
  const act = src("src/app/api/wardrobe/clean-batch/active/route.ts");
  const post = src("src/app/api/wardrobe/clean-batch/route.ts");
  const fo = src("src/app/api/wardrobe/from-outputs/route.ts");
  const pk = src("package.json");
  check("G handlers: runDefinitionFor = the same order (definitionRun); itemParams / extraParams never read from a body; the parent's params + the children's own", [
    /export function runDefinitionFor\(body: Obj, extra: Pick<RunStartMeta, "extraParams" \| "itemParams" \| "gate">/.test(h), // AG1 REPIN: the connector's spend gate rides along
    /runDefinitionRoute\(req: Request, given\?: Given\): Promise<Response> \{\s*return session\(given, async \(d, user, admin\) => definitionRun\(d, user, admin, await readBody\(req\)\)\);/.test(h),
    /body\.(itemParams|extraParams)/.test(h),
    /\.\.\.\(meta\.extraParams \?\? \{\}\),\s*\.\.\.\(gated\?\.params \?\? \{\}\),\s*\},\s*\.\.\.\(meta\.itemParams\?\.length \? \{ itemParams: meta\.itemParams \} : \{\}\)/.test(h), // AG1 REPIN: the gate's stamp (params.via) after the server's own
    /params: \{ \.\.\.childParams\(params, input\.itemMeta\?\.\[i\]\), \.\.\.\(input\.itemParams\?\.\[i\] \?\? \{\}\) \}/.test(st),
  ], [true, true, false, true, true]);
  check("G OC1 the press: the pair (readOutfitPair), ONE Clean outfit run per photo through runSystemFor (items { photo, characterId }, the four prompts shared), one batch of 8, the Studio note, the parent no try of its own, each child's stamp (Seedream, « Front + back ») + autoClean", [
    /const pair = await readOutfitPair\(admin, user\.id\);\s*if \(!pair\) return \{ status: 404/.test(sv),
    /runSystemFor\(systemWorkflow\(outfitCleanDefinition\), engine\.id, body, \{ extraParams, itemParams, capUsdOf \}, deps\)/.test(sv),
    /items\.push\(\{ photo: p\.url, \.\.\.\(characterId \? \{ characterId \} : \{\}\) \}\)/.test(sv) && /inputs: \{ prompts: pair\.prompts \}/.test(sv),
    /concurrency: CLEAN_BATCH_CONCURRENCY/.test(sv) && /note: studioNoteOf\(engine\.name,/.test(sv),
    /studio:/.test(sv.slice(sv.indexOf("const body: Obj = {"), sv.indexOf("const deps = "))),
    /itemParams\.push\(\{ studio: cleanStampOf\(draft, pair\.frontBack\), characterId, autoClean: \{ item_id: p\.id, destination: req\.destination \} \}\)/.test(sv) && /cleanDraftOf\(pair\.frontBack, engine\.id, p, characterId, settings\)/.test(sv),
    /runDefinitionFor|getModel|buildStudioInputs|checkCleanSettings/.test(strip(sv)),
  ], [true, true, true, true, false, true, false]);
  check("G OC1 handlers: runSystemFor and runSystemRoute share ONE path (systemRun → startRun); the server's params never from a body", [
    /export function runSystemFor\(workflow: SystemWorkflowRef, engine: string, body: Obj, extra: Pick<RunStartMeta, "extraParams" \| "itemParams" \| "capUsdOf" \| "gate">, given\?: Given\)/.test(h), // AG1 REPIN
    /return systemRun\(d, user, admin, workflow, engine, body\);/.test(h) && /session\(given, async \(d, user, admin\) => systemRun\(d, user, admin, workflow, engine, body, extra\)\)/.test(h),
    (h.match(/return startRun\(d, user, admin, \{ body, ref: workflow\.slug, find: async \(\) => found, meta \}\);/g) ?? []).length,
  ], [true, true, 1]);
  check("G the save: a conditional claim (done, not saved, no live lease), Save to Library's own code, saved_at only while the lease is ours; OC1: the claim and its release write the patched stamp", [
    /const studio = cleanStampPatchOf\(params, run\.outputs\);\s*const base: Obj = studio \? \{ \.\.\.params, studio \} : params;/.test(sv) && /\.update\(\{ params: \{ \.\.\.base, autoClean: claimed \} \}\)/.test(sv) && /\.update\(\{ params: \{ \.\.\.base, autoClean \} \}\)\.eq\("id", runId\)\.eq\("params->autoClean->>lease_until", lease\)/.test(sv) && /underLease\(\{ \.\.\.claimed, lease_until: null, \.\.\.patch \}, "the save's record"\)/.test(sv), // OP5b REPIN: the release goes through underLease
    /\.eq\("status", "done"\)\s*\.is\("params->autoClean->>saved_at", null\)\s*\.or\(`params->autoClean->>lease_until\.is\.null,params->autoClean->>lease_until\.lt\./.test(sv),
    /saveOutputsToLibrary\(admin, account, \{ urls, characterId: t\.character, path: t\.path \}\)/.test(sv),
    /\.eq\("params->autoClean->>lease_until", lease\)/.test(sv),
    /fileOutputsToLibrary|copyInR2|insertMany/.test(strip(sv)),
  ], [true, true, true, true, false]);
  check("G the tick's catch-up (60 s, its budget), /active saves after the answer, the routes' reads scoped by the account", [
    /saveDueCleanRuns\(admin, \{ minAgeMs: CLEAN_CATCHUP_AGE_MS, budgetMs:/.test(tick),
    /after\(\(\) => saveDueCleanRuns\(admin, \{ accountId: user\.id, minAgeMs: 0/.test(act) && /readCleanActive\(admin, user\.id, \{ trace: true \}\)/.test(act),
    /requireActiveUser\(\)/.test(act) && /requireActiveUser\(\)/.test(post),
    /\.eq\("user_id", accountId\)\s*\.gte\("created_at"/.test(sv) && /from\("wardrobe_items"\)\.select\("id, url, name, description, width, height, raw_sort:labels->sort"\)\.eq\("user_id", accountId\)/.test(sv), // RS1 REPIN: + the Raw sort's answer
    /saveOutputsToLibrary\(createAdminClient\(\), \{ id: user\.id, ownerIds: user\.ownerIds, actor: actorOf\(user\) \}, read\.ok\)/.test(fo),
  ], [true, true, true, true, true]);
  const worker = ["src/trigger/workflowRun.ts", "src/lib/recipes/runtime.ts", "src/lib/workflows/settleHook.ts", "src/lib/workflows/tick.ts"].map((p) => /wardrobeCleanBatch|wardrobeFromOutputsServer/.test(src(p)));
  check("G the Trigger worker imports none of it (the save runs on Vercel)", worker, [false, false, false, false]);
  check("G no native dialogs, no delete in the new server files; the npm script", [
    /\.delete\(|deleteKeys|DeleteObject/.test(strip(sv + src("src/lib/wardrobeCleanBatch.ts") + src("src/lib/wardrobeFromOutputsServer.ts"))),
    /"clean-batch:golden": "tsx scripts\/clean-batch-golden\.mts"/.test(pk),
  ], [false, true]);
}

// ── I ──
section("I RD2c the engine's settings (2K, not the max)");
{
  const SD55 = ["2880*2880", "3264*2448", "2448*3264", "3840*2160", "2160*3840", "2048*2048", "2368*1776", "1776*2368", "1536*1536", "1792*1344", "1344*1792", "1024*1024", "1152*864", "864*1152"];
  const seedream: CB.CleanField[] = [
    { name: "model", kind: "text", hidden: true },
    { name: "prompt", kind: "textarea" },
    { name: "reference_images", kind: "uploads" },
    { name: "size", kind: "select", default: "2048*2048", options: SD55.map((v) => ({ value: v, label: v })) },
    { name: "output_format", kind: "select", default: "png", options: [{ value: "png", label: "png" }, { value: "jpeg", label: "jpeg" }] },
    { name: "enable_sync_mode", kind: "boolean", hidden: true },
  ];
  const banana: CB.CleanField[] = [
    { name: "aspect_ratio", kind: "select", options: ["1:1", "3:4", "9:16"].map((v) => ({ value: v, label: v })) },
    { name: "resolution", kind: "select", default: "1k", options: ["1k", "2k", "4k"].map((v) => ({ value: v, label: v })) },
    { name: "seed", kind: "integer", min: -1, max: 2147483647 },
    { name: "enable_web_search", kind: "boolean" },
  ];
  const onlyLow: CB.CleanField[] = [{ name: "size", kind: "select", options: ["1024x1024", "768x1024", "2160x2880"].map((v) => ({ value: v, label: v })) }];
  const none: CB.CleanField[] = [{ name: "quality", kind: "select", options: ["low", "medium", "high"].map((v) => ({ value: v, label: v })) }];
  const sd = CB.cleanResolutionOf(seedream);
  check("I 1 Seedream 5.5's choices: the 3:4 shape the batch starts on, one per class (the in-between 1344*1792 hidden), low → high", sd, {
    field: "size",
    options: [
      { value: "864*1152", label: "1K", title: "864×1152 px" },
      { value: "1776*2368", label: "2K", title: "1776×2368 px" },
      { value: "2448*3264", label: "4K", title: "2448×3264 px" },
    ],
  });
  check("I 2 a K-name resolution (Nano Banana) → its classes; a quality ladder with no size → none; one class only → none", [
    CB.cleanResolutionOf(banana)?.options.map((o) => `${o.label}=${o.value}`), CB.cleanResolutionOf(none), CB.cleanResolutionOf([{ name: "size", kind: "select", options: [{ value: "1776*2368", label: "x" }, { value: "1024*1024", label: "y" }] }]),
  ], [["1K=1k", "2K=2k", "4K=4k"], null, null]);
  check("I 3 the default is 2K — never the max (before RD2c Seedream 5.5 started on its largest 3:4, 2448*3264 = 4K); no 2K → the highest under it; nothing under → the lowest", [
    CB.defaultCleanResolution(sd!), CB.defaultCleanResolution(CB.cleanResolutionOf(banana)!), CB.defaultCleanResolution(CB.cleanResolutionOf(onlyLow)!),
    CB.defaultCleanResolution({ options: [{ value: "a", label: "4K" }, { value: "b", label: "8K" }] }),
  ], ["1776*2368", "2k", "768x1024", "a"]);
  check("I 4 the batch's settings: absent → the resolution at 2K; the request's resolution kept; the other settings kept; no choice → only the request's", [
    CB.cleanSettingsOf(seedream, null).settings, CB.cleanSettingsOf(seedream, { size: "864*1152" }).settings, CB.cleanSettingsOf(banana, { enable_web_search: false }).settings, CB.cleanSettingsOf(none, null).settings,
  ], [{ size: "1776*2368" }, { size: "864*1152" }, { enable_web_search: false, resolution: "2k" }, {}]);
  check("I 5 the engine's check: its own settings and values pass; an unknown key, a hidden one, the prompt, a media slot, a value off its options, a wrong type, out of range → refused", [
    CB.checkCleanSettings(seedream, { size: "2448*3264", output_format: "jpeg" }), CB.checkCleanSettings(banana, { resolution: "4k", seed: 7, enable_web_search: true }),
    ...[
      [seedream, { quality: "max" }], [seedream, { enable_sync_mode: true }], [seedream, { prompt: "x" }], [seedream, { reference_images: "x" }], [seedream, { size: "4096*4096" }],
      [banana, { enable_web_search: "yes" }], [banana, { seed: 1.5 }], [banana, { seed: -5 }],
    ].map(([f, st]) => (CB.checkCleanSettings(f as CB.CleanField[], st as CB.CleanSettings) ?? "").startsWith("settings: ")),
  ], [null, null, true, true, true, true, true, true, true, true]);
  check("I 6 the body's settings: a plain object of plain values; null / {} → none; an array, a nested value, a bad name, too many → 400", [
    (CB.readCleanBatchBody({ item_ids: [id(1)], settings: { size: "1776*2368", n: 1, w: false } }) as { ok: { settings: unknown } }).ok.settings,
    (CB.readCleanBatchBody({ item_ids: [id(1)], settings: null }) as { ok: { settings: unknown } }).ok.settings,
    (CB.readCleanBatchBody({ item_ids: [id(1)], settings: {} }) as { ok: { settings: unknown } }).ok.settings,
    ...[["x"], { size: { w: 1 } }, { "bad key!": 1 }, { n: Infinity }, Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`k${i}`, 1]))].map((st) => {
      const r = CB.readCleanBatchBody({ item_ids: [id(1)], settings: st });
      return "error" in r ? r.status : "ok";
    }),
  ], [{ size: "1776*2368", n: 1, w: false }, null, null, 400, 400, 400, 400, 400]);
  const tpl: StudioTemplate = { id: id(40), name: "Outfit extraction", prompt: "Extract the outfit", characters: [], engines: [], kind: "image", updatedAt: "2026-12-06T00:00:00Z" };
  const pic = { url: rawUrl(1), name: null, description: "cami" };
  const m = "bytedance/seedream-v5.5/edit";
  const stamp = CB.cleanStampOf(CB.cleanDraftOf(tpl, m, pic, HER, { size: "1776*2368" }), tpl);
  check("I 7 the stamp carries the settings (History / Open in Studio show the real ones); none → the Studio's empty settings as before", [stamp.settings, stamp.model, CB.cleanStampOf(CB.cleanDraftOf(tpl, m, pic, HER), tpl).settings], [{ size: "1776*2368" }, m, {}]);
  const sv = strip(src("src/lib/wardrobeCleanBatchServer.ts"));
  check("I 8 OC1: the engine and its settings are the recipe's — the server no longer checks nor sends a request's settings; each child's stamp carries the engine's own (outfitEngineSettingsOf: Seedream 1776*2368 png; GPT Image medium · low · 1024x1536 png); the dry run answers settings {} and no resolution", [
    /checkCleanSettings|cleanSettingsOf|batchSettings/.test(sv),
    /const settings = outfitEngineSettingsOf\("seedream"\);/.test(sv),
    CB.outfitEngineSettingsOf("seedream"), CB.outfitEngineSettingsOf("gpt"),
    /settings: \{\}, resolution: null/.test(sv),
  ], [false, true, { size: "1776*2368", output_format: "png" }, { size: "1024x1536", quality: "medium", moderation: "low", output_format: "png" }, true]);
}

// ── J ──
section("J OC1 Clean outfit runs");
{
  const { definition: OC } = await import("@/lib/outfitClean/definition");
  const { OUTFIT_ENGINES } = await import("@/lib/outfitClean/definition");
  const { registry } = await import("@/lib/workflows/nodes");
  const { estimateRun } = await import("@/lib/workflows/estimate");
  const { systemWorkflow } = await import("@/lib/workflows/system");
  const { runSystemFor } = await import("@/app/api/workflows/_lib/handlers");
  const OT = await import("@/lib/studio/outfitTemplateServer");
  const { readStudioStamp } = await import("@/lib/studio/play");
  const { stampCounts } = await import("@/lib/studio/templatePrompts");
  const { toModelPrompt } = await import("@/lib/studio/tags");

  // 1 · the outline prices a retry at GPT Image's real price (its budget = what the recipe sends), the first try at Seedream 2K
  const step = (k: string) => OC.steps.find((x) => x.key === k)!;
  check("J 1 the outline: first = Seedream (1776*2368 png), retry = GPT Image (medium · low · 1024x1536 png) — estimate stand-ins only (OC2: so both engines are priced; either try may be either; OC2b: the body the recipe sends, the photo and the « Front + back » prompt as references, so the key's quote prices the input tokens too)", [step("first").with, step("retry").with], [
    { model: OUTFIT_ENGINES.seedream.id, budget: { reference_images: ["$inputs.photo"], prompt: "$inputs.prompts.frontBack.seedream", size: "1776*2368", output_format: "png" } },
    { model: OUTFIT_ENGINES.gpt.id, budget: { images: ["$inputs.photo"], prompt: "$inputs.prompts.frontBack.gpt", size: "1024x1536", quality: "medium", moderation: "low", output_format: "png" } },
  ]);
  const wf = systemWorkflow(OC);
  const prompts = { front: { seedream: "F", gpt: "F" }, frontBack: { seedream: "B", gpt: "B" } };
  const est = estimateRun(wf.definition, { prompts }, [{ photo: rawUrl(1) }, { photo: rawUrl(2) }], registry);
  const by = (k: string) => est.steps.find((x) => x.key === k)?.usd ?? -1;
  const price = CB.cleanPriceOf(est, 2);
  console.log(`      the estimate per photo (price list): ≈ $${price.unit_usd}, up to $${price.unit_max_usd} · retry $${by("retry") / 2}`);
  const dear = Math.max(by("first"), by("retry"));
  check("J 2 the estimate (2 photos): GPT Image medium 1024×1536 ($0.122528 a photo, the price list), Seedream 2K ($0.0301 since the 2026-12-11 catalog sync); OC2 cleanPriceOf: ≈ = read + the dearer try + check1, up to = read + 2 dearer tries + 2 checks, total = ≈ × 2; no length steps", [
    by("retry") / 2, by("first") / 2,
    price.unit_usd === Math.round(((by("read") + dear + by("check1")) / 2) * 1e6) / 1e6,
    price.unit_max_usd === Math.round(((by("read") + 2 * dear + by("check1") + by("check2")) / 2) * 1e6) / 1e6,
    price.unit_max_usd - price.unit_usd > 0.122528, price.total_usd === Math.round(price.unit_usd * 2 * 1e6) / 1e6,
    est.steps.some((x) => /^length/.test(x.key)),
  ], [0.122528, 0.0301, true, true, true, true, false]);
  const { quoteJobs } = await import("@/lib/workflows/quote");
  const { makerFields } = await import("@/lib/describeGenerate/generators");
  const { outfitMakerOf } = await import("@/lib/outfitClean/definition");
  const jobs = quoteJobs(est, { def: wf.definition, inputs: { prompts }, items: [{ photo: rawUrl(1) }, { photo: rawUrl(2) }] });
  const sent = (e: "seedream" | "gpt") => {
    const all: Record<string, unknown> = makerFields(outfitMakerOf(e), { refs: [rawUrl(1)], prompt: prompts.frontBack[e], size: OUTFIT_ENGINES[e].size, characterId: null });
    return Object.fromEntries(Object.entries(all).filter(([k]) => k !== "model" && k !== "characterId"));
  };
  check("J 2b OC2b: the key's quote is asked on the body the recipe sends (makerFields: the first photo, the « Front + back » prompt, the size, quality medium for GPT), each counted twice (2 photos)", [
    jobs.map((j) => [j.step, j.count]), J(jobs.find((j) => j.step === "first")?.body), J(jobs.find((j) => j.step === "retry")?.body),
    // ST6 (12-17): Describe & generate's GPT went to high; the clean keeps its medium
    sent("gpt").quality,
  ], [[["first", 2], ["retry", 2]], J(sent("seedream")), J(sent("gpt")), "medium"]);
  check("J 3 cleanPriceOf on its own: a try at the dearer engine (GPT dearer, then Seedream dearer — a key's quote may flip them); no steps → the run's usd both ways; nothing → 0", [
    CB.cleanPriceOf({ usd: 9, steps: [{ key: "read", usd: 0.002 }, { key: "first", usd: 0.06 }, { key: "check1", usd: 0.002 }, { key: "plan", usd: 0 }, { key: "retry", usd: 0.24 }, { key: "check2", usd: 0.002 }, { key: "verdict", usd: 0 }] }, 2),
    CB.cleanPriceOf({ usd: 9, steps: [{ key: "read", usd: 0.002 }, { key: "first", usd: 0.06 }, { key: "check1", usd: 0.002 }, { key: "retry", usd: 0.024 }, { key: "check2", usd: 0.002 }] }, 2),
    CB.cleanPriceOf({ usd: 0.3 }, 3), CB.cleanPriceOf(null, 0),
  ], [{ unit_usd: 0.122, unit_max_usd: 0.243, total_usd: 0.244 }, { unit_usd: 0.032, unit_max_usd: 0.063, total_usd: 0.064 }, { unit_usd: 0.1, unit_max_usd: 0.1, total_usd: 0.3 }, { unit_usd: 0, unit_max_usd: 0, total_usd: 0 }]);

  // 4 · the pair read (a fake client: the templates list + the uses read)
  const T = (n: number, name: string, prompt: string) => ({ id: id(70 + n), name, values: { prompt, kind: "image" }, updated_at: `2026-12-0${n}T00:00:00Z` });
  const fakeAdmin = (rows: unknown[]) => {
    const chain = (data: unknown): unknown => new Proxy({}, { get: (_t, k) => (k === "then" ? (res: (v: unknown) => void) => res({ data, error: null }) : () => chain(data)) });
    return { from: (table: string) => chain(table === "workflow_presets" ? rows : []) } as never;
  };
  const both = await OT.readOutfitPair(fakeAdmin([T(1, "Notes", "write a caption"), T(2, "Outfit · Front + back", "Extract the outfit @img1, front and back"), T(3, "outfit - front", "Extract the outfit @img1, front only")]), ME);
  const one = await OT.readOutfitPair(fakeAdmin([T(1, "Outfit · Front", "Extract the outfit @img1, front only"), T(2, "Outfit extraction", "Extract the outfit @img1")]), ME);
  const none = await OT.readOutfitPair(fakeAdmin([T(1, "Notes", "write a caption")]), ME);
  check("J 4 readOutfitPair: both found by name (any spelling); one missing → the account's single extraction template (the newest) for both; none → null; the four prompts = toModelPrompt of each text per engine", [
    both && [both.front.name, both.frontBack.name], one && [one.front.name, one.frontBack.name], none,
    both && J(both.prompts) === J({
      front: { seedream: toModelPrompt("Extract the outfit @img1, front only", OUTFIT_ENGINES.seedream.id, "image"), gpt: toModelPrompt("Extract the outfit @img1, front only", OUTFIT_ENGINES.gpt.id, "image") },
      frontBack: { seedream: toModelPrompt("Extract the outfit @img1, front and back", OUTFIT_ENGINES.seedream.id, "image"), gpt: toModelPrompt("Extract the outfit @img1, front and back", OUTFIT_ENGINES.gpt.id, "image") },
    }),
  ], [["outfit - front", "Outfit · Front + back"], ["Outfit extraction", "Outfit extraction"], null, true]);

  // 5 · the stamp's patch at the save
  const front: StudioTemplate = { id: id(81), name: "Outfit · Front", prompt: "Extract the outfit in @img1, front only", characters: [], engines: [], kind: "image", updatedAt: "2026-12-07T00:00:00Z" };
  const fb: StudioTemplate = { ...front, id: id(82), name: "Outfit · Front + back", prompt: "Extract the outfit in @img1, front and back" };
  const pic = { url: rawUrl(5), name: null, description: "black cami" };
  const start = CB.cleanStampOf(CB.cleanDraftOf(fb, OUTFIT_ENGINES.seedream.id, pic, HER, CB.outfitEngineSettingsOf("seedream")), fb);
  const params = { source: "studio", studio: start, characterId: HER, autoClean: { item_id: id(5), destination: null }, cleanBatch: { v: 2, templates: CB.cleanPairStampOf({ front, frontBack: fb }), model: OUTFIT_ENGINES.seedream.id, destination: null, count: 1 } };
  const clean = (template: string, engine: string) => ({ image: `${S}/generations/x.png`, clean: { view: "front", template, bottom: "micro_shorts", micro: true, engine, model: OUTFIT_ENGINES[engine as "gpt"]?.id ?? "x/y", attempts: 2, checked: true, reason: "" } });
  const p1 = CB.cleanStampPatchOf(params, clean("front", "gpt"))!;
  const st = readStudioStamp(p1);
  check("J 5 the patch: « Outfit · Front » (its text, so the try counts for it), GPT Image and its settings, not edited; the photo, her, the rest kept; still an extraction of the photo (raw → Done, the pair)", [
    p1.template, p1.model, p1.prompt === normalizeTags(front.prompt), p1.settings, p1.edited, J(p1.pictures) === J(start.pictures), p1.characterId,
    !!st && stampCounts(st, front), !!st && stampCounts(st, fb), FO.extractionRefsOf([p1]),
  ], [{ id: front.id, name: front.name }, OUTFIT_ENGINES.gpt.id, true, CB.outfitEngineSettingsOf("gpt"), false, true, HER, true, false, [pic.url]]);
  check("J 6 the start stamp counts for « Front + back »; a Seedream verdict on it keeps it (Seedream settings); basedOn dropped; nothing to patch: no outputs.clean (an older one-step run), an unknown template / engine, no pair in params", [
    stampCounts(readStudioStamp(start)!, fb), J(CB.cleanStampPatchOf(params, clean("frontBack", "seedream"))) === J({ ...start, model: OUTFIT_ENGINES.seedream.id, settings: CB.outfitEngineSettingsOf("seedream"), edited: false }),
    "basedOn" in CB.cleanStampPatchOf({ ...params, studio: { ...start, basedOn: { id: id(99), name: "x" } } }, clean("front", "seedream"))!,
    CB.cleanStampPatchOf(params, { image: `${S}/generations/x.png` }), CB.cleanStampPatchOf(params, clean("side", "gpt")), CB.cleanStampPatchOf(params, clean("front", "flux")), CB.cleanStampPatchOf({ ...params, cleanBatch: { v: 1 } }, clean("front", "gpt")),
  ], [true, true, false, null, null, null, null]);

  // 7 · /active's trace
  const row = (run: string, key: string, status: string, outputs: unknown = null, error: string | null = null, model?: string): CB.CleanStepRow => ({ run_id: run, key, status, outputs, error, map_index: null, ...(model ? { model } : {}) });
  const item = (n: number, state: CB.CleanItemState, error?: string): CB.CleanActiveItem => ({ item_id: id(n), state, run_id: `run-${n}`, batch_id: "b", ...(error ? { error } : {}) });
  const done8: CB.CleanActiveItem = { ...item(8, "done"), clean_item_ids: ["c-8"] };
  const active: CB.CleanActive = { items: [item(1, "running"), item(2, "running"), item(3, "saving"), item(4, "failed", 'Step "verdict": No picture …'), item(5, "queued"), item(6, "failed", "The save failed."), item(7, "running"), done8, item(9, "running")], batches: [] };
  const why = "No picture: both tries with GPT Image failed to generate.";
  const reviewWhy = "Both tries failed the check; the first try is kept (as many issues): Garment changed.";
  const traced = CB.withCleanTrace(active, [
    row("run-1", "read", "done", { json: { view: "front", bottom: "jeans", why: "" } }), row("run-1", "first", "running"),
    row("run-2", "read", "done", { json: { view: "back", bottom: "micro_shorts", why: "" } }), row("run-2", "first", "done"), row("run-2", "plan", "done", { retry: true, engine: "gpt", why: "longer" }),
    row("run-3", "read", "skipped"), row("run-3", "first", "done"), row("run-3", "plan", "done", { retry: false, engine: null, why: "" }), row("run-3", "verdict", "done", { image: "u", clean: { engine: "seedream", attempts: 1, checked: false } }),
    row("run-4", "read", "done", { json: { view: "front", bottom: "micro_skirt", why: "" } }), row("run-4", "plan", "done", { retry: true, engine: "gpt", why: "" }), row("run-4", "verdict", "failed", null, why),
    row("run-6", "verdict", "done", { image: "u", clean: { engine: "gpt", attempts: 2, checked: true } }),
    row("run-8", "read", "done", { json: { view: "front", bottom: "micro_shorts", why: "" } }), row("run-8", "verdict", "done", { image: "u", clean: { engine: "gpt", attempts: 2, kept: 1, checked: true, review: true, review_reason: reviewWhy } }),
    row("run-9", "read", "done", { json: { view: "front", bottom: "mini_dress", why: "" } }), row("run-9", "first", "running", null, null, OUTFIT_ENGINES.gpt.id),
  ]);
  check("J 7 /active's trace: reading → the view + Seedream try 1; a planned retry → GPT Image try 2; a verdict → its engine, tries, checked; a failed verdict → its own words; queued / no rows (an older one-step run) as before; a failed save keeps its error; OC2: a verdict kept for review → review + why; a micro first try → GPT Image (its row's model)", traced.items.map((i) => ({ ...i, run_id: undefined, batch_id: undefined, item_id: undefined })), [
    { state: "running", view: "front", engine: "seedream", attempt: 1 },
    { state: "running", view: "back", engine: "gpt", attempt: 2 },
    { state: "saving", view: "back", engine: "seedream", attempt: 1, checked: false },
    { state: "failed", error: why, view: "front", engine: "gpt", attempt: 2 },
    { state: "queued" },
    { state: "failed", error: "The save failed.", engine: "gpt", attempt: 2, checked: true },
    { state: "running" },
    { state: "done", clean_item_ids: ["c-8"], view: "front", engine: "gpt", attempt: 2, checked: true, review: true, review_reason: reviewWhy },
    { state: "running", view: "front", engine: "gpt", attempt: 1 },
  ]);
  const sv = src("src/lib/wardrobeCleanBatchServer.ts");
  check("J 8 /active's one more read: the listed runs' steps, scoped by the account, the trace keys, top-level rows; only with { trace: true } (the press's busy check skips it)", [
    /\.from\("workflow_steps"\)\s*\.select\("run_id, key, status, outputs, error, map_index, model:inputs->>model"\)\s*\.eq\("user_id", accountId\)\s*\.in\("run_id", part\)\s*\.in\("key", \[\.\.\.CLEAN_TRACE_KEYS\]\)\s*\.is\("map_index", null\)/.test(sv),
    /if \(!opts\.trace \|\| !active\.items\.length\) return active;/.test(sv), [...CB.CLEAN_TRACE_KEYS],
  ], [true, true, ["read", "first", "plan", "verdict"]]);

  // 9 · runSystemFor offline (fake deps): the server's params reach the run; no OpenRouter key → 428 in words, nothing written
  const created: unknown[] = [];
  const deps = (missing: string[]) => ({
    requireUser: async () => ({ id: ME }), admin: () => ({}) as never, quoteRun: async (_a: unknown, _u: unknown, e: unknown) => e as never,
    missingKeys: async () => missing as never, actorOf: async (u: { id: string }) => u, memberCap: async () => null, workerReady: () => true,
    originalsOfFiles: async () => [], savedLooks: async () => new Map(),
    createRun: async (_a: unknown, input: unknown) => { created.push(input); throw new Error("golden: stopped at createRun"); },
  });
  const body = { inputs: { prompts }, items: [{ photo: rawUrl(1) }, { photo: rawUrl(2), characterId: HER }], itemLabels: ["a", "b"], concurrency: 8 };
  const extra = { extraParams: { source: "studio", cleanBatch: { v: 2 } }, itemParams: [{ autoClean: { item_id: id(1) } }, { autoClean: { item_id: id(2) } }] };
  const r428 = await runSystemFor(wf, OUTFIT_ENGINES.seedream.id, body, extra, deps(["openrouter"]) as never);
  const b428 = (await r428.json()) as { error: string; missing: string[] };
  const rDry = await runSystemFor(wf, OUTFIT_ENGINES.seedream.id, { ...body, dryRun: true }, extra, deps(["openrouter"]) as never);
  const bDry = (await rDry.json()) as { missing?: string[]; workflow: unknown };
  const before = created.length;
  const rRun = await runSystemFor(wf, OUTFIT_ENGINES.seedream.id, body, extra, deps([]) as never);
  const c = created[before] as { workflow: { id: unknown; slug: string }; params: Record<string, unknown>; itemParams: unknown; items: unknown[] } | undefined;
  check("J 9 runSystemFor: no OpenRouter key → 428 « No OpenRouter key on this account — add one in Settings › Keys. Nothing was run. » (nothing created); the dry run names it missing; with keys the run is the system workflow (id null, slug outfit-clean), params { source studio, model Seedream, cleanBatch }, each item's own params", [
    r428.status, b428.error, b428.missing, before, rDry.status, bDry.missing, rRun.status,
    c && [c.workflow.id, c.workflow.slug, c.params.source, c.params.model, J(c.params.cleanBatch), J(c.itemParams), c.items.length],
  ], [428, "No OpenRouter key on this account — add one in Settings › Keys. Nothing was run.", ["openrouter"], 0, 200, ["openrouter"], 500,
    [null, "outfit-clean", "studio", OUTFIT_ENGINES.seedream.id, J({ v: 2 }), J(extra.itemParams), 2]]);

  // 10 · OC2b: the member's cap counts each photo's worst case (the panel's « up to » × photos), not the estimate's one
  // try of each engine; without capUsdOf (every other run) the estimate's usd as before
  const capped: number[] = [];
  const capDeps = { ...deps([]), memberCap: async (_a: unknown, _u: unknown, usd: number) => { capped.push(usd); return { status: 402, error: "golden: capped" }; } };
  const capUsdOf = (e: unknown) => CB.cleanCapOf(e, 2);
  const rCap = await runSystemFor(wf, OUTFIT_ENGINES.seedream.id, body, { ...extra, capUsdOf }, capDeps as never);
  const rPlain = await runSystemFor(wf, OUTFIT_ENGINES.seedream.id, body, extra, capDeps as never);
  const worst = CB.cleanPriceOf(est, 2).unit_max_usd * 2;
  check("J 10 the cap (402) with cleanCapOf = « up to » × photos (read + 2 dearer tries + 2 checks each) > the estimate's usd; without it the estimate's usd; cleanCapOf on its own (no steps → the run's usd)", [
    rCap.status, Math.abs(capped[0] - worst) < 1e-5, capped[0] > est.usd, rPlain.status, Math.abs(capped[1] - est.usd) < 1e-9,
    CB.cleanCapOf({ usd: 0.3 }, 3), CB.cleanCapOf({ steps: [{ key: "read", usd: 0.002 }, { key: "first", usd: 0.06 }, { key: "check1", usd: 0.002 }, { key: "retry", usd: 0.24 }, { key: "check2", usd: 0.002 }] }, 2),
  ], [402, true, true, 402, true, 0.3, 0.486]);
}

// ── H ──

// ── K ── OP5b (2026-12-07): the claim is the database's; Retry by reference; the save counts its try first
section("K OP5b the claim, Retry by reference, the save's try");
{
  const B = "bbbbbbbb-0000-4000-8000-00000000000b";
  check("K 1 the body: batch_id and retry_of read (lowercased), a bad one refused; retry_of alone is a whole request; never a dry run", [
    CB.readCleanBatchBody({ item_ids: [id(1)], batch_id: B.toUpperCase() }),
    CB.readCleanBatchBody({ retry_of: id(7), batch_id: B }),
    ...[{ item_ids: [id(1)], batch_id: "x" }, { retry_of: "nope" }, { retry_of: id(7), dry_run: true }].map((b) => { const r = CB.readCleanBatchBody(b); return "error" in r ? r.status : "ok"; }),
  ], [
    { ok: { itemIds: [id(1)], model: null, templateId: null, destination: null, settings: null, dryRun: false, batchId: B } },
    { ok: { itemIds: [], model: null, templateId: null, destination: null, settings: null, dryRun: false, batchId: B, retryOf: id(7) } },
    400, 400, 400,
  ]);
  // a fake run store: the partial unique index as Postgres enforces it (one LIVE run per photo) + the primary key; a
  // refused insert writes NOTHING (the parent and its children are one statement)
  const store = () => {
    const live = new Set<string>([id(3)]);
    const ids = new Set<string>();
    const launches: string[][] = [];
    const launch = async (picks: readonly { id: string }[], batchId: string | null) => {
      launches.push(picks.map((p) => p.id));
      if ((batchId && ids.has(batchId)) || picks.some((p) => live.has(p.id))) return { status: 409, body: { error: "that run exists already" } };
      const bid = batchId ?? `auto-${launches.length}`;
      ids.add(bid);
      for (const p of picks) live.add(p.id);
      return { status: 200, body: { id: bid } };
    };
    return { live, ids, launches, launch };
  };
  const picks = [id(1), id(2), id(3)].map((x) => ({ id: x }));
  // two tabs: this press read the photos before the other inserted id(3) — the insert is refused, re-planned once
  const s1 = store();
  const r1 = await CB.launchWithClaim({ picks, skipped: [], batchId: B, launch: (p) => s1.launch(p, B), busyNow: async () => new Set(s1.live), batchExists: async (x) => s1.ids.has(x) });
  check("K 2 23505 on a photo another launch took → re-planned without it, launched once more: 200, the taken one skipped « running », its live run untouched", [r1.answer.status, r1.picks.map((p) => p.id), r1.skipped, s1.launches], [200, [id(1), id(2)], [{ id: id(3), reason: "running" }], [[id(1), id(2), id(3)], [id(1), id(2)]]]);
  const r2 = await CB.launchWithClaim({ picks, skipped: [], batchId: B, launch: (p) => s1.launch(p, B), busyNow: async () => new Set(s1.live), batchExists: async (x) => s1.ids.has(x) });
  check("K 3 the same press arriving twice (its batch id exists) → 409 « already started » with the batch id, nothing launched again", [r2.answer.status, r2.answer.body, s1.launches.length], [409, { error: CB.CLEAN_WORDS.started, code: "clean_started", batch_id: B }, 3]);
  const s3 = store();
  s3.live.add(id(1));
  s3.live.add(id(2));
  const r3 = await CB.launchWithClaim({ picks, skipped: [{ id: id(9), reason: "not_found" }], batchId: null, launch: (p) => s3.launch(p, null), busyNow: async () => new Set(s3.live), batchExists: async () => false });
  check("K 4 every photo taken meanwhile → 409 « already being cleaned » in words, one insert tried (never a 500, never a loop)", [r3.answer.status, r3.answer.body.code, r3.answer.body.error, r3.skipped.map((x) => x.reason), s3.launches.length], [409, "clean_taken", CB.CLEAN_WORDS.taken, ["not_found", "running", "running", "running"], 1]);
  let n = 0;
  const r4 = await CB.launchWithClaim({ picks, skipped: [], batchId: null, launch: async () => (++n, { status: 409, body: {} }), busyNow: async () => new Set([id(3)]), batchExists: async () => false });
  const r5 = await CB.launchWithClaim({ picks, skipped: [], batchId: null, launch: async () => (++n, { status: 409, body: {} }), busyNow: async () => new Set(), batchExists: async () => false });
  check("K 5 a second refusal → 409, two tries at most; a 409 with nothing busy (not the claim) → 409 at once, one try", [r4.answer.status, r5.answer.status, n], [409, 409, 3]);
  const ok = await CB.launchWithClaim({ picks, skipped: [], batchId: null, launch: async () => ({ status: 428, body: { error: "key" } }), busyNow: async () => { throw new Error("not read"); }, batchExists: async () => { throw new Error("not read"); } });
  check("K 6 any other answer (428, 402, 200) is passed through as it is, nothing read again", [ok.answer.status, ok.answer.body], [428, { error: "key" }]);
  const ac = (more: object = {}) => ({ item_id: id(4), destination: { character_id: HER, clean_path: "clean/gym girl" }, ...more });
  const now = Date.parse("2026-12-07T12:00:00Z");
  check("K 7 Retry by reference: a failed run → its own photo and destination; a run still going or saved → 409; not a clean child → 404", [
    CB.retryPlanOf({ status: "failed", parent_run_id: B, autoClean: ac() }, now),
    CB.retryPlanOf({ status: "cancelled", parent_run_id: B, autoClean: ac() }, now),
    CB.retryPlanOf({ status: "done", parent_run_id: B, autoClean: ac({ tries: CB.CLEAN_SAVE_TRIES, save_error: "x" }) }, now),
    CB.retryPlanOf({ status: "running", parent_run_id: B, autoClean: ac() }, now),
    CB.retryPlanOf({ status: "done", parent_run_id: B, autoClean: ac({ saved_at: "2026-12-07T11:59:00Z" }) }, now),
    CB.retryPlanOf({ status: "failed", parent_run_id: null, autoClean: ac() }, now),
    CB.retryPlanOf(null, now),
  ], [
    { ok: { itemId: id(4), destination: { character_id: HER, clean_path: "clean/gym girl" } } },
    { ok: { itemId: id(4), destination: { character_id: HER, clean_path: "clean/gym girl" } } },
    { ok: { itemId: id(4), destination: { character_id: HER, clean_path: "clean/gym girl" } } },
    { status: 409, error: CB.CLEAN_WORDS.notFailed },
    { status: 409, error: CB.CLEAN_WORDS.notFailed },
    { status: 404, error: CB.CLEAN_WORDS.retryGone },
    { status: 404, error: CB.CLEAN_WORDS.retryGone },
  ]);
  const sv = src("src/lib/wardrobeCleanBatchServer.ts");
  const sql = src("supabase/2026-12-07-op5b-clean-claim.sql");
  check("K 8 the wiring: the press goes through launchWithClaim (not on a dry run) with the browser's batch id as the run id; Retry by reference reads the run on the account; every photo busy → 409", [
    /: await launchWithClaim\(\{/.test(sv) && /req\.dryRun\s*\? \{ answer: await launch\(picks\), picks, skipped \}/.test(sv),
    /\.\.\.\(req\.batchId && !req\.dryRun \? \{ id: req\.batchId \} : \{\}\)/.test(sv),
    /retryPlanOf\(await readCleanRun\(admin, user\.id, req\.retryOf\), Date\.now\(\)\)/.test(sv) && /\.eq\("user_id", accountId\)\s*\.eq\("id", id\)/.test(sv),
    /skipped\.every\(\(x\) => x\.reason === "running"\)\) return \{ status: 409/.test(sv),
  ], [true, true, true, true]);
  check("K 9 WS-6 the claim is the save's first write and counts the try; an unreadable stamp uses its tries up; the catch-up orders by tries, then finished_at · WS-8 the filed copies are warmed, awaited", [
    sv.indexOf("const { data: won, error: cErr }") < sv.indexOf("await linksOf(admin, accountId, [ac.item_id])"),
    /tries: CLEAN_SAVE_TRIES, save_error: "not a Clean outfits stamp"/.test(sv),
    /\.order\("params->autoClean->tries", \{ ascending: true, nullsFirst: true \}\)\s*\.order\("finished_at", \{ ascending: true \}\)/.test(sv),
    /await warmDisplayVariants\(filed\)/.test(sv) && !/void warmDisplayVariants\(urls\)/.test(sv),
  ], [true, true, true, true]);
  check("K 10 the SQL: one LIVE clean run per (account, photo) — the live statuses are the non-terminal RUN_STATUSES; built concurrently, idempotent, with its check", [
    /create unique index concurrently if not exists workflow_runs_clean_item_live_uq/i.test(sql),
    /\(user_id, \(\(params -> 'autoClean' ->> 'item_id'\)\)\)/.test(sql),
    /where \(params -> 'autoClean'\) is not null and status in \('queued', 'running', 'paused'\)/i.test(sql),
    /indisvalid/.test(sql) && /lock_timeout/.test(sql) && /FOR DANIEL TO REVIEW AND RUN/.test(sql),
  ], [true, true, true, true]);
}

section("H real data, read-only");
const envFile = join(ROOT, ".env.local");
if (!existsSync(envFile) || process.env.CLEAN_GOLDEN_OFFLINE === "1") {
  // OC2: CLEAN_GOLDEN_OFFLINE=1 skips the real-data part too (it reads the database and asks the provider for free quotes)
  console.log(`SKIP  H (${existsSync(envFile) ? "CLEAN_GOLDEN_OFFLINE=1" : "no .env.local"})`);
} else {
  process.loadEnvFile(envFile);
  const { createClient } = await import("@supabase/supabase-js");
  const real = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  // every write refused and counted (insert / update / upsert / delete / rpc)
  const writes: string[] = [];
  const WRITE = new Set(["insert", "update", "upsert", "delete"]);
  const guarded = new Proxy(real, {
    get(t, k, r) {
      if (k === "from")
        return (table: string) =>
          new Proxy(t.from(table), {
            get(b, m, rb) {
              if (typeof m === "string" && WRITE.has(m)) return () => { writes.push(`${table}.${m}`); throw new Error(`WRITE REFUSED: ${table}.${m}`); };
              return Reflect.get(b, m, rb);
            },
          });
      if (k === "rpc") return (fn: string) => { writes.push(`rpc.${fn}`); throw new Error(`RPC REFUSED: ${fn}`); };
      return Reflect.get(t, k, r);
    },
  }) as typeof real;
  const ACCOUNT = "561c2781-1ac1-4914-8501-82ccb4669f37";
  const VALENTINE = "22c3723c-eb50-47ec-9d88-a4d26c81e7aa";
  const SV = await import("@/lib/wardrobeCleanBatchServer");
  const FS = await import("@/lib/wardrobeFromOutputsServer");
  const { isRawTodoPath } = await import("@/lib/wardrobe");

  // 1 · a dry run of the route's logic on 2 real Raw photos of Valentine
  const { data: links } = await real.from("wardrobe_character_items").select("item_id, path").eq("user_id", ACCOUNT).eq("character_id", VALENTINE).like("path", "raw%").order("added_at", { ascending: false }).limit(50);
  const two = ((links ?? []) as { item_id: string; path: string }[]).filter((l) => isRawTodoPath(l.path)).slice(0, 2).map((l) => l.item_id);
  const t0 = Date.now();
  const dry = await SV.startCleanBatch(guarded, { id: ACCOUNT }, { item_ids: [...two, id(1)], dry_run: true }, { admin: () => guarded });
  const db = dry.body as CB.CleanBatchDryRun;
  console.log(`      dry run (${Date.now() - t0} ms): ${JSON.stringify(dry.body)}`);
  check("H 1 dry run on 2 real Raw photos: 200, count 2, the unknown id skipped not_found, an extraction template, a picture engine, a price, NOTHING written", [
    two.length, dry.status, db.count, db.skipped, /extract|outfit|clean/i.test(db.template?.name ?? ""), /\//.test(db.model ?? ""), typeof db.total_usd === "number" && db.total_usd >= 0 && Math.abs(db.unit_usd * 2 - db.total_usd) < 1e-5, writes,
  ], [2, 200, 2, [{ id: id(1), reason: "not_found" }], true, true, true, []]);

  // 1b · OC1: the pair named, ≈ and "up to" per photo; a request's model / settings / template_id accepted and ignored
  // (the same answer, even for settings the engine does not have); still nothing written
  const SD = "bytedance/seedream-v5.5/edit";
  const d2 = (await SV.startCleanBatch(guarded, { id: ACCOUNT }, { item_ids: [...two, id(1)], model: "openai/gpt-image-2.6-sunburst/edit", settings: { quality: "max" }, template_id: id(9), dry_run: true }, { admin: () => guarded })).body as CB.CleanBatchDryRun;
  const same = (a: CB.CleanBatchDryRun, b: CB.CleanBatchDryRun) => JSON.stringify({ ...a, unit_usd: 0, unit_max_usd: 0, total_usd: 0 }) === JSON.stringify({ ...b, unit_usd: 0, unit_max_usd: 0, total_usd: 0 }) && Math.abs(a.unit_max_usd - b.unit_max_usd) < 1e-6;
  console.log(`      OC1 per photo: ≈ $${db.unit_usd}, up to $${db.unit_max_usd} · the pair ${JSON.stringify(db.templates)}`);
  check("H 1b OC1: Seedream 5.5 Edit first, the pair named (each an outfit template), the start stamp « Front + back », up to > ≈ + $0.005 (a GPT retry + the readers), no settings / resolution; model / settings / template_id ignored (same answer); nothing written", [
    db.model, ["front", "frontBack"].every((k) => /outfit/i.test(db.templates?.[k as "front"]?.name ?? "")), db.template?.id === db.templates?.frontBack?.id,
    db.unit_max_usd > db.unit_usd + 0.005, db.settings, db.resolution, same(db, d2), writes,
  ], [SD, true, true, true, {}, null, true, []]);

  // 2 · the auto-save on an ALREADY saved extraction
  const { data: copies } = await real.from("wardrobe_items").select("id, url, made_from").eq("user_id", ACCOUNT).like("url", "%/outfit/studio-%").eq("made_from_checked", true).limit(20);
  let done = false;
  for (const c of (copies ?? []) as { id: string; url: string; made_from: string[] }[]) {
    const raw = c.made_from?.[0];
    if (!raw) continue;
    const { data: rr } = await real.from("wardrobe_items").select("url").eq("id", raw).maybeSingle();
    if (!rr) continue;
    const { data: runs } = await real.from("workflow_runs").select("id, status, outputs, params, user_id").eq("user_id", ACCOUNT).eq("status", "done").contains("params", { studio: { pictures: [{ url: (rr as { url: string }).url }] } }).limit(10);
    const ownerIds = [ACCOUNT];
    const run = ((runs ?? []) as { id: string; outputs: unknown; params: Record<string, unknown>; status: string; user_id: string }[]).find((r) =>
      CB.outputUrlsOf(r.outputs).some((u) => {
        const p = FO.ownPictureOf(u, ownerIds);
        return !("error" in p) && c.url.endsWith(`/${FO.outfitCopyKey(ACCOUNT, p.key, p.ext)}`);
      }),
    );
    if (!run) continue;
    const urls = CB.outputUrlsOf(run.outputs);
    // 2a · saveCleanRun on that child as it stands once saved (autoClean.saved_at): "saved", nothing read beyond it, nothing written
    const synthetic = { ...run, params: { ...run.params, autoClean: { item_id: raw, destination: null, saved_at: "2026-12-07T00:00:00Z", clean_item_ids: [c.id], tries: 1, lease_until: null } } };
    const fake = { from: (table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === "workflow_runs" ? synthetic : null, error: null }) }) }), update: () => { writes.push(`${table}.update`); throw new Error("WRITE REFUSED"); } }) } as never;
    const o = await SV.saveCleanRun(fake, run.id);
    check("H 2a the auto-save called on an already saved extraction → \"saved\" (its outfits answered), nothing written", [o.outcome, o.clean_item_ids, writes], ["saved", [c.id], []]);
    // 2b · Save to Library's own pipeline on that very output: real reads, the writes recorded (never run)
    const { deps } = FS.libraryDeps(guarded, { id: ACCOUNT, ownerIds: [ACCOUNT], actor: null });
    const rec: string[] = [];
    const recDeps: FO.FromOutputsDeps = {
      ...deps,
      copy: async () => { rec.push("copy"); throw new Error("no copy expected"); },
      insertMany: async () => { rec.push("insert"); throw new Error("no insert expected"); },
      link: async (ids, ch, path) => (rec.push(`link ${path}`), { items: ids.map((x) => ({ id: x, characters: [ch], paths: { [ch]: path } })) }),
      madeFrom: async () => void rec.push("made_from"),
    };
    const charOf = ((await real.from("wardrobe_character_items").select("character_id, path").eq("item_id", c.id)).data ?? []) as { character_id: string; path: string }[];
    const r = await FO.fileOutputsToLibrary(recDeps, ACCOUNT, [ACCOUNT], { urls, characterId: charOf[0]?.character_id ?? null, path: charOf[0]?.path ?? "clean" });
    console.log(`      the already saved extraction: copy ${c.id}, run ${run.id}, recorded ${JSON.stringify(rec)}`);
    check("H 2b Save to Library on that output → already there (the same copy row), nothing copied, no row inserted, no database write", [
      "error" in r ? r : [r.copied, r.already, r.items[0]?.id], rec.includes("copy") || rec.includes("insert"), writes,
    ], [[0, 1, c.id], false, []]);
    done = true;
    break;
  }
  if (!done) check("H 2 an already saved extraction found on the account", false, true);

  // 3 · the save's filters parse on the real table (as reads): the claim's, the catch-up's, /active's
  const nowIso = new Date().toISOString();
  const claimRead = await real.from("workflow_runs").select("id").eq("status", "done").is("params->autoClean->>saved_at", null).or(`params->autoClean->>lease_until.is.null,params->autoClean->>lease_until.lt."${nowIso}"`).limit(1);
  const errs: string[] = [];
  const oldErr = console.error;
  console.error = (...xs: unknown[]) => void errs.push(xs.map(String).join(" "));
  const due = await SV.saveDueCleanRuns(guarded, { minAgeMs: 60_000, limit: 5, budgetMs: 20_000 });
  const act = await SV.readCleanActive(guarded, ACCOUNT).then((x) => x, (e: unknown) => String(e));
  console.error = oldErr;
  check("H 3 the claim's filter, the catch-up's read and /active's read run on the real table (no error, nothing written)", [claimRead.error?.message ?? null, errs, typeof act === "string" ? act : "ok", writes], [null, [], "ok", []]);
  console.log(`      catch-up: ${JSON.stringify(due)} · active: ${typeof act === "string" ? act : JSON.stringify({ items: act.items.length, batches: act.batches.length })}`);
}

console.log(`\n${pass}/${pass + fail} ${fail ? "FAILED" : "OK"}`);
process.exit(fail ? 1 : 0);
