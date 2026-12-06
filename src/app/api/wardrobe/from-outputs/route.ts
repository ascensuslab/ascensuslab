import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { actorOf } from "@/lib/team";
import { copyInR2, headR2 } from "@/lib/r2";
import { dbSaved } from "@/lib/saved/store";
import { WARDROBE_COLS, findWardrobeItemByUrl, nextWardrobeSort, referencePictureSize, toWardrobeItem, wardrobeDbError } from "@/lib/wardrobeServer";
import { LinksNotSetUp, PathsNotSetUp, linksOf, readAccountCharacter, writeCharacterLinks } from "@/lib/wardrobeLinks";
import { FROM_OUTPUTS_FOLDER, fileOutputsToLibrary, readFromOutputsBody, type FromOutputsDeps } from "@/lib/wardrobeFromOutputs";

// SV5 · the Studio's "Save to Library" (2026-12-06, Adam: an extracted outfit belongs in the Library, in her Clean folder;
// docs/LIBRARY.md "From the Studio"). The account's own Studio outputs → COPIED into the Library's storage (the originals
// never move) → one row each (kind outfit, folder "outfits"; the same output again → its row, nothing copied twice) → linked
// to her at the chosen Clean path. The logic: src/lib/wardrobeFromOutputs.ts.
//   POST { urls: string[] (1–50), character_id, path? ("clean" when absent; "clean/<folder>…") }
//        → { items: WardrobeItem[] (one per url, with characters / paths), copied, already, character: { id, name }, path }
// Any person of the account (added_by / uploaded_by = the person). Service role, scoped by the account.
// 400 a bad body, a path outside her Clean, a file that is not a picture · 404 a character that is not the account's, a url
// that is not one of the account's generation pictures (nothing written), a source no longer on storage · 503 "run
// supabase/<file>.sql first" while the links' table / path column is missing · 500 on a storage or database error.
// RD1 (2026-12-06): the answer's `rawDone: { moved: [{ id, from }] }` — the extraction's raw photos of hers moved to her
// Raw's Done folder (the server finds them from the outputs' runs; the logic and its checks: wardrobeFromOutputs.ts).

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const chunk = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const read = readFromOutputsBody(await req.json().catch(() => null));
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: read.status });
  try {
    const admin = createAdminClient();
    const saved = dbSaved(admin);
    const actor = actorOf(user);
    // the outputs' generations rows (url → row id), read once for the ownership check and RD1's runs
    let rowIds: Map<string, string> | null = null;
    const rowsOf = async (urls: readonly string[]) => (rowIds ??= await saved.rowIdsOfUrls(user.id, urls));
    const deps: FromOutputsDeps = {
      character: async (id) => {
        const c = await readAccountCharacter(admin, user.id, id);
        return c ? { id: c.id, name: c.name } : null;
      },
      ownOutputs: async (urls) => new Set((await rowsOf(urls)).keys()),
      head: headR2,
      copy: copyInR2,
      findByUrl: (url) => findWardrobeItemByUrl(admin, user.id, url),
      size: (url) => referencePictureSize(url, { width: null, height: null }),
      insert: async ({ url, width, height }) => {
        const sort = await nextWardrobeSort(admin, user.id, "outfit", FROM_OUTPUTS_FOLDER);
        const { data, error } = await admin
          .from("wardrobe_items")
          .insert({ user_id: user.id, kind: "outfit", folder: FROM_OUTPUTS_FOLDER, url, name: null, width, height, sort, ...(actor ? { uploaded_by: actor } : {}) })
          .select(WARDROBE_COLS)
          .single();
        if (error) throw wardrobeDbError(error);
        return toWardrobeItem(data);
      },
      link: (itemIds, characterId, path) => writeCharacterLinks(admin, user.id, actor, { itemIds: [...itemIds], characterId, on: true, path }),
      // RD1: each output's row → its run (params.workflow.runId) → the run's Studio stamp, else its parent's (the account's only)
      stampsOf: async (urls) => {
        const ids = [...new Set((await rowsOf(urls)).values())];
        if (!ids.length) return [];
        const { data: gens, error: ge } = await admin.from("generations").select("id, params").eq("user_id", user.id).in("id", ids);
        if (ge) throw new Error(`generations read: ${ge.message}`);
        const runIds = [...new Set(((gens ?? []) as Obj[]).map((g) => (isObj(g.params) && isObj(g.params.workflow) ? String(g.params.workflow.runId ?? "") : "")).filter((x) => UUID_RE.test(x)))];
        const runsOf = async (want: readonly string[]): Promise<Obj[]> => {
          if (!want.length) return [];
          const { data, error } = await admin.from("workflow_runs").select("id, params, parent_run_id").eq("user_id", user.id).in("id", [...want]);
          if (error) throw new Error(`workflow_runs read: ${error.message}`);
          return (data ?? []) as Obj[];
        };
        const runs = await runsOf(runIds);
        const stampOf = (r: Obj): unknown => (isObj(r.params) ? r.params.studio : undefined);
        const parents = await runsOf([...new Set(runs.filter((r) => !isObj(stampOf(r)) && typeof r.parent_run_id === "string").map((r) => String(r.parent_run_id)))]);
        return [...runs, ...parents].map(stampOf).filter(isObj);
      },
      itemsOfUrls: async (urls) => {
        const out: { id: string; url: string }[] = [];
        for (const part of chunk(urls, 50)) {
          const { data, error } = await admin.from("wardrobe_items").select("id, url").eq("user_id", user.id).in("url", part);
          if (error) throw new Error(`wardrobe_items read: ${error.message}`);
          for (const r of (data ?? []) as { id: string; url: string }[]) out.push({ id: String(r.id), url: String(r.url) });
        }
        return out;
      },
      linksOf: (itemIds) => linksOf(admin, user.id, itemIds),
    };
    const out = await fileOutputsToLibrary(deps, user.id, user.ownerIds, read.ok);
    if ("error" in out) return NextResponse.json({ error: out.error }, { status: out.status });
    return NextResponse.json(out);
  } catch (e) {
    if (e instanceof LinksNotSetUp || e instanceof PathsNotSetUp) return NextResponse.json({ error: e.message }, { status: 503 });
    return failed(e);
  }
}
