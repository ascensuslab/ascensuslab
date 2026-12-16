// HC1 (2026-12-16, Bartolic: "you have a good image of your model, let's say Elena … we put it in the carousel or any
// other mode, but we still have Aria selected … then it uses the Aria picture for the reference, but the actual image is
// Elena … When you click generate, in that case, it should warn us"): the character check before a Generate. PURE.
//
// Every Studio press (a plain model, every engine but the tools) hands over the files it sends; each one's character is
// found, in this order:
//   1. one of the SELECTED character's own pictures (her references, sheets, candid photos — herPlaces — and their
//      cut-outs) → hers, never asked about (two characters may share a file: Elena's slots are Valentine's files);
//   2. its `her` mark (Her photos stamps one of a character's pictures, CSW7) → that character;
//   3. the database (`facts`, read in the browser — components/studio/play/useHerFacts.ts): the reference rows that store
//      it (character_assets url / nobg_url), then the generation that made it — `model.rowCharacterOf`, the rule Saved's
//      save guard (SG1) and its Character filter use (Subject 1, params.characterIds[0], params.run.characterId); a file
//      tied to several characters is the selected one's when she is among them;
//   4. its folder (characters/<account>/<character>/…, lib/studio/herSwitch.ts folderHerOf).
// A file of ANOTHER live character (one of the page's list: a retired or deleted one is unknown) → ONE question for the
// press; no character selected, a file no one's (a Trending reel or frame, an upload, the Library) or the selected one's
// → the press goes through as before. Asked once per set: a "Generate with Aria" is remembered for the same files and
// character (`key`).

import { namesLine } from "@/lib/saved/saveGuard";
import { folderHerOf, herPlaces, type Her } from "@/lib/studio/herSwitch";

/** a file the press sends: its url, its kind (the words), and her mark when Her photos gave it one */
export type HerCheckPic = { url: string; kind?: "image" | "video" | "audio"; her?: { id: string } };
/** file url → the characters the database ties it to (its reference rows', then the generation's; empty = no row says) */
export type HerFacts = ReadonlyMap<string, readonly string[]>;
export type HerWho = { id: string; name: string };
/** the question to ask, or null (the press goes) */
export type HerCheck = {
  /** the set it asks about (the selected character + the other characters' files) — remembered after "Generate with" */
  key: string;
  selected: HerWho;
  /** the characters the other files were made for, most files first */
  origins: HerWho[];
  /** how many files are another character's / how many files were checked (her own references left out) */
  off: number;
  total: number;
  /** the words for a file: every one a video → "video", else "picture" */
  noun: "picture" | "video";
  /** "Switch to Elena": every other file is that one character's; null = not offered */
  instead: HerWho | null;
};

const low = (s: string) => s.trim().toLowerCase();
/** a url the database is asked about (a list filter takes no comma, brace, quote, backslash or space) */
export const askableUrl = (u: string): boolean => /^https:\/\//.test(u) && !/[,{}"\\\s()]/.test(u);

/** the selected character's own files: her pictures as Her photos lists them, and their cut-outs */
export function ownUrlsOf(c: Her | null): Set<string> {
  if (!c) return new Set();
  const cuts = Object.values(c.assets ?? {}).flat().map((a) => a.nobg_url ?? "");
  return new Set([...herPlaces(c).map((p) => p.url), ...cuts].filter(Boolean));
}

/** the urls the database still has to answer for this press (her own files and her-marked ones need none) */
export function herFactUrls(pics: readonly HerCheckPic[], selected: Her | null): string[] {
  if (!selected) return [];
  const own = ownUrlsOf(selected);
  return [...new Set(pics.filter((p) => p.url && !own.has(p.url) && !p.her?.id && askableUrl(p.url)).map((p) => p.url))];
}

/** a file's character (lower-cased id) by the order in the header; null = no one's */
export function herOriginOf(p: HerCheckPic, facts: HerFacts, own: ReadonlySet<string>, selectedId: string): string | null {
  const sel = low(selectedId);
  if (own.has(p.url)) return sel;
  if (p.her?.id) return low(p.her.id);
  // a file the database ties to several characters (a shared file) is hers when she is one of them
  const f = (facts.get(p.url) ?? []).map(low);
  if (f.length) return f.includes(sel) ? sel : f[0];
  return folderHerOf(p.url);
}

/** The decision. `names` = the page's live characters (id → name); an origin not in it never asks. */
export function herCheckOf(a: { selected: Her | null; pics: readonly HerCheckPic[]; facts: HerFacts; names: ReadonlyMap<string, string> }): HerCheck | null {
  if (!a.selected) return null;
  const sel = low(a.selected.id);
  const own = ownUrlsOf(a.selected);
  const names = new Map([...a.names].map(([id, n]) => [low(id), n]));
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  const offUrls: string[] = [];
  let total = 0;
  let videos = 0;
  for (const p of a.pics) {
    if (!p.url || seen.has(p.url)) continue;
    seen.add(p.url);
    const o = herOriginOf(p, a.facts, own, sel);
    if (o === sel) continue;
    total++;
    if (p.kind === "video") videos++;
    if (!o || !names.has(o)) continue;
    counts.set(o, (counts.get(o) ?? 0) + 1);
    offUrls.push(p.url);
  }
  if (!counts.size) return null;
  const off = offUrls.length;
  const origins = [...counts.entries()]
    .sort((x, y) => y[1] - x[1] || (names.get(x[0]) ?? "").localeCompare(names.get(y[0]) ?? ""))
    .map(([id]) => ({ id, name: names.get(id) ?? "" }));
  const selected = { id: sel, name: names.get(sel) ?? (a.selected.name?.trim() || "her") };
  return {
    key: `${sel}|${[...offUrls].sort().join(" ")}`,
    selected,
    origins,
    off,
    total,
    noun: videos === total ? "video" : "picture",
    instead: origins.length === 1 ? origins[0] : null,
  };
}

const plural = (n: number, noun: string) => `${noun}${n === 1 ? "" : "s"}`;

/** the dialog's words (English UI) */
export const HER_CHECK_COPY = {
  title: (g: HerCheck): string => {
    const who = namesLine(g.origins.map((o) => o.name));
    if (g.off < g.total) return `${g.off} of ${g.total} ${plural(g.total, g.noun)} ${g.off === 1 ? "is" : "are"} of ${who}`;
    return g.total === 1 ? `This ${g.noun} is of ${who}` : `These ${g.total} ${plural(g.total, g.noun)} are of ${who}`;
  },
  body: (g: HerCheck): string =>
    g.instead
      ? `${g.selected.name} is selected. Switch to ${g.instead.name}, or generate with ${g.selected.name} anyway?`
      : `${g.selected.name} is selected. Generate with ${g.selected.name} anyway?`,
  switchTo: (g: HerCheck): string => (g.instead ? `Switch to ${g.instead.name}` : ""),
  anyway: (g: HerCheck): string => `Generate with ${g.selected.name}`,
  cancel: "Cancel",
  /** the toast after "Switch to Elena": nothing is sent yet */
  switched: (name: string): { title: string; detail: string } => ({ title: `${name} is selected`, detail: "Nothing was sent. Check the bar, then press Generate." }),
} as const;

/** the question in one line (the goldens) */
export const herCheckText = (g: HerCheck): string => `${HER_CHECK_COPY.title(g)}. ${HER_CHECK_COPY.body(g)}`;
