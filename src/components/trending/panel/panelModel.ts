// The set bar per the rule and the Studio panel — the PURE model (slice SR3, Studio round 11, 2026-10-31 —
// design/2026-10-31-saturday-studio-brief/handoff/studio-round-11/CHANGES.md §4.1–4.5, RULE-actions.md;
// opus5-changes/2026-10-31-studio-round-11/BRIEF.md decisions 7, 8, 11, 13). No React, no network: TrendingSelect.tsx
// (the bars), panel/StudioPanel.tsx (the panel), TrendingPage / SavedPage and scripts/trending-ui-golden.mts read it.
//   - PANEL_COPY: the drawn strings verbatim (§4.1 §4.2 §4.4); the ones the handoff lacks are marked "(SR3)" and listed in
//     docs/changes/2026-10-31-studio-round-11.md "Strings not in the handoff"
//   - a set's shape: what each picked entry is (a reel, a post, a photo — Saved's picture of a post — or one of Saved's
//     outputs), counted; the kind with the most entries decides (ties: the destinations' order, reel → photo → post)
//   - where they go (§4.3): a reel goes only to Wan 3.0, a photo to Image, a post to Carousel, an output nowhere; Seedance
//     takes none of them (it makes originals from templates). Only the main kind's destination can be picked; the others
//     are greyed with the line that says why (the drawn rule: "a mixed set greys what doesn't fit the majority and says
//     how many it leaves out")
//   - Open in the Studio (§4.5): Wan 3.0 → the reels in the set's order (`/studio/wan?reels=…&for=&src=` — the bulk; ONE
//     reel → `/studio/wan?reel=…&for=` — the single screen); Image / Carousel → ONE photo / post (a set of several opens
//     the first — several into Image / Carousel is out of this round, BRIEF "Out of this program")

import { selectable, TR_COPY, type ReelRow } from "@/components/trending/trendingModel";
import { MODE_NAMES } from "@/components/studio/door/doorView";
import { studioCarouselHref, studioImageHref, studioReelsHref, studioVideoHref, type ReelsSource } from "@/components/studio/studioView";

const fmt = (n: number): string => n.toLocaleString("en-US");

export type SetKind = "reel" | "post" | "photo" | "output";
/** a destination of the panel: the Studio's four modes (the door's paths) */
export type PanelDest = "wan" | "seedance" | "image" | "carousel";
export const PANEL_DESTS: readonly PanelDest[] = ["wan", "seedance", "image", "carousel"];
/** what each destination takes (Seedance: nothing a set holds — it makes originals from templates) */
export const KIND_OF_DEST: Readonly<Record<PanelDest, SetKind | null>> = { wan: "reel", seedance: null, image: "photo", carousel: "post" };
const DEST_OF_KIND: Readonly<Partial<Record<SetKind, PanelDest>>> = { reel: "wan", photo: "image", post: "carousel" };
/** the kinds a destination takes, in the destinations' order (the tie rule) */
const TAKEN: readonly SetKind[] = ["reel", "photo", "post"];
/** the order the counts are said in ("5 reels and 2 posts", "… and 1 output") */
const SAID: readonly SetKind[] = ["reel", "post", "photo", "output"];
const ONE: Readonly<Record<SetKind, string>> = { reel: "reel", post: "post", photo: "photo", output: "output" };
const MANY: Readonly<Record<SetKind, string>> = { reel: "reels", post: "posts", photo: "photos", output: "outputs" };
export const nounOf = (k: SetKind, n: number): string => (n === 1 ? ONE[k] : MANY[k]);
const SRC_WORD: Readonly<Record<ReelsSource, string>> = { trending: "Trending", saved: "Saved" };

/** "a" · "a and b" · "a, b and c" (`or` for Seedance's line) */
const listOf = (xs: readonly string[], last = "and"): string => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} ${last} ${xs[xs.length - 1]}`);

// ── the words (CHANGES §4, verbatim; "(SR3)" = not in the handoff) ──────────────────────────────────────────────────────
export const PANEL_COPY = {
  // §4.1 the set bar
  /** the pills' group names (Trending-Studio.dc.html) */
  selection: "The selection",
  tools: "Do with the selection",
  clear: "Clear the selection",
  saveTo: "Save to a collection",
  /** "Download 7 originals" (one: "Download 1 original" — SR3) */
  download: (n: number) => `Download ${fmt(n)} ${n === 1 ? "original" : "originals"}`,
  /** "Copy 7 ids" (one: "Copy 1 id" — SR3) */
  copyIds: (n: number) => `Copy ${fmt(n)} ${n === 1 ? "id" : "ids"}`,
  /** (SR3) Saved's own verbs as icon buttons */
  moveTo: "Move to a collection",
  removeHere: (n: number) => `Remove ${fmt(n)} from this collection`,
  removeSaved: (n: number) => `Remove ${fmt(n)} from Saved`,
  /** (SR3 follow-up) a profile's library: AR3's Recreate as an icon button — the sheet's own title (RC_COPY.title); no post
   *  in the set: off, `Recreate posts with Qwen` */
  recreate: (n: number) => (n > 0 ? `Recreate ${fmt(n)} ${n === 1 ? "post" : "posts"} with Qwen` : "Recreate posts with Qwen"),
  doInStudio: "Do in the Studio",
  doTip: "Pick where they go: Wan 3.0 Prime, Seedance 2.5, Image or Carousel",
  doneTip: "Leave Select mode",
  // §4.2 the panel
  panel: "Do in the Studio",
  collapse: "Collapse",
  collapseTip: "Collapse — your settings stay",
  title: (n: number) => `Do ${fmt(n)} in the Studio`,
  where: "Where they go",
  forLabel: "For",
  forWhich: "For which character",
  /** the footer's line (Image / Carousel: SR3) */
  note: "Nothing is paid here. Each reel shows its price in the Studio.",
  noteOne: "Nothing is paid here. It shows its price in the Studio.",
  // §4.4 collapsed
  collapsed: "Do in the Studio, collapsed",
  expand: "Open the panel again",
  openShort: "Open in the Studio",
  forName: (name: string) => `for ${name}`,
} as const;

// ── the set's shape ─────────────────────────────────────────────────────────────────────────────────────────────────
/** one picked entry the Studio could take: its id (Saved's picture: `<id>#<n>`, 1-based — PI1's address) and kind */
export type SetEntry = { id: string; kind: Exclude<SetKind, "output"> };
export type SetShape = {
  /** the entries the Studio could take, in the set's order (the grid's — newest first) */
  entries: SetEntry[];
  counts: Record<SetKind, number>;
  /** the whole set (outputs included) */
  n: number;
  /** the kinds present, in the order they are said */
  kinds: SetKind[];
  /** the kind with the most entries among those a destination takes (ties: reel → photo → post); null = none */
  main: SetKind | null;
};

/** a picked row → what it is (Saved's row carries `slide`: a picture of a post saved by itself — PI1); null = nothing a
 *  set takes (a reel with no video never gets picked) */
export function kindOfRow(r: ReelRow & { slide?: number | null }): Exclude<SetKind, "output"> | null {
  if (typeof r.slide === "number") return "photo";
  if (selectable(r)) return "reel";
  if (r.item.type === "carousel") return "post";
  return null;
}

/** the set (its rows in the set's order; Saved's outputs as a count — they have no destination) → its shape */
export function setShapeOf(rows: readonly (ReelRow & { slide?: number | null })[], outputs = 0): SetShape {
  const entries: SetEntry[] = [];
  for (const r of rows) {
    const kind = kindOfRow(r);
    if (kind) entries.push({ id: r.item.id, kind });
  }
  const counts: Record<SetKind, number> = { reel: 0, post: 0, photo: 0, output: Math.max(0, outputs) };
  for (const e of entries) counts[e.kind]++;
  let main: SetKind | null = null;
  for (const k of TAKEN) if (counts[k] > 0 && (main === null || counts[k] > counts[main])) main = k;
  return { entries, counts, n: entries.length + counts.output, kinds: SAID.filter((k) => counts[k] > 0), main };
}

/** "7 reels" · "5 reels and 2 posts" · "5 reels, 2 posts and 1 output" — the selection's title and the panel's sub */
export const countWordsOf = (s: Pick<SetShape, "counts" | "kinds">): string => listOf(s.kinds.map((k) => `${fmt(s.counts[k])} ${nounOf(k, s.counts[k])}`));

/** the one destination the set can go to (the main kind's), null = none */
export const pickableDestOf = (s: SetShape): PanelDest | null => (s.main ? (DEST_OF_KIND[s.main] ?? null) : null);
/** the destination in effect: the one picked when it can be picked, else the default (§4.5: Wan 3.0 for reels) */
export const destOf = (s: SetShape, picked: PanelDest | null): PanelDest | null => {
  const can = pickableDestOf(s);
  return picked && picked === can ? picked : can;
};

/** §4.3 a destination's line for this set (CHANGES' table; the photo / post shapes are the same rule, said the same way) */
export function destLineOf(d: PanelDest, s: SetShape): string {
  const mixed = s.kinds.length > 1;
  if (d === "seedance") return `Takes no ${listOf(s.kinds.map((k) => ONE[k]), "or")}. It makes originals from templates.`;
  const kd = KIND_OF_DEST[d]!;
  const M = s.main;
  if (M && kd === M) {
    const c = s.counts[M];
    if (!mixed) {
      if (d === "wan") return c === 1 ? "Copies the reel. Opens it in Wan 3.0 Prime." : "Copies each reel. Opens them lined up in bulk.";
      if (c === 1) return d === "image" ? "Puts her in the photo. Opens it in Image." : "Makes her version of the post. Opens it in Carousel.";
      return `One ${ONE[M]} at a time for now: opens the first of the ${fmt(c)}.`;
    }
    const out = listOf(s.kinds.filter((k) => k !== M).map((k) => `${fmt(s.counts[k])} ${nounOf(k, s.counts[k])}`));
    if (d === "wan") return c === 1 ? `Opens the reel. Leaves out ${out}.` : `Opens the ${fmt(c)} reels in bulk. Leaves out ${out}.`;
    return c === 1 ? `Opens the ${ONE[M]}. Leaves out ${out}.` : `Opens the first of the ${fmt(c)} ${MANY[M]}. Leaves out ${out}.`;
  }
  // greyed: the set is another kind (one kind: "Takes photos, not reels."), or holds more of another (the count says so)
  const other = M ?? (s.kinds[0] as SetKind | undefined) ?? "reel";
  if (!mixed) return `Takes ${MANY[kd]}, not ${MANY[other]}.`;
  const c = s.counts[other];
  return `${fmt(c)} of the ${fmt(s.n)} ${c === 1 ? `is a ${ONE[other]}` : `are ${MANY[other]}`}. Pick ${MANY[kd]} only to use it.`;
}

/** how many entries Open sends to `d` (Wan 3.0: every reel; Image / Carousel: one — out of this round past one) */
export const opensOf = (d: PanelDest | null, s: SetShape): number => {
  if (!d) return 0;
  const kd = KIND_OF_DEST[d];
  if (!kd) return 0;
  return d === "wan" ? s.counts.reel : Math.min(1, s.counts[kd]);
};

export type DestView = {
  dest: PanelDest;
  name: string;
  /** the door's picture (SR1: public/studio/door/<mode>.webp) */
  picture: string;
  line: string;
  state: "picked" | "can" | "greyed";
  /** the picked line of a mixed set reads in ink, 500 (Trending-Studio.dc.html) */
  strong: boolean;
};
export type PanelView = {
  title: string;
  sub: string;
  dests: DestView[];
  /** the destination in effect (null: nothing in the set has one — Open is off) */
  dest: PanelDest | null;
  /** the line under For */
  explain: string;
  /** the footer's black button: `Open 7 in the Studio` · a part of the set: `Open 5 reels in the Studio` */
  openLabel: string;
  note: string;
  /** §4.4: `Wan 3.0 · 7 reels` and the destination's picture */
  dockTitle: string;
  dockPicture: string | null;
};

const pictureOf = (d: PanelDest): string => `/studio/door/${d}.webp`;

/** the panel as drawn for this set (`picked` = the H4 store's `dest`) */
export function panelViewOf(s: SetShape, src: ReelsSource, picked: PanelDest | null): PanelView {
  const dest = destOf(s, picked);
  const can = pickableDestOf(s);
  const mixed = s.kinds.length > 1;
  const dests: DestView[] = PANEL_DESTS.map((d) => ({
    dest: d,
    name: MODE_NAMES[d],
    picture: pictureOf(d),
    line: destLineOf(d, s),
    state: d === dest ? "picked" : d === can ? "can" : "greyed",
    strong: d === dest && mixed,
  }));
  const kd = dest ? KIND_OF_DEST[dest] : null;
  const o = opensOf(dest, s);
  const words = countWordsOf(s);
  const explain =
    dest === "wan"
      ? o === 1
        ? "Opens Wan 3.0 Prime with the reel. Her pictures, the outfit, a note and the settings are set there, it shows its price, and nothing runs until you press Run."
        : `Opens Wan 3.0 Prime with the ${fmt(o)} reels lined up in bulk. Her pictures, the outfit, a note and the settings are set there, each reel shows its price, and nothing runs until you press Run.`
      : dest === "image" || dest === "carousel"
        ? `Opens ${MODE_NAMES[dest]} with the ${s.counts[kd!] > 1 ? "first " : ""}${ONE[kd!]}. The settings are set there, it shows its price, and nothing runs until you press Run.`
        : "";
  return {
    title: PANEL_COPY.title(s.n),
    sub: s.n ? `${words}${mixed ? "," : ""} from ${SRC_WORD[src]}` : "",
    dests,
    dest,
    explain,
    openLabel: !kd || !o ? PANEL_COPY.openShort : o === s.n ? `Open ${fmt(o)} in the Studio` : `Open ${fmt(o)} ${nounOf(kd, o)} in the Studio`,
    note: dest === "wan" || !dest ? PANEL_COPY.note : PANEL_COPY.noteOne,
    dockTitle: dest && kd ? `${MODE_NAMES[dest]} · ${fmt(o)} ${nounOf(kd, o)}` : PANEL_COPY.panel,
    dockPicture: dest ? pictureOf(dest) : null,
  };
}

/** §4.5 where Open goes: Wan 3.0 → the set's reels in its order (several: the bulk; one: the single screen); Image /
 *  Carousel → the first photo / post (a picture's address `<id>#<n>` as PI1 hands it); null = nothing to open */
export function openHrefOf(s: SetShape, d: PanelDest | null, characterId: string | null, src: ReelsSource): string | null {
  if (d === "wan") {
    const ids = s.entries.filter((e) => e.kind === "reel").map((e) => e.id);
    if (!ids.length) return null;
    return ids.length === 1 ? studioVideoHref(ids[0]!, characterId) : studioReelsHref(ids, characterId, src);
  }
  if (d === "image" || d === "carousel") {
    const e = s.entries.find((x) => x.kind === KIND_OF_DEST[d]);
    if (!e) return null;
    return d === "image" ? studioImageHref("trending", e.id, characterId) : studioCarouselHref("trending", e.id, characterId);
  }
  return null;
}

/** For's default (the Copy sheet's own rule — CHANGES round 9 §4 "Defaults"): the set's For character when every entry
 *  shares one, else the page's Character filter, else the last used, else the first of ours; a pick counts only when it
 *  is one of ours */
export function panelCharacterOf(o: { picked: string | null; forIds: readonly (string | null)[]; hint: string | null; last: string | null; ids: readonly string[] }): string | null {
  const ours = (x: string | null | undefined): x is string => !!x && o.ids.includes(x);
  if (ours(o.picked)) return o.picked;
  const f = o.forIds[0] ?? null;
  const shared = f && o.forIds.every((x) => x === f) ? f : null;
  return [shared, o.hint, o.last].find(ours) ?? o.ids[0] ?? null;
}

/** the selection pill's line: `7 selected` (`· 1 hidden` when a filter hides some — H3's plan call 1) */
export const selLineOf = (n: number, hidden: number): string => (n ? TR_COPY.selected(n, hidden) : TR_COPY.selectNone);
