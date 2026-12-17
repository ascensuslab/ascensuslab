"use client";

// /characters/[id] — one character.
//   The header block: the breadcrumb "Characters › {name}"; the 44 px avatar; the name + the ▾ switcher (a popover on the
//   popup glass); "…" (her settings in a sheet — CharacterSettings); "196 videos · last used today" + the id chip (copies
//   the id, "Copied" 1.4 s); the Agency names row (AgencyNames).
//   Then References (References.tsx — her sheet of 18 numbered slots, her turn, Extras), Library (LibrarySection below —
//   her Library folder, mounted from src/components/library/CharacterFolder.tsx), Her look (HerLook.tsx — CSW6: her words
//   in the Character swap prompt, characters.settings.look), Voice (VoiceSection below), Made with
//   {name} (MadeWith.tsx: the Feed's grid and lightbox; rows / squares · − · + in the floating control ViewTools.tsx,
//   kept per screen in "rs.character.shape" / "rs.character.size"; "Open in the Feed").
//   Phone: the pushed strip (Back to Characters · the name; no buttons on the right); References (her turn over the sheet
//   of 18 as 5 · 5 · 4 · 4, Extras a sideways row); the voice tiles; Made with 3-across 9:16. The settings are
//   desktop-only; references can be added on the phone (a tap on an empty slot, Upload, Add an extra; a picture's
//   actions through the lightbox's (i) sheet).
// Data: fetchCharacters (every character: the switcher and who carries which agency name), useCharacterStats (the
// counts, the same match as the grid), GET /api/characters/uses (the tags' words + the tile menu), GET
// /api/trending/agency-names (the agency's names: meta ∪ profiles), useMadeWith (the character's rows), useAgencyVoices
// (GET /api/trending/voices).
// Writes: PATCH /api/characters (agency_names — the whole list; the settings), /api/characters/assets (upload → record —
// to a slot, or to Extras with its label; Put in a slot / Move to Extras (PATCH slot); an extra's for_use / label;
// remove — the file stays in storage). The page reads her again after each write.
// - Extras: a picture chosen for Extras waits for its label (asked in place: References' LabelAsk) and only then goes up
//   and is recorded with it. While GET /api/characters/roles answers { extras: false } (or { slots: false }) the upload
//   is refused in words before anything is uploaded.
// - Files are placed by slotsModel.placeFiles — one on a tile takes that tile (a filled one is replaced), several go by
//   their names (a leading 01–18 to that slot when it is empty, else to Extras as "{name} 2"; no number → Extras, asking
//   for the label) — and a toast says where they went. Each picture going up shows on its tile at 50 % with the 2 px bar
//   (the upload 0–70 %, the record 100 %) until the next read shows it; a failed one turns its slot red until the next try
//   at that slot or its toast closes. A slot serves every model; its name is fixed (01 is her face ★ and 08 her body ★ —
//   characterSlots.ts).
// - One read per upload batch (a bar leaves with the first read that began after its picture was recorded); a Put in a
//   slot clears the slot's red and holds the slot until a read that began after its PATCH lands; a Replace names the
//   picture the person saw (the server replaces only it — a slot changed in between: the new picture goes to Extras,
//   said); the ambient blurs her avatar, else her first picture (slotsModel.ambientPicture).
// - Voice: the agency's voices for her agency names (docs/TRENDING.md "Agency voices") — one VoiceTile per voice (the
//   waveform, ◯▶, the time, Download · Open); none (or the listing not read) → the empty tile.

import dynamic from "next/dynamic";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAmbient } from "@/components/shell/Ambient";
import { usePushedStrip } from "@/components/shell/phoneSlots";
import { ShapeZoomTools, SoundTool, ViewToolsView, VtDivider, useViewTools } from "@/components/shell/ViewTools";
import { confirm as confirmDialog } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { DEFAULT_SIZE, type FeedShape } from "@/components/feed/feedItems";
import {
  CANDIDS_MIGRATION,
  EXTRAS_MIGRATION,
  EXTRA_ROLE,
  SLOTS_MIGRATION,
  addCandidPhoto,
  addCharacterAsset,
  addSlotAsset,
  candidsOf,
  characterAvatar,
  fetchCharacters,
  removeAsset,
  setAssetSlot,
  setAssetUse,
  slotOfAsset,
  updateCharacter,
  type CandidPhoto,
  type CharacterAsset,
  type CharacterWithAssets,
} from "@/lib/characters";
import { apiCall } from "@/lib/apiCall";
import { onCtPick, openCtPick, type CtPick } from "@/lib/ctExport/photoPick";
import { ctNamesOf } from "@/lib/ctExport/photos";
import { addCtPhotos } from "@/lib/ctExport/photosClient";
import { parallel } from "@/lib/parallel";
import { thumbUrl } from "@/lib/thumb";
import { uploadFile } from "@/lib/uploadClient";
import { useIsPhone } from "@/lib/useIsPhone";
import { useScrollPlace } from "@/lib/ui/useScrollPlace";
import { markReturn } from "@/lib/scrollPlace";
import { voicesForNames, type AgencyVoice } from "@/lib/trending/agencyVoices";
import AgencyNames from "./AgencyNames";
import CharacterSettings from "./CharacterSettings";
import HerLook from "./HerLook";
import Krea2Loras from "./Krea2Loras";
import { CharacterPic } from "./Characters";
import MadeWith, { finalGenerationsOf } from "./MadeWith";
import References, { type LabelPending, type PendingUpload, type UseOption } from "./References";
import CandidPhotos from "./CandidPhotos";
import { CANDID_COPY, ctFailedDetail, generationPicksOf, type GenerationPick } from "./candidsModel";
import TemplatesView from "./TemplatesView";
import { CHARACTER_TABS, CH_COPY, libraryHref, shortCharacterId, tagsOf, withName, withoutName, type CharacterTab, type UseNames } from "./characterModel";
import { SLOT_COPY, ambientPicture, filledSlots, pageMeta, placeFiles, slotAssets } from "./slotsModel";
import { errText, imageSize, isMigrationError } from "./characterUi";
import { useAgencyVoices } from "./useAgencyVoices";
import VoiceTile from "./VoiceTile";
import { orbFamiliesOf } from "@/components/voice/orbFamilies";
import { useVoiceGate } from "@/components/voice/useRealVoice";
import CharacterFolder from "@/components/library/CharacterFolder";
import type { LibraryPreload } from "@/components/library/LibraryBody";
import { useCharacterStats, useMadeWith } from "./useCharacterData";

// VE-7 (OP3): "Make her say" loads only for a login on the voice preview list
const RealVoicePanel = dynamic(() => import("@/components/voice/RealVoicePanel"), { ssr: false });

type Load = "loading" | "ok" | "missing" | "notfound" | "error";

// the view, per screen (the current choice persists per screen)
const SHAPE_KEY = "rs.character.shape";
const SIZE_KEY = "rs.character.size";
function useView(): [FeedShape, number, (s: FeedShape) => void, (z: number) => void] {
  const [shape, setShapeState] = useState<FeedShape>("rows");
  const [size, setSizeState] = useState<number>(DEFAULT_SIZE);
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const s = localStorage.getItem(SHAPE_KEY);
        if (s === "rows" || s === "square") setShapeState(s);
        const raw = localStorage.getItem(SIZE_KEY);
        const z = Number(raw);
        if (raw !== null && Number.isInteger(z) && z >= 0 && z <= 4) setSizeState(z);
      } catch {
        // a private window: the defaults
      }
    });
  }, []);
  const setShape = useCallback((s: FeedShape) => {
    setShapeState(s);
    try {
      localStorage.setItem(SHAPE_KEY, s);
    } catch {
      // not kept
    }
  }, []);
  const setSize = useCallback((z: number) => {
    const v = Math.max(0, Math.min(4, z));
    setSizeState(v);
    try {
      localStorage.setItem(SIZE_KEY, String(v));
    } catch {
      // not kept
    }
  }, []);
  return [shape, size, setShape, setSize];
}

// CP2 (2026-12-11): the page's top is one tab at a time — References · Clothing · Looks & LoRAs · Voice — so her
// generations sit a short scroll below. The tab is kept per screen ("rs.character.tab").
const TAB_KEY = "rs.character.tab";
function useTab(): [CharacterTab, (t: CharacterTab) => void] {
  const [tab, setTabState] = useState<CharacterTab>("refs");
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const t = localStorage.getItem(TAB_KEY);
        if (CHARACTER_TABS.some((x) => x.id === t)) setTabState(t as CharacterTab);
      } catch {
        // a private window: References
      }
    });
  }, []);
  const setTab = useCallback((t: CharacterTab) => {
    setTabState(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      // not kept
    }
  }, []);
  return [tab, setTab];
}

/** The tab row (role=tablist): the Pictures | Templates switch's look, at the left. */
function CharacterTabs({ tab, phone, onTab }: { tab: CharacterTab; phone: boolean; onTab: (t: CharacterTab) => void }) {
  return (
    <div className={phone ? "ch-tabs phone" : "ch-tabs"}>
      <div className="ch-viewseg" role="tablist" aria-label={CH_COPY.tabsLabel}>
        {CHARACTER_TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} data-tab={t.id} onClick={() => onTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The agency's names: GET /api/trending/agency-names → `names` (null = not known). Read once per page. The route
 *  answers meta ∪ profiles (src/lib/trending/agencyNames.ts) — meta's `models` alone lags behind the profiles. */
function useAgencyList(): string[] | null {
  const [list, setList] = useState<string[] | null>(null);
  useEffect(() => {
    let on = true;
    apiCall<{ names?: unknown[] }>("GET", "/api/trending/agency-names", undefined, "trending")
      .then((m) => {
        if (!on) return;
        const names = (Array.isArray(m.names) ? m.names : []).map((x) => (typeof x === "string" ? x.trim() : "")).filter(Boolean);
        setList([...new Set(names)]);
      })
      .catch(() => {});
    return () => {
      on = false;
    };
  }, []);
  return list;
}

/** can an extra be stored yet (GET /api/characters/roles — false until the extras migration is applied, with the words);
 *  a slot likewise; null = not known (an upload then goes, and the route answers in the same words). */
type RolesReady = { extras: boolean | null; words: string; slots: boolean | null; slotsWords: string; candids: boolean | null; candidsWords: string };
function useRolesReady(): RolesReady {
  const [got, setGot] = useState<RolesReady>({ extras: null, words: EXTRAS_MIGRATION, slots: null, slotsWords: SLOTS_MIGRATION, candids: null, candidsWords: CANDIDS_MIGRATION });
  useEffect(() => {
    let on = true;
    apiCall<{ extras?: boolean; words?: string; slots?: boolean; slotsWords?: string; candids?: boolean; candidsWords?: string }>("GET", "/api/characters/roles", undefined, "characters")
      .then(
        (r) =>
          on &&
          setGot({
            extras: r.extras === true,
            words: r.words ?? EXTRAS_MIGRATION,
            slots: typeof r.slots === "boolean" ? r.slots : null,
            slotsWords: r.slotsWords ?? SLOTS_MIGRATION,
            candids: typeof r.candids === "boolean" ? r.candids : null,
            candidsWords: r.candidsWords ?? CANDIDS_MIGRATION,
          }),
      )
      .catch(() => {});
    return () => {
      on = false;
    };
  }, []);
  return got;
}

/** the upload's share of a tile's bar (the upload fills 0–70 %; the record, the rest) */
const UPLOAD_PCT = 70;
/** a picture to put up: to slot n (`replace` — the id of the picture the person saw there, which leaves; only it — null
 *  = a plain add), or to Extras under its label */
/** a picture going up: a file for a slot, for Extras (its label) or for her candid photos (CA1); or one of our pictures
 *  copied into her candid photos (`copyFrom`, no file — the server copies it) */
type Upload =
  | ({ file: File; preview?: string } & ({ slot: number; replace: string | null } | { label: string } | { candid: true }))
  | { copyFrom: string; name: string; preview: string }
  // CA2: a Content Tracker photo the server brings in (`ct` = its answer: null = added, else why not — said by the caller)
  | { ct: Promise<string | null>; name: string; preview: string };
/** a picture going up with no preview of its own */
const NO_PREVIEW = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const withoutSlots = (f: ReadonlyMap<number, number>, ns: readonly number[]): ReadonlyMap<number, number> => {
  if (!ns.some((n) => f.has(n))) return f;
  const next = new Map(f);
  for (const n of ns) next.delete(n);
  return next;
};

/** The tags' words and the tile menu (GET /api/characters/uses). */
function useUses(tags: readonly string[]): { names: UseNames; uses: UseOption[] } {
  const [got, setGot] = useState<{ names: UseNames; uses: UseOption[] }>({ names: {}, uses: [] });
  const key = [...tags].sort().join(",");
  useEffect(() => {
    let on = true;
    apiCall<{ uses?: UseOption[]; names?: Record<string, string | null> }>("GET", `/api/characters/uses?tags=${encodeURIComponent(key)}`, undefined, "characters")
      .then((r) => on && setGot({ names: r.names ?? {}, uses: r.uses ?? [] }))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [key]);
  return got;
}

export default function CharacterPage({ id }: { id: string }) {
  const router = useRouter();
  const phone = useIsPhone();
  // KS1: back on her page (from the Studio, a picture opened) lands where it was left
  const placeRef = useScrollPlace(`character:${id}`);
  const cid = id.toLowerCase();
  const [all, setAll] = useState<CharacterWithAssets[] | null>(null);
  const [load, setLoad] = useState<Load>("loading");
  const [loadError, setLoadError] = useState("");
  const seq = useRef(0);
  const uid = useRef(0);
  // the pictures going up, each with its percent (mirrored in a ref: the writers read where the others are going)
  const pendingRef = useRef<PendingUpload[]>([]);
  const [pending, setPendingState] = useState<PendingUpload[]>([]);
  // (an updater that hands the same list back changes nothing: no render — the upload's progress events land every ≈ 50 ms)
  const setPending = useCallback((next: (p: PendingUpload[]) => PendingUpload[]) => {
    const was = pendingRef.current;
    const now = next(was);
    if (now === was) return;
    pendingRef.current = now;
    setPendingState(now);
  }, []);
  // when each picture was recorded — the read number (seq) at that moment; a read shows it only when it began later
  const recordedAt = useRef(new Map<number, number>());
  /** the recorded pictures leave their bars — called when read `read` has landed: the ones recorded before it began are in
   *  it (one recorded while it was in flight keeps its bar for the next read) */
  const dropDone = useCallback(
    (read: number) => {
      const gone = pendingRef.current.filter((x) => x.done && (recordedAt.current.get(x.uid) ?? Infinity) < read);
      if (!gone.length) return;
      const ids = new Set(gone.map((x) => x.uid));
      setPending((p) => p.filter((x) => !ids.has(x.uid)));
      for (const x of gone) {
        recordedAt.current.delete(x.uid);
        URL.revokeObjectURL(x.preview);
      }
    },
    [setPending],
  );
  // the slots whose last upload failed → the failed upload (its toast clears only its own red)
  const [failed, setFailed] = useState<ReadonlyMap<number, number>>(() => new Map());
  const failedSlots = useMemo(() => new Set(failed.keys()), [failed]);
  // pictures chosen for Extras, waiting for their labels (their File kept here, nothing uploaded yet)
  const [labelling, setLabelling] = useState<(LabelPending & { file: File })[]>([]);
  const [working, setWorking] = useState<ReadonlySet<string>>(new Set());
  // the slots an extra is being put in (a Put in a slot / swap in flight) — the picture there is held until the read lands
  const [moving, setMoving] = useState<ReadonlySet<number>>(() => new Set());
  // when each Put's PATCH answered — the read number (seq) then; its slot is let go only when a read that began later
  // lands (a read superseded by another or by a write's answer lets nothing go early)
  const movedAt = useRef(new Map<number, number>());
  const letGo = useCallback((read: number) => {
    const gone = [...movedAt.current].flatMap(([n, at]) => (at < read ? [n] : []));
    if (!gone.length) return;
    for (const n of gone) movedAt.current.delete(n);
    setMoving((m) => new Set([...m].filter((n) => !gone.includes(n))));
  }, []);
  const [switcher, setSwitcher] = useState(false);
  const [settings, setSettings] = useState(false);
  const [copied, setCopied] = useState(false);
  const [now] = useState(() => Date.now());
  const [shape, size, setShape, setSize] = useView();
  const [tab, setTab] = useTab();
  const switchRef = useRef<HTMLDivElement>(null);

  const c = all?.find((x) => x.id === cid) ?? null;
  const cRef = useRef<CharacterWithAssets | null>(null);
  useEffect(() => {
    cRef.current = c;
  }, [c]);

  const reload = useCallback(
    async (quiet = false) => {
      const my = ++seq.current;
      try {
        const list = await fetchCharacters();
        if (my !== seq.current) return;
        setAll(list);
        setLoad(list.some((x) => x.id === cid) ? "ok" : "notfound");
        // a picture recorded before this read began is in it (by its number — one recorded later waits for the next)
        dropDone(my);
        // a slot an extra moved into before this read began shows the move now
        letGo(my);
      } catch (e) {
        if (my !== seq.current) return;
        // a failed read lets the moved slots go too (nothing else would; the toast says she was not read)
        letGo(my);
        const msg = errText(e);
        if (quiet) {
          toast({ title: "The character could not be read again", detail: msg });
          return;
        }
        setLoadError(msg);
        setLoad(isMigrationError(msg) ? "missing" : "error");
      }
    },
    [cid, dropDone, letGo],
  );
  useEffect(() => {
    queueMicrotask(() => void reload());
  }, [reload]);

  /** A write answered with the whole character: show it (older reads in flight are dropped). */
  const settle = useCallback((next: CharacterWithAssets) => {
    seq.current++;
    setAll((list) => (list ? list.map((x) => (x.id === next.id ? next : x)) : list));
  }, []);

  const ids = useMemo(() => (all ?? []).map((x) => x.id), [all]);
  // SP-W5 2: her counts and her rows are asked on arrival (not once the list is in: the routes answer only the account's own)
  const stats = useCharacterStats(ids, { early: true });
  const agencyList = useAgencyList();
  const agencyVoices = useAgencyVoices();
  const tags = useMemo(() => (c ? tagsOf(c) : []), [c]);
  const { names: useNames, uses } = useUses(tags);
  const roles = useRolesReady();
  const made = useMadeWith(cid);
  // SH1: her sheet builds, left out of her Generations grid (MadeWith; lib/sheetBuilds.ts)
  const sheet = useMemo(() => ({ hidden: made.sheetHidden, set: made.setSheet }), [made.sheetHidden, made.setSheet]);
  // CA1: her generations' finished pictures for Candid photos' picker (her page's rule: finals, no sheet build)
  const madeJobs = made.jobs;
  const picks = useMemo(
    () => (madeJobs ? generationPicksOf(finalGenerationsOf(madeJobs).filter((j) => !made.sheetHidden.has((j.dbId ?? j.id).toLowerCase()))) : null),
    [madeJobs, made.sheetHidden],
  );

  const avatar = c ? characterAvatar(c) : null;
  // the ambient: her avatar, else her first picture on the page (a slot by number, then an extra); none → off
  const ambient = c ? ambientPicture(c) : null;
  useAmbient(ambient ? thumbUrl(ambient, 400) : null);

  // the floating control (desktop): rows / squares · | · − · + · | · the sound; the phone: the sound alone
  const ready = load === "ok";
  useViewTools(
    <ViewToolsView phone={phone}>
      {ready && !phone && (
        <>
          <ShapeZoomTools square={shape === "square"} onShape={() => setShape(shape === "rows" ? "square" : "rows")} onSmaller={() => setSize(size - 1)} onBigger={() => setSize(size + 1)} atMin={size <= 0} atMax={size >= 4} />
          <VtDivider />
        </>
      )}
      <SoundTool phone={phone} />
    </ViewToolsView>,
  );

  // the phone: a pushed screen (Back to Characters · the name, no buttons on the right)
  const pushed = useMemo(() => (c ? { title: c.name, back: "/characters" } : { title: CH_COPY.title, back: "/characters" }), [c]);
  usePushedStrip(pushed);

  // the switcher: Esc and a click outside close it
  useEffect(() => {
    if (!switcher) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSwitcher(false);
    const onDown = (e: MouseEvent) => {
      if (switchRef.current && !switchRef.current.contains(e.target as Node)) setSwitcher(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [switcher]);

  // ── writes ──
  /** Agency names: the whole list, shown at once; on a refusal the saved list comes back and the reason toasts. */
  async function setAgencyNames(next: string[]) {
    const cur = cRef.current;
    if (!cur) return;
    const before = cur.agency_names ?? [];
    settle({ ...cur, agency_names: next });
    try {
      settle(await updateCharacter(cur.id, { agency_names: next }));
    } catch (e) {
      settle({ ...cur, agency_names: before });
      toast({ title: "The agency names could not be saved", detail: errText(e) });
    }
  }

  /** pictures to place (slotsModel.placeFiles): ONE on a tile (`tile`: its picker, Replace, a drop on it) takes that tile
   *  — a filled one is replaced; several (the section's drop, Upload) go by their names — a leading 01–18 to that slot
   *  when it is empty (and nobody's picture is going up to it), else to Extras as "{name} 2"; no number → Extras, asking
   *  for its label. Not pictures → "Pictures only". The toast says where they went. `seen` = the picture the person saw on
   *  that tile when they chose (its id) — a Replace names it, so only it is replaced (the server keeps the new picture in
   *  Extras when the slot holds another by then); none seen → a plain add. */
  async function addFiles(files: File[], tile?: number, seen?: string | null) {
    const cur = cRef.current;
    if (!cur) return;
    const pics = files.filter((f) => f.type.startsWith("image/"));
    if (pics.length < files.length) toast({ title: SLOT_COPY.picturesOnly, detail: SLOT_COPY.skipped(files.length - pics.length) });
    if (!pics.length) return;
    const sa = slotAssets(cur);
    const going = pendingRef.current;
    const filled = [...filledSlots(sa), ...going.flatMap((p) => (p.slot !== null ? [p.slot] : []))];
    const labels = [...sa.extras.map((a) => a.label ?? ""), ...going.flatMap((p) => (p.label ? [p.label] : []))];
    const { places, toast: said } = placeFiles(
      pics.map((f) => f.name),
      filled,
      labels,
      tile !== undefined ? { tile } : {},
    );
    // the migrations not applied yet — said, and nothing is uploaded or written
    if (roles.slots === false && places.some((p) => p.to === "slot")) {
      toast({ title: CH_COPY.extrasNotYet, detail: roles.slotsWords });
      return;
    }
    if (roles.extras === false && places.some((p) => p.to === "extras")) {
      toast({ title: CH_COPY.extrasNotYet, detail: roles.words });
      return;
    }
    if (said) toast({ kind: "ok", title: said.title, ...(said.detail ? { detail: said.detail } : {}) });
    // a picture with no number waits in Extras for its label (nothing goes up before)
    askLabels(places.flatMap((p, i) => (p.to === "extras" && p.label === null ? [pics[i]] : [])));
    const go = places.flatMap((p, i): Upload[] =>
      p.to === "slot" ? [{ file: pics[i], slot: p.n, replace: p.replace ? (seen ?? null) : null }] : p.label !== null ? [{ file: pics[i], label: p.label }] : [],
    );
    if (go.length) await uploadMany(cur.id, go);
  }

  /** the Extras add tile — every picture waits in place for its label (nothing goes up before) */
  function addExtras(files: File[]) {
    if (roles.extras === false) {
      toast({ title: CH_COPY.extrasNotYet, detail: roles.words });
      return;
    }
    const pics = files.filter((f) => f.type.startsWith("image/"));
    if (pics.length < files.length) toast({ title: SLOT_COPY.picturesOnly, detail: SLOT_COPY.skipped(files.length - pics.length) });
    askLabels(pics);
  }
  function askLabels(files: readonly File[]) {
    if (!files.length) return;
    const add = files.map((file) => ({ file, uid: ++uid.current, preview: URL.createObjectURL(file), name: file.name }));
    setLabelling((l) => [...l, ...add]);
  }

  /** upload → record, three at a time. Each picture shows on its tile (its slot's, or a new one in Extras) at 50 % with the
   *  2 px bar — the upload fills 0–70 % (uploadFile's onProgress), the record 100 % — and leaves when the next read shows
   *  it. A failed one leaves at once and its slot turns red until the next try at that slot or its toast closes ("Upload
   *  failed" · "{file}: {reason}"). ONE read for the batch, once every picture of it is recorded or failed (one per picture
   *  would read her 19 times for an 18-file drop); a recorded picture holds its full bar until then. */
  async function uploadMany(characterId: string, list: readonly Upload[]) {
    const items = list.map((u) => ({ ...u, uid: ++uid.current, preview: u.preview ?? ("file" in u ? URL.createObjectURL(u.file) : "") }));
    const nameOf = (it: Upload) => ("file" in it ? it.file.name : it.name);
    // the next try at a slot clears its red
    setFailed((f) => withoutSlots(f, items.flatMap((it) => ("slot" in it ? [it.slot] : []))));
    setPending((p) => [
      ...p,
      ...items.map(
        (it): PendingUpload => ({
          uid: it.uid,
          slot: "slot" in it ? it.slot : null,
          ...("label" in it ? { label: it.label } : {}),
          ...("candid" in it || "copyFrom" in it || "ct" in it ? { candid: true } : {}),
          preview: it.preview,
          name: nameOf(it),
          pct: 0,
        }),
      ),
    ]);
    await parallel(items, 3, async (it) => {
      // a patch that changes nothing (the same rounded percent) hands the list back as it is: at most 70 renders for a file
      const set = (patch: Partial<PendingUpload>) =>
        setPending((p) => {
          const x = p.find((y) => y.uid === it.uid);
          if (!x || (Object.keys(patch) as (keyof PendingUpload)[]).every((k) => x[k] === patch[k])) return p;
          return p.map((y) => (y.uid === it.uid ? { ...y, ...patch } : y));
        });
      try {
        // CA1: one of our pictures → her candid photos: no upload, the server copies it into her folder
        if ("copyFrom" in it) {
          set({ pct: UPLOAD_PCT });
          await addCandidPhoto({ characterId, copyFrom: it.copyFrom, name: it.name });
          recordedAt.current.set(it.uid, seq.current);
          set({ pct: 100, done: true });
          return;
        }
        if ("ct" in it) {
          set({ pct: UPLOAD_PCT });
          const why = await it.ct;
          if (why !== null) throw new Error(why);
          recordedAt.current.set(it.uid, seq.current);
          set({ pct: 100, done: true });
          return;
        }
        const sz = await imageSize(it.preview);
        const url = await uploadFile(it.file, { scope: { kind: "refs", characterId }, onProgress: (f) => set({ pct: Math.round(f * UPLOAD_PCT) }) });
        set({ pct: UPLOAD_PCT });
        const pic = { characterId, url, name: it.file.name, width: sz?.w ?? null, height: sz?.h ?? null };
        if ("slot" in it) {
          const out = await addSlotAsset({ ...pic, slot: it.slot, ...(it.replace ? { replace: it.replace } : {}) });
          // the slot changed before it landed (a Replace replaces only the picture the person saw; or it was filled in between)
          // — it went to Extras, and the page says so
          if (out.placed === "extras") toast({ kind: "ok", title: SLOT_COPY.placed(0, 1), detail: SLOT_COPY.changedInBetween(it.slot, it.file.name, out.asset.label ?? "") });
        } else if ("candid" in it) await addCandidPhoto(pic);
        else await addCharacterAsset({ ...pic, role: EXTRA_ROLE, label: it.label });
        recordedAt.current.set(it.uid, seq.current);
        set({ pct: 100, done: true });
      } catch (e) {
        setPending((p) => p.filter((x) => x.uid !== it.uid));
        URL.revokeObjectURL(it.preview);
        if ("ct" in it) return;
        const n = "slot" in it ? it.slot : null;
        if (n !== null) setFailed((f) => new Map(f).set(n, it.uid));
        toast({
          title: "copyFrom" in it ? CANDID_COPY.addFailed : SLOT_COPY.uploadFailed,
          detail: SLOT_COPY.uploadFailedDetail(nameOf(it), errText(e)),
          ...(n !== null ? { onDismiss: () => setFailed((f) => (f.get(n) === it.uid ? withoutSlots(f, [n]) : f)) } : {}),
        });
      }
    });
    // the batch's one read: its recorded pictures leave their bars when it lands (dropDone)
    await reload(true);
    // a read the page's other writes superseded (or one that failed) leaves nothing behind: the batch's bars go
    const mine = new Set(items.map((it) => it.uid));
    const left = pendingRef.current.filter((x) => mine.has(x.uid));
    if (!left.length) return;
    setPending((p) => p.filter((x) => !mine.has(x.uid)));
    for (const x of left) {
      recordedAt.current.delete(x.uid);
      URL.revokeObjectURL(x.preview);
    }
  }

  /** a labelled extra goes up (its preview moves to the uploading tile) */
  function addLabelled(u: number, label: string) {
    const cur = cRef.current;
    const item = labelling.find((x) => x.uid === u);
    if (!cur || !item || !label.trim()) return;
    setLabelling((l) => l.filter((x) => x.uid !== u));
    void uploadMany(cur.id, [{ file: item.file, label: label.trim(), preview: item.preview }]);
  }
  function cancelLabelled(u: number) {
    const item = labelling.find((x) => x.uid === u);
    if (item) URL.revokeObjectURL(item.preview);
    setLabelling((l) => l.filter((x) => x.uid !== u));
  }

  // ── CA1: her candid photos ──
  /** the candid photos migration not applied yet: said, and nothing is uploaded or copied */
  function candidsNotYet(): boolean {
    if (roles.candids !== false) return false;
    toast({ title: CANDID_COPY.notYet, detail: roles.candidsWords });
    return true;
  }
  /** files → her candid photos (each one, by no name): uploaded to her folder, then recorded */
  function addCandidFiles(files: File[]) {
    const cur = cRef.current;
    if (!cur || candidsNotYet()) return;
    const pics = files.filter((f) => f.type.startsWith("image/"));
    if (pics.length < files.length) toast({ title: SLOT_COPY.picturesOnly, detail: SLOT_COPY.skipped(files.length - pics.length) });
    if (pics.length) void uploadMany(cur.id, pics.map((file) => ({ file, candid: true as const })));
  }
  /** pictures of her generations → her candid photos: the server copies each into her folder, byte for byte */
  function addCandidsFrom(picks: readonly GenerationPick[]) {
    const cur = cRef.current;
    if (!cur || candidsNotYet() || !picks.length) return;
    void uploadMany(cur.id, picks.map((p) => ({ copyFrom: p.url, name: p.name, preview: thumbUrl(p.url, 400) })));
  }
  /** CA2: From Content Tracker — it opens in its own window; the photos picked there come back to addCandidsFromCt */
  function pickFromCt() {
    const cur = cRef.current;
    if (!cur || candidsNotYet()) return;
    if (!openCtPick({ id: cid, name: cur.name, names: ctNamesOf(cur) }, phone)) toast({ title: CANDID_COPY.ctBlocked, detail: CANDID_COPY.ctBlockedDetail });
  }
  /** her Content Tracker photos → her candid photos: the server brings each original in, byte for byte; the ones that could
   *  not be added are said together. false = not taken (the Content Tracker keeps the selection) */
  function addCandidsFromCt(picks: readonly CtPick[]): boolean {
    if (candidsNotYet()) return false;
    const sent = addCtPhotos(cid, picks.map((p) => p.id));
    const answerOf = (p: CtPick) => sent.get(p.id) ?? Promise.resolve(null);
    void uploadMany(cid, picks.map((p) => ({ ct: answerOf(p), name: p.name, preview: p.thumb ?? NO_PREVIEW })));
    void Promise.all(picks.map(async (p) => ({ name: p.name, error: await answerOf(p) }))).then((answers) => {
      const failed = answers.flatMap((a) => (a.error === null ? [] : [{ name: a.name, error: a.error }]));
      if (failed.length) toast({ title: CANDID_COPY.ctFailed(failed.length), detail: ctFailedDetail(failed) });
    });
    return true;
  }
  // here, not in Candid photos: the photos are taken whatever tab of her page is open
  const takeCtPicks = useEffectEvent(addCandidsFromCt);
  useEffect(() => onCtPick(cid, (picks) => takeCtPicks(picks)), [cid]);
  /** Remove photo · Keep — the row goes (into the Trash), the file stays in storage */
  async function removeCandid(a: CandidPhoto) {
    const ok = await confirmDialog({
      title: CANDID_COPY.removeTitle,
      body: CANDID_COPY.removeBody,
      confirmLabel: CANDID_COPY.remove,
      cancelLabel: CANDID_COPY.keep,
      danger: true,
    });
    if (!ok) return;
    await changeAsset(a, () => removeAsset(a.id), CANDID_COPY.removeFailed);
  }

  async function changeAsset(a: Pick<CharacterAsset, "id">, run: () => Promise<unknown>, failTitle: string) {
    if (working.has(a.id)) return;
    setWorking((w) => new Set(w).add(a.id));
    try {
      await run();
      await reload(true);
    } catch (e) {
      toast({ title: failTitle, detail: errText(e) });
    } finally {
      setWorking((w) => {
        const n = new Set(w);
        n.delete(a.id);
        return n;
      });
    }
  }

  /** the remove dialog — a slot's ("Remove {nn} · {name}?" / "It leaves her slot. The file stays in storage.") or an
   *  extra's; Remove picture · Keep. The row goes, the file stays in storage. */
  async function removePicture(a: CharacterAsset) {
    const n = slotOfAsset(a);
    const ok = await confirmDialog({
      title: n !== null ? SLOT_COPY.removeTitle(n) : `Remove the extra “${a.label?.trim() || a.name || "Extra"}”?`,
      body: n !== null ? SLOT_COPY.removeBody : "It leaves the character. The file stays in storage.",
      confirmLabel: SLOT_COPY.removePicture,
      cancelLabel: SLOT_COPY.keep,
      danger: true,
    });
    if (!ok) return;
    await changeAsset(a, () => removeAsset(a.id), "The picture could not be removed");
  }

  const copyId = () => {
    if (!c) return;
    try {
      void navigator.clipboard?.writeText(c.id);
    } catch {
      // no clipboard: the label still says Copied (the id is on screen)
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  // ── render ──
  if (load !== "ok" || !c) {
    return (
      <div className="ch-scroll" data-flush="1" ref={placeRef}>
        <div className="ch-head">
          <div className="ch-crumb">
            <Link href="/characters">{CH_COPY.crumb}</Link>
          </div>
        </div>
        <div className="ch-msg">
          {load === "loading" ? null : load === "missing" ? (
            <>
              <b>Characters needs its database tables</b>
              <span>{loadError} in the Supabase SQL editor</span>
            </>
          ) : load === "notfound" ? (
            <>
              <b>Character not found (or it isn’t yours).</b>
              <span>
                <Link href="/characters">Back to Characters</Link>
              </span>
            </>
          ) : (
            <>
              <b>The character could not be loaded</b>
              <span>{loadError}</span>
            </>
          )}
        </div>
      </div>
    );
  }

  const st = stats[c.id];
  const owners = (all ?? []).map((x) => ({ id: x.id, name: x.name, agency_names: x.agency_names ?? [] }));
  const myNames = c.agency_names ?? [];
  const myVoices = voicesForNames(agencyVoices.voices, myNames);
  const idLabel = copied ? CH_COPY.copied : shortCharacterId(c.id);

  return (
    <div className="ch-scroll ch-one" data-flush="1" data-testid="character" ref={placeRef}>
      <div className="ch-head">
        {!phone && (
          <div className="ch-crumb">
            {/* KS1: the crumb returns to Characters where it was left */}
            <Link href="/characters" onClick={() => markReturn("/characters")}>
              {CH_COPY.crumb}
            </Link>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 6l6 6-6 6" />
            </svg>
            <span>{c.name}</span>
          </div>
        )}
        <div className="ch-who">
          <span className="av">
            <CharacterPic src={avatar} gender={c.gender} px={200} />
          </span>
          <div className="col">
            <div className="nameline" ref={switchRef}>
              <span className="name">{c.name}</span>
              {!phone && (
                <>
                  <button
                    type="button"
                    className={switcher ? "ch-sw on" : "ch-sw"}
                    title={CH_COPY.switchTip}
                    aria-label={CH_COPY.switchTip}
                    aria-expanded={switcher}
                    onClick={() => setSwitcher((o) => !o)}
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M7 10l5 5 5-5" />
                    </svg>
                  </button>
                  {switcher && (
                    <div className="ch-swpop hl-pop" role="menu" aria-label={CH_COPY.switchTip}>
                      {(all ?? []).map((x) => {
                        const av = characterAvatar(x);
                        return (
                          <button
                            key={x.id}
                            type="button"
                            role="menuitem"
                            className={x.id === c.id ? "row on" : "row"}
                            onClick={() => {
                              setSwitcher(false);
                              if (x.id !== c.id) router.push(`/characters/${x.id}`);
                            }}
                          >
                            <span className="av">
                              <CharacterPic src={av} gender={x.gender} px={64} />
                            </span>
                            <span className="n">{x.name}</span>
                            <span className="k tnum">{stats[x.id] ? stats[x.id].videos : ""}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <button
                    type="button"
                    className={settings ? "ch-sw on" : "ch-sw"}
                    title={CH_COPY.settings}
                    aria-label={CH_COPY.more}
                    aria-expanded={settings}
                    data-settings-toggle=""
                    onClick={() => setSettings((o) => !o)}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <circle cx="5" cy="12" r="1.8" />
                      <circle cx="12" cy="12" r="1.8" />
                      <circle cx="19" cy="12" r="1.8" />
                    </svg>
                  </button>
                  {settings && <CharacterSettings key={c.id} c={c} onSaved={settle} onClose={() => setSettings(false)} onReload={() => void reload(true)} />}
                </>
              )}
            </div>
            {!phone && (
              <div className="metaline">
                <span className="tnum">{st ? pageMeta(st.videos, st.last, now) : ""}</span>
                <button type="button" className="ch-id" title={CH_COPY.copyIdTip} aria-label={CH_COPY.copyIdTip} onClick={copyId}>
                  {idLabel}
                  <CopyIcon />
                </button>
              </div>
            )}
            {phone && <span className="pmeta tnum">{st ? pageMeta(st.videos, st.last, now) : ""}</span>}
            {!phone && (
              <AgencyNames
                key={c.id}
                me={c.id}
                names={myNames}
                characters={owners}
                list={agencyList}
                onAdd={(n) => void setAgencyNames(withName(myNames, n))}
                onRemove={(n) => void setAgencyNames(withoutName(myNames, n))}
              />
            )}
          </div>
        </div>
        {phone && (
          <>
            <button type="button" className="ch-pid" aria-label={CH_COPY.copyIdTip} onClick={copyId}>
              <span className="v">
                {idLabel}
                <CopyIcon size={13} />
              </span>
            </button>
            <AgencyNames
              key={c.id}
              me={c.id}
              names={myNames}
              characters={owners}
              list={agencyList}
              phone
              onAdd={(n) => void setAgencyNames(withName(myNames, n))}
              onRemove={(n) => void setAgencyNames(withoutName(myNames, n))}
            />
          </>
        )}
      </div>

      <CharacterTabs tab={tab} phone={phone} onTab={setTab} />

      {tab === "refs" && (
        <References
          c={c}
          names={useNames}
          uses={uses}
          pending={pending}
          failed={failedSlots}
          working={working}
          moving={moving}
          phone={phone}
          onAddFiles={(files, tile, seen) => void addFiles(files, tile, seen)}
          onAddExtras={addExtras}
          onMoveToExtras={(a) => void changeAsset(a, () => setAssetSlot(a.id, null), "The picture could not be moved")}
          onPutInSlot={(a, n) => {
            // a slot with a picture going up to it takes no Put (References draws its number off): a swap there would be deleted
            // by the Replace when it lands, a move into an empty one would send the upload to Extras. Nor one an extra is being put
            // in already (its number off too) — a second Put would let the first one's hold go mid-flight
            if (moving.has(n) || pendingRef.current.some((p) => p.slot === n)) return;
            // a try at the slot clears its red, and the picture there is held — its Options, a drop, a tap and its sheet off — until
            // a read that began after the PATCH lands (letGo in reload; the server replaces only the picture a Replace names in any
            // case)
            setFailed((f) => withoutSlots(f, [n]));
            setMoving((m) => new Set(m).add(n));
            const put = async () => {
              await setAssetSlot(a.id, n);
              movedAt.current.set(n, seq.current); // the read changeAsset makes next begins later: it lets the slot go
            };
            void changeAsset(a, put, "The picture could not be moved").finally(() => {
              // not moved (refused, failed): let go now; moved, but the read was superseded (a settle, or a read still in flight)
              // or failed after a newer one began: one more read, which lets it go when it lands
              if (movedAt.current.has(n)) void reload(true);
              else setMoving((m) => (m.has(n) ? new Set([...m].filter((x) => x !== n)) : m));
            });
          }}
          onSetUse={(a, tag) => void changeAsset(a, () => setAssetUse(a.id, { for_use: tag }), "The picture could not be changed")}
          onSetLabel={(a, label) => void changeAsset(a, () => setAssetUse(a.id, { label }), "The picture could not be renamed")}
          onRemove={(a) => void removePicture(a)}
          labelling={labelling}
          onLabelAdd={addLabelled}
          onLabelCancel={cancelLabelled}
          templatesView={<TemplatesView c={c} phone={phone} />}
          candids={{
            count: candidsOf(c).length,
            onFiles: addCandidFiles,
            view: (
              <CandidPhotos
                c={c}
                photos={candidsOf(c)}
                pending={pending.filter((p) => p.candid)}
                working={working}
                phone={phone}
                generations={{ picks, hasMore: made.hasMore, loadingMore: made.loadingMore, loadMore: () => void made.loadMore() }}
                onAddFiles={addCandidFiles}
                onAddFrom={addCandidsFrom}
                onPickCt={pickFromCt}
                onRemove={(a) => void removeCandid(a)}
              />
            ),
          }}
        />
      )}

      {tab === "clothing" && <LibrarySection c={c} phone={phone} onChange={() => void reload(true)} />}

      {tab === "details" && (
        <>
          <HerLook key={c.id} c={c} phone={phone} onSaved={settle} />
          <Krea2Loras key={`krea2:${c.id}`} c={c} phone={phone} onSaved={settle} />
        </>
      )}

      {tab === "voice" && <VoiceSection voices={myVoices} phone={phone} rv={{ characterId: c.id, name: c.name, allVoiceIds: agencyVoices.voices.map((v) => v.voice_id) }} />}

      <MadeWith c={c} characters={all ?? []} jobs={made.jobs} shape={shape} size={size} phone={phone} more={made} sheet={sheet} />
    </div>
  );
}

/** The Library section: her folder in the Library (CharacterFolder — the Library's own grid, detail and upload), the
 *  head's "Add from the Library" and "Open in the Library"; the section is a drop zone for files. `preload` / `open` /
 *  `dropping`: the golden's. */
export function LibrarySection({ c, phone, onChange, preload, open, dropping }: {
  c: Pick<CharacterWithAssets, "id" | "name">;
  phone: boolean;
  onChange?: () => void;
  preload?: LibraryPreload;
  open?: string;
  dropping?: boolean;
}) {
  const head = (add: () => void, adding: boolean) => {
    const addBtn = (
      <button type="button" className="ch-libadd" disabled={adding} data-ch-library-add="" onClick={add}>
        <svg width={phone ? 14 : 12} height={phone ? 14 : 12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5v14 M5 12h14" />
        </svg>
        {CH_COPY.libraryAdd}
      </button>
    );
    const openLink = (
      <Link href={libraryHref(c.id)} className="ch-feedlink" data-ch-library-open="">
        {CH_COPY.libraryOpen}
      </Link>
    );
    return (
      <>
        <div className="ch-sech">
          <span className="t">{CH_COPY.library}</span>
          <span className="s">{CH_COPY.librarySub}</span>
          {!phone && (
            <>
              <span className="sp" />
              {addBtn}
              {openLink}
            </>
          )}
        </div>
        {phone && (
          <div className="ch-libaddrow">
            {addBtn}
            <span className="sp" />
            {openLink}
          </div>
        )}
      </>
    );
  };
  return (
    <CharacterFolder
      character={{ id: c.id, name: c.name }}
      phone={phone}
      className="ch-sec ch-lib"
      head={head}
      words={{ empty: CH_COPY.libraryEmpty, drop: CH_COPY.libraryDrop }}
      onChange={onChange}
      preload={preload}
      open={open}
      dropping={dropping}
    />
  );
}

/** The Voice section: with the agency's voices for her names, one tile per voice — the name, its note (when the agency
 *  gave one) — under "Voice from the agency…". Each tile a VoiceTile — the waveform, ◯▶ and the time, Download · Open
 *  (one <audio preload="none"> per tile — nothing loads until it is played; only for a sample on the agency's media host
 *  or our storage — else the bars and a play button that is off). Without: the empty tile.
 *  RV1b (2026-12-05, docs/VOICE.md "The UI"): with `rv` and a login on the RV gate (useVoiceGate: GET /api/voice/places
 *  answers 200, else 404 → nothing changes), each tile wears its voice's orb and "Make her say" (RealVoicePanel) follows
 *  her tiles. The orb families are assigned over the agency's whole listing (orbFamilies.ts). */
export function VoiceSection({ voices, phone, rv }: {
  voices: readonly AgencyVoice[];
  phone: boolean;
  rv?: { characterId: string; name: string; allVoiceIds: readonly string[] };
}) {
  const gate = useVoiceGate(!!rv && voices.length > 0);
  const on = !!rv && !!gate?.allowed && voices.length > 0;
  const idsKey = rv ? rv.allVoiceIds.join("|") : "";
  const families = useMemo(() => (on && rv ? orbFamiliesOf([...rv.allVoiceIds, ...voices.map((v) => v.voice_id)]) : {}), [on, idsKey, voices]); // eslint-disable-line react-hooks/exhaustive-deps -- idsKey stands for the listing
  return (
    <section className="ch-sec ch-voice">
      <div className="ch-sech">
        <span className="t">{CH_COPY.voice}</span>
        <span className="s">{voices.length ? CH_COPY.voiceFrom : CH_COPY.voiceSub}</span>
      </div>
      {voices.length ? (
        <div className="ch-voicetiles">
          {voices.map((v) => (
            <VoiceTile key={`${v.model}|${v.voice_id}`} voice={v} phone={phone} orb={on ? { family: families[v.voice_id] } : undefined} />
          ))}
        </div>
      ) : (
        // the empty tile; the asset role and the upload come later
        <div className="ch-voiceadd">
          <svg width={phone ? 14 : 13} height={phone ? 14 : 13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14 M5 12h14" />
          </svg>
          {CH_COPY.voiceAdd}
        </div>
      )}
      {on && rv && gate && <RealVoicePanel key={rv.characterId} characterId={rv.characterId} name={rv.name} voices={voices} families={families} places={gate.places} />}
    </section>
  );
}

function CopyIcon({ size = 11 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 9h10v11H9z M5 15V4h10" />
    </svg>
  );
}
