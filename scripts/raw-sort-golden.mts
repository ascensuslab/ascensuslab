// Golden · Raw sort (RS1, 2026-12-08, Adam): a new Raw picture that is already a clean product picture (clothes alone,
// no person) is filed in Clean, never sent through « Clean outfits ». The pure parts — the reader's prompt and schema
// (verbatim), its answer read, the product decision, the stored label, which link writes start a sort, which links move,
// All outfits' unassigned rule, the Clean outfits skip — and the recipe on a fake runtime (keyed rows, `onError: skip`,
// script ports). No network, nothing paid, no database.
// L: a labelling write in mode "set" keeps labels.sort / labels.source. K: the picking of POST /api/wardrobe/raw-sort.
//   npm run raw-sort:golden
import { definition, RAW_SORT_SLUG, RAW_SORT_VERSION } from "@/lib/rawSort/definition";
import { isProductAnswer, isSorted, isSortedProduct, readSortAnswer, sortLabelOf, sortOfLabels, sortStep } from "@/lib/rawSort/decide";
import { firstRawIdsOf, isSortTriggerPath, productMovesOf, rawSortStampOf, SORT_CLEAN_PATH } from "@/lib/rawSort/file";
import { SORT_FORMAT, SORT_PHOTO_LABEL, SORT_SYSTEM } from "@/lib/rawSort/words";
import { rawSort, sortFields } from "@/lib/recipes/rawSort";
import { RECIPES, recipeForNewRun, recipeOfRun } from "@/lib/recipes";
import { plainFields, type RecipeCtx } from "@/lib/recipes/runtime";
import { MODELS } from "@/lib/llm-models";
import { getLlmModel } from "@/lib/workflows/llmCatalog";
import { systemWorkflow } from "@/lib/workflows/system";
import { allOutfitsOf, outfitStatusOf, pairIndexOf, assignPlanOf } from "@/lib/wardrobeAllOutfits";
import { planCleanBatch, type CleanCandidate } from "@/lib/wardrobeCleanBatch";
import { CLEAN_SKIP_WORDS, filedAlreadyClean } from "@/components/library/cleanBatchModel";
import type { WardrobeItem } from "@/lib/wardrobe";
import { readWardrobeLabels, WARDROBE_KEPT_LABEL_KEYS } from "@/lib/wardrobeServer";
import { pickRawSortIds, readRawSortBody, RAW_SORT_PICK_MAX } from "@/lib/rawSort/pick";

let pass = 0;
const fails: string[] = [];
const ok = (cond: unknown, what: string) => (cond ? pass++ : fails.push(what));
const J = (v: unknown) => JSON.stringify(v);
type Obj = Record<string, unknown>;

// ── W · the words, verbatim ───────────────────────────────────────────────────────────────────────────────────────
{
  const SYSTEM = [
    "You look at one picture from a clothing library.",
    "why: one short sentence on what the picture shows.",
    "person_visible: true when ANY part of a real person is visible: a face, hair, skin, hands, arms, legs or feet, a body in a mirror, even partly, cropped or blurred. false when the clothes are shown alone: a product photo, a flat-lay, a ghost-mannequin image, items on a plain background, clothes on a hanger or a mannequin.",
    "clothes_shown: true when garments are visible.",
  ].join("\n");
  ok(SORT_SYSTEM === SYSTEM, "W the system prompt, byte for byte");
  ok(SORT_PHOTO_LABEL === "The picture:", "W the user part's label");
  const js = SORT_FORMAT.json_schema;
  ok(SORT_FORMAT.type === "json_schema" && js.name === "sort" && js.strict === true, "W a strict json_schema named sort");
  ok(J(Object.keys(js.schema.properties)) === J(["why", "person_visible", "clothes_shown"]) && J(js.schema.required) === J(["why", "person_visible", "clothes_shown"]) && js.schema.additionalProperties === false, "W why · person_visible · clothes_shown, all required, in that order");
  ok(js.schema.properties.why.type === "string" && js.schema.properties.person_visible.type === "boolean" && js.schema.properties.clothes_shown.type === "boolean", "W the types");
  ok(MODELS.rawSortReader === "google/gemini-3.8-flash" && !!getLlmModel(MODELS.rawSortReader), "W the reader: Gemini 3.8 Flash, in the LLM catalog");
}

// ── P · the answer and the decision ───────────────────────────────────────────────────────────────────────────────
{
  const prod = readSortAnswer({ why: "A dress  laid flat.", person_visible: false, clothes_shown: true });
  ok(J(prod) === J({ why: "A dress laid flat.", person_visible: false, clothes_shown: true }), "P an answer read (why squeezed)");
  ok(isProductAnswer(prod), "P no person + clothes → product");
  ok(!isProductAnswer(readSortAnswer({ why: "", person_visible: true, clothes_shown: true })), "P a person → not product");
  ok(!isProductAnswer(readSortAnswer({ why: "", person_visible: false, clothes_shown: false })), "P no clothes → not product");
  ok(!isProductAnswer(readSortAnswer({ why: "", person_visible: true, clothes_shown: false })), "P a person, no clothes → not product");
  ok(readSortAnswer(null) === null && readSortAnswer({}) === null && readSortAnswer({ person_visible: "false", clothes_shown: true }) === null && readSortAnswer({ person_visible: false }) === null && readSortAnswer([false, true]) === null, "P a failed or wrong-shaped answer → null");
  ok(!isProductAnswer(null) && !isProductAnswer(undefined), "P no answer → stays Raw");
  ok(readSortAnswer({ person_visible: false, clothes_shown: true })?.why === "", "P a missing why reads \"\"");
  const label = sortLabelOf(prod!, "2026-12-08T10:00:00.000Z", MODELS.rawSortReader);
  ok(J(label) === J({ person_visible: false, clothes_shown: true, why: "A dress laid flat.", at: "2026-12-08T10:00:00.000Z", model: MODELS.rawSortReader }), "P the stored label's shape");
  ok(J(sortOfLabels({ name: "x", sort: label })) === J({ why: label.why, person_visible: false, clothes_shown: true, at: label.at, model: label.model }), "P the stored label read back");
  ok(sortOfLabels({}) === null && sortOfLabels(null) === null && sortOfLabels({ sort: { person_visible: 1 } }) === null && sortOfLabels({ sort: "product" }) === null, "P no / a bad stored label → null");
  ok(isSorted({ labels: { sort: label } }) && !isSorted({ labels: {} }) && !isSorted({}), "P sorted = an answer stored");
  ok(isSortedProduct({ labels: { sort: label } }) && !isSortedProduct({ labels: { sort: { ...label, person_visible: true } } }) && !isSortedProduct({}), "P the stored answer decides product");
  ok(J(sortStep({ answer: { why: "w", person_visible: false, clothes_shown: true } })) === J({ sort: { why: "w", person_visible: false, clothes_shown: true }, product: true }), "P the decide step: product");
  ok(J(sortStep({ answer: null })) === J({ sort: null, product: false }) && J(sortStep({})) === J({ sort: null, product: false }), "P the decide step: no answer → null, not product");
}

// ── F · which writes start a sort, which links move ───────────────────────────────────────────────────────────────
{
  ok(isSortTriggerPath(true, "raw") && isSortTriggerPath(true, undefined) && isSortTriggerPath(true, null), "F a link on at raw (or no path = raw) starts a sort");
  ok(!isSortTriggerPath(true, "raw/done") && !isSortTriggerPath(true, "raw/beach") && !isSortTriggerPath(true, "clean") && !isSortTriggerPath(false, "raw"), "F never raw/done, a raw folder, clean, or an unlink");
  const before = new Map<string, { path: string }[]>([
    ["b", [{ path: "raw" }]],
    ["c", [{ path: "clean" }]],
    ["d", [{ path: "raw/done" }]],
    ["e", [{ path: "raw/beach" }, { path: "raw" }]],
    ["f", [{ path: "raw" }, { path: "clean/gym" }]],
  ]);
  ok(J(firstRawIdsOf(["A", "b", "c", "d", "e", "f", "a"], before)) === J(["a", "b", "e"]), "F first raws: no link, or only Raw links (lowercased, once); never one in Clean or Done");
  const moves = productMovesOf("ITEM", [
    { character: "Anna", path: "raw" },
    { character: "elena", path: "raw/beach" },
    { character: "isa", path: "raw/done" },
    { character: "val", path: "clean" },
  ]);
  ok(J(moves) === J([{ character: "anna", to: "raw", from: SORT_CLEAN_PATH, ids: ["item"] }, { character: "elena", to: "raw/beach", from: "clean", ids: ["item"] }]), "F a product's moves: each Raw link (raw, a raw folder) → clean; Done and Clean stay");
  ok(J(productMovesOf("x", [])) === J([]), "F no link (unassigned): nothing to move");
  ok(J(rawSortStampOf({ item_id: "ABC", tries: 2 })) === J({ item_id: "abc", tries: 2, filed_at: null }) && rawSortStampOf({}) === null && rawSortStampOf(null) === null, "F the run's stamp read");
}

// ── U · All outfits: the unassigned rule ──────────────────────────────────────────────────────────────────────────
{
  const PROD = { sort: { why: "", person_visible: false, clothes_shown: true, at: "t", model: null } };
  const PERSON = { sort: { why: "", person_visible: true, clothes_shown: true, at: "t", model: null } };
  const intake = (id: string, labels?: Obj): WardrobeItem => ({ id, user_id: "u", kind: "outfit", folder: "", url: `https://s/wardrobe/u/outfit/raw-${"a".repeat(15)}${id}.jpg`, name: null, width: 1, height: 1, sort: 0, created_at: "", characters: [], paths: {}, ...(labels ? { labels } : {}) } as WardrobeItem);
  const idx = pairIndexOf([]);
  ok(J(outfitStatusOf(intake("1", PROD), idx)) === J({ status: "clean", unassigned: true }), "U an unassigned intake raw sorted product → Clean");
  ok(J(outfitStatusOf(intake("2", PERSON), idx)) === J({ status: "raw", unassigned: true }), "U sorted with a person → Raw");
  ok(J(outfitStatusOf(intake("3"), idx)) === J({ status: "raw", unassigned: true }), "U not sorted → Raw");
  const linked = { ...intake("4", PROD), characters: ["anna"], paths: { anna: "raw" } } as WardrobeItem;
  ok(J(outfitStatusOf(linked, idx)) === J({ status: "raw", unassigned: false }), "U a LINKED picture: its links decide (the filing moves them)");
  const all = allOutfitsOf([intake("1", PROD), intake("2", PERSON)], idx);
  ok(J(all.map((e) => e.status)) === J(["clean", "raw"]), "U both listed, by status");
  // assigning an unassigned product: it goes to her Clean, not her Raw
  const plan = assignPlanOf(["1"], [intake("1", PROD)], [], "anna");
  ok(J(plan.writes.map((w) => ({ c: w.character, p: w.path }))) === J([{ c: "anna", p: "clean" }]), `U assigning a sorted product → her Clean (${J(plan.writes)})`);
}

// ── B · Clean outfits' safety net ─────────────────────────────────────────────────────────────────────────────────
{
  const PROD = { sort: { why: "", person_visible: false, clothes_shown: true } };
  const PERSON = { sort: { why: "", person_visible: true, clothes_shown: true } };
  const c = (id: string, links: { character: string; path: string }[], labels?: Obj, url = `https://s/wardrobe/u/outfit/${id}.jpg`): CleanCandidate => ({ id, url, links, ...(labels ? { labels } : {}) });
  const found = new Map<string, CleanCandidate>([
    ["p1", c("p1", [{ character: "anna", path: "raw" }], PROD)],
    ["p2", c("p2", [{ character: "anna", path: "raw" }], PERSON)],
    ["p3", c("p3", [{ character: "anna", path: "raw" }])],
    ["p4", c("p4", [{ character: "anna", path: "clean" }], PROD)],
    ["p5", c("p5", [], PROD, `https://s/wardrobe/u/outfit/raw-${"b".repeat(16)}.jpg`)],
    ["p6", c("p6", [{ character: "anna", path: "raw" }], PROD)],
  ]);
  const plan = planCleanBatch(["p1", "p2", "p3", "p4", "p5", "p6", "p9"], found, new Set(["p6"]), new Set());
  ok(J(plan.picks.map((p) => p.id)) === J(["p2", "p3"]), `B a person, or unsorted → extracted as today (${J(plan.picks.map((p) => p.id))})`);
  ok(J(plan.skipped) === J([{ id: "p1", reason: "already_clean" }, { id: "p4", reason: "not_raw" }, { id: "p5", reason: "already_clean" }, { id: "p6", reason: "running" }, { id: "p9", reason: "not_found" }]), `B product → already_clean (linked or an unassigned intake raw); not raw / running / not found first (${J(plan.skipped)})`);
  ok(CLEAN_SKIP_WORDS.already_clean === "Already clean: filed in Clean, nothing generated", "B the panel's words");
  ok(filedAlreadyClean(plan.skipped) && !filedAlreadyClean([{ id: "x", reason: "running" }]) && !filedAlreadyClean(null), "B the panel reads the Library again only when something was filed");
}

// ── O · the outline and its recipe ────────────────────────────────────────────────────────────────────────────────
const wf = systemWorkflow(definition);
{
  ok(wf.slug === RAW_SORT_SLUG && RAW_SORT_SLUG === "raw-sort" && wf.version === RAW_SORT_VERSION && RECIPES["raw-sort"] === rawSort, "O the outline validates; its slug maps to the recipe");
  ok(recipeForNewRun({ id: null, slug: wf.slug, version: wf.version }) === rawSort && recipeOfRun({ params: { recipe: "raw-sort" } }) === rawSort, "O a new run takes it");
  ok(J(rawSort.finals) === J([]), "O a reader only: no final generations");
  const read = wf.definition.steps.find((s) => s.key === "read")!;
  ok(read.kind === "llm" && read.onError === "skip" && (read.with as Obj).model === MODELS.rawSortReader && (read.with as Obj).system === SORT_SYSTEM && (read.with as Obj).response_format === SORT_FORMAT, "O the read step: llm, the prompt, onError skip");
  ok(J(sortFields("https://s/p.jpg")) === J({ model: MODELS.rawSortReader, system: SORT_SYSTEM, parts: [{ text: "The picture:" }, { file: "https://s/p.jpg", kind: "image" }], response_format: SORT_FORMAT }), "O the call: the label, then the picture");
}

// ── R · the recipe on a fake runtime ──────────────────────────────────────────────────────────────────────────────
type Row = { status: "done" | "skipped"; outputs: Obj };
type Answer = Obj | "fail";
type Call = { kind: "node" | "code"; key: string; fields?: Obj };
const PHOTO = "https://storage.ascensuslab.com/wardrobe/u/outfit/raw-0123456789abcdef.jpg";
const specOf = (k: string) => wf.definition.steps.find((s) => s.key === k);
const llm = (json: unknown): Obj => ({ text: J(json), json, usd: 0.0004, model: "google/gemini-3.8-flash" });
async function drive(answer: Answer, rows = new Map<string, Row>()) {
  const calls: Call[] = [];
  const ctx: RecipeCtx = {
    runId: "r", outline: wf.definition,
    input: (k) => ({ photo: PHOTO } as Obj)[k],
    node: async (key, given) => {
      if (!specOf(key)) throw new Error(`golden: no step "${key}"`);
      const r = rows.get(key);
      if (r) return r.status === "done" ? r.outputs : {};
      calls.push({ kind: "node", key, fields: plainFields(given) });
      if (answer === "fail") {
        if (specOf(key)?.onError === "skip") { rows.set(key, { status: "skipped", outputs: {} }); return {}; }
        throw new Error("the provider failed");
      }
      rows.set(key, { status: "done", outputs: answer });
      return answer;
    },
    code: async (key, fn, given) => {
      const spec = specOf(key);
      if (!spec) throw new Error(`golden: no step "${key}"`);
      const r = rows.get(key);
      if (r) return (r.status === "done" ? r.outputs : {}) as never;
      const ports = (spec.with as { ports: { inputs: { key: string }[]; outputs: { key: string }[] } }).ports;
      const fields = Object.fromEntries(ports.inputs.map((p) => [p.key, (given as Obj)[p.key] ?? null]));
      calls.push({ kind: "code", key, fields });
      let out = JSON.parse(J(fn(JSON.parse(J(fields)) as never))) as Obj;
      out = Object.fromEntries(ports.outputs.map((p) => [p.key, out[p.key] ?? null]));
      rows.set(key, { status: "done", outputs: out });
      return out as never;
    },
    map: async () => { throw new Error("golden: the recipe maps nothing"); },
    skip: async () => { throw new Error("golden: the recipe skips nothing"); },
  };
  const outputs = JSON.parse(J(await rawSort.run(ctx))) as Obj;
  return { outputs, calls, rows };
}
const seq = (c: Call[]) => c.map((x) => `${x.kind}:${x.key}`).join(" ");
{
  const p = await drive(llm({ why: "A dress on a white background.", person_visible: false, clothes_shown: true }));
  ok(seq(p.calls) === "node:read code:decide" && J(p.outputs) === J({ sort: { why: "A dress on a white background.", person_visible: false, clothes_shown: true }, product: true, model: "google/gemini-3.8-flash" }), `R1 product: ${J(p.outputs)}`);
  ok(J(p.calls[0].fields) === J(sortFields(PHOTO)), "R1 the reader gets the picture");
  const h = await drive(llm({ why: "A mirror selfie.", person_visible: true, clothes_shown: true }));
  ok(h.outputs.product === false && (h.outputs.sort as Obj).person_visible === true, "R2 a person → not product (stays Raw)");
  const f = await drive("fail");
  ok(seq(f.calls) === "node:read code:decide" && J(f.outputs) === J({ sort: null, product: false, model: null }), `R3 the reader failed → no answer, stays Raw: ${J(f.outputs)}`);
  const bad = await drive(llm({ person_visible: "no" }));
  ok(J(bad.outputs) === J({ sort: null, product: false, model: "google/gemini-3.8-flash" }), "R4 an unclear answer → stays Raw");
  // re-entered: the finished steps answer from their rows (the reader is never paid twice)
  const again = await drive("fail", p.rows);
  ok(again.calls.length === 0 && again.outputs.product === true, "R5 a re-entered run: no call, the same answer");
}

// ── L · a labelling write keeps the app's own keys (sort, source) ─────────────────────────────────────────────────
{
  const SORT = { why: "A dress laid flat.", person_visible: false, clothes_shown: true, at: "t", model: "m" };
  const SOURCE = { via: "raw-intake", url: "https://x.test/r" };
  const cur = { labels: { garments: ["old tee"], vibe: "old", sort: SORT, source: SOURCE }, tags: ["a"] };
  const set = readWardrobeLabels(cur, { mode: "set", labels: { garments: ["white tee"], vibe: "casual", tags: ["b"] } });
  ok(J(WARDROBE_KEPT_LABEL_KEYS) === J(["sort", "source"]), "L the kept keys: sort, source");
  ok(!("error" in set) && J(set.labels) === J({ garments: ["white tee"], vibe: "casual", sort: SORT, source: SOURCE }) && J(set.tags) === J(["b"]), `L set: the run's labels replace the old ones, sort and source stay (${J(set)})`);
  const named = readWardrobeLabels(cur, { mode: "set", labels: { vibe: "x", sort: null, source: { via: "other" } } });
  ok(!("error" in named) && J(named.labels) === J({ vibe: "x", source: { via: "other" } }), `L set naming them: null removes, a value replaces (${J(named)})`);
  const none = readWardrobeLabels({ labels: { vibe: "old" }, tags: [] }, { mode: "set", labels: { vibe: "new" } });
  ok(!("error" in none) && J(none.labels) === J({ vibe: "new" }), "L set on a picture without them: nothing added");
  const merged = readWardrobeLabels(cur, { mode: "merge", labels: { vibe: "new" } });
  ok(!("error" in merged) && J(merged.labels) === J({ garments: ["old tee"], vibe: "new", sort: SORT, source: SOURCE }), "L merge: unchanged (kept as before)");
  const tagsOnly = readWardrobeLabels(cur, { mode: "set", tags: ["z"] });
  ok(!("error" in tagsOnly) && J(tagsOnly.labels) === J(cur.labels), "L set with tags only: labels untouched");
  ok(isSortedProduct({ labels: !("error" in set) ? set.labels : {} }), "L relabelled, the product picture is still sorted product (never Raw again)");
}

// ── K · POST /api/wardrobe/raw-sort: the picking ──────────────────────────────────────────────────────────────────
{
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  ok(J(readRawSortBody({ item_ids: [U(1).toUpperCase(), ` ${U(1)} `, U(2)] })) === J({ ok: { itemIds: [U(1), U(2)] } }), "K the body: ids lowercased, each once");
  ok("error" in readRawSortBody(null) && "error" in readRawSortBody({ item_ids: [] }) && "error" in readRawSortBody({ item_ids: "x" }) && "error" in readRawSortBody([U(1)]), "K the body: no ids → 400");
  ok("error" in readRawSortBody({ item_ids: Array.from({ length: RAW_SORT_PICK_MAX + 1 }, (_, i) => U(i)) }) && !("error" in readRawSortBody({ item_ids: Array.from({ length: RAW_SORT_PICK_MAX }, (_, i) => U(i)) })), "K the body: at most 100");
  ok("error" in readRawSortBody({ item_ids: ["nope"] }) && "error" in readRawSortBody({ item_ids: [1] }), "K the body: a non-id → 400");
  const SORTED = { sort: { why: "", person_visible: true, clothes_shown: true, at: "t", model: null } };
  const it = (n: number, over: Obj = {}) => ({ id: U(n), url: `https://s/wardrobe/u/outfit/pic-${n}.jpg`, kind: "outfit" as const, characters: [] as string[], paths: {}, ...over });
  const intakeUrl = (n: number) => `https://s/wardrobe/u/outfit/raw-${"b".repeat(15)}${n}.jpg`;
  const items = [
    it(1, { characters: ["anna"], paths: { anna: "raw" } }), // linked at raw → pick
    it(2, { characters: ["anna"], paths: { anna: "raw/beach" } }), // a raw folder → pick
    it(3, { characters: ["anna", "elena"], paths: { anna: "raw", elena: "clean" } }), // a link in Clean → not raw
    it(4, { characters: ["anna"], paths: { anna: "raw/done" } }), // Done → not raw
    it(5, { url: intakeUrl(5) }), // an unassigned intake raw → pick
    it(6, { url: intakeUrl(6) }), // an unassigned raw already cleaned (the pairs) → Done
    it(7), // a general Library picture → not in All outfits
    it(8), // lost its last link (unlinked) → pick
    it(9, { characters: ["anna"], paths: { anna: "raw" }, labels: SORTED }), // sorted already
    it(10, { url: `https://s/wardrobe/u/outfit/studio-${"c".repeat(16)}.jpg` }), // an unassigned Studio copy → Clean
  ];
  const pairs = pairIndexOf([{ clean: U(99), raw: U(6) }]);
  const ids = [U(1), U(2), U(3), U(4), U(5), U(6), U(7), U(8), U(9), U(10), U(11), U(1)];
  const got = pickRawSortIds(ids, items, pairs, new Set([U(8)]));
  ok(J(got.pick) === J([U(1), U(2), U(5), U(8)]), `K picked: a link at raw / a raw folder, an unassigned intake raw, an unlinked one (${J(got.pick)})`);
  ok(J(got.skipped) === J([
    { id: U(3), reason: "not_raw" }, { id: U(4), reason: "not_raw" }, { id: U(6), reason: "not_raw" }, { id: U(7), reason: "not_outfit" },
    { id: U(9), reason: "sorted" }, { id: U(10), reason: "not_raw" }, { id: U(11), reason: "not_found" },
  ]), `K skipped, with why, each once (${J(got.skipped)})`);
  const sortedProduct = pickRawSortIds([U(5)], [it(5, { url: intakeUrl(5), labels: { sort: { why: "", person_visible: false, clothes_shown: true, at: "t", model: null } } })], pairs);
  ok(J(sortedProduct) === J({ pick: [], skipped: [{ id: U(5), reason: "sorted" }] }), "K a sorted product: sorted (never read twice)");
}

// ── H · the wiring (the sources) ──────────────────────────────────────────────────────────────────────────────────
{
  const { readFileSync } = await import("node:fs");
  const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const links = src("src/app/api/wardrobe/links/route.ts");
  const intake = src("src/app/api/agency/raw-outfits/route.ts");
  const tick = src("src/app/api/workflows/tick/route.ts");
  const hist = src("src/components/history/useHistoryRuns.ts");
  const server = src("src/lib/rawSortServer.ts");
  ok(/isSortTriggerPath\(read\.ok\.on, read\.ok\.path\) \? firstRawIdsOf\(read\.ok\.itemIds, await linksOf\(/.test(links) && /after\(\(\) => startRawSort\(createAdminClient\(\), user, sortable\)/.test(links), "H a link at raw: the first raws sorted after the answer");
  ok(/after\(\(\) => startRawSort\(db, \{ id: account, actorId: t\.actorId, actorColumns: t\.actorColumns, role: t\.role \}, \[out\.id\]\)/.test(intake), "H every intake picture sorted after the answer");
  ok(/fileDueRawSorts\(admin, \{ budgetMs:/.test(tick), "H the minute tick files the finished runs");
  ok(/\.or\(`workflow_slug\.is\.null,workflow_slug\.neq\.\$\{RAW_SORT_SLUG\}`\)/.test(hist), "H History leaves the Raw sort runs out");
  ok(/source: "library", rawSort: \{ item_id/.test(server) && /\.is\(`labels->\$\{RAW_SORT_LABEL_KEY\}`, null\)/.test(server) && /casRevertLinks\(admin, accountId, moves\)/.test(server), "H the run's source is not the Playground's; the label written once; the moves compare-and-set");
  const route = src("src/app/api/wardrobe/raw-sort/route.ts");
  ok(/requireActiveUser\(\)/.test(route) && /\.eq\("user_id", user\.id\)/.test(route) && /pickRawSortIds\(ids, items, pairs,/.test(route) && /await startRawSort\(admin, user, pick\)/.test(route) && /status: out\.refusal\.status/.test(route), "H POST /api/wardrobe/raw-sort: a person of the account, scoped reads, the picking, startRawSort awaited, its refusal (428) answered");
  ok(/refusal = \{ status: answer\.status/.test(server) && /reason: "sorting"/.test(server), "H startRawSort says its refusal and the pictures left out");
  const worker = ["src/trigger/workflowRun.ts", "src/lib/recipes/runtime.ts", "src/lib/recipes/rawSort.ts"].map((p) => /from "@\/lib\/(rawSortServer|wardrobeLinks|wardrobe)"/.test(src(p)));
  ok(J(worker) === J([false, false, false]), "H the worker imports no Library code (the filing runs on Vercel)");
}

if (fails.length) {
  for (const f of fails) console.error(`  ✗ ${f}`);
  console.error(`raw-sort golden: ${fails.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`raw-sort golden: ${pass}/${pass} passed`);
