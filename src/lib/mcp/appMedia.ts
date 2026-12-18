// AG1 (2026-12-16 — the owner: "we need to be able to see all references when we want to, we need to be able to use all
// tools … instead of using atlas also i could be using the app"): what the connector's app tools share about files.
//   refs     a file the agent names: one of our storage's URLs (the account's own, or a shared Trending copy — the
//            Studio's own rule, storagePath.isOwnStorageFile), or a Trending post's file as "trending:<post id>#<n>"
//            (1-based, a bare id = its first file) — copied to our storage first, as the Studio's "Use" does (free,
//            reused when it is there: lib/trending/copy.ts). Anything else is refused in words: no other host is read.
//   previews what Claude sees of a file: a picture as one JPEG, a video as a few frames (studioMedia.ts — made in memory;
//            the stored file is never changed: originals are sacred).
// SERVER ONLY.

import { kindOfUrl } from "@/lib/studio/play";
import { ownerSetOf } from "@/lib/storageOwners";
import { picturePreview, readable, videoFrames } from "@/lib/mcp/studioMedia";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";

export type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };
export type FileKind = "image" | "video";
/** a file the run gets, as the Studio's bar holds it (StudioPic's url / kind / label / from) */
export type UsedFile = { url: string; kind: FileKind; label: string; from: string };

/** "trending:<post id>#<n>" → the post and its file's 0-based index; null = not one */
export function readTrendingRef(ref: string): { id: string; index: number } | null {
  const m = /^trending:([A-Za-z0-9._:-]{1,200}?)(?:#(\d{1,2}))?$/.exec(ref.trim());
  if (!m || !/[A-Za-z0-9]/.test(m[1])) return null;
  const n = m[2] ? Number(m[2]) : 1;
  return n >= 1 ? { id: m[1], index: n - 1 } : null;
}
/** a Trending post's file as the agent names it (1-based) */
export const trendingRef = (id: string, index: number): string => `trending:${id}${index > 0 ? `#${index + 1}` : ""}`;

const NOT_OURS =
  "is not a file on our storage. Use a URL that find_media, characters or get_run gave, or a Trending file as trending:<post id>#<n>. Nothing was read.";

/** the files the agent named → our storage's URLs, in order (Trending files copied first, one call for all). */
export async function resolveFiles(ctx: McpCtx, refs: readonly string[]): Promise<UsedFile[]> {
  const owners = ownerSetOf(ctx);
  const wanted = refs.map((raw, i) => {
    const ref = String(raw ?? "").trim();
    const t = readTrendingRef(ref);
    if (t) return { i, ref, trending: t };
    if (!readable(ref, owners)) throw new McpRefusal(`File ${i + 1} (${ref.slice(0, 120)}) ${NOT_OURS}`);
    return { i, ref, trending: null };
  });
  const posts = [...new Set(wanted.flatMap((w) => (w.trending ? [w.trending.id] : [])))];
  const copied = new Map<string, UsedFile>();
  if (posts.length) {
    const [{ getSource }, { copyMany }] = await Promise.all([import("@/lib/trending/source"), import("@/lib/trending/copy")]);
    const source = getSource(ctx.userId);
    const found = await source.getMany(posts);
    const gone = posts.find((id) => !found.has(id));
    if (gone) throw new McpRefusal(`Trending post ${gone} is gone from the feed (deleted, or no longer listed). Nothing was read.`);
    const which = new Map<string, number[]>();
    for (const w of wanted) {
      if (!w.trending) continue;
      const files = found.get(w.trending.id)!.media.length;
      if (w.trending.index >= files) throw new McpRefusal(`${w.ref}: that post has ${files} file${files === 1 ? "" : "s"}. Nothing was read.`);
      which.set(w.trending.id, [...new Set([...(which.get(w.trending.id) ?? []), w.trending.index])]);
    }
    try {
      const files = await copyMany(ctx.userId, posts.map((id) => ({ item: found.get(id)!, which: which.get(id)! })));
      for (const id of posts) {
        const item = found.get(id)!;
        const mine = files.filter((f) => f.id === id);
        (which.get(id) ?? []).forEach((n, k) => {
          const f = mine[k];
          if (f) copied.set(trendingRef(id, n), { url: f.url, kind: f.kind, label: `${item.author_handle} · ${n + 1}`, from: "Trending" });
        });
      }
    } catch (e) {
      throw new McpRefusal(`A Trending file could not be copied to our storage: ${e instanceof Error ? e.message : String(e)}. Nothing was read.`);
    }
  }
  return wanted.map((w) => {
    if (!w.trending) return { url: w.ref, kind: kindOfUrl(w.ref), label: "", from: "" };
    const f = copied.get(trendingRef(w.trending.id, w.trending.index));
    if (!f) throw new McpRefusal(`${w.ref}: that post has no file ${w.trending.index + 1}. Nothing was read.`);
    return f;
  });
}

/** one file as Claude sees it: its line, then the picture (or the video's frames) */
export async function previewOf(ctx: McpCtx, f: { url: string; kind: FileKind }, head: string): Promise<Content[]> {
  if (!readable(f.url, ownerSetOf(ctx))) return [{ type: "text", text: `${head}\n${f.url}\n(not on our storage: not shown)` }];
  try {
    if (f.kind === "image") {
      const pv = await picturePreview(f.url);
      return [{ type: "text", text: head }, { type: "image", data: pv.data, mimeType: pv.mimeType }];
    }
    const v = await videoFrames(f.url);
    return [
      { type: "text", text: `${head}${v.seconds ? `, ${Math.round(v.seconds * 10) / 10} s` : ""} — ${v.frames.length} frames at ${v.frames.map((x) => `${x.at} s`).join(", ")}` },
      ...v.frames.map((x): Content => ({ type: "image", data: x.data, mimeType: x.mimeType })),
    ];
  } catch (e) {
    return [{ type: "text", text: `${head}\n${f.url}\n(not read: ${e instanceof Error ? e.message : String(e)})` }];
  }
}

/** a JSON answer as the first text block */
export const jsonText = (v: unknown): Content => ({ type: "text", text: JSON.stringify(v, null, 2) });
/** at most `n` characters of a text, said when cut */
export const cut = (s: unknown, n: number): string | null => {
  if (typeof s !== "string" || !s) return null;
  return s.length > n ? `${s.slice(0, n)}… (+${s.length - n} chars)` : s;
};

// ── a character by her id or her name ────────────────────────────────────────────────────────────────────────────
const CHAR_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** the zod words every tool's `character` takes */
export const CHARACTER_ARG = "her name (e.g. \"Elena\") or her id from characters";
/** AO3 (12-18, his blank-chat test: Claude typed Elena's id with the first 8 characters right and the rest made up):
 *  a character the agent names — her id, or her name (any case; a name that starts hers when only one does) — → her
 *  id on this account (retired ones left out). Anything else is refused with the account's characters by name and id,
 *  so the next call is right. One read of the account's characters. */
export async function characterRef(ctx: McpCtx, ref: string): Promise<{ id: string; name: string }> {
  const want = String(ref ?? "").trim();
  const { data, error } = await ctx.admin.from("characters").select("id, name, settings").eq("user_id", ctx.userId).limit(200);
  if (error) throw new Error(`characters read: ${error.message}`);
  const rows = ((data ?? []) as { id: string; name: unknown; settings: unknown }[])
    .filter((r) => !(r.settings && typeof r.settings === "object" && (r.settings as Record<string, unknown>).retired === true))
    .map((r) => ({ id: r.id, name: typeof r.name === "string" ? r.name.trim() : "" }));
  const key = want.toLowerCase();
  const hit = CHAR_UUID_RE.test(want)
    ? rows.filter((r) => r.id.toLowerCase() === key)
    : ((exact) => (exact.length ? exact : rows.filter((r) => r.name.toLowerCase().startsWith(key))))(rows.filter((r) => r.name.toLowerCase() === key));
  if (hit.length === 1) return hit[0];
  const names = rows.map((r) => `${r.name} (${r.id})`).join(", ");
  throw new McpRefusal(`${hit.length > 1 ? `"${want}" names more than one character` : `No character "${want}" on this account`}. Give her name or her id: ${names}. Nothing was done.`);
}
