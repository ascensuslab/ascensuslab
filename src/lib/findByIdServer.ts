// FI1 · the row a copied id names (lib/findById.ts readMediaRef), read for Search and for the opener. SERVER ONLY (service
// role): the account's tables are read for the acting account only (user_id = it); Trending's are everyone's (the Hub's).
// A row's uuid is looked for in the order a file's id is given (lib/mediaIdsServer.ts): generations, then the steps, her
// references, the Library — each a primary-key read, all at once. Nothing is written or spent.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ROW_COLUMNS, type GenRow } from "@/lib/jobs";
import { isVideoUrl, stepFileOf, type HitRun, type MediaHit, type MediaRef } from "@/lib/findById";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

async function one<T>(what: string, q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T | null> {
  try {
    const { data, error } = await q;
    if (error) {
      console.warn(`find by id: ${what} could not be read (${error.message})`);
      return null;
    }
    return Array.isArray(data) && data.length ? (data[0] as T) : null;
  } catch {
    return null;
  }
}

async function runOf(admin: SupabaseClient, accountId: string, runId: string | null): Promise<HitRun | null> {
  if (!runId) return null;
  const r = await one<{ id: string; parent_run_id: string | null; workflow_slug: string | null; name: string | null }>(
    "workflow_runs",
    admin.from("workflow_runs").select("id, parent_run_id, workflow_slug, name:definition->>name").eq("user_id", accountId).eq("id", runId).limit(1),
  );
  if (!r) return null;
  // a batch child is named by its batch
  const parent = r.parent_run_id
    ? await one<{ workflow_slug: string | null; name: string | null }>("workflow_runs", admin.from("workflow_runs").select("workflow_slug, name:definition->>name").eq("user_id", accountId).eq("id", r.parent_run_id).limit(1))
    : null;
  return { id: r.id, parent: r.parent_run_id, slug: parent?.workflow_slug ?? r.workflow_slug, name: parent?.name ?? r.name };
}

/** the hit for a copied id (see the header); null = no row of this account (or of Trending) has it */
export async function findMediaById(admin: SupabaseClient, accountId: string, ref: MediaRef): Promise<MediaHit | null> {
  const text = ref.n ? `${ref.id}#${ref.n}` : ref.id;
  if (ref.kind === "row") {
    const [gen, step, asset, lib] = await Promise.all([
      one<GenRow & { archived_at: string | null }>("generations", admin.from("generations").select(`${ROW_COLUMNS}, archived_at`).eq("user_id", accountId).eq("id", ref.id).limit(1)),
      one<{ id: string; run_id: string; key: string; kind: string; status: string; inputs: Obj | null; outputs: Obj | null; usd: number | string | null; created_at: string }>(
        "workflow_steps",
        admin.from("workflow_steps").select("id, run_id, key, kind, status, inputs, outputs, usd, created_at").eq("user_id", accountId).eq("id", ref.id).limit(1),
      ),
      one<{ id: string; character_id: string; url: string; nobg_url: string | null; name: string | null; label: string | null; role: string; slot: number | null; width: number | null; height: number | null; created_at: string }>(
        "character_assets",
        admin.from("character_assets").select("id, character_id, url, nobg_url, name, label, role, slot, width, height, created_at").eq("user_id", accountId).eq("id", ref.id).limit(1),
      ),
      one<{ id: string; url: string; kind: string | null; folder: string | null; name: string | null; width: number | null; height: number | null; created_at: string; description: string | null }>(
        "wardrobe_items",
        admin.from("wardrobe_items").select("id, url, kind, folder, name, width, height, created_at, description").eq("user_id", accountId).eq("id", ref.id).limit(1),
      ),
    ]);
    if (gen) {
      const p = isObj(gen.params) ? gen.params : {};
      const runId = isObj(p.workflow) ? str(p.workflow.runId) : null;
      const [run, ch] = await Promise.all([
        runOf(admin, accountId, runId),
        gen.character_id ? one<{ name: string }>("characters", admin.from("characters").select("name").eq("user_id", accountId).eq("id", gen.character_id).limit(1)) : Promise.resolve(null),
      ]);
      const files = (gen.image_urls ?? []).filter((u) => typeof u === "string" && !!u).length;
      return { kind: "generation", ref: text, n: ref.n && ref.n <= Math.max(files, 1) ? ref.n : 1, row: gen, character: ch?.name ?? null, run };
    }
    if (step) {
      const url = stepFileOf(step.outputs, ref.n);
      if (!url) return null;
      const run = await runOf(admin, accountId, step.run_id);
      return { kind: "step", ref: text, url, step: { ...step, usd: step.usd === null ? null : Number(step.usd) }, run };
    }
    if (asset) {
      const ch = await one<{ id: string; name: string }>("characters", admin.from("characters").select("id, name").eq("user_id", accountId).eq("id", asset.character_id).limit(1));
      return { kind: "reference", ref: text, asset, character: ch };
    }
    if (lib) return { kind: "library", ref: text, item: lib };
    return null;
  }
  // ── Trending: a post (a reel, a carousel, a photo) or a highlight ──
  const post = await one<{ id: string; network: string | null; profile_handle: string | null; author_handle: string | null; original_url: string | null; caption: string | null; media: unknown; files: unknown; agency_created_at: string | null }>(
    "trending_items",
    admin.from("trending_items").select("id, network, profile_handle, author_handle, original_url, caption, media, files, agency_created_at").eq("id", ref.id).limit(1),
  );
  const hl = post
    ? null
    : await one<{ id: string; network: string | null; handle: string | null; original_url: string | null; title: string | null; media: unknown; files: unknown; seen_at: string | null }>(
        "trending_highlights",
        admin.from("trending_highlights").select("id, network, handle, original_url, title, media, files, seen_at").eq("id", ref.id).limit(1),
      );
  const row = post ?? hl;
  if (!row) return null;
  const media = Array.isArray(row.media) ? row.media.filter(isObj) : [];
  const files = Array.isArray(row.files) ? row.files.filter(isObj) : [];
  const index = Math.min(Math.max((ref.n ?? 1) - 1, 0), Math.max(media.length - 1, 0));
  const m = media[index] ?? {};
  // our stored copy first (the Hub's own rule: a copied post plays from our storage), else the agency's file
  const copy = files.find((f) => Number(f.n) === index);
  const url = str(copy?.url) ?? str(m.url);
  if (!url) return null;
  const video = m.kind === "video" || isVideoUrl(url);
  return {
    kind: "trending",
    ref: text,
    url,
    video,
    poster: str(copy?.poster_url) ?? str(m.poster_url),
    index,
    count: media.length,
    post: post
      ? { id: post.id, network: post.network, handle: post.profile_handle ?? post.author_handle, original_url: post.original_url, caption: post.caption, at: post.agency_created_at, highlight: false }
      : { id: hl!.id, network: hl!.network, handle: hl!.handle, original_url: hl!.original_url, caption: hl!.title, at: str(m.taken_at) ?? hl!.seen_at, highlight: true },
  };
}
