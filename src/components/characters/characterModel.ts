// The Characters pages' model (Hairline U5, 2026-10-12 — Hairline README §6 "Characters"; round 7 CHANGES §9 "Agency
// names row + picker"; docs/HAIRLINE_PLAN.md D7 / D8 / D14; the phone package CHANGES §6). Pure: the cards' reference
// chips, the meta lines, the extras' tags (E2's `for_use`), the agency picker's rows, every string.
// Characters.tsx / CharacterPage.tsx draw it; scripts/characters-ui-golden.mts pins it.
// VO1 (2026-11-01 — opus5-changes/2026-11-01-agency-voices/BRIEF.md): the voice chip reads the agency's voices for her
// agency names (src/lib/trending/agencyVoices.ts voicesForNames); the voice section's line when she has some.
// CH1 (2026-11-05 — opus5-changes/2026-11-05-character-library-voices-ch1/BRIEF.md): the Library section's words and its
// link (libraryHref), the voice tile's words, the reference tile's "…".
// UI2 (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI2-references.md; the handoff's CHANGES.md "Removed"): the
// References sheet of 18 replaces the Face · Body · Expression sheet groups — their labels and add tiles, the section's line
// ("Each one can have a second version…"), the tags "Main · every model" / "Main · {model}" / "Not used yet" and the tiles
// that drew them (refTag, refTiles) are gone; the Extras group keeps its label, its add tile and extraTag (the explainer
// line is cut — DECISIONS 10). The sheet's own words are slotsModel.ts SLOT_COPY.

import { CHARACTER_ROLES, FOR_USE_ANY, forUseOf, type CharacterAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { voicesForNames, type AgencyVoice } from "@/lib/trending/agencyVoices";

/** Every string of the two pages (README §6, CHANGES §9 "Copy" — the apostrophes typographic; phone §6 "Copy"). The
 *  ones the spec does not draw are U5's (NOTES): the "…" sheet, the not-listed tooltip is the brief's. */
export const CH_COPY = {
  title: "Characters",
  newCharacter: "New character",
  allMeta: (chars: number, videos: number) => `${chars} ${chars === 1 ? "character" : "characters"} · ${videos} ${videos === 1 ? "video" : "videos"}`,
  videos: (n: number) => `${n} ${n === 1 ? "video" : "videos"}`,
  crumb: "Characters",
  switchTip: "Switch character",
  copyIdTip: "Copy the character id",
  copied: "Copied",
  agencyLabel: "Agency names",
  agencyChipTip: (name: string) => `What the agency calls her: ${name}`,
  agencyRemove: (name: string) => `Remove ${name}`,
  agencyNone: "none yet",
  agencyAddTip: "Add a name from the agency’s list",
  agencyAdd: "Add an agency name",
  agencySearch: "Search the agency’s names",
  agencyFrom: "From the agency’s list",
  agencyAdded: "added",
  agencyOn: (character: string) => `on ${character}`,
  agencyNoMatch: "Nothing matches",
  agencyNotListed: "not on the agency’s list",
  // phone (phone CHANGES §6 "Copy")
  back: "Back to Characters",
  sheetTitle: "Add an agency name",
  sheetDone: "Done",
  sheetScrim: "Close the agency names",
  references: "References",
  // EX1 (2026-10-25 — opus5-changes/2026-10-25-extras/BRIEFS.md): everything else of hers, each with a label (AR1's Solo /
  // Full sheet are extras now, "Solo sheet" / "Full sheet"); UI2: the group under the sheet, its add tile as built
  extras: "Extras",
  extrasAdd: "Add an extra",
  /** UI2: an extra's button and its Options (the design's words) */
  extraOpen: (label: string) => `Open ${label}`,
  extraOptions: (label: string) => `Options for ${label}`,
  /** EX1: an upload to Extras before Fable applies phase-bp (GET /api/characters/roles says so); UI2: to a slot before
   *  phase-cf, the same title */
  extrasNotYet: "Not added",
  /** EX1: the label an extra needs (asked before it is uploaded; edited in place under its tile) */
  extraLabel: "Label",
  extraLabelHint: "e.g. Full sheet, Tattoo",
  extraLabelAsk: "What is it? (required)",
  extraAdd: "Add",
  extraCancel: "Cancel",
  extraNeedsLabel: "An extra needs a label.",
  extraEvery: "Every model",
  forUse: (name: string) => `For ${name}`,
  voice: "Voice",
  voiceSub: "Used for sound in the video workflows, and by the agent",
  voiceAdd: "Add a voice: one clean recording, 10 to 30 seconds",
  /** VO1: the section's line when the agency has voices for her names (no provider named, no "AI") */
  voiceFrom: "Voice from the agency — the sample, as the agent and the video workflows will use it",
  // CH1 (2026-11-05): a voice tile's player (VoiceTile.tsx) — the play button, the two actions, a sample the browser may not play
  voicePlay: "Play",
  voicePause: "Pause",
  voiceDownload: "Download",
  voiceOpen: "Open",
  voiceNoSample: "No sample from the agency",
  // CH1 (2026-11-05): the Library section — her folder in the Library (CharacterFolder.tsx), after References
  library: "Library",
  /** LB5 (2026-11-06, Fable glue): the section shows her CLEAN folders only — the sub names the folder, nothing more (SR6) */
  librarySub: "Clean",
  libraryOpen: "Open in the Library",
  libraryAdd: "Add from the Library",
  libraryEmpty: "Nothing linked yet — drop pictures here or add from the Library.",
  libraryDrop: (name: string) => `Drop to upload to ${name}`,
  // CH1 §1b (2026-11-05): a reference tile's "…" (its menu — the lightbox now opens on a click on the picture)
  refMore: "Options",
  madeWith: (name: string) => `Made with ${name}`,
  openInFeed: "Open in the Feed",
  /** MP1: the sentinel's word while an older page is read (History's word, ACT_COPY.loadingOlder) */
  reading: "Reading…",
  more: "More",
  // the "…" sheet (not drawn: the old side panel's settings, same logic)
  settings: "Settings",
} as const;

// ── the cards ──

export type RefChip = { label: string; ok: boolean };
/** The four reference chips of a card (README §6: "Face · 2", "Body · 2" / "No body", "Sheet · 1" / "No sheet",
 *  "Voice" / "No voice"; a missing one in --m-mute). The voice is not stored (D7); VO1 (2026-11-01): the agency's voices
 *  for her agency names — "Voice" (one), "Voice · 2" (several), else "No voice" (none, or the listing not read). */
export function refChips(c: Pick<CharacterWithAssets, "assets" | "agency_names">, voices: readonly AgencyVoice[] = []): RefChip[] {
  const n = (r: CharacterRole) => c.assets?.[r]?.length ?? 0;
  const v = voicesForNames(voices, c.agency_names).length;
  return [
    n("face") ? { label: `Face · ${n("face")}`, ok: true } : { label: "No face", ok: false },
    n("body") ? { label: `Body · ${n("body")}`, ok: true } : { label: "No body", ok: false },
    n("expressions") ? { label: `Sheet · ${n("expressions")}`, ok: true } : { label: "No sheet", ok: false },
    v ? { label: v === 1 ? "Voice" : `Voice · ${v}`, ok: true } : { label: "No voice", ok: false },
  ];
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayStart = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
/** When a character was last used, in words: "today" · "yesterday" · a weekday within the week · "26 September"
 *  (+ the year when it is not this year's). null = never. */
export function lastUsedWords(iso: string | null | undefined, now: number): string | null {
  const t = iso ? new Date(iso).getTime() : NaN;
  if (!Number.isFinite(t)) return null;
  const days = Math.round((dayStart(now) - dayStart(t)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  const d = new Date(t);
  if (days < 7) return WEEKDAYS[d.getDay()];
  const y = d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : "";
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${y}`;
}
/** The card's last line: "Last used today"; never used → "Not used yet". */
export const lastUsedLine = (iso: string | null | undefined, now: number): string => {
  const w = lastUsedWords(iso, now);
  return w ? `Last used ${w}` : "Not used yet";
};
/** The one-character meta: "196 videos · last used today" (never used: the count alone). */
export const oneMeta = (videos: number, iso: string | null | undefined, now: number): string => {
  const w = lastUsedWords(iso, now);
  return w ? `${CH_COPY.videos(videos)} · last used ${w}` : CH_COPY.videos(videos);
};

/** The id chip: the first 8 of the UUID (README §6 "57ca70db"). */
export const shortCharacterId = (id: string): string => id.replace(/-/g, "").slice(0, 8);

// ── references (README §6 + D8; UI2: the sheet of 18 is slotsModel.ts — only the extras' tags are here) ──

/** The words a for_use tag shows as (from GET /api/characters/uses): null = every model. */
export type UseNames = Readonly<Record<string, string | null>>;

/** EX1: an extra's tag (no ★, so no "Main"): untagged "Every model" (an extra goes only where it is picked), tagged
 *  "For Qwen 2.1"; a tag the names do not know shows as itself */
export function extraTag(a: CharacterAsset, names: UseNames): string {
  const tag = forUseOf(a);
  if (tag === FOR_USE_ANY) return CH_COPY.extraEvery;
  return CH_COPY.forUse(names[tag] ?? (tag === "video" ? "videos" : tag === "image" ? "pictures" : tag));
}

/** Every for_use tag the character's pictures carry (to ask their names once). */
export const tagsOf = (c: Pick<CharacterWithAssets, "assets">): string[] =>
  [...new Set(CHARACTER_ROLES.flatMap((r) => (c.assets?.[r] ?? []).map(forUseOf)).filter((t) => t !== FOR_USE_ANY))];

// ── agency names (CHANGES §9 + D14) ──

export type AgencyOwner = { id: string; name: string; agency_names?: readonly string[] };
export type AgencyRow = { name: string; state: "free" | "added" | "other"; note: string; owner: string | null };

/** The character that carries an agency name (case-insensitive), else null. */
export function ownerOfName(name: string, characters: readonly AgencyOwner[]): AgencyOwner | null {
  const low = name.trim().toLowerCase();
  return characters.find((c) => (c.agency_names ?? []).some((n) => n.trim().toLowerCase() === low)) ?? null;
}

/** The picker's rows (CHANGES §9, the designer's open points answered by the brief): the agency's list, filtered by
 *  the trimmed query (contained, case aside), alphabetical with the names on another character LAST; each free /
 *  "added" (on this character) / "on {character}". The names this character carries that the list lacks are not rows
 *  (they show as chips with the faint dot). */
export function agencyRows(list: readonly string[], me: string, characters: readonly AgencyOwner[], q: string): AgencyRow[] {
  const needle = q.trim().toLowerCase();
  const seen = new Set<string>();
  const rows: AgencyRow[] = [];
  for (const raw of list) {
    const name = raw.trim();
    const low = name.toLowerCase();
    if (!name || seen.has(low)) continue;
    seen.add(low);
    if (needle && !low.includes(needle)) continue;
    const owner = ownerOfName(name, characters);
    if (!owner) rows.push({ name, state: "free", note: "", owner: null });
    else if (owner.id === me) rows.push({ name, state: "added", note: CH_COPY.agencyAdded, owner: owner.name });
    else rows.push({ name, state: "other", note: CH_COPY.agencyOn(owner.name), owner: owner.name });
  }
  const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
  return rows.sort((a, b) => Number(a.state === "other") - Number(b.state === "other") || collator.compare(a.name, b.name));
}

/** A chip's name is not on the agency's list (the faint dot + "not on the agency’s list"); unknown list → false. */
export function notListed(name: string, list: readonly string[] | null): boolean {
  if (!list) return false;
  const low = name.trim().toLowerCase();
  return !list.some((n) => n.trim().toLowerCase() === low);
}

/** This character's names after adding one at the end (a repeat, case aside, changes nothing). */
export const withName = (names: readonly string[], add: string): string[] =>
  names.some((n) => n.toLowerCase() === add.trim().toLowerCase()) ? [...names] : [...names, add.trim()];
/** …after removing one (case aside). */
export const withoutName = (names: readonly string[], drop: string): string[] => names.filter((n) => n.toLowerCase() !== drop.toLowerCase());

// ── CH1: the Library section ──
/** Her folder on the Library page: /library?folder=character:<id> (LB3's virtual folder). */
export const libraryHref = (id: string): string => `/library?folder=character:${encodeURIComponent(id)}`;

// ── Made with (README §6 "the same grid as the Feed … row heights [110, 140, 180, 230, 290]") ──
export const CH_ROW_H = [110, 140, 180, 230, 290] as const;
export const CH_SQUARE_N = [16, 13, 10, 8, 6] as const;
