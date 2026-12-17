// FI1 · find a file by the id Copy ID wrote, and show how it was made (2026-12-17 — Bartolic: "when I copy the ID of an
// image and try to search for it, it doesn't find it … I want to know how that image was generated … it opens Lightbox,
// probably, and I should be able to see how it was generated, or open it in Studio"). PURE, client-safe: Search's route
// (lib/search/server.ts), the open route (api/media/open), the opener (components/mediaOpen) and the golden read it.
//   readMediaRef   the text Copy ID wrote (MI1, lib/mediaIds.ts) → the row it names: a row's uuid ("<uuid>" — a generation,
//                  a step, her reference, a Library picture), "<uuid>#<n>" (the n-th file of a row that holds several,
//                  1-based), a Trending post or highlight ("profile:instagram:Dd4asdTjS9w", "manual:FR:121bfa92a924",
//                  "-1004285810078:1819", "highlight:instagram:179…", each with "#<n>" for one picture). A storage key (a
//                  file no row stores: "1790….png") names no row, so it is no id here.
//   MediaHit       what the server found for one (lib/findByIdServer.ts), in the shape the opener needs
//   fileOfHit      the file the id names
//   lbItemOfHit    the Lightbox item of a hit that is NOT a generations row: a step's own file (a depth map, a clip, a
//                  frame — Made from = the files it was sent, Open workflow = the run step by step), her reference, a
//                  Library picture, a Trending picture or reel. A generations row goes through the Feed's own pipeline
//                  in the opener (feedItems openedItemsOf → lightboxItemsOf), so its Details read as in All generations.
import type { LbItem, LbRow, LbSource } from "@/components/lightbox/lightboxModel";
import type { GenRow } from "@/lib/jobs";
import { runShortId } from "@/lib/displayIds";
import { imageClassOf, videoClassOf } from "@/lib/models/sizeClass";
import { slotDef, slotTitle } from "@/lib/characterSlots";

// ── the id ──
export type MediaRef =
  /** a row of the account's tables (generations, workflow_steps, character_assets, wardrobe_items); n = the 1-based file */
  | { kind: "row"; id: string; n: number | null }
  /** a Trending post or highlight (everyone's tables); n = the 1-based picture */
  | { kind: "trending"; id: string; n: number | null };

const ROW_RE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:#([1-9][0-9]{0,2}))?$/i;
// a Trending id: a prefix, a colon, the rest (lib/saved/model.ts TARGET_ID_RE's characters); the post ids keep their case
const TRENDING_RE = /^([A-Za-z0-9._-]{1,40}:[A-Za-z0-9._:-]{1,160})(?:#([1-9][0-9]{0,2}))?$/;

/** the row a copied id names; null = not an id Copy ID writes */
export function readMediaRef(raw: string): MediaRef | null {
  const t = String(raw ?? "").trim();
  let m = ROW_RE.exec(t);
  if (m) return { kind: "row", id: m[1].toLowerCase(), n: m[2] ? Number(m[2]) : null };
  m = TRENDING_RE.exec(t);
  // "13:54" is a time, not a post
  if (m && !/^\d{1,2}:\d{2}$/.test(m[1])) return { kind: "trending", id: m[1], n: m[2] ? Number(m[2]) : null };
  return null;
}
/** the id as Copy ID writes it */
export const refText = (r: MediaRef): string => (r.n ? `${r.id}#${r.n}` : r.id);

// ── what the server found ──
type Obj = Record<string, unknown>;
/** a workflow run as the hit names it: its name and its built-in (the Studio target) */
export type HitRun = { id: string; parent: string | null; slug: string | null; name: string | null };
export type MediaHit =
  /** a generations row (an output): the whole row; `n` = the 1-based file the id names (1 when it holds one) */
  | { kind: "generation"; ref: string; n: number; row: GenRow; character: string | null; run: HitRun | null }
  /** a step's own file */
  | {
      kind: "step";
      ref: string;
      url: string;
      step: { id: string; run_id: string; key: string; kind: string; status: string; inputs: Obj | null; outputs: Obj | null; usd: number | null; created_at: string };
      run: HitRun | null;
    }
  /** her reference picture */
  | {
      kind: "reference";
      ref: string;
      asset: { id: string; url: string; nobg_url: string | null; name: string | null; label: string | null; role: string; slot: number | null; width: number | null; height: number | null; created_at: string };
      character: { id: string; name: string } | null;
    }
  /** a Library picture */
  | { kind: "library"; ref: string; item: { id: string; url: string; kind: string | null; folder: string | null; name: string | null; width: number | null; height: number | null; created_at: string; description: string | null } }
  /** a Trending post's picture or reel, or a highlight's story */
  | {
      kind: "trending";
      ref: string;
      url: string;
      video: boolean;
      poster: string | null;
      /** 0-based place among the post's media; its count */
      index: number;
      count: number;
      post: { id: string; network: string | null; handle: string | null; original_url: string | null; caption: string | null; at: string | null; highlight: boolean };
    };

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const VIDEO_RE = /\.(mp4|webm|mov|m4v)(\?|#|$)/i;
export const isVideoUrl = (u: string): boolean => VIDEO_RE.test(u);

/** the step's file an id names — lib/mediaIds stepMediaId's rule read back: "#<n>" = the n-th of `urls`; the bare id =
 *  its url / video / image, else its only url */
export function stepFileOf(outputs: unknown, n: number | null): string | null {
  if (!isObj(outputs)) return null;
  const many = Array.isArray(outputs.urls) ? outputs.urls.filter((u): u is string => typeof u === "string" && !!u) : [];
  if (n) return many[n - 1] ?? null;
  return [outputs.url, outputs.video, outputs.image].find((u): u is string => typeof u === "string" && !!u) ?? many[0] ?? null;
}

/** the file the id names */
export function fileOfHit(h: MediaHit): string | null {
  if (h.kind === "generation") {
    const list = (h.row.image_urls ?? []).filter((u): u is string => typeof u === "string" && !!u);
    return list[Math.min(Math.max(h.n, 1), list.length) - 1] ?? null;
  }
  if (h.kind === "reference") return h.asset.url;
  if (h.kind === "library") return h.item.url;
  return h.url;
}

// ── the words ──
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "17 Dec" (+ the year when it is not this year's) */
export function dayOf(iso: string | null | undefined, now: number = Date.now()): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "";
  const d = new Date(t);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : ""}`;
}
const fileNameOf = (u: string): string => {
  const last = u.split("#")[0].split("?")[0].split("/").pop() ?? "";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};
const extOf = (u: string): string => (/\.([a-z0-9]{2,5})$/i.exec(fileNameOf(u))?.[1] ?? "").toUpperCase();
const RATIOS: [number, string][] = [[9 / 16, "9:16"], [16 / 9, "16:9"], [3 / 4, "3:4"], [4 / 3, "4:3"], [1, "1:1"], [2 / 3, "2:3"], [3 / 2, "3:2"], [4 / 5, "4:5"]];
const ratioOf = (ar: number): string => RATIOS.find(([v]) => Math.abs(ar - v) < 0.02)?.[1] ?? "";
const pos = (v: unknown): number => (typeof v === "number" && v > 0 ? v : typeof v === "string" && Number(v) > 0 ? Number(v) : 0);
const usdWords = (n: number): string => (n >= 0.01 ? `$${n.toFixed(2)}` : `$${n.toFixed(4)}`);

export const FIND_COPY = {
  /** the Search group */
  group: "Pictures and videos",
  picture: "Picture",
  video: "Video",
  step: (key: string) => `Step · ${key}`,
  reference: "Reference",
  library: "Library",
  trending: "On Trending",
  inTrash: "In Trash",
  opening: (id: string) => `Opening ${id}…`,
  notFound: "Nothing in this account has that id",
  notFoundDetail: "Copy ID gives the id of the row that stores the file; this one may be another account's or deleted.",
  failed: "This one failed, so it has no file",
} as const;

/** a step's inputs as Made from: every file it was sent, by the input's name ("video", "like", "images 2") */
export function stepSourcesOf(inputs: unknown): LbSource[] {
  if (!isObj(inputs)) return [];
  const out: LbSource[] = [];
  const seen = new Set<string>();
  const add = (label: string, u: string) => {
    if (!/^https:\/\//.test(u) || seen.has(u)) return;
    seen.add(u);
    const video = isVideoUrl(u);
    out.push({ label, meta: fileNameOf(u), thumb: u, url: u, ...(video ? { video: true } : {}) });
  };
  for (const [k, v] of Object.entries(inputs)) {
    if (typeof v === "string") add(k, v);
    else if (Array.isArray(v)) v.forEach((x, i) => (typeof x === "string" ? add(`${k} ${i + 1}`, x) : isObj(x) && typeof x.url === "string" ? add(`${k} ${i + 1}`, x.url) : null));
    else if (isObj(v) && typeof v.url === "string") add(k, v.url);
  }
  return out.slice(0, 12);
}

/** the run view, step by step — "Open workflow" */
export const runViewHref = (runId: string): string => `/history/${runId}`;

/** The Lightbox item of a hit that is not a generations row (see the header); null = a generations row, or no file. */
export function lbItemOfHit(h: MediaHit, now: number = Date.now()): LbItem | null {
  if (h.kind === "generation") return null;
  if (h.kind === "step") {
    const { step } = h;
    const o = isObj(step.outputs) ? step.outputs : {};
    const video = isVideoUrl(h.url);
    const w = pos(o.width);
    const ht = pos(o.height);
    const ar = w && ht ? w / ht : video ? 9 / 16 : 3 / 4;
    const cls = w && ht ? (video ? videoClassOf(w, ht) : imageClassOf(w, ht)) : "";
    const inputs = isObj(step.inputs) ? step.inputs : {};
    const model = str(inputs.model) || str(inputs.modelId);
    const info: LbRow[] = [
      { label: "Run", value: runShortId(h.run?.parent ?? step.run_id) },
      { label: "Step", value: step.key, title: step.kind },
      { label: "Date", value: dayOf(step.created_at, now) },
      { label: "Output", value: [cls, ratioOf(ar)].filter(Boolean).join(" · ") || "—", ...(w && ht ? { title: `${Math.round(w)} × ${Math.round(ht)} px` } : {}) },
      ...(video ? [{ label: "Length", value: pos(o.seconds) ? `${pos(o.seconds).toFixed(1)} s` : "—" }] : []),
      ...(model ? [{ label: "Model", value: model }] : []),
      ...(pos(step.usd) ? [{ label: "Cost", value: `≈ ${usdWords(pos(step.usd))} · your key` }] : []),
      { label: "File", value: fileNameOf(h.url) },
    ];
    return {
      key: `step:${h.ref}`,
      url: h.url,
      video,
      ar,
      ratio: ratioOf(ar),
      id: FIND_COPY.step(step.key),
      dbId: h.ref,
      name: h.run?.name || FIND_COPY.step(step.key),
      sub: FIND_COPY.step(step.key),
      seconds: video ? pos(o.seconds) : 0,
      sources: stepSourcesOf(step.inputs),
      info,
      file: { type: extOf(h.url) || (video ? "MP4" : "PNG"), bytes: null },
      link: { href: runViewHref(h.run?.parent ?? step.run_id) },
      thumb: h.url,
    };
  }
  if (h.kind === "reference") {
    const a = h.asset;
    const w = a.width ?? 0;
    const ht = a.height ?? 0;
    const def = a.slot ? slotDef(a.slot) : null;
    const who = h.character?.name ?? FIND_COPY.reference;
    const label = a.label?.trim() || a.name?.trim() || a.role;
    const info: LbRow[] = [
      def ? { label: "Slot", value: slotTitle(def.n) } : { label: "Label", value: label },
      ...(w > 0 && ht > 0 ? [{ label: "Size", value: `${w} × ${ht}` }] : []),
      { label: "File", value: a.name?.trim() || fileNameOf(a.url) },
      { label: "Added", value: dayOf(a.created_at, now) },
    ];
    return {
      key: `ref:${a.id}`,
      url: a.url,
      video: isVideoUrl(a.url),
      ar: w > 0 && ht > 0 ? w / ht : 3 / 4,
      ratio: "",
      id: def ? slotTitle(def.n) : label,
      dbId: a.id,
      name: who,
      seconds: 0,
      sources: [],
      info,
      file: { type: extOf(a.url), bytes: null },
      link: { href: a.url, external: true },
      thumb: a.nobg_url ?? a.url,
      reference: { cut: a.nobg_url ?? null, copyId: a.id, card: { a: def ? `${who} · ${def.nn}` : `${who} · ${FIND_COPY.reference}`, b: def ? def.name : label }, actions: {} },
    };
  }
  if (h.kind === "library") {
    const it = h.item;
    const w = it.width ?? 0;
    const ht = it.height ?? 0;
    const ar = w > 0 && ht > 0 ? w / ht : 3 / 4;
    const info: LbRow[] = [
      ...(it.folder ? [{ label: "Folder", value: it.folder }] : []),
      ...(it.kind ? [{ label: "Kind", value: it.kind }] : []),
      ...(w > 0 && ht > 0 ? [{ label: "Size", value: `${w} × ${ht}` }] : []),
      { label: "Added", value: dayOf(it.created_at, now) },
      ...(it.description ? [{ label: "About", value: it.description, title: it.description }] : []),
      { label: "File", value: it.name?.trim() || fileNameOf(it.url) },
    ];
    return {
      key: `lib:${it.id}`,
      url: it.url,
      video: isVideoUrl(it.url),
      ar,
      ratio: ratioOf(ar),
      id: it.name?.trim() || FIND_COPY.library,
      dbId: h.ref,
      name: FIND_COPY.library,
      seconds: 0,
      sources: [],
      info,
      file: { type: extOf(it.url), bytes: null },
      link: null,
      thumb: it.url,
    };
  }
  const p = h.post;
  const handle = p.handle ? `@${p.handle}` : FIND_COPY.trending;
  const info: LbRow[] = [
    ...(p.network ? [{ label: "Platform", value: p.network.charAt(0).toUpperCase() + p.network.slice(1) }] : []),
    { label: "Profile", value: handle },
    ...(p.at ? [{ label: "Posted", value: dayOf(p.at, now) }] : []),
    ...(h.count > 1 ? [{ label: p.highlight ? "Story" : "Picture", value: `${h.index + 1} / ${h.count}` }] : []),
    ...(p.caption ? [{ label: "Caption", value: p.caption, title: p.caption }] : []),
  ];
  return {
    key: `trend:${h.ref}`,
    url: h.url,
    video: h.video,
    ar: 9 / 16,
    ratio: "",
    id: h.ref,
    dbId: h.ref,
    name: handle,
    sub: FIND_COPY.trending,
    seconds: 0,
    sources: [],
    info,
    file: { type: extOf(h.url) || (h.video ? "MP4" : "JPG"), bytes: null },
    link: p.original_url ? { href: p.original_url, external: true } : null,
    thumb: h.url,
    ...(h.poster ? { poster: h.poster } : {}),
  };
}
