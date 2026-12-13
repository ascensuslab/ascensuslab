// RD1p (2026-12-06, the audit: the Assign was planned from the page's 5-minute cached links and pairs): Library › All
// outfits' Assign, PLANNED ON THE SERVER, and its compare-and-set Undo. SERVER logic, free of next/* and of the database
// client (the routes hand their reads and writes in as `AssignDeps`), so the golden drives it offline.
//   assign: the client sends { item_ids, models: [{ character_id, clean_path? }] } → the server reads the picks' links
//     and the pairs (the account's outfit index) AS THEY STAND, then their raws' links, plans with the same pure
//     wardrobeAllOutfits.ts assignPlanOf, writes it (one link write per (model, path)), and answers the toast's numbers,
//     every touched picture's links (the page patches them) and the exact `changes` — each (picture, model) link with the
//     path it had (`from`, null = none) and the one written (`to`) — for Undo. AS2 (2026-12-13): the picks' clean
//     outfits are read too (a picture landing in her Done brings them to her Clean — their links are in `changes`).
//   AS2 · followCleansOnServer: the same plan after a plain link write to her Done (POST /api/wardrobe/links with
//     `with_clean`: Add to / Move to / a drag onto her Done, Mark as done) — the pictures sit in her
//     Done already (picks she holds: nothing moves), so only their clean outfit(s) are written.
//   undo: the client sends the `changes` back → each link goes back to `from` (null: removed) ONLY where it still sits at
//     `to` (the database's own compare-and-set: wardrobeLinks.ts casRevertLinks — no Trash row for a removed link); a
//     link changed since is skipped and counted (the toast says so).
// Every read and write is scoped to the account by the route's deps; an id that is not the account's → 404, nothing
// written.

import { LINK_IDS_MAX, linkRootOf, normalizeLinkPath, type WardrobeItemLinks } from "@/lib/wardrobe";
import { assignPlanOf, changesOfPlan, revertGroupsOf, type AssignChange, type AssignPlan, type AssignTarget, type OutfitPair } from "@/lib/wardrobeAllOutfits";

/** at most this many models in one assign, and changes in one Undo */
export const ASSIGN_MODELS_MAX = 50;
export const ASSIGN_CHANGES_MAX = 5000;

export const ASSIGN_ERR = {
  badBody: `The request needs { item_ids: [1–${LINK_IDS_MAX} picture ids], models: [1–${ASSIGN_MODELS_MAX} { character_id, clean_path? }] }.`,
  badPath: "clean_path must be clean, or a folder under it (\"clean/gym girl\").",
  badUndo: `The request needs { changes: [1–${ASSIGN_CHANGES_MAX} { id, character, from, to }] }.`,
  character: "character not found",
  item: "wardrobe item not found",
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const readId = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);
type LinkRef = { character: string; path: string };
export type Refusal = { error: string; status: 400 | 404 };

export type AssignBody = { picks: string[]; targets: AssignTarget[] };
/** POST /api/wardrobe/assign's body → the request (ids lowercased, each once; each model once, her Clean folder in its
 *  stored form, "clean" when absent), or the refusal: 400 a body that is not one / a Clean folder that is not one; 404 an
 *  id that is not a UUID. Pure. */
export function readAssignBody(raw: unknown): { ok: AssignBody } | Refusal {
  if (!isObj(raw) || !Array.isArray(raw.item_ids) || !raw.item_ids.length || raw.item_ids.length > LINK_IDS_MAX) return { error: ASSIGN_ERR.badBody, status: 400 };
  if (!Array.isArray(raw.models) || !raw.models.length || raw.models.length > ASSIGN_MODELS_MAX) return { error: ASSIGN_ERR.badBody, status: 400 };
  const picks = raw.item_ids.map(readId);
  if (picks.some((x) => !x)) return { error: ASSIGN_ERR.item, status: 404 };
  const targets: AssignTarget[] = [];
  for (const m of raw.models) {
    if (!isObj(m)) return { error: ASSIGN_ERR.badBody, status: 400 };
    const character = readId(m.character_id);
    if (!character) return { error: ASSIGN_ERR.character, status: 404 };
    const cleanPath = m.clean_path === undefined || m.clean_path === null || m.clean_path === "" ? "clean" : normalizeLinkPath(m.clean_path);
    if (!cleanPath || linkRootOf(cleanPath) !== "clean") return { error: ASSIGN_ERR.badPath, status: 400 };
    if (!targets.some((t) => t.character === character)) targets.push({ character, cleanPath });
  }
  return { ok: { picks: [...new Set(picks as string[])], targets } };
}

/** POST /api/wardrobe/assign/undo's body → the changes (ids lowercased, paths in their stored form), or the refusal. Pure. */
export function readUndoBody(raw: unknown): { ok: AssignChange[] } | Refusal {
  if (!isObj(raw) || !Array.isArray(raw.changes) || !raw.changes.length || raw.changes.length > ASSIGN_CHANGES_MAX) return { error: ASSIGN_ERR.badUndo, status: 400 };
  const out: AssignChange[] = [];
  for (const c of raw.changes) {
    if (!isObj(c)) return { error: ASSIGN_ERR.badUndo, status: 400 };
    const id = readId(c.id);
    const character = readId(c.character);
    if (!id) return { error: ASSIGN_ERR.item, status: 404 };
    if (!character) return { error: ASSIGN_ERR.character, status: 404 };
    const to = normalizeLinkPath(c.to);
    const from = c.from === null ? null : normalizeLinkPath(c.from);
    if (!to || (c.from !== null && !from)) return { error: ASSIGN_ERR.badUndo, status: 400 };
    out.push({ id, character, from, to });
  }
  return { ok: out };
}

/** What the core needs — the routes build them on the service-role client, each scoped to the account. */
export type AssignDeps = {
  /** of these ids, the account's characters */
  characters(ids: readonly string[]): Promise<ReadonlySet<string>>;
  /** the account's Library pictures with these ids (id, url, kind; RS1: `labels` = { sort } only, the Raw sort's answer —
   *  an unassigned picture sorted « product » is Clean) */
  items(ids: readonly string[]): Promise<{ id: string; url: string; kind: string; labels?: Record<string, unknown> }[]>;
  /** these pictures' links as they stand now (item id → { character, path }[]) */
  linksOf(ids: readonly string[]): Promise<ReadonlyMap<string, readonly LinkRef[]>>;
  /** the account's outfit ↔ raw pairs (the server's index) */
  pairs(): Promise<readonly OutfitPair[]>;
  /** link these pictures to her at `path` (a link already there moves) */
  link(ids: readonly string[], character: string, path: string): Promise<{ items: WardrobeItemLinks[] } | { notFound: string }>;
  /** the compare-and-set revert (wardrobeLinks.ts casRevertLinks) → the "<id>|<character>" keys reverted */
  revert(groups: ReturnType<typeof revertGroupsOf>): Promise<ReadonlySet<string>>;
};

export type AssignDone = {
  n: AssignPlan["n"];
  /** every (picture, model) link the assign changed — Undo's input */
  changes: AssignChange[];
  /** every touched picture's links after the writes */
  items: WardrobeItemLinks[];
};
/** a write failed part-way: what was written so far (Undo can still revert it) */
export class AssignPartial extends Error {
  constructor(
    message: string,
    readonly changes: AssignChange[],
  ) {
    super(message);
  }
}

const linksOfIds = async (deps: AssignDeps, ids: readonly string[]): Promise<WardrobeItemLinks[]> => {
  const now = await deps.linksOf(ids);
  return ids.map((id) => {
    const ls = now.get(id) ?? [];
    return { id, characters: ls.map((l) => l.character.toLowerCase()), paths: Object.fromEntries(ls.map((l) => [l.character.toLowerCase(), l.path])) };
  });
};

/** The assign (see the header): read as it stands, plan (assignPlanOf), write, answer. */
export async function assignOnServer(deps: AssignDeps, body: AssignBody): Promise<AssignDone | Refusal> {
  const [chars, picked, pairs] = await Promise.all([deps.characters(body.targets.map((t) => t.character)), deps.items(body.picks), deps.pairs()]);
  if (body.targets.some((t) => !chars.has(t.character))) return { error: ASSIGN_ERR.character, status: 404 };
  const mine = new Set(picked.map((it) => it.id.toLowerCase()));
  if (body.picks.some((id) => !mine.has(id))) return { error: ASSIGN_ERR.item, status: 404 };
  // the picks' raws AND (AS2) the picks' clean outfits, through the pairs — the account's pictures only. AS2: the pairs
  // whose raw is a pick ride along too (an unassigned raw already cleaned is Done — RD5b — and a picture landing in her
  // Done brings its clean outfit(s), assignPlanOf)
  const want = new Set(body.picks);
  const used = pairs.filter((p) => want.has(p.clean.toLowerCase()) || want.has(p.raw.toLowerCase()));
  const otherIds = [...new Set(used.flatMap((p) => [p.raw.toLowerCase(), p.clean.toLowerCase()]))].filter((id) => !want.has(id));
  const others = otherIds.length ? await deps.items(otherIds) : [];
  const all = [...picked, ...others];
  const ids = [...new Set(all.map((it) => it.id.toLowerCase()))];
  const links = await deps.linksOf(ids);
  const judged = all.map((it) => {
    const ls = links.get(it.id.toLowerCase()) ?? links.get(it.id) ?? [];
    return { id: it.id.toLowerCase(), url: it.url, kind: it.kind as "outfit", tags: [] as string[], ...(it.labels ? { labels: it.labels } : {}), characters: ls.map((l) => l.character.toLowerCase()), paths: Object.fromEntries(ls.map((l) => [l.character.toLowerCase(), l.path])) };
  });
  const plan = assignPlanOf(body.picks, judged, used, body.targets);
  const done: AssignPlan["writes"] = [];
  for (const w of plan.writes) {
    try {
      const r = await deps.link(w.ids, w.character, w.path);
      if ("notFound" in r) throw new Error(r.notFound);
    } catch (e) {
      throw new AssignPartial(e instanceof Error ? e.message : String(e), changesOfPlan({ writes: done, before: plan.before }));
    }
    done.push(w);
  }
  const touched = [...new Set(plan.writes.flatMap((w) => w.ids))];
  return { n: plan.n, changes: changesOfPlan(plan), items: touched.length ? await linksOfIds(deps, touched) : [] };
}

/** The Undo (see the header): compare-and-set per link → how many came back, how many were left (changed since), every
 *  touched picture's links now. */
export async function undoAssignOnServer(deps: AssignDeps, changes: readonly AssignChange[]): Promise<{ reverted: number; skipped: number; items: WardrobeItemLinks[] }> {
  const done = await deps.revert(revertGroupsOf(changes));
  const keys = new Set(changes.map((c) => `${c.id}|${c.character}`));
  let reverted = 0;
  for (const k of keys) if (done.has(k)) reverted++;
  const ids = [...new Set(changes.map((c) => c.id))];
  return { reverted, skipped: keys.size - reverted, items: await linksOfIds(deps, ids) };
}

/** AS2: after a link write that put `ids` in her Done (raw/done or a folder under it), their clean outfit(s) she holds in
 *  no folder → her "clean" — the Assign's own plan (assignOnServer: the pictures are hers already, so only the followers
 *  are written) → the clean links written (`changes`, for an Undo through undoAssignOnServer), their links now, and how
 *  many clean outfits were added. */
export async function followCleansOnServer(deps: AssignDeps, ids: readonly string[], character: string): Promise<{ changes: AssignChange[]; items: WardrobeItemLinks[]; added: number }> {
  const r = await assignOnServer(deps, { picks: [...new Set(ids.map((x) => x.toLowerCase()))], targets: [{ character: character.toLowerCase(), cleanPath: "clean" }] });
  if ("error" in r) return { changes: [], items: [], added: 0 };
  return { changes: r.changes, items: r.items, added: r.n.toClean };
}
