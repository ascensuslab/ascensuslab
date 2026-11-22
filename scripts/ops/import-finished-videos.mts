// Import videos that were made OUTSIDE the app (by hand, on Atlas) as ordinary finished jobs, so the team sees them in
// History and the Feed with every picture and prompt that made them, and their source reels show as done.
//
//   npx tsx scripts/ops/import-finished-videos.mts <manifest.json> [--dry | --apply | --marks] [--only <reel>[,<reel>]]
//
// --dry (default) writes nothing: it prints what would be written and saves the full plan next to the manifest
// (import-plan.json). --apply uploads to R2, writes the rows and marks the reels done; --marks only marks them done. Every id is derived from the batch + reel, so a second
// --apply updates the same rows and overwrites the same storage keys instead of making duplicates.
//
// What one import makes (the same shape the app's own Wan batches have, so History, the Feed and the done marks read it
// with no new code):
//   workflow_runs   one parent (the batch: "Anna · walking reels") + one child per video (item_index = its place)
//   workflow_steps  per child: keyframe → swap → outfit → fixes → video, each with the files that went in, the prompt
//                   and the picture or video that came out (History › run › steps shows them)
//   generations     one per video (the Feed's row), params.workflow → its run, params.run → model, prompt, refs
//   source_marks    the reel marked done for the character, run_id = the video's run (reel → everything made from it)
//   R2              originals as they are (no re-encode): characters/<account>/<character>/videos/<gen>/output_0.mp4,
//                   …/imports/<batch>/<reel>/<step>.png, …/imports/<batch>/refs/<name>.png
//
// Env (from .env.local, never printed): NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, R2_ENDPOINT,
// CLOUDFLARE_R2_ACCESS_KEY_ID, CLOUDFLARE_R2_SECRET_ACCESS_KEY, R2_BUCKET, the storage host.
//
// The manifest reader (readAnnaManifest) is the one source-specific part: a later import of another hand-made batch
// adds its own reader that returns the same ImportPlan.
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, basename, extname } from "node:path";

// ── env ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// .env.local values can carry an inline comment after the value: keep the first token of an unquoted value
function loadEnv(file: string): void {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (!m || process.env[m[1]] !== undefined) continue;
    let v = m[2].trim();
    const q = /^(["'])(.*)\1$/.exec(v);
    v = q ? q[2] : v.split(/\s+#/)[0].trim();
    process.env[m[1]] = v;
  }
}
loadEnv(join(process.cwd(), ".env.local"));

// ── the plan ─────────────────────────────────────────────────────────────────────────────────────────────────────
type FileRef = { file?: string; url?: string; label: string };
type PictureStep = {
  key: string;
  title: string;
  model: string;
  prompt: string | null;
  /** what went in, in the order the model got them */
  inputs: FileRef[];
  output: string;
  pid: string | null;
  at: string | null;
};
type VideoStep = {
  model: string;
  prompt: string;
  /** @Image1… then @Video1 */
  refers: FileRef[];
  duration: number;
  resolution: string;
  pid: string;
  file: string;
  /** what Atlas charged for this video (the price list's tier × seconds) */
  usd: number;
  /** "720P · $0.126 /s × 6 s · $0.76" */
  priceText: string;
  priceRow: string;
};
type ImportItem = { index: number; num: number; reel: string; trendingId: string; reelUrl: string | null; pictures: PictureStep[]; video: VideoStep };
type ImportPlan = {
  batch: string;
  name: string;
  accountId: string;
  startedBy: string;
  characterId: string;
  characterName: string;
  items: ImportItem[];
};

const SEEDREAM = "bytedance/seedream-v5.5/edit";
/** Wan 3.0 Prime reference-to-video, the price list on the team key (catalog.snapshot.json, 2026-11) */
const WAN_PRIME_PER_S: Record<string, number> = { "480p": 0.0612, "720p": 0.126, "1080p": 0.252 };
const STEP_TITLES: Record<string, string> = {
  keyframe: "Keyframe from the reel",
  swap: "Swap Anna in",
  outfit: "Outfit",
  fix4: "Fix",
  fix5: "Fix again",
  fix6: "Fix, third pass",
  legFix: "Fix the legs",
  sleeveFix: "Fix the sleeves",
  hairFix: "Fix the hair",
  video: "Video · Wan 3.0 Prime",
};
const PICTURE_KEY: Record<string, string> = {
  keyframe: "keyframe",
  swap: "swap",
  outfit_pass: "outfit",
  fix4: "fix4",
  fix5: "fix5",
  fix6: "fix6",
  leg_fix: "legFix",
  sleeve_fix: "sleeveFix",
  hair_fix: "hairFix",
};

type Obj = Record<string, unknown>;
const readJson = <T,>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

/** the Anna walking batch of 2026-11-20/21 (content desk) → the plan */
function readAnnaManifest(manifestPath: string): ImportPlan {
  const root = dirname(dirname(manifestPath)); // …/2026-11-20-anna
  const content = dirname(root); // …/ASCENSUS-content
  const m = readJson<Obj[]>(manifestPath);
  // the swap prompt ("C + tattoo line") and its references, as a1_jobs.json sent them
  const a1 = readJson<Obj[]>(join(content, "2026-11-20-swap", "a1_jobs.json"))[0];
  const a1p = a1.params as Obj;
  const swapPrompt = String(a1p.prompt);
  const [, faceUrl, bodyUrl, facesUrl] = a1p.reference_images as string[];
  const face: FileRef = { url: faceUrl, label: "Anna · face" };
  const body: FileRef = { url: bodyUrl, label: "Anna · body" };
  const faces: FileRef = { url: facesUrl, label: "Anna · face, other angles" };
  // the garment each outfit pass got (manifest first, else the pass-3 job)
  const pass3 = new Map(readJson<Obj[]>(join(root, "pass3_jobs.json")).map((j) => [String(j.n), j]));

  const items: ImportItem[] = m.map((x, index) => {
    const reel = String(x.reel);
    const reelDir = join(root, "reels", reel);
    const steps = existsSync(join(reelDir, "manifest.json")) ? (readJson<Obj>(join(reelDir, "manifest.json")).steps as Obj[]) : [];
    const stepOf = (name: string) => steps.find((s) => s.step === name) ?? null;
    const outfit = (x.outfit as Obj | null) ?? null;
    const garment = (outfit?.outfit_url as string | null) ?? (pass3.get(reel)?.outfit as string | undefined) ?? null;
    const fixLines = (s: Obj | null) => (s && Array.isArray(s.fix) && s.fix.length ? (s.fix as string[]).join("\n") : null);

    const pics = x.pictures as Record<string, string>;
    const pictures: PictureStep[] = [];
    let prev: string | null = null;
    for (const [name, file] of Object.entries(pics)) {
      const key = PICTURE_KEY[name];
      if (!key) throw new Error(`${reel}: unknown picture "${name}"`);
      let step: PictureStep;
      if (key === "keyframe") {
        step = { key, title: STEP_TITLES.keyframe, model: "", prompt: null, inputs: [{ file: String(x.reel_mp4), label: "Reel" }], output: file, pid: null, at: null };
      } else if (key === "swap") {
        const s = stepOf("seedream_swap");
        step = {
          key, title: STEP_TITLES.swap, model: SEEDREAM, prompt: swapPrompt,
          inputs: [{ file: prev!, label: "Keyframe" }, face, body, faces], output: file,
          pid: (s?.pid as string) ?? null, at: (s?.t as string) ?? null,
        };
      } else if (key === "outfit") {
        const s = stepOf("outfit") ?? stepOf("fix");
        step = {
          key, title: STEP_TITLES.outfit, model: SEEDREAM, prompt: (outfit?.prompt as string) ?? fixLines(s),
          inputs: [{ file: prev!, label: "Swap" }, ...(garment ? [{ url: garment, label: "Outfit" }] : []), face, faces], output: file,
          pid: (s?.pid as string) ?? null, at: (s?.t as string) ?? null,
        };
      } else {
        const s = key === "fix4" ? stepOf("fix2") : null;
        step = {
          key, title: STEP_TITLES[key], model: SEEDREAM, prompt: fixLines(s),
          inputs: [{ file: prev!, label: "Picture before" }, face, faces, body], output: file,
          pid: (s?.pid as string) ?? null, at: (s?.t as string) ?? null,
        };
      }
      pictures.push(step);
      prev = file;
    }
    if (prev !== x.final_picture) throw new Error(`${reel}: the last picture is not the final picture`);

    const vj = x.video_job as Obj;
    const res = String(vj.resolution);
    const perS = WAN_PRIME_PER_S[res];
    if (perS === undefined) throw new Error(`${reel}: no price for ${res}`);
    const usd = Math.round(perS * Number(vj.duration) * 10000) / 10000;
    return {
      index,
      num: Number(x.num),
      reel,
      trendingId: String(x.trending_id),
      reelUrl: null, // filled from trending_items (the reel as the app already stores it)
      pictures,
      video: {
        model: String(vj.model),
        prompt: String(vj.prompt),
        refers: [{ file: String(x.final_picture), label: "Final picture" }, face, faces, { file: String(x.reel_mp4), label: "Reel" }],
        duration: Number(vj.duration),
        resolution: String(vj.resolution),
        pid: String(vj.atlas_prediction_id),
        file: String(x.video),
        usd,
        priceRow: res.toUpperCase(),
        priceText: `${res.toUpperCase()} · $${perS} /s × ${Number(vj.duration)} s · $${usd.toFixed(2)}`,
      },
    };
  });

  return {
    batch: "anna-walking-2026-11-20",
    name: "Anna · walking reels",
    accountId: "561c2781-1ac1-4914-8501-82ccb4669f37", // the team
    startedBy: "57ca70db-0fd8-4c77-aaf6-28ac44cef6bb", // admin (Daniel)
    characterId: String(m[0].character_id),
    characterName: "Anna Lush",
    items,
  };
}

// ── ids and keys ─────────────────────────────────────────────────────────────────────────────────────────────────
/** a stable uuid for (batch, parts…): the same import always writes the same rows */
function idOf(...parts: string[]): string {
  const h = createHash("sha1").update(parts.join("\u0000")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 0x3) | 0x8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]/g, "_");
const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".mp4": "video/mp4" };
const typeOf = (p: string) => {
  const t = TYPES[extname(new URL(p, "file:///").pathname).toLowerCase()];
  if (!t) throw new Error(`no media type for ${p}`);
  return t;
};

// ── rows (pure: the plan + the uploaded URLs → what goes in the tables) ──────────────────────────────────────────
type Uploads = { url(f: FileRef): string };
const STEP_ORDER = ["keyframe", "swap", "outfit", "fix4", "fix5", "fix6", "legFix", "sleeveFix", "hairFix", "video"];

function definitionOf(plan: ImportPlan): Obj {
  return {
    name: plan.name,
    slug: `import-${plan.batch}`,
    description: "Made outside the app (Atlas, by hand) and imported as finished jobs.",
    inputs: [{ key: "clip", type: "video", label: "Reel" }],
    steps: STEP_ORDER.map((key) => ({ key, kind: key === "keyframe" ? "script" : "model", title: STEP_TITLES[key], with: {} })),
    outputs: [{ key: "video", from: "$steps.video.video", type: "video" }],
  };
}

function rowsOf(plan: ImportPlan, up: Uploads, now: Date) {
  const parentId = idOf(plan.batch, "run");
  const base = now.getTime();
  const at = (ms: number) => new Date(ms).toISOString();
  const imported = { batch: plan.batch, at: now.toISOString(), how: "scripts/ops/import-finished-videos.mts" };
  const runs: Obj[] = [];
  const steps: Obj[] = [];
  const gens: Obj[] = [];
  const marks: Obj[] = [];
  const outputs: Obj[] = [];

  for (const it of plan.items) {
    const i = it.index;
    const runId = idOf(plan.batch, it.reel, "run");
    const genId = idOf(plan.batch, it.reel, "video");
    // the Feed is newest first: #1 on top
    const t = at(base - i * 1000);
    const videoUrl = up.url({ file: it.video.file, label: "video" });
    const refers = it.video.refers.map((r) => ({ url: up.url(r), type: typeOf(r.file ?? r.url!).startsWith("video/") ? "video" : "image", label: r.label }));
    const videoInputs = {
      model: it.video.model,
      prompt: it.video.prompt,
      refers: refers.map(({ url, type }) => ({ url, type })),
      duration: it.video.duration,
      resolution: it.video.resolution,
    };

    for (const p of it.pictures) {
      const ins: Obj = p.key === "keyframe" ? { video: up.url(p.inputs[0]) } : { model: p.model, images: p.inputs.map((f) => up.url(f)), ...(p.prompt ? { prompt: p.prompt } : {}) };
      steps.push({
        id: idOf(plan.batch, it.reel, "step", p.key), run_id: runId, user_id: plan.accountId, key: p.key, kind: p.key === "keyframe" ? "script" : "model",
        map_index: null, status: "done", attempt: 1, inputs: ins,
        outputs: { image: up.url({ file: p.output, label: p.key }), ...(p.pid ? { atlasPredictionId: p.pid } : {}) },
        generation_id: null, generation_ids: null, usd: 0, started_at: p.at, finished_at: p.at, created_at: t,
      });
    }
    const videoStepId = idOf(plan.batch, it.reel, "step", "video");
    steps.push({
      id: videoStepId, run_id: runId, user_id: plan.accountId, key: "video", kind: "model", map_index: null, status: "done", attempt: 1,
      inputs: videoInputs, outputs: { video: videoUrl, url: videoUrl, urls: [videoUrl], usd: it.video.usd, atlasPredictionId: it.video.pid },
      generation_id: genId, generation_ids: null, usd: 0, started_at: null, finished_at: null, created_at: t,
    });

    runs.push({
      id: runId, user_id: plan.accountId, started_by: plan.startedBy, workflow_id: null, workflow_slug: `import:${plan.batch}`, workflow_version: 1,
      definition: definitionOf(plan), parent_run_id: parentId, item_index: i,
      inputs: { clip: it.reelUrl, characterId: plan.characterId, model: it.video.model },
      items: null, concurrency: 1, status: "done", outputs: { video: videoUrl },
      error: null, cost: { llmUsd: 0, paidUsd: it.video.usd, estimatedUsd: it.video.usd },
      counts: { done: it.pictures.length + 1, steps: it.pictures.length + 1, failed: 0, pending: 0, running: 0, skipped: 0 },
      params: { source: "import", imported, label: `#${String(it.num).padStart(3, "0")} ${it.reel}`, reel: it.reel, trendingId: it.trendingId, characterId: plan.characterId },
      created_at: t, started_at: t, finished_at: t, updated_at: t,
    });
    outputs.push({ video: videoUrl });

    gens.push({
      id: genId, user_id: plan.accountId, started_by: plan.startedBy, status: "completed", endpoint: "atlas",
      provider_job_id: `atlas:${it.video.pid}`, model: it.video.model, mode: "model",
      prompt: `[video] Wan-3.0-Prime Reference-to-video · ${plan.characterName} · ${it.video.prompt}`,
      params: {
        run: {
          kind: "video", name: "Wan-3.0-Prime Reference-to-video", note: null, task: "video-to-video", model: it.video.model,
          endpoint: "generateVideo", resultPath: "prediction", inputs: videoInputs, sent: videoInputs,
          // the Feed reads a model run only with its estimate (readRunParams)
          estimate: { usd: it.video.usd, row: it.video.priceRow, unit: "/s", units: it.video.duration, estimated: false, text: it.video.priceText },
          outputs: [{ url: videoUrl, nsfw: false, bytes: statSync(it.video.file).size, contentType: "video/mp4" }],
          characterId: plan.characterId, characterName: plan.characterName,
        },
        workflow: { key: "video", runId, stepId: videoStepId, attempt: 1 },
        references: {
          face: { url: refers[1].url, rule: "picked" },
          props: refers.filter((r) => r.type === "image" && r !== refers[1]).map((r) => ({ url: r.url, label: r.label })),
        },
        characterIds: [plan.characterId],
        trendingId: it.trendingId,
        imported,
        atlasUsd: it.video.usd,
        creditCost: 0,
      },
      image_urls: [videoUrl], error: null, r2_prefix: null, character_id: plan.characterId, batch_id: null,
      created_at: t, completed_at: t,
    });

    marks.push({ trending_id: it.trendingId, character_id: plan.characterId, run_id: runId });
  }

  // the parent describes the items of this pass (an --only pass, then the full one, rewrites it)
  const n = plan.items.length;
  const total = Math.round(plan.items.reduce((s, it) => s + it.video.usd, 0) * 10000) / 10000;
  const parent: Obj = {
    id: parentId, user_id: plan.accountId, started_by: plan.startedBy, workflow_id: null, workflow_slug: `import:${plan.batch}`, workflow_version: 1,
    definition: definitionOf(plan), parent_run_id: null, item_index: null,
    inputs: { characterId: plan.characterId }, items: plan.items.map((it) => ({ clip: it.reelUrl })), concurrency: 1, status: "done",
    outputs: { items: outputs }, error: null, cost: { llmUsd: 0, paidUsd: total, estimatedUsd: total },
    counts: { items: n, itemsDone: n, itemsFailed: 0, itemsQueued: 0, itemsRunning: 0, done: steps.length, steps: steps.length, failed: 0, pending: 0, running: 0, skipped: 0 },
    params: { source: "import", imported, characterId: plan.characterId, note: "Made outside the app and imported" },
    created_at: at(base + 1000), started_at: at(base + 1000), finished_at: at(base + 1000), updated_at: at(base + 1000),
  };
  return { parent, runs, steps, gens, marks };
}

// ── main ─────────────────────────────────────────────────────────────────────────────────────────────────────────
async function main() {
  const args = process.argv.slice(2);
  const manifest = args.find((a) => !a.startsWith("--"));
  if (!manifest) throw new Error("usage: import-finished-videos.mts <manifest.json> [--dry | --apply | --marks] [--only reel,reel]");
  const apply = args.includes("--apply");
  const marksOnly = args.includes("--marks");
  const oi = args.indexOf("--only");
  const only = oi >= 0 ? new Set(args[oi + 1].split(",")) : null;

  const plan = readAnnaManifest(manifest);
  if (only) plan.items = plan.items.filter((it) => only.has(it.reel));

  const { createClient } = await import("@supabase/supabase-js");
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

  // the reel as the app already stores it (trending_items.media[0]) — no second copy
  const { data: trending, error: te } = await admin.from("trending_items").select("id, media").in("id", plan.items.map((it) => it.trendingId));
  if (te) throw new Error(te.message);
  const reelUrlOf = new Map((trending ?? []).map((r) => [String(r.id), String(((r.media as Obj[] | null) ?? [])[0]?.url ?? "")]));
  for (const it of plan.items) {
    const u = reelUrlOf.get(it.trendingId);
    if (!u) throw new Error(`${it.reel}: not in trending_items (or no stored media)`);
    it.reelUrl = u;
  }

  // every file → its storage key (local files under the reel; shared refs once under refs/)
  const { R2_PUBLIC, R2_BUCKET, putBytesToR2, r2Client } = await import("@/lib/r2");
  const { HeadObjectCommand } = await import("@aws-sdk/client-s3");
  const prefix = `characters/${plan.accountId}/${plan.characterId}`;
  const keyOf = new Map<string, string>(); // file path or external url → storage key
  const urlOf = new Map<string, string>(); // file path or external url → final public url
  for (const it of plan.items) {
    for (const p of it.pictures) {
      keyOf.set(p.output, `${prefix}/imports/${safe(plan.batch)}/${safe(it.reel)}/${p.key}${extname(p.output).toLowerCase()}`);
      for (const f of p.inputs) if (f.url && !f.file) keyOf.set(f.url, `${prefix}/imports/${safe(plan.batch)}/refs/${safe(basename(new URL(f.url).pathname))}`);
    }
    keyOf.set(it.video.file, `${prefix}/videos/${idOf(plan.batch, it.reel, "video")}/output_0.mp4`);
    for (const r of it.video.refers) if (r.url && !r.file) keyOf.set(r.url, `${prefix}/imports/${safe(plan.batch)}/refs/${safe(basename(new URL(r.url).pathname))}`);
    // the reel: the app's own copy
    urlOf.set(String(it.video.refers.find((r) => r.label === "Reel")?.file), it.reelUrl!);
    urlOf.set(it.pictures[0].inputs[0].file!, it.reelUrl!);
  }
  // a file already in our storage (a Library garment) is used where it is
  for (const src of [...keyOf.keys()]) if (src.startsWith(`${R2_PUBLIC()}/`)) {
    keyOf.delete(src);
    urlOf.set(src, src);
  }
  for (const [src, key] of keyOf) urlOf.set(src, `${R2_PUBLIC()}/${key}`);
  const up: Uploads = {
    url(f) {
      const u = urlOf.get(f.file ?? f.url ?? "");
      if (!u) throw new Error(`no storage url for ${f.label}: ${f.file ?? f.url}`);
      return u;
    },
  };

  const rows = rowsOf(plan, up, new Date());
  const local = [...keyOf.keys()].filter((k) => !/^https?:/.test(k));
  const bytes = local.reduce((s, f) => s + statSync(f).size, 0);
  const summary = {
    items: plan.items.length,
    runs: 1 + rows.runs.length,
    steps: rows.steps.length,
    generations: rows.gens.length,
    doneMarks: rows.marks.length,
    uploads: { files: keyOf.size, localFiles: local.length, externalRefs: keyOf.size - local.length, megabytes: Math.round(bytes / 1e6) },
  };
  writeFileSync(join(dirname(manifest), "import-plan.json"), JSON.stringify({ summary, keys: Object.fromEntries(keyOf), ...rows }, null, 1));
  console.log(JSON.stringify(summary, null, 1));
  // the done marks: the app's own mark_done (our source_marks row with run_id = the video's run, + the agency's done-by)
  const markReels = async () => {
    const { markDone } = await import("@/lib/mcp/tools/trending");
    const { dbMarks } = await import("@/lib/trending/marks");
    const { getSource } = await import("@/lib/trending/source");
    const { copyItemMedia } = await import("@/lib/trending/copy");
    const marks = dbMarks(admin, { by: plan.startedBy });
    const agency: Record<string, number> = {};
    for (const m of rows.marks) {
      const r = await markDone({ source: getSource, copy: copyItemMedia }, marks, plan.accountId, { source: { trending_id: String(m.trending_id) }, character_id: String(m.character_id), run_id: String(m.run_id) }, false);
      const a = String(((r as Obj).agency as Obj | undefined)?.result ?? "none");
      agency[a] = (agency[a] ?? 0) + 1;
    }
    console.log(`marked done: ${rows.marks.length} (agency done-by: ${JSON.stringify(agency)})`);
  };
  if (marksOnly) {
    await markReels();
    return;
  }
  if (!apply) {
    console.log(`dry run: nothing written. The full plan: ${join(dirname(manifest), "import-plan.json")}`);
    return;
  }

  // 1. storage: originals as they are
  let done = 0;
  const entries = [...keyOf.entries()];
  // a rerun skips what is already stored whole (a local file of the same size; an external ref that exists)
  const stored = async (key: string): Promise<number | null> => {
    try {
      const h = await r2Client().send(new HeadObjectCommand({ Bucket: R2_BUCKET(), Key: key }));
      return Number(h.ContentLength ?? -1);
    } catch {
      return null;
    }
  };
  let skipped = 0;
  const put = async ([src, key]: [string, string]) => {
    const have = await stored(key);
    if (have !== null && (/^https?:/.test(src) || have === statSync(src).size)) {
      skipped++;
      done++;
      return;
    }
    let body: Buffer;
    let type: string;
    if (/^https?:/.test(src)) {
      const res = await fetch(src);
      if (!res.ok) throw new Error(`fetch ${src}: ${res.status}`);
      body = Buffer.from(await res.arrayBuffer());
      type = typeOf(src);
    } else {
      body = readFileSync(src);
      type = typeOf(src);
    }
    await putBytesToR2(key, body, type);
    if (++done % 25 === 0) console.log(`uploaded ${done}/${entries.length}`);
  };
  for (let i = 0; i < entries.length; i += 6) await Promise.all(entries.slice(i, i + 6).map(put));
  console.log(`uploaded ${done}/${entries.length} (${skipped} already stored)`);

  // 2. rows: parent → children → steps → generations (upserts on the stable ids)
  const upsert = async (table: string, list: Obj[]) => {
    for (let i = 0; i < list.length; i += 100) {
      const { error } = await admin.from(table).upsert(list.slice(i, i + 100), { onConflict: "id" });
      if (error) throw new Error(`${table}: ${error.message}`);
    }
  };
  await upsert("workflow_runs", [rows.parent]);
  await upsert("workflow_runs", rows.runs);
  await upsert("workflow_steps", rows.steps);
  await upsert("generations", rows.gens);
  console.log("rows written");
  await markReels();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
