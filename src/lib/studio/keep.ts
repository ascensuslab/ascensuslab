// The Studio's work kept when leaving it (CSW7, 2026-12-01 — Bartolic, parked "for after the redesign": Studio → Feed →
// back, or a hard reload, puts the bar back exactly). The browser keeps, per Studio (Image / Video) and per account:
//   the draft     lib/studio/play.ts StudioDraft (engine, her, the pictures with their ticks and order, the prompt, the
//                 template, the settings, the tries) — `studio-play:v1:<studio>@<who>`, as SP1 kept it, now per account
//   the tools     their inputs (tools/useTools: Keyframe's reel, Cut-out's and Depth map's picture and model; its frames)
//                 and Neon's draft (tools/useHelper) — their keys, per account
//   the view      this file's KeptView: the try on show, the right side's source with each feed's filter and scroll
//                 place, the bar's scroll place, Your tries' template filter, her three replaced for Character swap's
//                 bar, Keyframe's playhead
// A key from before (no account in it) is taken over once by the first account that reads it, then removed (readAdopt).
// Pure: the browser storage is passed in.

import { sourceKeyOf, type SourceKey } from "@/lib/studio/source";
import type { HerThree } from "@/lib/studio/characterSwap";

/** whose work a key holds: the account (workspace) and the person in it — "me" outside the app's shell */
export function keeperOf(team: { account: { id: string }; actor: { id: string } }): string {
  const a = team.account.id.trim();
  const p = team.actor.id.trim();
  if (!a && !p) return "me";
  return !p || p === a ? a : `${a || "me"}~${p}`;
}
/** a stored key, for one keeper */
export const keptKey = (base: string, who: string): string => `${base}@${who || "me"}`;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
/** the JSON at `key`; when there is none, the first of the `legacy` keys that holds one is taken over: copied to `key`
 *  and removed (so a second account on this browser does not take it too). Nothing / unreadable → null. */
export function readAdopt(store: Store, key: string, legacy: readonly string[] = []): unknown {
  try {
    const raw = store.getItem(key);
    if (raw !== null) return JSON.parse(raw);
    for (const k of legacy) {
      const old = store.getItem(k);
      if (old === null) continue;
      store.setItem(key, old);
      store.removeItem(k);
      return JSON.parse(old);
    }
  } catch {
    // unreadable: nothing kept
  }
  return null;
}

export type Feed = Exclude<SourceKey, "output">;
export const FEEDS: readonly Feed[] = ["trending", "saved", "her"];
/** ST1: the Trending Hub's query in the Studio (its filters and view, as /trending puts them in its URL), at most this long */
export const TRQ_MAX = 2000;
/** a kept Hub query, checked: a query string's own characters only, no "?" in front ("" = the Studio's first one) */
export const readTrq = (v: unknown): string => (typeof v === "string" && v.length <= TRQ_MAX && /^[\w%.~*'()!:,;=&+@-]*$/.test(v) ? v : "");

/** the Studio's view as left (see the header) */
export type KeptView = {
  v: 1;
  /** the try on show (a tile's key: a run id, `<run>#<take>`, `frame:<id>`); null = the newest */
  sel: string | null;
  /** what the right side shows */
  side: SourceKey;
  /** each feed's scroll place (px from its top) */
  places: Partial<Record<Feed, number>>;
  /** ST1: the Trending Hub's query (its view and filters; "" = the Studio's first one — an older view's "Which" is
   *  dropped) and Saved's folder ("" = every folder) */
  trq: string;
  folder: string;
  /** SL2: the Saved view's query (the Studio's Saved is the Saved page — its folder, filters and sort, as /saved puts them
   *  in its URL; "" = `folder` alone, as before) */
  svq: string;
  /** the bar's scroll place */
  bar: number;
  /** Your tries narrowed to one template ("none" = made without one); null = all */
  tplShow: string | null;
  /** her three replaced for Character swap's bar (per character, as the page holds them; null = taken out) */
  her: { cid: string | null; pics: Partial<HerThree> };
  /** Keyframe's playhead, seconds */
  at: number;
};

export const newKeptView = (): KeptView => ({ v: 1, sel: null, side: "output", places: {}, trq: "", folder: "", svq: "", bar: 0, tplShow: null, her: { cid: null, pics: {} }, at: 0 });

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const KEY_RE = /^[\w:#.-]{1,120}$/;
const ID_RE = /^[0-9a-f-]{36}$/i;
const px = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(Math.min(v, 1e7)) : 0);
const url = (v: unknown): string | undefined => (typeof v === "string" && /^https?:\/\/\S{1,1000}$/.test(v) ? v : undefined);

/** the stored view read back, each part checked (a bad part → its default); anything else → a fresh one. Pure. */
export function readKeptView(v: unknown): KeptView {
  const d = newKeptView();
  if (!isObj(v) || v.v !== 1) return d;
  const places: KeptView["places"] = {};
  if (isObj(v.places)) for (const f of FEEDS) if (px(v.places[f])) places[f] = px(v.places[f]);
  const her = isObj(v.her) ? v.her : {};
  const herPics: Partial<HerThree> = {};
  // CSW8: null = taken out of the bar (her own is not sent)
  if (isObj(her.pics)) {
    const pics = her.pics;
    for (const k of ["face", "bust", "body"] as const) {
      if (url(pics[k])) herPics[k] = url(pics[k]);
      else if (pics[k] === null) herPics[k] = null;
    }
  }
  const cid = typeof her.cid === "string" && ID_RE.test(her.cid) ? her.cid.toLowerCase() : null;
  return {
    v: 1,
    sel: typeof v.sel === "string" && KEY_RE.test(v.sel) ? v.sel : null,
    side: sourceKeyOf(v.side) ?? d.side,
    places,
    trq: readTrq(v.trq),
    folder: typeof v.folder === "string" && (v.folder === "" || KEY_RE.test(v.folder)) ? v.folder : d.folder,
    svq: readTrq(v.svq),
    bar: px(v.bar),
    tplShow: v.tplShow === "none" || (typeof v.tplShow === "string" && ID_RE.test(v.tplShow)) ? (v.tplShow as string) : null,
    her: { cid, pics: cid ? herPics : {} },
    at: typeof v.at === "number" && Number.isFinite(v.at) && v.at > 0 ? Math.min(v.at, 86_400) : 0,
  };
}
