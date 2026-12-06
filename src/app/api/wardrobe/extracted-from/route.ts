import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { readWardrobeId } from "@/lib/wardrobeServer";
import { isMissingUsesTable } from "@/lib/wardrobeUses";
import { LinksNotSetUp, PathsNotSetUp, linksOf } from "@/lib/wardrobeLinks";
import { storageBase } from "@/lib/brand";
import {
  EXTRACTED_RUNS_MAX,
  PAIRS_COPIES_MAX,
  RAW_OF_OUTPUTS_MAX,
  findExtractedOutfits,
  findOutfitPairs,
  findRawOfOutfit,
  type ExtractedFromDeps,
  type ExtractedRunRow,
  type RawOfDeps,
} from "@/lib/wardrobeExtractedFrom";

// RD1d · Raw › Done's "See extracted outfit" (2026-12-06, Adam; docs/changes/2026-12-06-rd1-raw-done.md): the outfits
// extracted in the Studio from one of the account's raw photos and saved to her Clean — derived at read time, no new column
// (the chain and its rules: src/lib/wardrobeExtractedFrom.ts).
//   GET ?id=<wardrobe item id> → { outfits: [{ id, url, character, path }] } newest first
// Reads only. Service role, every read scoped by the account (user_id). The runs that sent the picture: its wardrobe_uses rows
// (indexed by item) ∪ the runs whose Studio stamp lists its url (params->studio->pictures @> [{"url":…}], the account's rows
// only) — each the newest EXTRACTED_RUNS_MAX. 401 · 404 not one of the account's pictures · 503 the links' table / path
// column missing · 500 on a database error.
// RD1j (2026-12-06, Adam): the reverse — GET ?clean=<wardrobe item id> → { raws: [{ id, url, character, path }] }: the raw
// photo(s) an outfit in her Clean was extracted from (findRawOfOutfit: the account's newest RAW_OF_OUTPUTS_MAX generations
// made by a run before the copy, hashed as Save to Library names its copy → the run → its stamp → the raw). Reads only,
// the same scoping and answers.
// RD1k (2026-12-06, Adam: Library › All outfits): GET ?pairs=1 → { pairs: [{ clean, raw }] } — EVERY outfit ↔ raw pair of
// the account in one batch pass (findOutfitPairs: the newest PAIRS_COPIES_MAX copies, the newest RAW_OF_OUTPUTS_MAX
// generations hashed once, the runs and raws in parts). Reads only, the same scoping.

const NOT_FOUND = { error: "wardrobe item not found" };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const chunk = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const uuids = (xs: readonly string[]) => [...new Set(xs.filter((x) => UUID_RE.test(x)).map((x) => x.toLowerCase()))];
/** RD1g: the parts of a long id list read at once (one round trip, not one per part); the answers keep the parts' order */
const perPart = async <T, R>(xs: readonly T[], n: number, read: (part: T[]) => Promise<R[]>): Promise<R[]> => (await Promise.all(chunk(xs, n).map(read))).flat();

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const cleanParam = req.nextUrl.searchParams.get("clean");
  const wantPairs = req.nextUrl.searchParams.get("pairs") === "1";
  const id = readWardrobeId(cleanParam ?? req.nextUrl.searchParams.get("id"));
  if (!id && !wantPairs) return NextResponse.json(NOT_FOUND, { status: 404 });
  try {
    const admin = createAdminClient();
    const item = async (itemId: string) => {
      const { data, error } = await admin.from("wardrobe_items").select("id, url, created_at").eq("id", itemId).eq("user_id", user.id).maybeSingle();
      if (error) throw new Error(`wardrobe_items read: ${error.message}`);
      return data ? { id: String(data.id), url: String(data.url), created_at: typeof data.created_at === "string" ? data.created_at : null } : null;
    };
    const deps: ExtractedFromDeps = {
      item,
      linksOf: (itemIds) => linksOf(admin, user.id, itemIds),
      runsUsing: async (itemId, url) => {
        const [uses, stamped] = await Promise.all([
          admin.from("wardrobe_uses").select("run_id").eq("item_id", itemId).eq("user_id", user.id).order("used_at", { ascending: false }).limit(EXTRACTED_RUNS_MAX),
          admin
            .from("workflow_runs")
            .select("id")
            .eq("user_id", user.id)
            .filter("params->studio->pictures", "cs", JSON.stringify([{ url }]))
            .order("created_at", { ascending: false })
            .limit(EXTRACTED_RUNS_MAX),
        ]);
        if (uses.error && !isMissingUsesTable(uses.error)) throw new Error(`wardrobe_uses read: ${uses.error.message}`);
        // the stamp read failing leaves the uses (one warning) — the button still answers from them
        if (stamped.error) console.warn("[extracted-from] stamp read skipped:", stamped.error.message);
        const ids = [...((uses.data ?? []) as { run_id: unknown }[]).map((u) => String(u.run_id ?? "")), ...((stamped.data ?? []) as { id: unknown }[]).map((r) => String(r.id ?? ""))];
        return uuids(ids);
      },
      runs: (ids) =>
        perPart(uuids(ids), 100, async (part) => {
          const { data, error } = await admin.from("workflow_runs").select("id, parent_run_id, stamp:params->studio").eq("user_id", user.id).in("id", part);
          if (error) throw new Error(`workflow_runs read: ${error.message}`);
          return ((data ?? []) as { id: unknown; parent_run_id: unknown; stamp: unknown }[]).map(
            (r): ExtractedRunRow => ({ id: String(r.id), parent_run_id: typeof r.parent_run_id === "string" ? r.parent_run_id : null, stamp: r.stamp }),
          );
        }),
      childRuns: (parentIds) =>
        perPart(uuids(parentIds), 100, async (part) => {
          const { data, error } = await admin.from("workflow_runs").select("id").eq("user_id", user.id).in("parent_run_id", part).limit(EXTRACTED_RUNS_MAX);
          if (error) throw new Error(`workflow_runs read: ${error.message}`);
          return ((data ?? []) as { id: unknown }[]).map((r) => String(r.id));
        }),
      outputsOf: (runIds) =>
        perPart(uuids(runIds), 100, async (part) => {
          const { data, error } = await admin.from("generations").select("image_urls").eq("user_id", user.id).in("params->workflow->>runId", part);
          if (error) throw new Error(`generations read: ${error.message}`);
          const out: string[] = [];
          for (const g of (data ?? []) as { image_urls: unknown }[]) if (Array.isArray(g.image_urls)) for (const u of g.image_urls) if (typeof u === "string") out.push(u);
          return out;
        }),
      itemsOfUrls: (urls) =>
        perPart(urls, 50, async (part) => {
          const { data, error } = await admin.from("wardrobe_items").select("id, url, created_at").eq("user_id", user.id).in("url", part);
          if (error) throw new Error(`wardrobe_items read: ${error.message}`);
          return ((data ?? []) as { id: unknown; url: unknown; created_at: unknown }[]).map((r) => ({
            id: String(r.id),
            url: String(r.url),
            created_at: typeof r.created_at === "string" ? r.created_at : null,
          }));
        }),
    };
    const outputsBefore = async (before: string | null) => {
      let q = admin.from("generations").select("image_urls, run:params->workflow->>runId").eq("user_id", user.id).not("params->workflow->>runId", "is", null);
      if (before) q = q.lte("created_at", before);
      const { data, error } = await q.order("created_at", { ascending: false }).limit(RAW_OF_OUTPUTS_MAX);
      if (error) throw new Error(`generations read: ${error.message}`);
      const out: { url: string; runId: string | null }[] = [];
      for (const g of (data ?? []) as { image_urls: unknown; run: unknown }[]) {
        const runId = typeof g.run === "string" && UUID_RE.test(g.run) ? g.run : null;
        if (Array.isArray(g.image_urls)) for (const u of g.image_urls) if (typeof u === "string") out.push({ url: u, runId });
      }
      return out;
    };
    if (wantPairs) {
      const pairs = await findOutfitPairs(
        {
          runs: deps.runs,
          itemsOfUrls: deps.itemsOfUrls,
          outputsBefore,
          copies: async () => {
            const { data, error } = await admin
              .from("wardrobe_items")
              .select("id, url")
              .eq("user_id", user.id)
              .like("url", `${storageBase()}/wardrobe/${user.id}/outfit/studio-%`)
              .order("created_at", { ascending: false })
              .limit(PAIRS_COPIES_MAX);
            if (error) throw new Error(`wardrobe_items read: ${error.message}`);
            return ((data ?? []) as { id: unknown; url: unknown }[]).map((r) => ({ id: String(r.id), url: String(r.url) }));
          },
        },
        user.id,
        user.ownerIds,
      );
      return NextResponse.json({ pairs });
    }
    if (!id) return NextResponse.json(NOT_FOUND, { status: 404 });
    if (cleanParam !== null) {
      const rev: RawOfDeps = {
        item,
        linksOf: deps.linksOf,
        runs: deps.runs,
        itemsOfUrls: deps.itemsOfUrls,
        outputsBefore,
      };
      const raws = await findRawOfOutfit(rev, user.id, user.ownerIds, id);
      if (!raws) return NextResponse.json(NOT_FOUND, { status: 404 });
      return NextResponse.json({ raws });
    }
    const outfits = await findExtractedOutfits(deps, user.id, user.ownerIds, id);
    if (!outfits) return NextResponse.json(NOT_FOUND, { status: 404 });
    return NextResponse.json({ outfits });
  } catch (e) {
    if (e instanceof LinksNotSetUp || e instanceof PathsNotSetUp) return NextResponse.json({ error: e.message }, { status: 503 });
    return failed(e);
  }
}
