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
//      the claim's / the catch-up's / /active's filters run as reads on the real table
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
    /export function runDefinitionFor\(body: Obj, extra: Pick<RunStartMeta, "extraParams" \| "itemParams">/.test(h),
    /runDefinitionRoute\(req: Request, given\?: Given\): Promise<Response> \{\s*return session\(given, async \(d, user, admin\) => definitionRun\(d, user, admin, await readBody\(req\)\)\);/.test(h),
    /body\.(itemParams|extraParams)/.test(h),
    /\.\.\.\(meta\.extraParams \?\? \{\}\),\s*\},\s*\.\.\.\(meta\.itemParams\?\.length \? \{ itemParams: meta\.itemParams \} : \{\}\)/.test(h),
    /params: \{ \.\.\.childParams\(params, input\.itemMeta\?\.\[i\]\), \.\.\.\(input\.itemParams\?\.\[i\] \?\? \{\}\) \}/.test(st),
  ], [true, true, false, true, true]);
  check("G the press builds the Studio's inputs (studioStarts → sentSettings → toModelPrompt → buildStudioInputs), one batch of 8, the Studio note, the parent no try of its own", [
    /const settings = \{ \.\.\.studioStarts\(model\.fields, "image"\), \.\.\.\(draft\.settings\[model\.id\] \?\? \{\}\) \};/.test(sv),
    /sentSettings\(model\.fields, autoDurationOf\(\[\], settings, false\)\.sent, firstOf\.get\(p\.id\) \?\? null, "image"\)/.test(sv),
    /buildStudioInputs\(model\.fields, toModelPrompt\(draft\.prompt, model\.id, "image"\), sent\.settings, \[\{ url: p\.url, kind: "image" \}\]\)/.test(sv),
    /concurrency: CLEAN_BATCH_CONCURRENCY/.test(sv) && /note: studioNoteOf\(model\.name, tpl\.name\)/.test(sv),
    /studio:/.test(sv.slice(sv.indexOf("const bodyOf = (its: Obj[], labels: string[]): Obj => ({"), sv.indexOf("const deps = "))),
    /params: \{ studio: cleanStampOf\(draft, tpl\), characterId, autoClean: \{ item_id: p\.id, destination: req\.destination \} \}/.test(sv) && /itemParams\.push\(one\.params\)/.test(sv),
  ], [true, true, true, true, false, true]);
  check("G the save: a conditional claim (done, not saved, no live lease), Save to Library's own code, saved_at only while the lease is ours", [
    /\.eq\("status", "done"\)\s*\.is\("params->autoClean->>saved_at", null\)\s*\.or\(`params->autoClean->>lease_until\.is\.null,params->autoClean->>lease_until\.lt\./.test(sv),
    /saveOutputsToLibrary\(admin, account, \{ urls, characterId: t\.character, path: t\.path \}\)/.test(sv),
    /\.eq\("params->autoClean->>lease_until", lease\)/.test(sv),
    /fileOutputsToLibrary|copyInR2|insertMany/.test(strip(sv)),
  ], [true, true, true, false]);
  check("G the tick's catch-up (60 s, its budget), /active saves after the answer, the routes' reads scoped by the account", [
    /saveDueCleanRuns\(admin, \{ minAgeMs: CLEAN_CATCHUP_AGE_MS, budgetMs:/.test(tick),
    /after\(\(\) => saveDueCleanRuns\(admin, \{ accountId: user\.id, minAgeMs: 0/.test(act),
    /requireActiveUser\(\)/.test(act) && /requireActiveUser\(\)/.test(post),
    /\.eq\("user_id", accountId\)\s*\.gte\("created_at"/.test(sv) && /from\("wardrobe_items"\)\.select\("id, url, name, description, width, height"\)\.eq\("user_id", accountId\)/.test(sv),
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
  check("I 8 the server: the engine's check before anything (400), cleanSettingsOf's settings into each try's draft (its stamp and its inputs), the parent records them, the dry run prices each other choice on the first photo, the answer carries settings + resolution", [
    /const badSettings = req\.settings \? checkCleanSettings\(model\.fields, req\.settings\) : null;\s*if \(badSettings\) return \{ status: 400/.test(sv),
    /cleanSettingsOf\(model\.fields, req\.settings\)/.test(sv) && /cleanDraftOf\(tpl, model\.id, p, characterId, set\)/.test(sv) && /buildOne\(p, batchSettings\)/.test(sv),
    /cleanBatch: \{ v: 1, template, model: model\.id, destination: req\.destination, settings: batchSettings/.test(sv),
    /buildOne\(picks\[0\], \{ \.\.\.batchSettings, \[res!\.field\]: o\.value \}\)/.test(sv) && /const others = req\.dryRun && res \?/.test(sv),
    /settings: batchSettings, resolution \}/.test(sv),
  ], [true, true, true, true, true]);
}

// ── H ──

section("H real data, read-only");
const envFile = join(ROOT, ".env.local");
if (!existsSync(envFile)) {
  console.log("SKIP  H (no .env.local)");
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

  // 1b · RD2c: the same dry run on Seedream 5.5 — 2K by default, each choice priced, 2K cheaper than the old 4K start;
  // a 4K ask priced at the old figure; a setting the engine does not have → 400; still nothing written
  const SD = "bytedance/seedream-v5.5/edit";
  const d2 = (await SV.startCleanBatch(guarded, { id: ACCOUNT }, { item_ids: two, model: SD, dry_run: true }, { admin: () => guarded })).body as CB.CleanBatchDryRun;
  const d4 = (await SV.startCleanBatch(guarded, { id: ACCOUNT }, { item_ids: two, model: SD, settings: { size: "2448*3264" }, dry_run: true }, { admin: () => guarded })).body as CB.CleanBatchDryRun;
  const bad = await SV.startCleanBatch(guarded, { id: ACCOUNT }, { item_ids: two, model: SD, settings: { quality: "max" }, dry_run: true }, { admin: () => guarded });
  const price = (d: CB.CleanBatchDryRun, l: string) => d.resolution?.options.find((o) => o.label === l)?.unit_usd ?? null;
  console.log(`      Seedream 5.5 per photo: ${JSON.stringify(d2.resolution?.options.map((o) => `${o.label} ${o.value} $${o.unit_usd}`))} · 2 photos at 2K $${d2.total_usd} (4K, the old start: $${d4.total_usd})`);
  check("H 1b Seedream 5.5: 2K (1776*2368) by default, 1K · 2K · 4K each priced, 2K < 4K (the old start), a 4K ask = the 4K price, an unknown setting → 400, nothing written", [
    d2.settings, d2.resolution?.field, d2.resolution?.value, d2.resolution?.options.map((o) => o.label), d2.resolution?.options.every((o) => typeof o.unit_usd === "number" && o.unit_usd > 0),
    d2.unit_usd === price(d2, "2K"), (price(d2, "2K") ?? 1) < (price(d2, "4K") ?? 0), Math.abs(d4.unit_usd - (price(d2, "4K") ?? -1)) < 1e-6, d4.settings, bad.status, writes,
  ], [{ size: "1776*2368" }, "size", "1776*2368", ["1K", "2K", "4K"], true, true, true, true, { size: "2448*3264" }, 400, []]);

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
