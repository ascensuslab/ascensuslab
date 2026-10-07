// Workflows presets + export golden (docs/WORKFLOWS.md §4 "PP", 2026-10-07; opus5-changes/2026-10-07-workflows/pp):
// offline, pure — no network, no database, no money. The four built-ins' definitions are the designer's approved
// mockups (design/loop/workflows/definitions) converted to the engine's shape (types.ts) in
// scripts/fixtures/workflows/presets/*.def.json; the rows are the cores' params shapes (wanStart / swapStart /
// upscaleStart / carousel), the snapshots the bars' (useWanVideo / useSwapImage / useUpscale snapshot(), useCarousel's
// CarouselLaunch). Sections:
//   A presetValuesFor on the Video definition (unknown keys with paths, defaults, `missing`, types, null)
//   B the picture rule — pictureKind per widget / type (table) and the values it accepts and refuses (table)
//   C presetFromRow — a Wan row, a swap row, an upscale row, a slide (with and without the lookups) + what is not one
//   W presetFromRow on a RAW run a workflow made (RB1, 2026-10-07: the generic `model` node's row — params.run +
//     params.workflow): with the workflow run in the lookups → its inputs exactly; without → the built-in its model
//     belongs to (RUN_MODEL_BUILTIN, pinned to the cores' constants) from params.run.inputs + the character: Wan → Video
//     (the refers matched back to versions / outfit / background; props, notes, extra said), the upscaler → Upscale, Nano
//     Banana 2 edit → Carousel (the face version; the plan said); an unknown model / no stamp → null
//   D barSnapshotToValues — the four bars' mappings (named below), every snapshot field accounted for
//   E exportWorkflow → importWorkflow round trip (a fake validate), F refused imports in words,
//   R run mode ({ mode: "run" }: own-storage URLs in asset-backed inputs, required inputs enforced), G no provider named
//   npm run workflows:presets-golden        (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  barSnapshotToValues,
  pictureKind,
  presetFromRow,
  presetValuesFor,
  RAW_RUN_WORDS,
  RUN_MODEL_BUILTIN,
  SNAPSHOT_FIELDS_WITHOUT_INPUT,
  type BarSnapshots,
  type PresetDraft,
  type PresetLookups,
} from "@/lib/workflows/presets";
import { exportWorkflow, importWorkflow, type ValidateFn } from "@/lib/workflows/exportImport";
import {
  WorkflowDefinitionSchema,
  type InputSpec,
  type NodeRegistry,
  type ValidationError,
  type ValidationResult,
  type WorkflowDefinition,
} from "@/lib/workflows/types";
import type { GenRow } from "@/lib/jobs";
import { NANO_EDIT_MODEL } from "@/lib/carousel/types";

let pass = 0;
let fail = 0;
/** JSON with the object keys sorted — a value compared whatever its key order */
const canon = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Record<string, unknown>)[k]])) : x,
  );
function check(name: string, got: unknown, want: unknown, exact = false) {
  const g = exact ? JSON.stringify(got) : canon(got);
  const w = exact ? JSON.stringify(want) : canon(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
/** every word the modules said, for §G */
const said: string[] = [];
const words = (errs: readonly ValidationError[] | undefined) => {
  for (const e of errs ?? []) said.push(e.message);
  return (errs ?? []).map((e) => e.path);
};
const drops = <T extends PresetDraft | null>(d: T): T => {
  said.push(...(d?.dropped ?? []));
  return d;
};

// ── fixtures ────────────────────────────────────────────────────────────────────────────────────────────────────
const FX = join(process.cwd(), "scripts/fixtures/workflows/presets");
const read = <T,>(f: string): T => JSON.parse(readFileSync(join(FX, f), "utf8")) as T;
const DEFS = {
  video: read<WorkflowDefinition>("video.def.json"),
  image: read<WorkflowDefinition>("image.def.json"),
  upscale: read<WorkflowDefinition>("upscale.def.json"),
  carousel: read<WorkflowDefinition>("carousel.def.json"),
};
const ROWS = read<Record<"wan" | "swap" | "upscale" | "slide" | "model" | "image" | "sky", GenRow>>("rows.json");
const SNAPS = read<BarSnapshots>("snapshots.json");
const LOOKUPS = read<PresetLookups>("lookups.json");
const S = "https://storage.realstagram.ai";
const USER = "9834611f-1c9d-4374-b6cb-e2c761cec2c4";
const ARIA = "c1a00000-0000-4000-8000-000000000001";
const MIA = "c1a00000-0000-4000-8000-000000000002";
const F1 = "a5500000-0000-4000-8000-000000000011";
const F2 = "a5500000-0000-4000-8000-000000000012";
const B1 = "a5500000-0000-4000-8000-000000000021";
const B2 = "a5500000-0000-4000-8000-000000000022";
const E1 = "a5500000-0000-4000-8000-000000000031";
const W_GYM = "0d000000-0000-4000-8000-000000000001";
const W_RED = "0d000000-0000-4000-8000-000000000002";
const W_BEACH = "0d000000-0000-4000-8000-000000000003";
const CLIP = `${S}/uploads/${USER}/c-014.mp4`;
const PORSCHE = { url: `${S}/wardrobe/${USER}/misc/porsche.jpg`, name: "porsche.jpg", label: "the red Porsche" };
const V = DEFS.video;

for (const [slug, def] of Object.entries(DEFS)) {
  check(`fixture: the ${slug} mockup parses as an engine definition`, WorkflowDefinitionSchema.safeParse(def).success, true);
}

// ── A. presetValuesFor on the Video definition ─────────────────────────────────────────────────────────────────
{
  const r = presetValuesFor(V, { clipUrl: CLIP, resolution: "720p" });
  check("A unknown key: refused", r.ok, false);
  check("A unknown key: the path", r.ok ? null : words(r.errors), ["values.clipUrl"]);
  check(
    "A unknown key: the words name the inputs",
    r.ok ? null : r.errors[0].message,
    'No input "clipUrl" in "Video · Wan 3.0" — its inputs are clip, characters, backgroundId, props, notes, extra, describe, analyze, resolution, duration, ratio, audio, seed, promptOverride.',
  );

  const empty = presetValuesFor(V, {});
  check("A empty: ok (a preset may be partial)", empty.ok, true);
  check(
    "A empty: the defaults, in the definition's order",
    empty.ok ? empty.values : null,
    { describe: true, analyze: true, resolution: "720p", duration: "auto", ratio: "adaptive", audio: true },
    true,
  );
  check(
    "A empty: missing = every input without a value or a default",
    empty.ok ? empty.missing : null,
    ["clip", "characters", "backgroundId", "props", "notes", "extra", "seed", "promptOverride"],
  );
  check("A undefined values = {}", canon(presetValuesFor(V, undefined)), canon(empty));

  // "9 of 11 saved": everything but the clip and the notes
  const nine = presetValuesFor(V, {
    characters: [{ characterId: ARIA.toUpperCase(), outfitId: null, refAssets: { body: B2 } }],
    backgroundId: W_BEACH,
    props: [PORSCHE],
    extra: "soft natural daylight",
    describe: false,
    analyze: true,
    resolution: "1080p",
    duration: 8,
    ratio: "9:16",
    audio: false,
    seed: 7,
    promptOverride: "@Video1 …",
  });
  check("A partial: ok — a required input left out is no error", nine.ok, true);
  check("A partial: missing lists the clip and the notes", nine.ok ? nine.missing : null, ["clip", "notes"]);
  check("A partial: an id lowercased", nine.ok ? (nine.values.characters as { characterId: string }[])[0].characterId : null, ARIA);
  check(
    "A partial: the values in the definition's order",
    nine.ok ? Object.keys(nine.values) : null,
    ["characters", "backgroundId", "props", "extra", "describe", "analyze", "resolution", "duration", "ratio", "audio", "seed", "promptOverride"],
    true,
  );

  const slot = presetValuesFor(V, { clip: { url: CLIP, name: "c-014.mp4", seconds: 9.4, preview: "blob:x" }, notes: "she waves" });
  check("A a clip slot → its URL; missing no longer lists clip / notes", slot.ok ? [slot.values.clip, slot.missing.includes("clip"), slot.missing.includes("notes")] : null, [CLIP, false, false]);

  const nul = presetValuesFor(V, { clip: null, resolution: null, seed: null });
  check("A null = no value: the default, or missing", nul.ok ? [nul.values.resolution, "clip" in nul.values, nul.missing.includes("clip"), nul.missing.includes("seed")] : null, ["720p", false, true, true]);

  const bad = presetValuesFor(V, {
    resolution: "4k",
    describe: "yes",
    notes: "x".repeat(2001),
    seed: "abc",
    props: Array.from({ length: 7 }, () => PORSCHE),
    duration: 16,
  });
  check("A types: every problem, with its path", bad.ok ? null : words(bad.errors), [
    "values.props",
    "values.notes",
    "values.describe",
    "values.resolution",
    "values.duration",
    "values.seed",
  ]);
  check(
    "A types: the words",
    bad.ok ? null : bad.errors.map((e) => e.message),
    [
      "Props (props) takes at most 6; this has 7.",
      "Notes · read by Gemini (notes) is 2,001 characters; it takes at most 2,000.",
      'Describe the clip (describe) is on or off (true / false), not "yes".',
      'Resolution (resolution) is one of 480p, 720p, 1080p — not "4k".',
      "Length (duration) is one of auto, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14 — not 16.",
      'Seed (seed) is a number, not "abc".',
    ],
  );
  check("A values not an object → refused at \"values\"", (() => {
    const r2 = presetValuesFor(V, [CLIP]);
    return r2.ok ? null : words(r2.errors);
  })(), ["values"]);

  const fresh = presetValuesFor(DEFS.carousel, {});
  if (fresh.ok) (fresh.values.plan as { styles: string[] }).styles.push("x");
  check("A a default is a copy (the definition is untouched)", (DEFS.carousel.inputs.find((i) => i.key === "plan")!.default as { styles: string[] }).styles, ["now", "big", "moment", "pro"]);
}

// ── B. the picture rule ──────────────────────────────────────────────────────────────────────────────────────────
{
  const I = (type: InputSpec["type"], widget?: InputSpec["widget"], item?: InputSpec["item"]) =>
    ({ key: "x", type, ...(widget ? { widget } : {}), ...(item ? { item } : {}) }) as InputSpec;
  // [type, widget, item] → the kind
  const TABLE: [InputSpec["type"], InputSpec["widget"] | undefined, InputSpec["item"] | undefined, "asset" | "file" | null][] = [
    ["character", "character", undefined, "asset"],
    ["outfit", "outfit", undefined, "asset"],
    ["background", "background", undefined, "asset"],
    ["asset", "face", undefined, "asset"],
    ["json", "refs", undefined, "asset"],
    ["video", "clip", undefined, "file"],
    ["image", "photo", undefined, "file"],
    ["list", "misc", "image", "file"],
    ["list", "refs-grid", "image", "file"],
    ["file", "upload", undefined, "file"],
    ["list", "uploads", undefined, "file"],
    ["character", undefined, undefined, "asset"],
    ["outfit", undefined, undefined, "asset"],
    ["background", undefined, undefined, "asset"],
    ["asset", undefined, undefined, "asset"],
    ["image", undefined, undefined, "file"],
    ["video", undefined, undefined, "file"],
    ["audio", undefined, undefined, "file"],
    ["file", undefined, undefined, "file"],
    ["list", "character", "character", "asset"],
    ["list", undefined, "image", "file"],
    ["list", undefined, "character", "asset"],
    ["text", "notes", undefined, null],
    ["text", "prompt", undefined, null],
    ["number", "seed", undefined, null],
    ["json", "plan", undefined, null],
    ["json", undefined, undefined, null],
    ["image", "text", undefined, "file"],
  ];
  check(
    "B pictureKind: widget first, then the type (a list: its item)",
    TABLE.map(([t, w, it]) => pictureKind(I(t, w, it))),
    TABLE.map((r) => r[3]),
  );
  // the four mockups' picture inputs
  const kinds = (d: WorkflowDefinition) => Object.fromEntries(d.inputs.flatMap((i) => (pictureKind(i) ? [[i.key, pictureKind(i)]] : [])));
  check("B Video: the clip and props by URL; the people and the background by id", kinds(DEFS.video), { clip: "file", characters: "asset", backgroundId: "asset", props: "file" });
  check("B Image: the photo and extras by URL; the character, its versions, the outfit by id", kinds(DEFS.image), { photo: "file", characterId: "asset", refAssets: "asset", outfitId: "asset", extras: "file" });
  check("B Upscale: the source by URL, the character by id", kinds(DEFS.upscale), { source: "file", characterId: "asset" });
  check("B Carousel: the photo by URL; the character and the face by id", kinds(DEFS.carousel), { photo: "file", characterId: "asset", faceAssetId: "asset" });

  // values: [input, value] → the cleaned value, or the error's path + words
  const def = {
    inputs: [
      I("character", "character"),
      { ...I("list", "character", "character"), key: "people" },
      { ...I("json", "refs"), key: "refs" },
      { ...I("video", "clip"), key: "clip" },
      { ...I("list", "misc", "image"), key: "props" },
      { ...I("list", "refs-grid", "image"), key: "extras" },
    ] as InputSpec[],
  };
  const ID = ARIA.toUpperCase();
  const OWN = `${S}/uploads/${USER}/x1.png`;
  type Row = [string, Record<string, unknown>, unknown, string | null, string | null];
  const VALUES: Row[] = [
    ["an id → lowercased", { x: ID }, { x: ARIA }, null, null],
    ["a URL in an asset input → refused", { x: OWN }, null, "values.x", "This picture is saved by its id, not a URL — it is resolved when the preset runs, so a deleted one refuses."],
    ["a word in an asset input → refused", { x: "Aria" }, null, "values.x", 'Not an id: "Aria".'],
    ["a person entry: ids, null = none", { people: [{ characterId: ID, outfitId: null, refAssets: { body: B2 } }] }, { people: [{ characterId: ARIA, outfitId: null, refAssets: { body: B2 } }] }, null, null],
    ["a URL inside a person entry → its path", { people: [{ characterId: ARIA, refAssets: { face: OWN } }] }, null, "values.people[0].refAssets.face", null],
    ["the picked versions: ids", { refs: { face: F2, body: B1 } }, { refs: { face: F2, body: B1 } }, null, null],
    ["a file URL on our storage", { clip: CLIP }, { clip: CLIP }, null, null],
    ["a slot → its URL", { clip: { url: CLIP, name: "c.mp4", uploading: false } }, { clip: CLIP }, null, null],
    ["an id in a loose-file input → refused", { clip: ARIA }, null, "values.clip", "This is a loose file: it is saved by its URL, not an id."],
    ["a blob → refused", { clip: "blob:https://www.realstagram.ai/1" }, null, "values.clip", "This file is still only in this browser (its upload did not finish) — a preset keeps files on our storage."],
    ["a file off our storage → refused", { clip: "https://example.com/c.mp4" }, null, "values.clip", "This file must be on our storage (an upload, a finished generation, a wardrobe or character picture)."],
    ["a slot's URL off our storage → its path", { clip: { url: "https://example.com/c.mp4" } }, null, "values.clip.url", null],
    ["a number in a loose-file input → refused", { clip: 4 }, null, "values.clip", "Not a file: 4 — a picture or clip here is saved by its URL."],
    ["a prop keeps its label (name kept)", { props: [{ ...PORSCHE, key: "k1" }] }, { props: [PORSCHE] }, null, null],
    ["extras: slots → URLs", { extras: [{ url: OWN, name: "x1.png" }, OWN] }, { extras: [OWN, OWN] }, null, null],
    ["a list item off our storage → its index", { extras: [OWN, "https://example.com/y.png"] }, null, "values.extras[1]", null],
    ["a list input given one value → refused", { extras: OWN }, null, "values.extras", '"extras" is a list.'],
  ];
  for (const [name, values, want, path, msg] of VALUES) {
    const r = presetValuesFor(def, values);
    if (want !== null) check(`B ${name}`, r.ok ? r.values : words(r.errors), want);
    else {
      const paths = r.ok ? [] : words(r.errors);
      check(`B ${name}: the path`, paths, [path]);
      if (msg) check(`B ${name}: the words`, r.ok ? null : r.errors[0].message, msg);
    }
  }
}

// ── C. presetFromRow ─────────────────────────────────────────────────────────────────────────────────────────────
const through = (slug: keyof typeof DEFS, d: PresetDraft | null) => {
  const r = presetValuesFor(DEFS[slug], d?.values ?? {});
  return r.ok ? { ok: true, missing: r.missing } : { ok: false, paths: words(r.errors) };
};
{
  // the Wan row (startWanJob's params): params.job + params.settings + params.analysis
  const wanFull = drops(presetFromRow(ROWS.wan, LOOKUPS));
  check("C wan + lookups: the Video built-in", wanFull?.workflow, "builtin:video");
  check(
    "C wan + lookups: the values (pictures back to ids; the edited prompt; analyze on)",
    wanFull?.values,
    {
      clip: CLIP,
      characters: [
        { characterId: ARIA, refAssets: { body: B2 }, outfitId: W_RED },
        { characterId: MIA, outfitId: null },
      ],
      backgroundId: W_BEACH,
      props: [PORSCHE],
      notes: "she waves at the end",
      extra: "soft natural daylight",
      describe: true,
      analyze: true,
      resolution: "720p",
      duration: 9,
      ratio: "9:16",
      audio: false,
      seed: 42,
      promptOverride: "@Video1 — the woman on the left becomes @Image1 … (edited by hand)",
    },
  );
  check("C wan + lookups: the person without a saved character is said", wanFull?.dropped, [
    "Person 3 has no saved character — a preset carries people as saved characters, so this one is left out.",
  ]);
  check("C wan + lookups: the values pass the Video definition (nothing missing)", through("video", wanFull), { ok: true, missing: [] });

  const wanBare = drops(presetFromRow(ROWS.wan));
  check("C wan, no lookups: characters by id only; the outfit/background left out", wanBare?.values.characters, [{ characterId: ARIA }, { characterId: MIA, outfitId: null }]);
  check("C wan, no lookups: no backgroundId", wanBare && "backgroundId" in wanBare.values, false);
  check("C wan, no lookups: what was left out, in words", wanBare?.dropped, [
    "Person 1 (Aria): the pictures were not matched to Aria's versions (the character list was not given) — the preset uses the ★ defaults.",
    "Person 1 (Aria)'s outfit picture is not in the wardrobe — the preset uses Aria's default outfit.",
    "Person 2 (Mia): the pictures were not matched to Mia's versions (the character list was not given) — the preset uses the ★ defaults.",
    "Person 3 has no saved character — a preset carries people as saved characters, so this one is left out.",
    "The background picture is not in the wardrobe — the preset keeps the clip's own background.",
  ]);

  const p = ROWS.wan.params as Record<string, unknown>;
  const job = p.job as Record<string, unknown>;
  const plain = drops(
    presetFromRow({
      ...ROWS.wan,
      params: {
        ...p,
        promptEdited: undefined,
        analysis: { people: [], assignments: [], keep: [], notes: [], changes: [], problems: [] },
        analysisUsd: 0,
        settings: { resolution: "480p", duration: 5, ratio: "adaptive", enable_thinking: false },
        seed: null,
        job: { ...job, characters: [(job.characters as unknown[])[0]], background: undefined, props: undefined, describe: false },
        characterIds: undefined,
      },
    }, LOOKUPS),
  );
  check("C wan, no analysis: analyze off; no seed (random), audio on, no override; Subject 1 from character_id", plain?.values, {
    clip: CLIP,
    characters: [{ characterId: ARIA, refAssets: { body: B2 }, outfitId: W_RED }],
    notes: "she waves at the end",
    extra: "soft natural daylight",
    describe: false,
    analyze: false,
    resolution: "480p",
    duration: 5,
    ratio: "adaptive",
    audio: true,
  });
  const gone = drops(
    presetFromRow({ ...ROWS.wan, params: { ...p, job: { ...job, characters: [{ ...(job.characters as Record<string, unknown>[])[0], body: { url: `${S}/characters/${USER}/${ARIA}/body-old.jpg` }, outfit: { url: `${S}/wardrobe/${USER}/outfit/gym.jpg` } }] }, characterIds: [ARIA] } }, LOOKUPS),
  );
  check("C wan: a picture that is no version any more → ★ default, said; the default outfit → no outfitId", [gone?.values.characters, gone?.dropped], [
    [{ characterId: ARIA }],
    ["Person 1 (Aria)'s body picture is no version of Aria any more — the preset uses the ★ default."],
  ]);

  // the swap row (startSwapJob's params.swap)
  const swapFull = drops(presetFromRow(ROWS.swap, LOOKUPS));
  check("C swap + lookups: the Image built-in", swapFull?.workflow, "builtin:image");
  check("C swap + lookups: the values (the ★ defaults are no pick)", swapFull?.values, {
    photo: `${S}/uploads/${USER}/canvas.webp`,
    characterId: ARIA,
    refAssets: { face: F2 },
    outfitId: W_GYM,
    extras: [`${S}/uploads/${USER}/x1.png`, `${S}/uploads/${USER}/x2.png`],
    task: "make her smile",
    steps: 60,
    batch: 2,
    seed: 123456,
    lutStrength: 0.3,
  });
  check("C swap + lookups: nothing dropped; passes the Image definition", [swapFull?.dropped, through("image", swapFull)], [[], { ok: true, missing: ["prompt"] }]);
  const swapBare = presetFromRow(ROWS.swap);
  check("C swap, no lookups: every role's id as it ran", swapBare?.values.refAssets, { face: F2, body: B1, expressions: E1 });
  const sp = ROWS.swap.params as Record<string, unknown>;
  const sw = sp.swap as Record<string, unknown>;
  const rolled = presetFromRow({ ...ROWS.swap, params: { ...sp, swap: { ...sw, seedRandom: true, batch: 4 } } });
  check("C swap: a rolled seed rolls again; ×4 from before the cap → ×3", [rolled && "seed" in rolled.values, rolled?.values.batch], [false, 3]);
  const promptPath = presetFromRow({ ...ROWS.swap, params: { ...sp, swap: { ...sw, task: undefined, outfitId: undefined } } });
  check("C swap: a prompt-path row (no task) → its prompt; no outfit = clothing off (no value)", [promptPath?.values.prompt, promptPath && "task" in promptPath.values, promptPath && "outfitId" in promptPath.values], [
    "head_swap: the woman smiles …",
    false,
    false,
  ]);
  const orphan = drops(presetFromRow({ ...ROWS.swap, character_id: null }));
  check("C swap: a deleted character → no characterId, said", [orphan && "characterId" in orphan.values, orphan?.dropped], [false, ["Its character (Aria) was deleted — pick one."]]);
  const old = drops(presetFromRow({ ...ROWS.swap, params: { ...sp, swap: { ...sw, refAssets: undefined } } }, LOOKUPS));
  check("C swap: a row from before refAssets → matched by URL with the lookups", old?.values.refAssets, { face: F2 });

  // the upscale row (params.upscale): the Upscale built-in is raw (measure → model) — the source by its file (a finished
  // video's too: params.upscale.sourceId names a row no raw node reads), the row's character as characterId
  const GEN1 = "6e0f5c2a-aaaa-4bbb-8ccc-000000000001";
  const GEN1_URL = `${S}/generations/${USER}/${GEN1}/output_0.mp4`;
  const up = drops(presetFromRow(ROWS.upscale));
  check("C upscale: the Upscale built-in; a finished video → its file as source + the row's character", [up?.workflow, up?.values, up?.dropped], [
    "builtin:upscale",
    { source: GEN1_URL, characterId: ARIA, resolution: "1080p" },
    [],
  ]);
  check("C upscale: no sourceId any more (no raw node reads a row)", up && "sourceId" in up.values, false);
  check("C upscale: passes the Upscale definition (nothing missing)", through("upscale", up), { ok: true, missing: [] });
  check("C upscale: passes it in run mode too (the source required — there)", (() => {
    const r = presetValuesFor(DEFS.upscale, up?.values, { mode: "run" });
    return r.ok ? r.values : words(r.errors);
  })(), { source: GEN1_URL, characterId: ARIA, resolution: "1080p" });
  const uploaded = drops(presetFromRow({ ...ROWS.upscale, character_id: null, params: { upscale: { ...(ROWS.upscale.params as { upscale: object }).upscale, sourceId: null, sourceUrl: `${S}/uploads/${USER}/v.mp4` } } }));
  check("C upscale: an uploaded clip without a character → source only", [uploaded?.values, uploaded?.dropped], [{ source: `${S}/uploads/${USER}/v.mp4`, resolution: "1080p" }, []]);
  check("C upscale: an uploaded clip passes the definition (the character left empty)", through("upscale", uploaded), { ok: true, missing: ["characterId"] });
  const idForeign = drops(presetFromRow({ ...ROWS.upscale, params: { upscale: { resolution: "720p", sourceId: GEN1, sourceUrl: "https://example.com/v.mp4" } } }));
  check("C upscale: a sourceId does not stand in for a foreign file — left out, said", [idForeign?.values, idForeign?.dropped], [
    { characterId: ARIA, resolution: "720p" },
    ["Its source video is not on our storage — add the clip again."],
  ]);
  check("C upscale: without its source the values refuse in run mode (required), and are only missing in preset mode", [
    (() => {
      const r = presetValuesFor(DEFS.upscale, idForeign?.values, { mode: "run" });
      return r.ok ? null : r.errors.map((e) => [e.path, e.message]);
    })(),
    through("upscale", idForeign),
  ], [[["values.source", "Clip (source) is required — a run needs a value for it."]], { ok: true, missing: ["source"] }]);
  const upOdd = drops(presetFromRow({ ...ROWS.upscale, params: { upscale: { resolution: "4k", sourceUrl: "https://example.com/v.mp4" } } }));
  check("C upscale: a foreign source and an unknown resolution → left out, said (the character stays)", [upOdd?.values, upOdd?.dropped], [
    { characterId: ARIA },
    ["Its source video is not on our storage — add the clip again.", "Its resolution (4k) is not one the upscale takes now — pick 720p or 1080p."],
  ]);

  // the slide (params.carousel)
  const slide = drops(presetFromRow(ROWS.slide, LOOKUPS));
  check("C slide + lookups: the Carousel built-in; a picked face kept", [slide?.workflow, slide?.values], [
    "builtin:carousel",
    { photo: `${S}/uploads/${USER}/p.jpg`, characterId: ARIA, faceAssetId: F2, plan: { styles: ["now", "moment"], perStyle: 2, counts: { moment: 3 } } },
  ]);
  check("C slide: passes the Carousel definition", through("carousel", slide), { ok: true, missing: [] });
  const sl = ROWS.slide.params as Record<string, unknown>;
  const slDefault = presetFromRow({ ...ROWS.slide, params: { carousel: { ...(sl.carousel as object), faceAssetId: F1 } } }, LOOKUPS);
  check("C slide + lookups: the ★ default face → no faceAssetId", slDefault && "faceAssetId" in slDefault.values, false);
  const slBare = presetFromRow({ ...ROWS.slide, params: { carousel: { ...(sl.carousel as object), faceAssetId: F1 } } });
  check("C slide, no lookups: the face id as it ran", slBare?.values.faceAssetId, F1);

  // not a built-in's row
  check("C a model run → null", presetFromRow(ROWS.model), null);
  check("C an old image row → null", presetFromRow(ROWS.image), null);
  check("C a row heard without its params → null (a swap row too)", [presetFromRow({ ...ROWS.wan, params: null }), presetFromRow({ ...ROWS.swap, params: null })], [null, null]);
  const deleted = drops(presetFromRow(ROWS.wan, { ...LOOKUPS, characters: LOOKUPS.characters!.filter((c) => c.id !== MIA) }));
  check("C wan + lookups: a person whose character is gone → left out, said", [deleted?.values.characters, deleted?.dropped], [
    [{ characterId: ARIA, refAssets: { body: B2 }, outfitId: W_RED }],
    [
      "Person 2 (Mia)'s character is not among the characters any more — this one is left out.",
      "Person 3 has no saved character — a preset carries people as saved characters, so this one is left out.",
    ],
  ]);
  const sky = drops(presetFromRow(ROWS.sky));
  check("C a SKY row → its clip, the picture said", [sky?.workflow, sky?.values, sky?.dropped], [
    "builtin:video",
    { clip: CLIP },
    ["Its reference picture was a loose face picture, not a saved character — pick a character."],
  ]);
}

// ── W. presetFromRow on a raw run (RB1) ──────────────────────────────────────────────────────────────────────────
{
  const RUN_ID = "0b5e7a11-2222-4333-8444-555566667777";
  const CH = (f: string) => `${S}/characters/${USER}/${ARIA}/${f}`;
  const WD = (f: string) => `${S}/wardrobe/${USER}/${f}`;
  const est = { usd: 0.55, row: "720P", unit: "/s", units: 9, estimated: false, text: "x" };
  const rawRow = (model: string, kind: "video" | "image", inputs: Record<string, unknown>, params: Record<string, unknown> = {}, over: Partial<GenRow> = {}): GenRow => ({
    id: "6e0f5c2a-aaaa-4bbb-8ccc-000000000051",
    provider_job_id: "atlas:x",
    status: "completed",
    prompt: `[${kind}] x`,
    mode: "model",
    model,
    params: {
      run: { model, name: "x", kind, task: "x", endpoint: kind === "video" ? "generateVideo" : "generateImage", resultPath: "prediction", inputs, estimate: est, note: null, characterId: ARIA, characterName: "Aria", vertical: [] },
      atlasUsd: 0.55,
      atlasKey: { id: "k", name: "Work key", last4: "99ee" },
      creditCost: 0,
      workflow: { runId: RUN_ID, stepId: "6e0f5c2a-0000-4000-8000-000000000001", key: "video", attempt: 1 },
      ...params,
    },
    image_urls: [`${S}/generations/${USER}/x/output_0.mp4`],
    error: null,
    created_at: "2026-10-07T20:00:00.000Z",
    completed_at: "2026-10-07T20:02:00.000Z",
    character_id: ARIA,
    ...over,
  });
  const WAN_ID = "alibaba/wan-3.0-prime/reference-to-video";
  const wanInputs = (pics: string[], over: Record<string, unknown> = {}) => ({
    prompt: "@Video1 — the woman becomes @Image1 …",
    refers: [...pics.map((url) => ({ url, type: "image" })), { url: CLIP, type: "video" }],
    resolution: "720p",
    duration: 9,
    ratio: "9:16",
    audio: false,
    enable_thinking: false,
    seed: 42,
    ...over,
  });
  const full = rawRow(WAN_ID, "video", wanInputs([CH("face-2.jpg"), CH("body-1.jpg"), WD("outfit/red-dress.jpg"), WD("background/beach.jpg"), WD("misc/porsche.jpg")]), {
    characterIds: [ARIA],
    analysisUsd: 0.0123,
  });

  {
    const atlasSrc = readFileSync(join(process.cwd(), "src/lib/atlas.ts"), "utf8");
    const WAN_MODEL = /const WAN_MODEL = "([^"]+)"/.exec(atlasSrc)?.[1] ?? "?";
    const UPSCALE_MODEL = /export const UPSCALE_MODEL = "([^"]+)"/.exec(atlasSrc)?.[1] ?? "?";
    check("W RUN_MODEL_BUILTIN: the cores' own model ids (atlas.ts WAN_MODEL / UPSCALE_MODEL, carousel NANO_EDIT_MODEL)", RUN_MODEL_BUILTIN, {
      [WAN_MODEL]: "video",
      [UPSCALE_MODEL]: "upscale",
      [NANO_EDIT_MODEL]: "carousel",
    });
  }

  const wf = drops(presetFromRow(full, LOOKUPS));
  check("W wan + lookups: the Video built-in", wf?.workflow, "builtin:video");
  check("W wan + lookups: the clip, Aria (face-2 picked, body the ★ default, the red dress), the beach, the settings, analyze on", wf?.values, {
    clip: CLIP,
    characters: [{ characterId: ARIA, refAssets: { face: F2 }, outfitId: W_RED }],
    backgroundId: W_BEACH,
    analyze: true,
    resolution: "720p",
    duration: 9,
    ratio: "9:16",
    audio: false,
    seed: 42,
  });
  check("W wan + lookups: the prop and the run's texts are said", wf?.dropped, [RAW_RUN_WORDS.props(1), RAW_RUN_WORDS.videoTexts]);
  check("W wan + lookups: the values pass the Video definition", through("video", wf), { ok: true, missing: ["props", "notes", "extra", "promptOverride"] });

  const bare = drops(presetFromRow(full));
  check("W wan, no lookups: Aria by id only, no background, the settings", bare?.values, {
    clip: CLIP, characters: [{ characterId: ARIA }], analyze: true, resolution: "720p", duration: 9, ratio: "9:16", audio: false, seed: 42,
  });
  check("W wan, no lookups: said — the pictures not matched, the run's texts", bare?.dropped, [RAW_RUN_WORDS.pictures("Person 1 (Aria)"), RAW_RUN_WORDS.videoTexts]);

  const dflt = drops(presetFromRow(rawRow(WAN_ID, "video", wanInputs([CH("face-1.jpg"), WD("outfit/gym.jpg")], { seed: undefined, audio: true })), LOOKUPS));
  check("W wan: her default outfit → no outfitId; the ★ face → no pick; no seed (random); no analysis → analyze off", [dflt?.values, dflt?.dropped], [
    { clip: CLIP, characters: [{ characterId: ARIA }], analyze: false, resolution: "720p", duration: 9, ratio: "9:16", audio: true },
    [RAW_RUN_WORDS.videoTexts],
  ]);
  const none = drops(presetFromRow(rawRow(WAN_ID, "video", wanInputs([CH("face-1.jpg")])), LOOKUPS));
  check("W wan: no outfit picture went (the wardrobe known) → outfitId null (none)", none?.values.characters, [{ characterId: ARIA, outfitId: null }]);
  const two = drops(presetFromRow(rawRow(WAN_ID, "video", wanInputs([CH("face-1.jpg"), `${S}/characters/${USER}/${MIA}/mia-face.jpg`]), { characterIds: [ARIA, MIA] }), LOOKUPS));
  check("W wan, two people: both by id, each outfit said (not known whose)", [two?.values.characters, two?.dropped], [
    [{ characterId: ARIA }, { characterId: MIA }],
    [RAW_RUN_WORDS.outfit("Aria"), RAW_RUN_WORDS.outfit("Mia"), RAW_RUN_WORDS.videoTexts],
  ]);
  const orphan = drops(presetFromRow(rawRow(WAN_ID, "video", wanInputs([]), {}, { character_id: null }), LOOKUPS));
  check("W wan: the character's id from params.run.characterId when the column was cleared", orphan?.values.characters, [{ characterId: ARIA, outfitId: null }]);

  // the workflow run in the lookups: its inputs, exactly (Run again)
  const runInputs = { clip: CLIP, characters: [{ characterId: ARIA, outfitId: W_GYM }], notes: "she waves at the end", props: [PORSCHE], resolution: "720p", analyze: true };
  const exact = drops(presetFromRow(full, { ...LOOKUPS, runs: [{ id: RUN_ID.toUpperCase(), workflow_slug: "builtin:video", inputs: runInputs }] }));
  check("W the workflow run given: the Video built-in with ITS inputs, nothing said", [exact?.workflow, exact?.values, exact?.dropped], ["builtin:video", runInputs, []]);
  const custom = drops(presetFromRow(full, { ...LOOKUPS, runs: [{ id: RUN_ID, workflow_slug: "my-trending-flow", inputs: { url: "x" } }] }));
  check("W a custom workflow's run given: no built-in → the model's (Video, from the row)", [custom?.workflow, custom?.values.clip], ["builtin:video", CLIP]);

  // the upscaler → Upscale
  const up = drops(presetFromRow(rawRow("byteplus/video/upscaler", "video", { video_url: CLIP, tool_version: "standard", resolution: "1080p", bitrate_level: "high", scene: "common", fps: 60 })));
  check("W the upscaler → Upscale: the source by URL, the row's character, the resolution", [up?.workflow, up?.values, up?.dropped], ["builtin:upscale", { source: CLIP, characterId: ARIA, resolution: "1080p" }, []]);
  check("W the upscale values pass the Upscale definition", through("upscale", up), { ok: true, missing: [] });
  const upNoChar = drops(presetFromRow(rawRow("byteplus/video/upscaler", "video", { video_url: CLIP, resolution: "720p" }, {}, { character_id: null })));
  check("W the upscaler, its character cleared (deleted) → no characterId", upNoChar?.values, { source: CLIP, resolution: "720p" });

  // Nano Banana 2 edit → Carousel (one slide's row)
  const PHOTO = `${S}/uploads/${USER}/p.jpg`;
  const slideRaw = (face: string | null, over: Partial<GenRow> = {}) =>
    rawRow(NANO_EDIT_MODEL, "image", { prompt: "she sits on the bench …", images: face ? [PHOTO, face] : [PHOTO], resolution: "1k", aspect_ratio: "3:4" }, {}, over);
  const sl = drops(presetFromRow(slideRaw(CH("face-2.jpg")), LOOKUPS));
  check("W a slide → Carousel: the photo, Aria, the face version picked; the plan said", [sl?.workflow, sl?.values, sl?.dropped], [
    "builtin:carousel",
    { photo: PHOTO, characterId: ARIA, faceAssetId: F2 },
    [RAW_RUN_WORDS.plan],
  ]);
  check("W a slide: passes the Carousel definition (the plan's default fills)", through("carousel", sl), { ok: true, missing: [] });
  check("W a slide: the ★ face → no faceAssetId; a hidden face (one image) → none", [
    presetFromRow(slideRaw(CH("face-1.jpg")), LOOKUPS)?.values, presetFromRow(slideRaw(null), LOOKUPS)?.values,
  ], [{ photo: PHOTO, characterId: ARIA }, { photo: PHOTO, characterId: ARIA }]);
  const slBare = drops(presetFromRow(slideRaw(CH("face-2.jpg"))));
  check("W a slide, no lookups: the face not matched, said", slBare?.dropped, [RAW_RUN_WORDS.faceUnmatched, RAW_RUN_WORDS.plan]);
  const slGone = drops(presetFromRow(slideRaw(CH("face-2.jpg"), { character_id: null }), LOOKUPS));
  check("W a slide whose character was deleted: no characterId, said", [slGone?.values, slGone?.dropped], [
    { photo: PHOTO }, ["Its character (Aria) was deleted — pick one.", RAW_RUN_WORDS.plan],
  ]);

  // not a built-in's
  check("W a raw run of another model → null", presetFromRow(rawRow("kwaivgi/kling-v3.0-pro/image-to-video", "video", { prompt: "x" })), null);
  const noStamp = rawRow(WAN_ID, "video", wanInputs([]));
  check("W a Wan run no workflow made (no params.workflow) → null (the Models page's)", presetFromRow({ ...noStamp, params: { ...noStamp.params, workflow: undefined } }), null);
  check("W the stamp's slug names a built-in → that one", presetFromRow(rawRow("kwaivgi/kling-v3.0-pro/image-to-video", "video", { video_url: CLIP, resolution: "720p" }, {
    workflow: { runId: RUN_ID, stepId: "s", key: "upscale", attempt: 1, slug: "builtin:upscale" },
  }))?.workflow, "builtin:upscale");
}

// ── D. barSnapshotToValues — the four bars ───────────────────────────────────────────────────────────────────────
// Video (useWanVideo snapshot()): ui.clip.url → clip · ui.characters[i] + characterIds[i] → characters[i] {characterId,
//   refAssets (the slots' versions ≠ ★), outfitId (absent = the character's default, null = none)} · ui.background.url →
//   backgroundId · ui.props[].slot + label → props · ui.goal → notes · ui.user → extra · ui.describe → describe ·
//   geminiEnabled → analyze · settings.resolution / duration / ratio / audio / seed → the same keys · promptOverride.
// Image (useSwapImage snapshot()): canvasUrl → photo · characterId · refAssets (the picks only) · outfitId · extraUrls →
//   extras · task · steps · batch · seed.
// Upscale (useUpscale snapshot()): url → source (a finished video's file or an upload) · characterId → characterId ·
//   resolution (sourceId — the row — has no input: no raw node reads a row).
// Carousel (useCarousel's CarouselLaunch): photoUrl → photo · characterId · faceAssetId (★ default = none) · plan.
{
  const video = drops(barSnapshotToValues("video", SNAPS.video, LOOKUPS));
  check("D video + lookups", [video.workflow, video.values], [
    "builtin:video",
    {
      clip: CLIP,
      characters: [{ characterId: ARIA, refAssets: { body: B2 } }],
      backgroundId: W_BEACH,
      props: [PORSCHE],
      notes: "she waves at the end",
      describe: false,
      analyze: true,
      resolution: "480p",
      duration: "auto",
      ratio: "adaptive",
      audio: true,
    },
  ]);
  check("D video: the uploaded face (no saved character) is said", video.dropped, [
    "Person 2 has no saved character — a preset carries people as saved characters, so this one is left out.",
  ]);
  check("D video: passes the Video definition (left to ask: extra, seed, promptOverride)", through("video", video), { ok: true, missing: ["extra", "seed", "promptOverride"] });
  const edited = barSnapshotToValues("video", { ...SNAPS.video, promptOverride: "my prompt", settings: { ...SNAPS.video.settings, seed: 9, duration: 6 } }, LOOKUPS);
  check("D video: a hand edit, a seed, a length", [edited.values.promptOverride, edited.values.seed, edited.values.duration], ["my prompt", 9, 6]);

  const image = drops(barSnapshotToValues("image", SNAPS.image));
  check("D image", [image.workflow, image.values, image.dropped], [
    "builtin:image",
    {
      photo: `${S}/uploads/${USER}/canvas.webp`,
      characterId: ARIA,
      refAssets: { body: B2 },
      outfitId: W_RED,
      extras: [`${S}/uploads/${USER}/x1.png`],
      task: "swap her in",
      steps: 80,
      batch: 1,
    },
    [],
  ]);
  check("D image: passes the Image definition (left to ask: prompt, seed)", through("image", image), { ok: true, missing: ["prompt", "seed"] });

  const upscale = drops(barSnapshotToValues("upscale", SNAPS.upscale));
  check("D upscale: a finished video (the lightbox's Upscale) → its file as source + its character", [upscale.workflow, upscale.values, upscale.dropped], [
    "builtin:upscale",
    { source: `${S}/generations/${USER}/6e0f5c2a-aaaa-4bbb-8ccc-000000000001/output_0.mp4`, characterId: ARIA, resolution: "720p" },
    [],
  ]);
  check("D upscale: passes the Upscale definition (nothing missing)", through("upscale", upscale), { ok: true, missing: [] });
  const upload = barSnapshotToValues("upscale", { ...SNAPS.upscale, sourceId: null, url: `${S}/uploads/${USER}/v.mp4`, characterId: null });
  check("D upscale: an upload → source by URL, no character", upload.values, { source: `${S}/uploads/${USER}/v.mp4`, resolution: "720p" });
  check("D upscale: in run mode the snapshot's values pass", (() => {
    const r = presetValuesFor(DEFS.upscale, upscale.values, { mode: "run" });
    return r.ok;
  })(), true);

  const carousel = drops(barSnapshotToValues("carousel", SNAPS.carousel, LOOKUPS));
  check("D carousel + lookups: the ★ default face is no value", [carousel.workflow, carousel.values], [
    "builtin:carousel",
    { photo: `${S}/uploads/${USER}/p.jpg`, characterId: ARIA, plan: { styles: ["now", "big", "moment", "pro"], perStyle: 2 } },
  ]);
  check("D carousel: passes the Carousel definition (the face left to its default)", through("carousel", carousel), { ok: true, missing: ["faceAssetId"] });
  check("D carousel, no lookups: the face id as sent", barSnapshotToValues("carousel", SNAPS.carousel).values.faceAssetId, F1);

  // every top-level snapshot field is mapped or named as having no input (a new field shows up here)
  const MAPPED: Record<keyof BarSnapshots, string[]> = {
    video: ["ui", "settings", "characterIds", "promptOverride", "geminiEnabled"],
    image: ["canvasUrl", "characterId", "refAssets", "outfitId", "extraUrls", "task", "steps", "batch", "seed"],
    upscale: ["url", "characterId", "resolution"],
    carousel: ["photoUrl", "characterId", "faceAssetId", "plan"],
  };
  for (const mode of ["video", "image", "upscale", "carousel"] as const) {
    const without = SNAPSHOT_FIELDS_WITHOUT_INPUT[mode].filter((f) => !f.includes("."));
    const unknown = Object.keys(SNAPS[mode]).filter((k) => !MAPPED[mode].includes(k) && !without.includes(k));
    check(`D ${mode}: every snapshot field mapped or named`, unknown, []);
  }
  check("D the fields without an input (pinned)", SNAPSHOT_FIELDS_WITHOUT_INPUT, {
    video: [
      "sig", "clipSeconds", "analysis", "analysisSig", "analysisBilled", "needsGemini", "blockers", "label", "duration",
      "resolution", "dims", "ui.characters[].name", "ui.characters[].gender", "ui.characters[].key", "ui.clip.seconds",
      "ui.clip.width", "ui.clip.height", "ui.clip.originalUrl", "ui.clip.trimStart", "ui.props[].key",
    ],
    image: ["characterName", "canvasPreview", "clothingUrl", "refs", "refAssetIds", "megapixels", "usd", "usdTotal", "etaSeconds", "blockers"],
    upscale: ["sourceId", "name", "seconds", "width", "height", "preview", "usd", "blockers"],
    carousel: ["photoPreview", "characterName"],
  });
}

// ── E. export → import ───────────────────────────────────────────────────────────────────────────────────────────
const REGISTRY = {} as NodeRegistry;
const seen: unknown[] = [];
const fakeValidate: ValidateFn = (def) => {
  seen.push(def);
  return { ok: true, order: ((def as WorkflowDefinition).steps ?? []).map((s) => s.key), definition: def as WorkflowDefinition };
};
{
  const NOW = new Date("2026-10-07T09:00:00.000Z");
  const custom = {
    id: "0e000000-0000-4000-8000-000000000001",
    user_id: USER,
    values: { clip: CLIP },
    name: "Trending → Video",
    slug: "trending-video",
    version: 3,
    description: "a trending clip, my character",
    inputs: [
      { key: "clip", type: "video", widget: "clip", required: true, default: CLIP, id: "x" },
      { key: "who", type: "character", widget: "character", default: ARIA },
      { key: "resolution", type: "select", widget: "cells", options: ["480p", "720p"], default: "720p" },
      { key: "plan", type: "json", widget: "plan", default: { styles: ["now"], perStyle: 1 } },
    ],
    steps: [{ key: "video", kind: "core.wan", with: { clip: "$inputs.clip", model: "google/gemini-3.8-flash" }, values: { a: 1 } }],
    outputs: [{ key: "video", from: "$steps.video.outputs.video", generationId: "y" }],
  } as unknown as WorkflowDefinition;
  const file = exportWorkflow(custom, NOW);
  check("E export: the envelope", [file.schema, file.app, file.exportedAt], [1, "realstagram", "2026-10-07T09:00:00.000Z"]);
  check("E export: no ids, no values at any level; the slug and the version kept", file.definition, {
    name: "Trending → Video",
    slug: "trending-video",
    version: 3,
    description: "a trending clip, my character",
    inputs: [
      { key: "clip", type: "video", widget: "clip", required: true },
      { key: "who", type: "character", widget: "character" },
      { key: "resolution", type: "select", widget: "cells", options: ["480p", "720p"], default: "720p" },
      { key: "plan", type: "json", widget: "plan", default: { styles: ["now"], perStyle: 1 } },
    ],
    steps: [{ key: "video", kind: "core.wan", with: { clip: "$inputs.clip", model: "google/gemini-3.8-flash" } }],
    outputs: [{ key: "video", from: "$steps.video.outputs.video" }],
  });
  check("E export: the definition parses (strict)", WorkflowDefinitionSchema.safeParse(file.definition).success, true);
  check("E export: the input is untouched", (custom as unknown as { values: unknown }).values, { clip: CLIP });
  check("E export: exportedAt defaults to now", Math.abs(Date.parse(exportWorkflow(custom).exportedAt) - Date.now()) < 60_000, true);

  for (const [slug, def] of Object.entries(DEFS)) {
    const f = exportWorkflow(def, NOW);
    check(`E export the ${slug} built-in: identical (no picture defaults in it), the slug kept`, [f.definition, f.definition.slug], [def, slug]);
  }

  seen.length = 0;
  const back = importWorkflow(file, REGISTRY, fakeValidate);
  check("E import: the export round-trips (validate called once, on the definition)", [back.ok, seen.length, canon(seen[0]) === canon(file.definition)], [true, 1, true]);
  const fromText = importWorkflow(JSON.stringify(exportWorkflow(V, NOW)), REGISTRY, fakeValidate);
  check("E import: the file's text works too", fromText.ok ? canon(fromText.definition) === canon(V) : false, true);
}

// ── F. refused imports, in words ─────────────────────────────────────────────────────────────────────────────────
{
  const good = exportWorkflow(V, new Date("2026-10-07T09:00:00.000Z"));
  seen.length = 0;
  const refuse = (json: unknown, validate: ValidateFn = fakeValidate): ValidationResult => importWorkflow(json, REGISTRY, validate);
  const wrongApp = refuse({ ...good, app: "comfyui" });
  check("F app wrong: refused, the path, the words; nothing validated", [wrongApp.ok, wrongApp.ok ? null : words(wrongApp.errors), wrongApp.ok ? null : wrongApp.errors[0].message, seen.length], [
    false,
    ["app"],
    'This file comes from "comfyui", not Realstagram — only a Realstagram workflow export can be imported.',
    0,
  ]);
  const noApp = refuse({ schema: 1, definition: V });
  check("F no app", noApp.ok ? null : noApp.errors.map((e) => [e.path, e.message]), [["app", "This file is not a Realstagram workflow export (it names no app)."]]);
  const newer = refuse({ ...good, schema: 2 });
  check("F a newer schema", newer.ok ? null : newer.errors.map((e) => [e.path, e.message]), [["schema", "This export is schema 2, from a newer Realstagram — this one reads schema 1."]]);
  const both = refuse({ app: "x", schema: "1" });
  check("F every problem at once", both.ok ? null : words(both.errors), ["app", "schema", "definition"]);
  check("F no definition: the words", (() => {
    const r = refuse({ schema: 1, app: "realstagram" });
    return r.ok ? null : r.errors.map((e) => [e.path, e.message]);
  })(), [["definition", "The file holds no workflow definition."]]);
  check("F not JSON", (() => {
    const r = refuse("{ nope");
    return r.ok ? null : r.errors.map((e) => [e.path, e.message]);
  })(), [["", "The file is not JSON — import a file made by Export in Realstagram."]]);
  check("F not an object", (() => {
    const r = refuse([good]);
    return r.ok ? null : words(r.errors);
  })(), [""]);
  check("F nothing validated for a bad file", seen.length, 0);
  const invalid = refuse(good, () => ({ ok: false, errors: [{ path: "steps[0].with.clip", message: "unknown reference" }, { path: "", message: "not an object" }] }));
  check("F the validator's paths come back under definition.", invalid.ok ? null : words(invalid.errors), ["definition.steps[0].with.clip", "definition"]);
}

// ── R. run mode — presetValuesFor(def, values, { mode: "run" }) (the MCP's / the routes' run inputs) ─────────────
{
  const RUN = { mode: "run" } as const;
  const OWN_FACE = `${S}/generations/${USER}/6e0f5c2a-aaaa-4bbb-8ccc-000000000009/output_0.png`;
  const OWN_OUTFIT = `${S}/uploads/${USER}/my-dress.jpg`;
  const base = { clip: CLIP, characters: [{ characterId: ARIA, refAssets: { face: OWN_FACE, body: B2 }, outfitId: OWN_OUTFIT }] };
  const run = presetValuesFor(V, base, RUN);
  check("R run: an own-storage URL in characters[0].refAssets.face and in outfitId is taken", run.ok ? run.values.characters : words(run.errors), [
    { characterId: ARIA, refAssets: { face: OWN_FACE, body: B2 }, outfitId: OWN_OUTFIT },
  ]);
  check("R run: ok, missing = the optional inputs left empty", run.ok ? run.missing : null, ["backgroundId", "props", "notes", "extra", "seed", "promptOverride"]);
  const bg = presetValuesFor(V, { ...base, backgroundId: `${S}/wardrobe/${USER}/background/beach.jpg` }, RUN);
  check("R run: an own-storage URL as backgroundId", bg.ok ? bg.values.backgroundId : words(bg.errors), `${S}/wardrobe/${USER}/background/beach.jpg`);
  const imgRun = presetValuesFor(DEFS.image, { photo: `${S}/uploads/${USER}/canvas.webp`, characterId: ARIA, outfitId: OWN_OUTFIT, refAssets: { face: OWN_FACE } }, RUN);
  check("R run: Image's outfitId and refAssets take own-storage URLs", imgRun.ok ? [imgRun.values.outfitId, imgRun.values.refAssets] : words(imgRun.errors), [OWN_OUTFIT, { face: OWN_FACE }]);
  check("R run: ids still taken (lowercased)", (() => {
    const r = presetValuesFor(V, { clip: CLIP, characters: [{ characterId: ARIA.toUpperCase(), refAssets: { face: F2.toUpperCase() } }] }, RUN);
    return r.ok ? r.values.characters : words(r.errors);
  })(), [{ characterId: ARIA, refAssets: { face: F2 } }]);

  const foreign = presetValuesFor(V, { clip: CLIP, characters: [{ characterId: ARIA, refAssets: { face: "https://example.com/face.jpg" } }] }, RUN);
  check("R run: a foreign URL refused — the path, the loose file's words", foreign.ok ? null : foreign.errors.map((e) => [e.path, e.message]), [
    ["values.characters[0].refAssets.face", "This file must be on our storage (an upload, a finished generation, a wardrobe or character picture)."],
  ]);
  said.push(...(foreign.ok ? [] : foreign.errors.map((e) => e.message)));
  const blob = presetValuesFor(V, { clip: CLIP, characters: [{ characterId: ARIA }], backgroundId: "blob:https://www.realstagram.ai/7" }, RUN);
  check("R run: a blob URL refused in the same words", blob.ok ? null : blob.errors.map((e) => [e.path, e.message]), [
    ["values.backgroundId", "This file is still only in this browser (its upload did not finish) — a preset keeps files on our storage."],
  ]);
  const data = presetValuesFor(DEFS.image, { photo: `${S}/uploads/${USER}/canvas.webp`, characterId: ARIA, outfitId: "data:image/png;base64,AAAA" }, RUN);
  check("R run: a data: URI refused", data.ok ? null : words(data.errors), ["values.outfitId"]);
  const word = presetValuesFor(DEFS.image, { photo: `${S}/uploads/${USER}/canvas.webp`, characterId: "Aria" }, RUN);
  check("R run: a word in an asset input is still no id", word.ok ? null : word.errors.map((e) => e.message), ['Not an id: "Aria".']);

  const noClip = { characters: [{ characterId: ARIA }] };
  const runNoClip = presetValuesFor(V, noClip, RUN);
  check("R run: a missing required clip is an error — the path names the input, the words say required", runNoClip.ok ? null : runNoClip.errors.map((e) => [e.path, e.message]), [
    ["values.clip", "Clip (clip) is required — a run needs a value for it."],
  ]);
  const presetNoClip = presetValuesFor(V, noClip);
  check("R preset: the same values are ok — the clip only in missing", presetNoClip.ok ? [presetNoClip.missing.includes("clip"), presetNoClip.missing.includes("characters")] : null, [true, false]);
  const runEmpty = presetValuesFor(DEFS.carousel, {}, RUN);
  check("R run: every required input named (Carousel: photo, characterId); the plan's default fills", runEmpty.ok ? null : words(runEmpty.errors), ["values.photo", "values.characterId"]);
  const withDefault = presetValuesFor({ inputs: [{ key: "res", type: "select", options: ["720p", "1080p"], required: true, default: "720p" }] as InputSpec[] }, {}, RUN);
  check("R run: a required input with a default is no error", withDefault.ok ? withDefault.values : null, { res: "720p" });
  const mixed = presetValuesFor(V, { clipUrl: CLIP, resolution: "4k", characters: [{ characterId: ARIA }] }, RUN);
  check("R run: unknown keys, types and required — all at once", mixed.ok ? null : words(mixed.errors), ["values.clipUrl", "values.clip", "values.resolution"]);
  check("R run: maxItems as in preset mode", (() => {
    const r = presetValuesFor(V, { clip: CLIP, characters: [1, 2, 3, 4].map(() => ({ characterId: ARIA })) }, RUN);
    return r.ok ? null : words(r.errors);
  })(), ["values.characters"]);

  const presetUrl = presetValuesFor(V, { characters: [{ characterId: ARIA, refAssets: { face: OWN_FACE } }] });
  check("R preset: still refuses a URL in an asset-backed input", presetUrl.ok ? null : presetUrl.errors.map((e) => [e.path, e.message]), [
    ["values.characters[0].refAssets.face", "This picture is saved by its id, not a URL — it is resolved when the preset runs, so a deleted one refuses."],
  ]);
  check("R preset: { mode: \"preset\" } and no options answer the same", [canon(presetValuesFor(V, base, { mode: "preset" })) === canon(presetValuesFor(V, base)), canon(presetValuesFor(V, noClip, { mode: "preset" })) === canon(presetNoClip), presetNoClip.ok], [true, true, true]);
  for (const r of [runNoClip, runEmpty, mixed, blob, data]) if (!r.ok) words(r.errors);
}

// ── G. no provider named ─────────────────────────────────────────────────────────────────────────────────────────
check("G every word said (errors + dropped) collected", said.length > 30, true);
check("G no provider named in any of them", said.filter((s) => /atlas|openrouter|runpod/i.test(s)), []);

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
