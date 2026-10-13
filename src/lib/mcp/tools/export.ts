// MCP · export_zip (Hairline E3, 2026-10-12 — docs/HAIRLINE_2026-10.md §5.5 (11): "export with naming (a zip from job /
// slide ids with a pattern)"). The agent hands the owner a zip of finished work, every file named by a pattern
// ("{n}_{source}_{tag}" → "01_beach-reel_moment-2.png") instead of a folder of ids:
//   ids      jobs (generate_* / run_model / a workflow's paid step — get_job's id), carousel slides (a slide IS a job),
//            a whole carousel (its carousel_id: every done slide in slide order), or ONE output of a job ("<id>#2" — the
//            second of its output_urls)
//   pattern  the words of src/lib/zip.ts EXPORT_TOKENS; the default {n}_{source}_{tag}
// The files are the owner's ORIGINALS from our storage, zipped byte for byte on the server (src/lib/zipServer.ts:
// STORE, streamed) into ONE new object under exports/<user>/ — its URL is the answer. At most ZIP_MAX_FILES files (the
// first 50; the cap sentence says the rest go in another zip), the same cap History's Download all keeps. Free (our
// storage only): no cap, no slot; not stopped by the Agent switch (it starts nothing). Ids that are not the owner's →
// the whole call refused, nothing written; a job not done is skipped with its state.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { readCarouselParams } from "@/lib/carousel/types";
import { ROW_COLUMNS, type GenRow } from "@/lib/jobs";
import { answer, jobView } from "@/lib/mcp/tools/read";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import {
  EXPORT_PATTERN_DEFAULT, EXPORT_TOKENS, ZIP_MAX_FILES, exportNames, readExportPattern, zipCapWords, type ExportEntry,
} from "@/lib/zip";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** "<uuid>" or "<uuid>#<n>" (the n-th output, 1-based) */
const ID_RE = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})(?:#([1-9][0-9]{0,2}))?$/;

export type ExportDeps = {
  zip: (userId: string, files: readonly { url: string; name: string }[]) => Promise<{
    url: string;
    written: string[];
    skipped: { name: string; why: string }[];
    bytes: number;
  }>;
};
const DEFAULTS: ExportDeps = {
  zip: async (userId, files) => (await import("@/lib/zipServer")).zipToStorage(userId, files),
};

/** The file a job was made from, as a name (the clip, the photo, the canvas, an upscale's source, a run's first file):
 *  its base name without the extension; none → null. Pure. */
export function sourceNameOf(p: Obj): string | null {
  const c = readCarouselParams(p);
  const job = isObj(p.job) ? p.job : null;
  const clip = job ? (isObj(job.clip) ? str(job.clip.url) : str(job.clip)) : "";
  const swap = isObj(p.swap) ? str(p.swap.canvasUrl) : "";
  const up = isObj(p.upscale) ? str(p.upscale.sourceUrl) : "";
  const run = isObj(p.run) && isObj(p.run.inputs) ? Object.values(p.run.inputs).find((v) => typeof v === "string" && /^https?:\/\//.test(v)) : undefined;
  const url = c?.photoUrl || clip || swap || up || (typeof run === "string" ? run : "");
  if (!url) return null;
  const base = url.split(/[?#]/)[0].split("/").pop() ?? "";
  return base.replace(/\.[a-z0-9]{1,5}$/i, "") || null;
}

type Want = { id: string; output: number | null };

/** The entries the ids ask for, in order, from the rows read (pure: the golden runs it on fake rows). */
export function exportEntries(
  wants: readonly Want[],
  rows: ReadonlyMap<string, GenRow>,
  carousels: ReadonlyMap<string, GenRow[]>,
  names: ReadonlyMap<string, string>,
): { entries: (ExportEntry & { job: string })[]; skipped: { id: string; why: string }[] } {
  const entries: (ExportEntry & { job: string })[] = [];
  const skipped: { id: string; why: string }[] = [];
  const add = (row: GenRow, output: number | null, asked: string) => {
    const v = jobView(row, false);
    const urls = (Array.isArray(v.output_urls) ? v.output_urls : []).filter((u): u is string => typeof u === "string" && !!u);
    if (row.status !== "completed" || !urls.length) {
      skipped.push({ id: asked, why: row.status === "failed" ? "failed — no output" : row.status === "completed" ? "no output" : `still ${String(v.status)}` });
      return;
    }
    const pick = output === null ? urls : urls[output - 1] ? [urls[output - 1]] : [];
    if (!pick.length) {
      skipped.push({ id: asked, why: `it has ${urls.length} output${urls.length === 1 ? "" : "s"}, not #${output}` });
      return;
    }
    const p: Obj = isObj(row.params) ? row.params : {};
    const c = readCarouselParams(p);
    const character = row.character_id ? (names.get(row.character_id) ?? null) : null;
    for (const url of pick) {
      entries.push({
        url,
        job: row.id,
        id: row.id,
        source: sourceNameOf(p),
        tag: c ? `${c.style}_${c.n}` : character || String(v.kind ?? ""),
        character,
        kind: String(v.kind ?? ""),
        date: row.created_at,
      });
    }
  };
  for (const w of wants) {
    const row = rows.get(w.id);
    if (row) {
      add(row, w.output, w.output ? `${w.id}#${w.output}` : w.id);
      continue;
    }
    const slides = carousels.get(w.id);
    if (slides) for (const s of slides) add(s, null, s.id);
  }
  return { entries, skipped };
}

export function registerExport(server: McpServer, ctx: McpCtx, deps: Partial<ExportDeps> = {}): void {
  const d: ExportDeps = { ...DEFAULTS, ...deps };
  server.registerTool(
    "export_zip",
    {
      title: "Export a zip",
      description:
        "One zip of finished work for the owner, each file named by a pattern — the originals, byte for byte, as ONE new file on our " +
        "storage; the answer is its url. ids: jobs (get_job / list_jobs ids), carousel slides, a whole carousel (its carousel_id = every " +
        `done slide in order) or one output of a job ("<id>#2"). At most ${ZIP_MAX_FILES} files: past that the first ${ZIP_MAX_FILES} go in ` +
        "and the answer says so. pattern: the words " + EXPORT_TOKENS.map((t) => `{${t}}`).join(" ") +
        ` (default "${EXPORT_PATTERN_DEFAULT}"; {n} = the number in the zip, {source} = the file the job was made from, {tag} = a slide's ` +
        "<style>_<n>, else the character's name, else the kind) — an empty word drops out with its separator. Jobs not done are skipped and " +
        "listed. Free; ids that are not the owner's refuse the whole call.",
      inputSchema: {
        ids: z
          .array(z.string().max(48))
          .min(1)
          .max(100)
          .describe('1–100: job ids, carousel ids, or "<job id>#<n>" for the n-th output of a job (1-based).'),
        pattern: z.string().max(120).optional().describe(`The file name pattern (default "${EXPORT_PATTERN_DEFAULT}"); must hold {n} or {id}.`),
      },
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) =>
      answer("export_zip", async () => {
        const pat = readExportPattern(args.pattern);
        if ("error" in pat) throw new McpRefusal(`Not exported: ${pat.error}`);
        const wants: Want[] = [];
        const bad: string[] = [];
        for (const raw of args.ids) {
          const m = ID_RE.exec(raw.trim());
          if (!m) bad.push(raw);
          else wants.push({ id: m[1].toLowerCase(), output: m[2] ? Number(m[2]) : null });
        }
        if (bad.length) throw new McpRefusal(`Not exported: ${bad.map((b) => `"${b}"`).join(", ")} ${bad.length === 1 ? "is" : "are"} not a job id, a carousel id or "<id>#<n>".`);
        const ids = [...new Set(wants.map((w) => w.id))];
        const rows = await readRows(ctx.admin, ctx.userId, ids);
        const missing = ids.filter((id) => !rows.has(id));
        const carousels = missing.length ? await readCarousels(ctx.admin, ctx.userId, missing) : new Map<string, GenRow[]>();
        const unknown = missing.filter((id) => !carousels.has(id));
        if (unknown.length) {
          throw new McpRefusal(
            `Not exported: ${unknown.length === 1 ? "this id is" : "these ids are"} not a job or a carousel in your account: ${unknown.join(", ")} (list_jobs / list_carousels have the ids).`,
          );
        }
        const all = [...rows.values(), ...[...carousels.values()].flat()];
        const names = await characterNames(ctx.admin, ctx.userId, [...new Set(all.map((r) => r.character_id).filter((x): x is string => !!x))]);
        const { entries, skipped } = exportEntries(wants, rows, carousels, names);
        if (!entries.length) {
          throw new McpRefusal(`Not exported: nothing finished to zip${skipped.length ? ` (${skipped.map((s) => `${s.id}: ${s.why}`).join("; ")})` : ""}.`);
        }
        const kept = entries.slice(0, ZIP_MAX_FILES);
        const fileNames = exportNames(kept, pat.pattern);
        const z = await d.zip(ctx.userId, kept.map((e, i) => ({ url: e.url, name: fileNames[i] })));
        const files = kept.map((e, i) => ({ name: fileNames[i], job: e.job, url: e.url }));
        const unread = new Set(z.skipped.map((s) => s.name));
        return {
          url: z.url,
          files: files.filter((f) => !unread.has(f.name)),
          count: z.written.length,
          bytes: z.bytes,
          pattern: pat.pattern,
          ...(skipped.length ? { skipped } : {}),
          ...(z.skipped.length ? { unreadable: z.skipped } : {}),
          ...(entries.length > ZIP_MAX_FILES
            ? { left: entries.length - ZIP_MAX_FILES, note: zipCapWords(entries.length), rest: entries.slice(ZIP_MAX_FILES).map((e) => e.job) }
            : {}),
          next: "The url is the zip — hand it to the owner (it stays on our storage under exports/).",
        };
      }),
  );
}

async function readRows(admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<Map<string, GenRow>> {
  const out = new Map<string, GenRow>();
  const uuids = ids.filter((id) => UUID_RE.test(id));
  for (let i = 0; i < uuids.length; i += 100) {
    const { data, error } = await admin.from("generations").select(ROW_COLUMNS).eq("user_id", userId).in("id", uuids.slice(i, i + 100));
    if (error) throw new Error(`generations read: ${error.message}`);
    for (const r of (data ?? []) as unknown as GenRow[]) out.set(r.id, r);
  }
  return out;
}

/** The slides of each carousel id asked (the user's, unarchived), in slide order. */
async function readCarousels(admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<Map<string, GenRow[]>> {
  const out = new Map<string, GenRow[]>();
  for (const id of ids) {
    const { data, error } = await admin
      .from("generations")
      .select(ROW_COLUMNS)
      .eq("user_id", userId)
      .eq("mode", "carousel")
      .eq("params->carousel->>id", id)
      .is("archived_at", null)
      .limit(200);
    if (error) throw new Error(`generations read: ${error.message}`);
    const rows = (data ?? []) as unknown as GenRow[];
    if (!rows.length) continue;
    const idx = (r: GenRow) => readCarouselParams(r.params)?.idx ?? 0;
    out.set(id, [...rows].sort((a, b) => idx(a) - idx(b)));
  }
  return out;
}

async function characterNames(admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const { data, error } = await admin.from("characters").select("id, name").eq("user_id", userId).in("id", ids.slice(0, 200));
  if (error) return out; // a name is a convenience: the files still go in
  for (const r of (data ?? []) as { id: string; name: string }[]) out.set(r.id, r.name);
  return out;
}
