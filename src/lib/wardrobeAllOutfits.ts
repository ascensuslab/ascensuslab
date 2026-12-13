// RD1k (2026-12-06, Adam: "one place with the outfits of ALL models, Clean / Raw / Done, and assign them to a model"):
// Library › All outfits — the rules, PURE (no next/*, no database, no fetch), shared by the page and the golden.
//
// Which pictures are outfits (docs/LIBRARY.md "All outfits") — RD1l (2026-12-06, Adam: the Raw tab showed 372 general
// Library pictures — headphones, product shots — as "Unassigned"), ONLY:
//   · every picture LINKED to a model (a wardrobe_character_items row — its path is raw*, clean*: the DB check);
//   · an unassigned Save to Library copy (…/outfit/studio-<16 hex>.<ext>: an extracted outfit not given to a model yet);
//   · RI1 (2026-12-07, Adam): an unassigned raw from the agency's intake (…/outfit/raw-<16 hex>.<ext>: a still frame the
//     VPS took from a Reels / TikTok link, POST /api/agency/raw-outfits — wardrobeRawIntake.ts), not given to a model yet;
//   · a picture that LOST its last model link (no link now, and an unlink once took one from it: the Trash's link rows,
//     the server's `unlinked` — wardrobeOutfitIndexServer.ts).
//   A general Library picture (kind outfit, a clothing tag, an upload never linked) stays in Pictures only.
// A picture's status (one tab each, each file once):
//   · Clean — any link of it sits at clean* (a model's Clean or a folder under it);
//   · Done  — else, a link sits at raw/done (or a folder under it). RD1p (the audit): Done ⇔ some model holds it at
//     raw/done — the links only, never "an outfit was extracted from it" (that redid Done after the user's Undo or
//     "Move back to Raw");
//   · Raw   — else.
//   Unassigned: a Save to Library copy is Clean; RD5b (2026-12-07, Adam: an intake raw — or one cleaned in a batch with no
//   destination — never left Raw after its clean, and could be cleaned and paid for twice): a picture with NO link, not a
//   Studio copy, from which at least one outfit was extracted (the pairs' outfitsOf) is Done; anything else Raw (an intake
//   raw included). The RD1p rule above stays for every LINKED picture: its links alone, never the pairs.
//   RS1 (2026-12-08, Adam): an unassigned picture whose Raw sort says « product » (labels.sort: no person, clothes shown —
//   src/lib/rawSort/decide.ts isSortedProduct) is Clean: it is already a clean product picture, never sent through
//   « Clean outfits ». (A linked one is moved to her Clean by the sort's filing — its links say Clean then.)
// The raw ↔ outfit pairs: one batch read for the account (the server's outfit index, wardrobeExtractedFrom.ts
// buildOutfitIndex — no bound; made_from read first once the columns are there, the derived chain else).
//
// Assign to <models> (assignPlanOf — the writes, and what each (picture, model) link was before, for Undo; RD1o: several
// models at once, one plan, one Undo). RD1p: PLANNED ON THE SERVER (POST /api/wardrobe/assign, wardrobeAssignServer.ts —
// the links and pairs as they stand now, never the page's cached copy); the Undo is compare-and-set (a link changed since
// is left as it is):
//   · RD1o: a picture a model ALREADY holds, in any folder, stays where it is (no duplicate — one link per picture and
//     model — and no surprise move); it counts as "already there";
//   · a Clean picture → her `cleanPath` ("clean", or a folder under it); RD1p: when she RECEIVES it (a new link), its
//     raw(s), found through the pairs, follow to HER raw/done only (a link added when she has none; her link in Raw or a
//     raw folder moved there; one in her Clean or Done left as it is) — never another model's;
//   · a Raw picture → her "raw"; a Done picture → "raw/done" (the status = the links);
//   · AS2 (2026-12-13, Adam): the reverse follower — a picture that sits in HER Done after the assign (written there, or
//     already held there) brings its clean outfit(s), found through the pairs, to her `cleanPath`: only one she holds in
//     no folder (one she holds anywhere stays where it is); a pick's own path always wins. A Raw picture with no pair, and
//     a Clean pick, are unchanged. The Library's other writes to her Done (POST /api/wardrobe/links with `with_clean`:
//     Add to / Move to / a drag onto her Done, Mark as done) run this same plan on the server;
//   · RD1p: the every-model Done move is Save to Library's alone (wardrobeFromOutputs.ts rawDoneMovesEveryOf), right after
//     the extraction — an assign never moves another model's raw.
//   Assigning never copies a file: links only. A link already at the asked path is not written again.

import { RAW_DONE_PATH, isRawDonePath, isRawTodoPath, linkRootOf, type WardrobeItem } from "@/lib/wardrobe";
import { isSortedProduct } from "@/lib/rawSort/decide";

/** the Library page's folder value for the view (`/library?folder=all-outfits`) — never a stored path */
export const ALL_OUTFITS_FOLDER = "all-outfits";
export const isAllOutfitsFolder = (f: string | null | undefined): boolean => f === ALL_OUTFITS_FOLDER;

export type OutfitStatus = "clean" | "raw" | "done";
/** the tabs, in order */
export const OUTFIT_TABS: readonly OutfitStatus[] = ["clean", "raw", "done"];

/** one derived pair: the outfit (a Save to Library copy) and a raw photo it was extracted from — Library item ids */
export type OutfitPair = { clean: string; raw: string };

type Linked = Pick<WardrobeItem, "id" | "characters" | "paths">;
type Judged = Linked & Pick<WardrobeItem, "url" | "kind" | "tags" | "labels">;
export type LinkAt = { character: string; path: string };

const lc = (s: string) => s.toLowerCase();
const STUDIO_COPY_RE = /\/outfit\/studio-[0-9a-f]{16}\.[a-z0-9]{2,5}$/i;
/** the url is a Save to Library copy (any account's shape: …/outfit/studio-<16 hex>.<ext>). Pure. */
export const isStudioCopyUrl = (url: string): boolean => STUDIO_COPY_RE.test(url.split(/[?#]/)[0]);

const RAW_INTAKE_RE = /\/outfit\/raw-[0-9a-f]{16}\.[a-z0-9]{2,5}$/i;
/** RI1: the url is an agency intake raw (any account's shape: …/outfit/raw-<16 hex of sha256>.<ext>). Pure. */
export const isRawIntakeUrl = (url: string): boolean => RAW_INTAKE_RE.test(url.split(/[?#]/)[0]);

/** a picture's links (each model once; a link read without a path → "raw") */
export const linksAt = (it: Linked): LinkAt[] => (it.characters ?? []).map((c) => ({ character: c, path: it.paths?.[c] ?? "raw" }));

/** the pictures an unlink took a link from (ids, lowercased) — the server's `unlinked` */
export type Unlinked = ReadonlySet<string>;
const NONE: Unlinked = new Set();

/** The picture belongs in All outfits (see the header): linked to a model, or an unassigned Studio copy, or an unassigned
 *  intake raw (RI1), or one that lost its last model link (`unlinked`). Pure. */
export function isOutfitItem(it: Judged, unlinked: Unlinked = NONE): boolean {
  if ((it.characters ?? []).length) return true;
  return isStudioCopyUrl(it.url) || isRawIntakeUrl(it.url) || unlinked.has(lc(it.id));
}

/** the pairs indexed both ways (ids lowercased) */
export type PairIndex = { rawsOf: ReadonlyMap<string, readonly string[]>; outfitsOf: ReadonlyMap<string, readonly string[]> };
export function pairIndexOf(pairs: readonly OutfitPair[]): PairIndex {
  const rawsOf = new Map<string, string[]>();
  const outfitsOf = new Map<string, string[]>();
  const add = (m: Map<string, string[]>, k: string, v: string) => {
    const xs = m.get(k) ?? [];
    if (!xs.includes(v)) xs.push(v);
    m.set(k, xs);
  };
  for (const p of pairs) {
    add(rawsOf, lc(p.clean), lc(p.raw));
    add(outfitsOf, lc(p.raw), lc(p.clean));
  }
  return { rawsOf, outfitsOf };
}

/** A picture's status and whether it is unassigned (see the header). A linked picture: its links only (RD1p: the pairs
 *  never make it Done). RD5b: an UNASSIGNED one (no link, not a Studio copy) with an outfit extracted from it (`pairs`'
 *  outfitsOf) is Done; without `pairs` (not read yet) it stays Raw. RS1: an unassigned one sorted « product » is Clean. Pure. */
export function outfitStatusOf(it: Judged, pairs?: PairIndex): { status: OutfitStatus; unassigned: boolean } {
  const links = linksAt(it);
  // unassigned: a Studio copy is an extracted outfit (Clean); RD5b: a raw already cleaned is Done; an intake raw (RI1) and
  // anything else is Raw
  if (!links.length) {
    if (isStudioCopyUrl(it.url)) return { status: "clean", unassigned: true };
    // RS1: a picture the Raw sort found to be a product (clothes alone) is Clean
    if (isSortedProduct(it)) return { status: "clean", unassigned: true };
    return { status: (pairs?.outfitsOf.get(lc(it.id))?.length ?? 0) > 0 ? "done" : "raw", unassigned: true };
  }
  if (links.some((l) => linkRootOf(l.path) === "clean")) return { status: "clean", unassigned: false };
  if (links.some((l) => isRawDonePath(l.path))) return { status: "done", unassigned: false };
  return { status: "raw", unassigned: false };
}

export type OutfitEntry<T extends Judged = WardrobeItem> = { item: T; status: OutfitStatus; unassigned: boolean; models: string[] };

/** The view's pictures, each once, in the Library's order, with its status and the models that have it. Pure. */
export function allOutfitsOf<T extends Judged>(items: readonly T[], idx: PairIndex, unlinked: Unlinked = NONE): OutfitEntry<T>[] {
  const seen = new Set<string>();
  const out: OutfitEntry<T>[] = [];
  for (const it of items) {
    const id = lc(it.id);
    if (seen.has(id) || !isOutfitItem(it, unlinked)) continue;
    seen.add(id);
    out.push({ item: it, ...outfitStatusOf(it, idx), models: [...(it.characters ?? [])] }); // RD5b: the pairs passed
  }
  return out;
}

/** the filters: the models picked (any of them has it) and "Unassigned" — none on = every picture; both = either */
export type OutfitFilter = { models: ReadonlySet<string>; unassigned: boolean };
export const NO_FILTER: OutfitFilter = { models: new Set(), unassigned: false };
export function passesFilter(e: Pick<OutfitEntry, "models" | "unassigned">, f: OutfitFilter): boolean {
  if (!f.models.size && !f.unassigned) return true;
  return (f.unassigned && e.unassigned) || e.models.some((m) => f.models.has(m));
}
/** each tab's count under the filters. Pure. */
export function tabCountsOf(entries: readonly Pick<OutfitEntry, "status" | "models" | "unassigned">[], f: OutfitFilter): Record<OutfitStatus, number> {
  const n: Record<OutfitStatus, number> = { clean: 0, raw: 0, done: 0 };
  for (const e of entries) if (passesFilter(e, f)) n[e.status]++;
  return n;
}
/** the open tab's pictures under the filters. Pure. */
export function tabEntriesOf<E extends Pick<OutfitEntry, "status" | "models" | "unassigned">>(entries: readonly E[], tab: OutfitStatus, f: OutfitFilter): E[] {
  return entries.filter((e) => e.status === tab && passesFilter(e, f));
}

// ── Assign ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** one link write: these pictures linked to `character` at `path` (a link of hers elsewhere MOVES there) */
export type LinkSet = { character: string; path: string; ids: string[] };
/** a (picture, model) link as it was before the assign: its path, or null (no link then) */
export type LinkBefore = { id: string; character: string; path: string | null };
/** one model the selection goes to, with her Clean (or a folder under it) for the Clean pictures */
export type AssignTarget = { character: string; cleanPath?: string };
export type AssignPlan = {
  writes: LinkSet[];
  before: LinkBefore[];
  /** what the toast says: the pictures assigned (a new link for at least one model) by status, and how many; the raws
   *  that went to Done (any model); AS2: the clean outfits that followed a Done picture to a model's Clean (any model); the
   *  (picture, model) pairs left as they were because she already had it */
  n: { clean: number; raw: number; done: number; toDone: number; toClean: number; assigned: number; already: number };
};

/** How many of `picks` (ids) each model already holds, in any folder — the menu's "has 2 of 5" / "Already has all of
 *  them". Keys = the models' ids lowercased. Pure. */
export function heldCountsOf(picks: readonly string[], items: readonly Linked[]): Map<string, number> {
  const want = new Set(picks.map(lc));
  const out = new Map<string, number>();
  for (const it of items) {
    if (!want.has(lc(it.id))) continue;
    want.delete(lc(it.id));
    for (const c of new Set((it.characters ?? []).map(lc))) out.set(c, (out.get(c) ?? 0) + 1);
  }
  return out;
}

/** The writes that assign `picks` (ids) to one model or several (`to`: her id, with `cleanPath` = her Clean or a folder
 *  under it; or the targets, each with her own Clean folder) — see the header. RD1o: a picture a model ALREADY holds, in
 *  any folder, stays where it is (counted in `n.already`); only the follower rule moves a link of hers (RD1p: the raw of
 *  an outfit she receives, from her Raw to her raw/done). `items` = the pictures with their links (the server reads the
 *  picks and their raws as they stand). One plan for every model: one `before` (one Undo). Pure. */
export function assignPlanOf(
  picks: readonly string[],
  items: readonly Judged[],
  pairs: readonly OutfitPair[] | PairIndex,
  to: string | readonly AssignTarget[],
  cleanPath = "clean",
): AssignPlan {
  const idx = Array.isArray(pairs) ? pairIndexOf(pairs as OutfitPair[]) : (pairs as PairIndex);
  const byId = new Map(items.map((it) => [lc(it.id), it]));
  const cur = (id: string, c: string): string | null => {
    const it = byId.get(id);
    if (!it) return null;
    const k = (it.characters ?? []).find((x) => lc(x) === c);
    return k === undefined ? null : (it.paths?.[k] ?? "raw");
  };
  // each model once (the first target's Clean folder wins)
  const targets: { her: string; cleanPath: string }[] = [];
  for (const t of typeof to === "string" ? [{ character: to, cleanPath }] : to) {
    const her = lc(t.character);
    if (her && !targets.some((x) => x.her === her)) targets.push({ her, cleanPath: t.cleanPath || "clean" });
  }
  // (picture, model) → the path it should have; a pick's own path is final, a follower never overrides it
  const want = new Map<string, { id: string; character: string; path: string; pick: boolean }>();
  const key = (id: string, c: string) => `${id}|${c}`;
  const set = (id: string, c: string, path: string, pick: boolean) => {
    const had = want.get(key(id, c));
    if (had?.pick && !pick) return;
    want.set(key(id, c), { id, character: c, path, pick });
  };
  const ids = [...new Set(picks.map(lc))].filter((id) => byId.has(id));
  // RD5b: the pairs passed — an unassigned raw already cleaned (Done) goes to her raw/done, as its tab says
  const statusOf = new Map(ids.map((id) => [id, outfitStatusOf(byId.get(id)!, idx).status]));
  let already = 0;
  for (const { her, cleanPath: herClean } of targets)
    for (const id of ids) {
      const status = statusOf.get(id)!;
      // RD1o: she already has it (any folder) → it stays where it is (no duplicate, no surprise move)
      const held = cur(id, her) !== null;
      if (held) already++;
      if (status === "clean") {
        if (held) continue;
        set(id, her, herClean, true);
        // RD1p: she RECEIVES the outfit → its raw follows to HER Done only: a link added when she has none; hers in Raw
        // (or a raw folder) moves there; one in her Clean or Done stays (never pulled out); no other model's link moves
        for (const r of idx.rawsOf.get(id) ?? []) {
          if (!byId.has(r)) continue;
          const at = cur(r, her);
          if (at === null || isRawTodoPath(at)) set(r, her, RAW_DONE_PATH, false);
        }
      } else if (!held) set(id, her, status === "done" ? RAW_DONE_PATH : "raw", true);
    }
  // AS2 (2026-12-13, Adam: a Done outfit assigned to her landed in her Done, its clean outfit never reached her Clean): a
  // pick that sits in HER Done after the plan (written there, or she already held it there) → its clean outfit(s), found
  // through the pairs, follow to her Clean folder — only one she holds in no folder (one she sorted stays where it is); a
  // pick's own path always wins (`set`). After every pick is placed, so the order of the picks never matters.
  for (const { her, cleanPath: herClean } of targets)
    for (const id of ids) {
      const at = want.get(key(id, her))?.path ?? cur(id, her);
      if (at === null || !isRawDonePath(at)) continue;
      for (const c of idx.outfitsOf.get(id) ?? []) if (byId.has(c) && cur(c, her) === null) set(c, her, herClean, false);
    }
  const groups = new Map<string, LinkSet>();
  const before: LinkBefore[] = [];
  const toDone = new Set<string>();
  const toClean = new Set<string>();
  const assigned = new Set<string>();
  for (const w of want.values()) {
    const was = cur(w.id, w.character);
    if (was === w.path) continue;
    before.push({ id: w.id, character: w.character, path: was });
    if (w.pick) assigned.add(w.id);
    if (w.path === RAW_DONE_PATH && (!w.pick || was !== null)) toDone.add(w.id);
    if (!w.pick && linkRootOf(w.path) === "clean") toClean.add(w.id);
    const g = groups.get(`${w.character}|${w.path}`) ?? { character: w.character, path: w.path, ids: [] };
    g.ids.push(w.id);
    groups.set(`${w.character}|${w.path}`, g);
  }
  const n = { clean: 0, raw: 0, done: 0, toDone: toDone.size, toClean: toClean.size, assigned: assigned.size, already };
  for (const id of assigned) n[statusOf.get(id)!]++;
  return { writes: [...groups.values()], before, n };
}

/** Undo of an assign: each (picture, model) link back at the path it had (one write per model and path), and the links
 *  the assign made from nothing removed (one unlink per model). Pure. */
export function undoPlanOf(before: readonly LinkBefore[]): { restore: LinkSet[]; unlink: { character: string; ids: string[] }[] } {
  const restore = new Map<string, LinkSet>();
  const unlink = new Map<string, { character: string; ids: string[] }>();
  for (const b of before) {
    if (b.path === null) {
      const u = unlink.get(b.character) ?? { character: b.character, ids: [] };
      if (!u.ids.includes(b.id)) u.ids.push(b.id);
      unlink.set(b.character, u);
    } else {
      const k = `${b.character}|${b.path}`;
      const r = restore.get(k) ?? { character: b.character, path: b.path, ids: [] };
      if (!r.ids.includes(b.id)) r.ids.push(b.id);
      restore.set(k, r);
    }
  }
  return { restore: [...restore.values()], unlink: [...unlink.values()] };
}

/** RD1p: one (picture, model) link an assign changed, as its compare-and-set Undo needs it: the path the assign wrote
 *  (`to`) and the one it had (`from`; null = no link then). */
export type AssignChange = { id: string; character: string; from: string | null; to: string };

/** The plan's changes (each written (picture, model) with its before and after). Pure. */
export function changesOfPlan(plan: Pick<AssignPlan, "writes" | "before">): AssignChange[] {
  const was = new Map(plan.before.map((b) => [`${lc(b.id)}|${lc(b.character)}`, b.path]));
  const out: AssignChange[] = [];
  for (const w of plan.writes)
    for (const id of w.ids) {
      const k = `${lc(id)}|${lc(w.character)}`;
      if (was.has(k)) out.push({ id: lc(id), character: lc(w.character), from: was.get(k) ?? null, to: w.path });
    }
  return out;
}

/** The Undo's compare-and-set groups: per (model, written path, path before) the pictures — each goes back to `from`
 *  (null: removed) only where it still sits at `to`. Pure. */
export function revertGroupsOf(changes: readonly AssignChange[]): { character: string; to: string; from: string | null; ids: string[] }[] {
  const out = new Map<string, { character: string; to: string; from: string | null; ids: string[] }>();
  for (const c of changes) {
    const k = `${lc(c.character)}|${c.to}|${c.from ?? ""}`;
    const g = out.get(k) ?? { character: lc(c.character), to: c.to, from: c.from, ids: [] };
    if (!g.ids.includes(lc(c.id))) g.ids.push(lc(c.id));
    out.set(k, g);
  }
  return [...out.values()];
}

/** Applies link writes to pictures' links, as the server would (a test / an optimistic view): `on` sets, off removes. Pure. */
export function applyLinkSets<T extends Linked>(items: readonly T[], sets: readonly LinkSet[], unlinks: readonly { character: string; ids: string[] }[] = []): T[] {
  return items.map((it) => {
    const id = lc(it.id);
    let paths: Record<string, string> = Object.fromEntries(linksAt(it).map((l) => [l.character, l.path]));
    let touched = false;
    for (const s of sets)
      if (s.ids.includes(id)) {
        paths = { ...paths, [s.character]: s.path };
        touched = true;
      }
    for (const u of unlinks)
      if (u.ids.includes(id) && u.character in paths) {
        const next = { ...paths };
        delete next[u.character];
        paths = next;
        touched = true;
      }
    return touched ? { ...it, characters: Object.keys(paths), paths } : it;
  });
}
