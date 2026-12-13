// SH1 (2026-12-13): which of a character's generations were made to BUILD her sheet — to hide them from her page's
// Generations grid only (src/lib/sheetBuilds.ts). Nothing is deleted, moved or rewritten: --go only ADDS generation ids to
// characters.settings.sheet_builds.hidden (an id the owner showed again by hand is never re-added); every other settings
// key is written back as stored. The Feed, the Library, Saved and storage are untouched.
//   npx tsx scripts/references/hide-sheet-gens.mts --dry-run [--only Katzu]            lists, per character, what would be
//        hidden and why; writes nothing to the Lab (its plan goes to scripts/references/out/hide-sheet-gens.json, git-ignored,
//        which the dev preview /dev/sheet-gens reads)
//   npx tsx scripts/references/hide-sheet-gens.mts --go [--only Katzu]                 on the owner's word, after the dry run
// Only her VISIBLE generations count (what her grid shows: MadeWith's finalGenerationsOf rule). A generation is a sheet
// build when:
//   (a) its output IS one of her sheet's files: the same URL as a character_assets row (url / nobg_url), a template
//       (characters.templates) or a 360° video (characters.turn.videos url / poster / h264) — or the same bytes (her file's
//       size matches the output's recorded size, then the two R2 ETags (MD5) match; a HEAD, no download);
//   (b) its workflow run or its own id is in the sheet-building logs (scripts/references/history/sheet-build-runs-2026-12.txt,
//       taken from the agents' runs.txt / result.json logs; ids inside a source or reference URL were left out);
//   (r) a try of the same sheet view: the same prompt words (after the "[image] Model · Name ·" head) as an (a) / (b)
//       generation of hers, made within 3 days of it — the rejected tries (t1 / t2, a / b) of a linked one.
//   (s) the same sitting (Adam, 2026-12-13: every generation that built the sheet is hidden): her visible picture edits
//       made on a sheet-building day (one with any (a) / (b) / (r) hit, ± 1 day) whose FULL prompt (params.run.inputs.prompt,
//       the row's prompt column is cut short) reads like a sheet view (SHEET_WORDS: grey studio, white string bikini,
//       angle words…) or that were made within 30 minutes of a linked one — never one with a content engine's words
//       (CONTENT_WORDS: Character swap, its depth maps, the Carousel) — real content (beach, car, room, outfits) never.
// Not sheet builds, left on her page: the 2026-12-07 "clay" videos (a trend reel turned into a matte grey 3D version,
// the motion source of a clay-to-live-action remake — content tests, not the sheet, the 360° template or a mannequin).
// Reads .env.local itself; values are never printed. Retired characters (settings.retired) are skipped.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

const ROOT = resolve(import.meta.dirname, "../..");
const TEAM = "561c2781-1ac1-4914-8501-82ccb4669f37";
const RUNS_FILE = resolve(ROOT, "scripts/references/history/sheet-build-runs-2026-12.txt");
const OUT_DIR = resolve(ROOT, "scripts/references/out");
const OUT_FILE = resolve(OUT_DIR, "hide-sheet-gens.json");
const DAY = 86_400_000;
const RULE_DAYS = 3;
/** a sheet view's prompt words ((s)) */
const SHEET_WORDS = /plain (light )?grey background|grey studio|seamless (light )?grey|studio portrait|reference (sheet|photo)|character sheet|front view|left profile|right profile|three-quarter|bust-up|knee-up|full-body (photo|portrait)|eyes (to the|down)|image 1 is the photograph to edit|re-render this|a new studio photo|clothes grey|no face|fitting photo|white (triangle |string )*bikini/i;
// (not "a single photo from the same photoshoot": the Carousel engine's words — content, not a sheet)
/** the content engines' words (Character swap, its depth maps, the Carousel): never a sheet view */
const CONTENT_WORDS = /^use the woman from the reference images|depth map|same photoshoot|swap the girl|replace the (person|woman|girl)|character swap|2x2 grid/i;
/** a picture edit this close to a linked sheet build of hers is a try of the same sitting */
const BURST_MS = 30 * 60_000;
const EDIT_MODEL = /edit|image-edit|seedream|nano-banana|gpt-image|grok-imagine/i;

for (const line of readFileSync(resolve(ROOT, ".env.local"), "utf8").split("\n")) {
  const m = /^([A-Z0-9_]+)=([^#\n]*)/.exec(line);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^"|"$/g, "").split(/\s/)[0];
}
const go = process.argv.includes("--go");
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
if (!go && !process.argv.includes("--dry-run")) { console.error("say --dry-run or --go"); process.exit(2); }

const { rowToJob } = await import("@/lib/jobs");
const { feedJobsOf } = await import("@/components/feed/feedItems");
const { cleanTryStepOf } = await import("@/lib/outfitClean/keptTag");
const { isOutfitExtraction } = await import("@/lib/studio/outfitExtraction");
const { madeWithRows } = await import("@/lib/characterRowsServer");
const { readSheetBuilds, addSheetBuilds, settingsWithSheetBuilds } = await import("@/lib/sheetBuilds");
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

type Row = { id: string; run_id: string | null; created_at: string; status: string; model: string | null; prompt: string | null; params: Record<string, unknown> | null; image_urls: unknown };
type Out = { url: string; bytes: number | null };
type Why = "a-url" | "a-bytes" | "b-log" | "r-prompt" | "s-sitting";

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const bare = (u: string) => u.split(/[?#]/)[0];
function outputsOf(r: Row): Out[] {
  const by = new Map<string, Out>();
  const run = isObj(r.params?.run) ? (r.params!.run as Record<string, unknown>) : null;
  for (const o of Array.isArray(run?.outputs) ? (run!.outputs as unknown[]) : []) {
    if (isObj(o) && typeof o.url === "string") by.set(bare(o.url), { url: bare(o.url), bytes: typeof o.bytes === "number" ? o.bytes : null });
  }
  for (const u of Array.isArray(r.image_urls) ? r.image_urls : []) if (typeof u === "string" && !by.has(bare(u))) by.set(bare(u), { url: bare(u), bytes: null });
  return [...by.values()];
}
/** the prompt's words without the "[image] Model · Name · " head */
const wordsOf = (p: string | null) => (p ?? "").replace(/^\[(image|video)\][^·]*·[^·]*·\s*/, "").trim().replace(/\s+/g, " ");
/** the whole prompt the engine got (params.run.inputs.prompt), else the row's (cut short) prompt words */
function fullWordsOf(r: Row): string {
  const run = isObj(r.params?.run) ? (r.params!.run as Record<string, unknown>) : null;
  const p = isObj(run?.inputs) ? (run!.inputs as Record<string, unknown>).prompt : null;
  return typeof p === "string" && p.trim() ? p.trim().replace(/\s+/g, " ") : wordsOf(r.prompt);
}

async function head(url: string): Promise<{ len: number | null; etag: string | null }> {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { method: "HEAD" });
      if (!res.ok) return { len: null, etag: null };
      const len = Number(res.headers.get("content-length"));
      return { len: Number.isFinite(len) && len > 0 ? len : null, etag: res.headers.get("etag")?.replace(/^W\//, "").replace(/"/g, "") ?? null };
    } catch {
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  return { len: null, etag: null };
}
async function pool<T, U>(items: readonly T[], n: number, f: (x: T) => Promise<U>): Promise<U[]> {
  const out: U[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await f(items[k]); } }));
  return out;
}

// (b) the logs' ids (full, or 8-hex prefixes)
const logIds = readFileSync(RUNS_FILE, "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(/\s+/)[0].toLowerCase());
const logFull = new Set(logIds.filter((x) => x.length === 36));
const logShort = new Set(logIds.filter((x) => x.length === 8));
const inLog = (id: string | null) => !!id && (logFull.has(id) || logShort.has(id.slice(0, 8)));

const { data: chars, error: ce } = await admin.from("characters").select("id, name, settings, templates, turn").eq("user_id", TEAM).order("created_at");
if (ce || !chars) throw new Error("characters could not be read: " + ce?.message);
const plan: Record<string, { name: string; hide: { id: string; why: Why; at: string; prompt?: string }[] }> = {};
let failed = 0;

for (const c of chars) {
  if (only && only.toLowerCase() !== c.name.toLowerCase()) continue;
  if (isObj(c.settings) && c.settings.retired === true) { console.log(`\n${c.name} (${c.id.slice(0, 8)}): retired — skipped`); continue; }
  // her visible generations (the grid's rule)
  const rows: Row[] = [];
  for (let at: string | null = null; ; ) {
    let q = madeWithRows(admin, TEAM, c.id, "id, provider_job_id, status, prompt, mode, model, params, image_urls, error, created_at, completed_at, character_id, run_id");
    if (at) q = q.lt("created_at", at);
    const { data, error } = await q.order("created_at", { ascending: false }).limit(500);
    if (error) throw new Error(`${c.name}: rows could not be read: ${error.message}`);
    rows.push(...(data as unknown as Row[]));
    if (data.length < 500) break;
    at = (data[data.length - 1] as unknown as Row).created_at;
  }
  const finals = new Set(feedJobsOf(rows.map((r) => rowToJob(r as never))).filter((j) => cleanTryStepOf(j.params) === null && !isOutfitExtraction(j.prompt)).map((j) => j.dbId ?? j.id));
  const vis = rows.filter((r) => finals.has(r.id));

  // her sheet's files
  const { data: assets, error: ae } = await admin.from("character_assets").select("url, nobg_url").eq("character_id", c.id);
  if (ae) throw new Error(`${c.name}: assets could not be read: ${ae.message}`);
  const files = new Set<string>();
  for (const a of assets ?? []) for (const u of [a.url, a.nobg_url]) if (typeof u === "string" && u) files.add(bare(u));
  if (isObj(c.templates)) for (const u of Object.values(c.templates)) if (typeof u === "string") files.add(bare(u));
  const turn = isObj(c.turn) ? c.turn : null;
  for (const v of Array.isArray(turn?.videos) ? (turn!.videos as unknown[]) : []) if (isObj(v)) for (const k of ["url", "poster", "h264"]) if (typeof v[k] === "string") files.add(bare(v[k] as string));

  const why = new Map<string, Why>();
  // (a) the same URL
  for (const r of vis) if (outputsOf(r).some((o) => files.has(o.url))) why.set(r.id, "a-url");
  // (a) the same bytes: her files' sizes + ETags, then the outputs of that size (unknown size → HEAD it too)
  const fileHeads = await pool([...files], 12, head);
  const bySize = new Map<number, Set<string>>();
  fileHeads.forEach((h) => { if (h.len && h.etag) bySize.set(h.len, (bySize.get(h.len) ?? new Set()).add(h.etag)); });
  const toHead: { r: Row; o: Out }[] = [];
  for (const r of vis) if (!why.has(r.id)) for (const o of outputsOf(r)) if (o.bytes === null || bySize.has(o.bytes)) toHead.push({ r, o });
  const outHeads = await pool(toHead, 12, (x) => head(x.o.url));
  toHead.forEach((x, i) => { const h = outHeads[i]; if (h.len && h.etag && bySize.get(h.len)?.has(h.etag) && !why.has(x.r.id)) why.set(x.r.id, "a-bytes"); });
  // (b) the logs
  for (const r of vis) if (!why.has(r.id) && (inLog(r.run_id) || inLog(r.id))) why.set(r.id, "b-log");
  // (r) the same prompt words as a linked one, within 3 days
  const linked = vis.filter((r) => why.has(r.id)).map((r) => ({ w: wordsOf(r.prompt), t: Date.parse(r.created_at) })).filter((x) => x.w.length > 40);
  for (const r of vis) {
    if (why.has(r.id)) continue;
    const w = wordsOf(r.prompt);
    const t = Date.parse(r.created_at);
    if (w.length > 40 && linked.some((x) => x.w === w && Math.abs(x.t - t) <= RULE_DAYS * DAY)) why.set(r.id, "r-prompt");
  }
  // (s) the same sitting: picture edits on a sheet-building day with sheet words (full prompt) or close to a linked one
  const days = new Set<string>();
  for (const r of vis) if (why.has(r.id)) for (const d of [-1, 0, 1]) days.add(new Date(Date.parse(r.created_at) + d * DAY).toISOString().slice(0, 10));
  const linkedAt = vis.filter((r) => why.has(r.id)).map((r) => Date.parse(r.created_at));
  const near = (r: Row) => linkedAt.some((t) => Math.abs(t - Date.parse(r.created_at)) <= BURST_MS);
  const sitting = vis.filter((r) => {
    if (why.has(r.id) || !days.has(r.created_at.slice(0, 10)) || !EDIT_MODEL.test(r.model ?? "")) return false;
    const w = fullWordsOf(r);
    return !CONTENT_WORDS.test(w) && (SHEET_WORDS.test(w) || near(r));
  });
  for (const r of sitting) why.set(r.id, "s-sitting");

  const count = (k: Why) => [...why.values()].filter((x) => x === k).length;
  const sb = readSheetBuilds(c.settings);
  const hideIds = [...why.keys()];
  const next = addSheetBuilds(sb, hideIds);
  const added = next.hidden.length - sb.hidden.length;
  console.log(`\n${c.name} (${c.id.slice(0, 8)}): ${vis.length} visible generations; her sheet = ${files.size} files`);
  console.log(`  would hide ${why.size}: (a) same URL ${count("a-url")} · (a) same bytes ${count("a-bytes")} · (b) logs ${count("b-log")} · (r) same prompt as a linked try ${count("r-prompt")} · (s) same sitting ${count("s-sitting")}`);
  console.log(`  stored now: ${sb.hidden.length} hidden, ${sb.shown.length} shown by hand → ${added} to add${go ? "" : "   (dry run: nothing written)"}`);
  plan[c.id] = {
    name: c.name,
    hide: [...why].map(([id, w]) => { const r = vis.find((x) => x.id === id)!; return { id, why: w, at: r.created_at, ...(w === "s-sitting" ? { prompt: fullWordsOf(r).slice(0, 120) } : {}) }; }),
  };

  if (go && added > 0) {
    // read again just before the write: her settings as stored now, every other key kept
    const { data: cur, error: re } = await admin.from("characters").select("settings").eq("id", c.id).eq("user_id", TEAM).single();
    if (re || !cur) { console.log(`  NOT written: ${re?.message}`); failed++; continue; }
    const fresh = addSheetBuilds(readSheetBuilds(cur.settings), hideIds);
    const { error: we } = await admin.from("characters").update({ settings: settingsWithSheetBuilds(cur.settings, fresh) }).eq("id", c.id).eq("user_id", TEAM);
    console.log(we ? `  NOT written: ${we.message}` : `  written: ${fresh.hidden.length} hidden`);
    if (we) failed++;
  }
}
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT_FILE, JSON.stringify({ at: new Date().toISOString(), plan }, null, 1));
console.log(`\nplan → ${OUT_FILE}`);
process.exit(failed ? 1 : 0);
