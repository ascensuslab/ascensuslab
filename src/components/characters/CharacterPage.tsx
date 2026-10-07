"use client";

// /characters/[id] — one character (REDESIGN_2026-09 §5 R3 · App Screens `screen=character`; the
// mechanism is docs/CHARACTERS_BULK_WAN.md §7).
//   Main: "References" — three role cards (Face · Body · Expression sheet, 300 px tall, the
//   default picture contained on white with "★ default"); a role's other pictures sit under it as
//   52 px thumbs (click = make it the default, ✕ = remove); each card is a drop zone and the dashed
//   "+" beside the role's name adds pictures (R2 first under the character's folder — uploadFile
//   with the refs scope — then /api/characters/assets; the first picture of a role becomes its
//   default). Then "Videos with Aria": the videos made with the character, newest first, 8-up
//   9:16 (a click reuses one in the Studio), or the empty state. Each is the Studio's generation
//   card without its words (GenCard, tint-everywhere 2026-09-29): the drifting tint while it works,
//   the reveal + green "new" dot when it finishes here, the red tile when it failed.
//   cap3-history (2026-09-29, Daniel: "history tab doesn't show all variations from a batch" — the same here):
//   a ×n swap row is the Studio's joined group (studio/BatchGroup: n cards spanning n columns, 3 px joins,
//   4 px inner corners, 12 px outside, cut at a row's end), each card a GenCard on picture k. A swap image
//   (×1 or a group's picture k) opens THE lightbox on that picture — the Studio's swap stage
//   (studio/useSwapStage: the strip 1…n then "orig", Compare, the LUT | no LUT pill, the keys), SwapRail,
//   and SwapFoot: Download, Download all n · zip, Reuse as canvas (→ Studio › Image's canvas) and Run again
//   (= the old click: /?reuse=, the row's inputs in Studio › Image; R). The lightbox walks the finished
//   swap images only; a video's click still reuses it in the Studio. A failed ×n row stays one red tile.
//   Model runs (RB1, 2026-10-07 — a workflow's Wan video by the raw `model` node, any run about her: the character_id
//   column): listed like her videos (a sound left out by the query); a click opens the run on the Models page with its
//   inputs (/models?run=<id> — History's Reuse for a run), never the Studio's ?reuse= (the bars cannot load a run).
//   Carousels (2026-10-04, opus5-changes/2026-10-04-carousel Slice B): a carousel's slide rows are ONE entry —
//   the Studio's joined group (components/carousel SlideTile) — and one lightbox item once a slide is done (the
//   Studio's carousel stage, rail and foot: Download all · zip, This slide, Make again = /?reuse=).
//   Right (SidePanel): "Thumbnail" (a display-only picture for the cards and the bar — never a
//   reference, never sent to Wan; null = the default face is shown: characterAvatar; drop or click
//   → uploadFile with the refs scope → PATCH avatar_url; ✕ → null), the name (saved on blur) and
//   Woman / Man (saved on click); "Default outfit"
//   (a wardrobe outfit, chosen in the WardrobeFinder or among the alternates beside it; ✕ = none);
//   "Defaults for her videos" (notes for Gemini, extra instruction, resolution, ratio, the describe
//   check — Studio › Video fills them in when its own fields are still empty). Everything saves
//   by itself: the defaults 600 ms after the last change (updateCharacter), the rest at once; the
//   footer says "Saving…", "Saved · 21:40" or why it could not. "Delete character…" confirms.

import { Fragment, useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import SpendChip from "@/components/costs/SpendChip";
import GenCard from "@/components/studio/GenCard";
import { GroupPieces, batchPieces, pageBatchCount, useGridCols } from "@/components/studio/BatchGroup";
import { swapLightboxId } from "@/components/studio/SwapCompare";
import { SwapFoot, SwapRail, slug } from "@/components/studio/SwapRailParts";
import { swapOf } from "@/components/studio/studioJobs";
import { swapFrameOf, useSwapStage } from "@/components/studio/useSwapStage";
import MediaLightbox from "@/components/ui/MediaLightbox";
import { carouselOf, groupCarousels, type CarouselGroup } from "@/components/carousel/carouselJobs";
import { SlideTile } from "@/components/carousel/CarouselGroup";
import { CarouselFoot, CarouselRail, CarouselStage, frameOfSlides, pickUrl, useCarouselStage } from "@/components/carousel/CarouselLightbox";
import { confirm as confirmDialog } from "@/components/ui/Dialog";
import SidePanel from "@/components/ui/SidePanel";
import { WardrobeFinder, shortName } from "@/components/ui/WardrobeFinder";
import { toast, ToastHost } from "@/components/ui/feedback";
import {
  CHARACTER_NAME_MAX,
  addCharacterAsset,
  characterAvatar,
  defaultAsset,
  deleteCharacter,
  fetchCharacters,
  removeAsset,
  setDefaultAsset,
  updateCharacter,
  type CharacterAsset,
  type CharacterPatch,
  type CharacterRole,
  type CharacterWithAssets,
} from "@/lib/characters";
import { clearedTitle, postClearFailed } from "@/lib/clearFailed";
import { isSwapJob, rowToJob } from "@/lib/jobs";
import { isModelRunRow, readRunParams } from "@/lib/models/types";
import { runHref } from "@/components/models/modelsView";
import { parallel } from "@/lib/parallel";
import { fmtUsd } from "@/lib/pricing";
import { createClient } from "@/lib/supabase/client";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { sendStudioCanvas } from "@/lib/studio-handoff";
import { uploadFile } from "@/lib/uploadClient";
import { useIsPhone } from "@/lib/useIsPhone";
import { isVideoRow, wanAtlasUsd } from "@/lib/useSpend";
import { useWardrobe } from "@/lib/useWardrobe";
import { WAN_RATIOS, WAN_RESOLUTIONS } from "@/lib/wan/settings";
import type { WanGender, WanRatio, WanResolution } from "@/lib/wan/types";
import { itemsIn, normalizeFolder, type WardrobeItem } from "@/lib/wardrobe";
import GenderSeg from "./GenderSeg";
import { errText, imageSize, isMigrationError, plural } from "./characterUi";

const cls = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");

type RefRole = "face" | "body" | "expressions";
const REFS: { role: RefRole; title: string; note: string; drop: string; w: number }[] = [
  { role: "face", title: "Face", note: "required", drop: "a face picture", w: 184 },
  { role: "body", title: "Body", note: "optional", drop: "a body picture", w: 286 },
  { role: "expressions", title: "Expression sheet", note: "optional", drop: "an expression sheet", w: 226 },
];

/** Her / his, for the copy that speaks about the character. */
const pron = (g: WanGender) =>
  g === "man" ? { she: "he", her: "him", Her: "His", pos: "his" } : { she: "she", her: "her", Her: "Her", pos: "her" };

/** A file on its way to R2 (shown with its local preview until the asset is recorded). */
type Pending = { uid: number; role: CharacterRole; name: string; preview: string };

type Defaults = { notes: string; extra: string; resolution: WanResolution; ratio: WanRatio; describe: boolean };
/** The saved defaults as the form shows them (unset settings = the Studio's own defaults). */
const toDefaults = (c: CharacterWithAssets): Defaults => ({
  notes: c.notes ?? "",
  extra: c.extra ?? "",
  resolution: c.settings?.resolution ?? "480p",
  ratio: c.settings?.ratio ?? "adaptive",
  describe: c.settings?.describe === true,
});
const sameDefaults = (a: Defaults, b: Defaults) =>
  a.notes === b.notes && a.extra === b.extra && a.resolution === b.resolution && a.ratio === b.ratio && a.describe === b.describe;
/** The defaults' autosave waits this long after the last change. */
const SAVE_DELAY_MS = 600;

/** "21:40" */
const hhmm = (iso: string | null | undefined) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime())
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })
    : "";
};
/** 9.4 → "0:09" */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/** The generations columns the Videos grid reads (the user's own rows, RLS). */
type VideoRow = {
  id: string;
  status: string;
  prompt: string | null;
  mode: string | null;
  params: Record<string, unknown> | null;
  image_urls: string[] | null;
  error: string | null;
  created_at: string;
};
const VIDEO_COLS = "id, status, prompt, mode, params, image_urls, error, created_at";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VIDEO_LIMIT = 200;
const isLive = (r: VideoRow) => r.status !== "completed" && r.status !== "failed";
/** The row as the Studio's feed reads it (the card's states, its tint's source) — this select has no
 *  provider_job_id. */
const rowJob = (r: VideoRow) => rowToJob({ ...r, provider_job_id: null });
/** A finished swap image (its pictures delivered): a click opens the page's lightbox on it. */
const lightboxable = (r: VideoRow): boolean => {
  const j = rowJob(r);
  return r.status === "completed" && isSwapJob(j) && !!j.images?.length;
};
/** "[video] wan3 · 10s · 480p — notes…" → "wan3 · 10s · 480p — notes…" (a model run's "[image] …" too) */
const rowLabel = (r: VideoRow) => (r.prompt ?? "").replace(/^\[(?:video|image)\]\s*/, "") || "video";
/** The job's length in seconds (params.settings.duration; a model run: its duration input), when there is one. */
const rowSeconds = (r: VideoRow): number | null => {
  const s = (r.params?.settings as { duration?: unknown } | undefined)?.duration ?? readRunParams(r.params)?.inputs.duration;
  return typeof s === "number" && Number.isFinite(s) && s > 0 ? s : null;
};
/** Where a click on a tile that opens no lightbox goes: a model run → the Models page with its inputs (RB1); every
 *  other row → the Studio's Reuse. */
export const tileHref = (r: { id: string; mode: string | null; params: Record<string, unknown> | null }): string =>
  isModelRunRow(r) ? runHref(r.id) : `/?reuse=${r.id}`;

type Load = "loading" | "ok" | "missing" | "notfound" | "error";
type SaveState = { saving: number; error: string | null; at: string | null };

export default function CharacterPage({ id }: { id: string }) {
  const router = useRouter();
  const cid = id.toLowerCase();
  const [c, setCState] = useState<CharacterWithAssets | null>(null);
  const cRef = useRef<CharacterWithAssets | null>(null);
  const [load, setLoad] = useState<Load>("loading");
  const [loadError, setLoadError] = useState("");
  const seq = useRef(0); // the newest read wins; a write's answer beats any read still under way
  const uidRef = useRef(0);
  const [pending, setPending] = useState<Pending[]>([]);
  const [working, setWorking] = useState<ReadonlySet<string>>(new Set()); // asset ids being changed
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [draft, setDraftState] = useState<Defaults | null>(null); // null = the saved values, untouched
  const draftRef = useRef<Defaults | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve()); // saves run one after the other
  const [save, setSave] = useState<SaveState>({ saving: 0, error: null, at: null });
  const [rows, setRows] = useState<VideoRow[] | null>(null);
  const [rowsError, setRowsError] = useState<string | null>(null);
  // the swap images' lightbox: the open row ("<id>" or "<id>#k"), the Studio's swap stage on it
  const [lbId, setLbId] = useState<string | null>(null);
  const stage = useSwapStage(lbId);
  // a carousel's lightbox (2026-10-04): the pick (0 = the original, k = slide k)
  const cstage = useCarouselStage(lbId);
  const [outfitOpen, setOutfitOpen] = useState(false);
  const [over, setOver] = useState<RefRole | "avatar" | null>(null); // the card a file is dragged over
  const [avatarUp, setAvatarUp] = useState<string | null>(null); // the thumbnail on its way (local preview)
  const wardrobe = useWardrobe("outfit", load === "ok");

  const putC = (next: CharacterWithAssets | null) => {
    cRef.current = next;
    setCState(next);
  };
  const putDraft = (next: Defaults | null) => {
    draftRef.current = next;
    setDraftState(next);
  };

  /** Read the character again (the list route; there is no one-character GET). `quiet`: a
   *  failure after the first load only toasts and keeps what is shown. */
  const reload = useCallback(
    async (quiet = false) => {
      const my = ++seq.current;
      try {
        const found = (await fetchCharacters()).find((x) => x.id === cid) ?? null;
        if (my !== seq.current) return;
        cRef.current = found;
        setCState(found);
        setLoad(found ? "ok" : "notfound");
      } catch (e) {
        if (my !== seq.current) return;
        const msg = errText(e);
        if (quiet) {
          toast({ title: "The character could not be read again", detail: msg });
          return;
        }
        setLoadError(msg);
        setLoad(isMigrationError(msg) ? "missing" : "error");
      }
    },
    [cid],
  );
  /** A write answered with the whole character: show it (and drop older reads in flight). */
  const settle = (next: CharacterWithAssets) => {
    seq.current++;
    putC(next);
  };

  useEffect(() => {
    queueMicrotask(() => void reload());
  }, [reload]);

  const loadVideos = useCallback(async () => {
    const { data, error } = await createClient()
      .from("generations")
      .select(VIDEO_COLS)
      .is("archived_at", null) // archived videos stay off the character's list (phase-ag, 2026-09-26)
      .is("dismissed_at", null) // so do cleared failed ones — History keeps them (phase-ah, 2026-09-26)
      // R15: X as ANY subject — Subject 1's column, or params.characterIds (jsonb array) containing X; a model run made
      // before RB1 (2026-10-07) named its character only in params.run.characterId (a run sets the column since)
      .or(
        UUID_RE.test(cid)
          ? `character_id.eq.${cid},params->characterIds.cs.["${cid}"],params->run->>characterId.eq.${cid}`
          : `character_id.eq.${cid}`,
      )
      // a sound about X (a model run of kind audio — RB1 sets its column too) has no picture for this grid: left out
      // (two or() filters AND together in PostgREST, as History's)
      .or("params->run->>kind.is.null,params->run->>kind.neq.audio")
      .order("created_at", { ascending: false })
      .limit(VIDEO_LIMIT);
    if (error) {
      setRowsError(error.message);
      setRows((r) => r ?? []);
      return;
    }
    setRowsError(null);
    setRows((data ?? []) as VideoRow[]);
  }, [cid]);

  useEffect(() => {
    if (load !== "ok") return;
    queueMicrotask(() => void loadVideos());
  }, [load, loadVideos]);

  // no Realtime here: read again every 15 s while a video is still being made
  const live = (rows ?? []).some(isLive);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => void loadVideos(), 15_000);
    return () => clearInterval(t);
  }, [live, loadVideos]);

  // "Clear failed" (phase-ah, 2026-09-26): only this character's failed rows (the same "as any
  // subject" match as the select above, done by the route); they leave the grid now, History
  // keeps them. Nothing is deleted, so no confirm.
  const [clearing, setClearing] = useState(false);
  async function clearFailed() {
    if (clearing) return;
    setClearing(true);
    try {
      const { cleared, ids } = await postClearFailed(cid);
      const gone = new Set(ids);
      setRows((r) => (r ? r.filter((x) => !gone.has(x.id)) : r));
      toast({ kind: "ok", title: clearedTitle(cleared), detail: "still in History" });
    } catch (e) {
      toast({ title: "Couldn't clear the failed videos", detail: errText(e) });
    } finally {
      setClearing(false);
    }
  }

  // ── saving ──
  /** One PATCH of the character; the footer shows "Saving…" while any is under way, then
   *  "Saved · hh:mm" or the error. */
  async function patch(p: CharacterPatch): Promise<boolean> {
    const cur = cRef.current;
    if (!cur) return false;
    setSave((s) => ({ ...s, saving: s.saving + 1 }));
    try {
      settle(await updateCharacter(cur.id, p));
      setSave((s) => ({ saving: s.saving - 1, error: null, at: new Date().toISOString() }));
      return true;
    } catch (e) {
      const error = errText(e);
      setSave((s) => ({ ...s, saving: s.saving - 1, error }));
      return false;
    }
  }

  /** Save the defaults as they are now (queued behind any save under way). Nothing to save when
   *  they equal the saved ones; after a save the draft goes unless it changed meanwhile. */
  const saveDefaults = () => {
    chain.current = chain.current.then(async () => {
      const d = draftRef.current;
      const cur = cRef.current;
      if (!d || !cur) return;
      if (sameDefaults(d, toDefaults(cur))) {
        if (draftRef.current === d) putDraft(null);
        return;
      }
      const ok = await patch({
        notes: d.notes,
        extra: d.extra,
        settings: { resolution: d.resolution, ratio: d.ratio, describe: d.describe },
      });
      if (ok && draftRef.current === d) putDraft(null);
    });
  };
  const saveDefaultsRef = useRef(saveDefaults);
  useEffect(() => {
    saveDefaultsRef.current = saveDefaults;
  });

  /** A change to the defaults: shown at once, saved 600 ms after the last one. */
  function edit(p: Partial<Defaults>) {
    const cur = cRef.current;
    if (!cur) return;
    putDraft({ ...(draftRef.current ?? toDefaults(cur)), ...p });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      saveDefaultsRef.current();
    }, SAVE_DELAY_MS);
  }

  // leaving the page with a change still waiting: save it now
  useEffect(
    () => () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      timer.current = null;
      saveDefaultsRef.current();
    },
    [],
  );

  async function saveName() {
    const cur = cRef.current;
    if (!cur || nameDraft === null) return;
    const name = nameDraft.trim();
    setNameDraft(null);
    if (!name || name === cur.name) return; // empty → back to the saved name
    await patch({ name });
  }

  /** The default outfit: a wardrobe outfit, or none (null). */
  async function pickDefaultOutfit(item: WardrobeItem | null) {
    const cur = cRef.current;
    if (!cur || (cur.default_outfit?.id ?? null) === (item?.id ?? null)) return;
    await patch({ default_outfit_id: item?.id ?? null });
  }

  async function remove() {
    const cur = cRef.current;
    if (!cur) return;
    const p = pron(cur.gender);
    const ok = await confirmDialog({
      title: `Delete ${cur.name}?`,
      body: `${p.Her} references go with ${p.her}. ${p.Her} videos stay, without a character. Files stay in storage.`,
      confirmLabel: "Delete",
      cancelLabel: "Keep",
      danger: true,
    });
    if (!ok) return;
    if (timer.current) {
      clearTimeout(timer.current); // nothing left to save
      timer.current = null;
    }
    try {
      await deleteCharacter(cur.id);
      router.push("/characters");
    } catch (e) {
      toast({ title: "The character could not be deleted", detail: errText(e) });
    }
  }

  // ── pictures ──
  /** Upload files for a role (R2 first, under the character's folder), record each as an
   *  asset, then read the character again. A role's first picture becomes its default (the
   *  server's rule); later ones are listed under it. */
  async function addFiles(role: CharacterRole, files: File[]) {
    const cur = cRef.current;
    if (!cur) return;
    const pics = files.filter((f) => f.type.startsWith("image/"));
    if (pics.length < files.length) {
      toast({ title: "Pictures only", detail: `${plural(files.length - pics.length, "file")} skipped` });
    }
    if (!pics.length) return;
    const characterId = cur.id;
    const items = pics.map((file) => ({ file, uid: ++uidRef.current, preview: URL.createObjectURL(file) }));
    setPending((p) => [...p, ...items.map(({ file, uid, preview }) => ({ uid, role, name: file.name, preview }))]);
    await parallel(items, 3, async ({ file, preview }) => {
      try {
        const size = await imageSize(preview);
        const url = await uploadFile(file, { scope: { kind: "refs", characterId } });
        await addCharacterAsset({
          characterId,
          role,
          url,
          name: file.name,
          width: size?.w ?? null,
          height: size?.h ?? null,
        });
      } catch (e) {
        toast({ title: "Upload failed", detail: `${file.name}: ${errText(e)}` });
      }
    });
    await reload(true);
    setPending((p) => p.filter((x) => !items.some((it) => it.uid === x.uid)));
    for (const it of items) URL.revokeObjectURL(it.preview);
  }

  /** Make an asset its role's default, or remove it (a removed default passes to the next; the
   *  default is removed only after a confirm). */
  async function changeAsset(a: CharacterAsset, how: "default" | "remove") {
    if (working.has(a.id)) return;
    if (how === "remove" && a.is_default) {
      const role = REFS.find((r) => r.role === a.role)?.title.toLowerCase() ?? a.role;
      const next = (cRef.current?.assets[a.role].length ?? 0) > 1;
      const ok = await confirmDialog({
        title: `Remove the default ${role}?`,
        body: next
          ? "The next picture of this role becomes the default. The file stays in storage."
          : "A job then has no picture for this role. The file stays in storage.",
        confirmLabel: "Remove picture",
        cancelLabel: "Keep",
        danger: true,
      });
      if (!ok) return;
    }
    setWorking((w) => new Set(w).add(a.id));
    try {
      if (how === "default") await setDefaultAsset(a.id);
      else await removeAsset(a.id);
      await reload(true);
    } catch (e) {
      toast({
        title: how === "default" ? "The default could not be changed" : "The picture could not be removed",
        detail: errText(e),
      });
    } finally {
      setWorking((w) => {
        const next = new Set(w);
        next.delete(a.id);
        return next;
      });
    }
  }

  /** The thumbnail: upload (the refs scope — it lands under the character's folder), then PATCH
   *  avatar_url; the footer says "Saved" or why not (before phase-af: "run supabase/…"). */
  async function setAvatarFile(files: File[]) {
    const cur = cRef.current;
    const file = files.find((f) => f.type.startsWith("image/"));
    if (!cur || avatarUp) return;
    if (!file) {
      toast({ title: "Pictures only", detail: "The thumbnail is a picture." });
      return;
    }
    const preview = URL.createObjectURL(file);
    setAvatarUp(preview);
    try {
      const url = await uploadFile(file, { scope: { kind: "refs", characterId: cur.id } });
      await patch({ avatar_url: url });
    } catch (e) {
      toast({ title: "Upload failed", detail: `${file.name}: ${errText(e)}` });
    } finally {
      setAvatarUp(null);
      URL.revokeObjectURL(preview);
    }
  }

  const fileDrag = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
  // file drops on a role card or on the thumbnail: the target says which (data-drop)
  type DropAt = RefRole | "avatar";
  const dropAt = (e: DragEvent) => (e.currentTarget as HTMLElement).dataset.drop as DropAt;
  const dropProps = {
    onDragOver: (e: DragEvent) => {
      if (!fileDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      const at = dropAt(e);
      setOver((o) => (o === at ? o : at));
    },
    onDragLeave: (e: DragEvent) => {
      if ((e.currentTarget as Node).contains(e.relatedTarget as Node | null)) return;
      const at = dropAt(e);
      setOver((o) => (o === at ? null : o));
    },
    onDrop: (e: DragEvent) => {
      if (!fileDrag(e)) return;
      e.preventDefault();
      setOver(null);
      const at = dropAt(e);
      const files = Array.from(e.dataTransfer.files ?? []);
      if (!files.length) return;
      if (at === "avatar") void setAvatarFile(files);
      else void addFiles(at, files);
    },
  };

  // ── render ──
  if (load !== "ok" || !c) {
    return (
      <>
        <div className="st-head">
          <Link href="/characters" className="st-crumb">
            Characters
          </Link>
          <span className="st-spacer" />
          <SpendChip />
        </div>
        <div className="st-body">
          <div className="st-ch-msg">
            {load === "loading" ? (
              <b>Loading…</b>
            ) : load === "missing" ? (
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
        <ToastHost />
      </>
    );
  }

  const p = pron(c.gender);
  const shown = draft ?? toDefaults(c);
  const done = (rows ?? []).filter((r) => r.status === "completed");
  const failedN = (rows ?? []).filter((r) => r.status === "failed").length;
  const atlasTotal = done.reduce((s, r) => s + wanAtlasUsd(r), 0);
  const have = REFS.filter((r) => c.assets[r.role].length > 0).map((r) => r.title.toLowerCase());
  const sub = have.length
    ? have.length === 1
      ? `${have[0]} only`
      : `${have.slice(0, -1).join(", ")} and ${have[have.length - 1]}`
    : "no pictures yet";

  // the default outfit and up to three alternates: the others in its folder, else the newest
  const outfit = c.default_outfit;
  const others = outfit
    ? itemsIn(wardrobe.items, normalizeFolder(outfit.folder) ?? outfit.folder).filter((x) => x.id !== outfit.id)
    : [];
  const alts = (
    others.length
      ? others
      : [...wardrobe.items].filter((x) => x.id !== outfit?.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
  ).slice(0, 3);

  // the empty Videos state's ghosted tiles: the character's own pictures
  const avatar = characterAvatar(c); // the thumbnail, else the default face (display only)
  const ghostPics = REFS.map((r) => defaultAsset(c, r.role)?.url).filter((u): u is string => !!u);

  const saveLine = save.saving > 0 ? (
    <span className="st-cp-save">Saving…</span>
  ) : save.error ? (
    <span className="st-cp-save bad" title={save.error}>
      {save.error}
    </span>
  ) : (
    <span className="st-cp-save">
      Saved · <span className="st-num">{hhmm(save.at ?? c.updated_at)}</span>
    </span>
  );

  // ── the swap images' lightbox ──
  // the finished swap images, in the row's order: the lightbox walks these (← →)
  const swaps = new Map((rows ?? []).filter(lightboxable).map((r) => [r.id, rowJob(r)]));
  // carousels (2026-10-04): a carousel's slide rows are ONE entry of the grid (its group, components/carousel) and one
  // lightbox item (the Studio's carousel stage, rail and foot) once a slide is done
  const { list: gridRows, groups: carousels } = groupCarousels(rows ?? []);
  const shownCarousels = new Map(
    [...carousels.entries()].filter(([, g]) => g.slides.some((x) => x.status === "completed" && !!x.image_urls?.[0])),
  );
  const cAt = (id: string) => {
    const g = shownCarousels.get(id);
    if (!g) return null;
    const frame = frameOfSlides(g.slides.map(rowJob));
    return { group: g, frame, pick: cstage.pickOf(id, frame) };
  };
  const at = (id: string) => {
    const job = swaps.get(id);
    if (!job) return null;
    const frame = swapFrameOf(job);
    return { job, frame, pick: stage.pickOf(id, frame) };
  };
  const runAgain = (id: string) => router.push(`/?reuse=${id}`);
  const shellId = stage.shellId((id) => swaps.has(id) || shownCarousels.has(id));
  const openSwap = shellId ? at(shellId) : null;
  const openCarousel = shellId ? cAt(shellId) : null;

  return (
    <>
      <div className="st-head">
        <Link href="/characters" className="st-crumb">
          Characters
        </Link>
        <span className="st-crumb-sep">/</span>
        <span className="st-title st-cp-title">{c.name}</span>
        <span className="st-sub">
          {c.gender} · {sub}
        </span>
        <span className="st-spacer" />
        <SpendChip />
      </div>

      <div className="st-body side st-cp-body">
        <section className="st-cp-sec">
          <div className="st-cp-h">
            <b>References</b>
            <span>★ is what a job uses · drop a picture on a role to add it</span>
          </div>
          <div className="st-cp-refs">
            {REFS.map((r) => {
              const def = defaultAsset(c, r.role);
              const rest = c.assets[r.role].filter((a) => a.id !== def?.id);
              const ups = pending.filter((x) => x.role === r.role);
              const lead = !def ? ups[0] : undefined; // the first upload of an empty role fills the card
              const input = `st-cp-file-${r.role}`;
              return (
                <div key={r.role} className="st-cp-role" data-role={r.role} style={{ width: r.w }}>
                  <div
                    className={cls("st-cp-card", !def && !lead && "empty", over === r.role && "over")}
                    data-drop={r.role}
                    {...dropProps}
                  >
                    {def ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumbUrl(def.url, 400)} alt={def.name ?? r.title} onError={thumbFallback} />
                        <span className="st-cp-star">★ default</span>
                        {working.has(def.id) && <span className="st-shimmer" />}
                        <button
                          type="button"
                          className="st-x"
                          title="remove this picture"
                          aria-label={`remove the default ${r.title.toLowerCase()}`}
                          disabled={working.has(def.id)}
                          onClick={() => void changeAsset(def, "remove")}
                        >
                          ✕
                        </button>
                      </>
                    ) : lead ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={lead.preview} alt="" className="up" />
                        <span className="st-shimmer" />
                      </>
                    ) : (
                      <label htmlFor={input} className="st-cp-drop">
                        <span className="plus">+</span>
                        <b>Drop {r.drop}</b>
                        <span>or click to pick one</span>
                      </label>
                    )}
                  </div>
                  <div className="st-cp-rolefoot">
                    <b>{r.title}</b>
                    <span>{r.note}</span>
                    <span className="st-spacer" />
                    <label htmlFor={input} className="st-cp-add" title={`add ${r.drop}`}>
                      +
                    </label>
                    <input
                      id={input}
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []);
                        e.target.value = "";
                        if (files.length) void addFiles(r.role, files);
                      }}
                    />
                  </div>
                  {(rest.length > 0 || ups.length > (lead ? 1 : 0)) && (
                    <div className="st-cp-more">
                      {rest.map((a) => (
                        <div key={a.id} className={cls("st-cp-mini", working.has(a.id) && "up")}>
                          <button
                            type="button"
                            className="pic"
                            title={`${a.name ?? "picture"} · make it the default`}
                            aria-label={`make ${a.name ?? "this picture"} the default`}
                            disabled={working.has(a.id)}
                            onClick={() => void changeAsset(a, "default")}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={thumbUrl(a.url, 64)} alt="" loading="lazy" onError={thumbFallback} />
                          </button>
                          <button
                            type="button"
                            className="st-x sm"
                            title="remove this picture"
                            aria-label={`remove ${a.name ?? "this picture"}`}
                            disabled={working.has(a.id)}
                            onClick={() => void changeAsset(a, "remove")}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                      {ups
                        .filter((u) => u !== lead)
                        .map((u) => (
                          <div key={u.uid} className="st-cp-mini up" title={`${u.name} · uploading…`}>
                            <span className="pic">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={u.preview} alt="" />
                              <span className="st-shimmer" />
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="st-cp-sec">
          <div className="st-cp-h">
            <b>Videos with {c.name}</b>
            <span>
              {rows === null ? (
                "…"
              ) : (
                <>
                  <span className="st-num">{rows.length}</span> {rows.length === 1 ? "video" : "videos"}
                  {rows.length >= VIDEO_LIMIT ? " (the newest)" : ""} · <span className="st-num">{fmtUsd(atlasTotal)}</span>{" "}
                  on your key
                </>
              )}
            </span>
            {failedN > 0 && (
              <button
                type="button"
                className="st-link"
                style={{ fontSize: "var(--t-xs)", marginLeft: "auto", flex: "none", opacity: clearing ? 0.45 : undefined }}
                disabled={clearing}
                title={`Hide ${c.name}'s failed videos here and in Studio — History keeps them`}
                data-testid="character-clear-failed"
                onClick={() => void clearFailed()}
              >
                {clearing ? "Clearing…" : `Clear failed (${failedN})`}
              </button>
            )}
          </div>
          {rows === null ? (
            <div className="st-cp-vids" aria-busy="true">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="st-tile st-cp-vid ghost">
                  <span className="st-shimmer" />
                </div>
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="st-cp-empty">
              <div className="ghosts" aria-hidden>
                {Array.from({ length: 8 }, (_, i) =>
                  ghostPics.length ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={i} src={thumbUrl(ghostPics[i % ghostPics.length], 200)} alt="" onError={thumbFallback} />
                  ) : (
                    <span key={i} />
                  ),
                )}
              </div>
              <div className="m">
                {rowsError ? (
                  <>
                    <b>The videos could not be loaded</b>
                    <span>{rowsError}</span>
                  </>
                ) : (
                  <>
                    <b>No videos with {c.name} yet</b>
                    <span>
                      Pick {p.her} in Studio and generate. {p.Her} videos land here.
                    </span>
                    <Link href="/" className="st-btn primary">
                      Use {c.name} in Studio
                    </Link>
                  </>
                )}
              </div>
            </div>
          ) : (
            <VidGrid
              rows={gridRows}
              count={(j) => carousels.get(j.id)?.slides.length ?? pageBatchCount(j)}
              tile={(r, pieces) => {
                const g = carousels.get(r.id);
                if (g) return <CarouselCpTile group={g} pieces={pieces} onOpen={(k) => shownCarousels.has(r.id) && setLbId(swapLightboxId(r.id, k))} />;
                return (
                <VideoTile
                  r={r}
                  pieces={pieces}
                  // a finished swap image opens the lightbox on the picture clicked; anything else reuses its
                  // inputs in the Studio (as before)
                  onOpen={(k) => (lightboxable(r) ? setLbId(swapLightboxId(r.id, k)) : router.push(tileHref(r)))}
                />
                );
              }}
            />
          )}
        </section>
      </div>

      <SidePanel
        className="st-cp-side"
        // phone (2026-09-27, design M10): editing is desktop only — the "Open this on a desktop" line
        phone="desktop"
        foot={
          <>
            {saveLine}
            <span className="st-spacer" />
            <button type="button" className="st-cp-del" onClick={() => void remove()}>
              Delete character…
            </button>
          </>
        }
      >
        <div className="st-cp-thumb">
          <div className={cls("st-cp-tslot", over === "avatar" && "over")} data-drop="avatar" {...dropProps}>
            <label htmlFor="st-cp-file-avatar" className="pic" title="Choose a thumbnail">
              {avatarUp ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarUp} alt="" className="up" />
              ) : avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(avatar, 200)} alt="" onError={thumbFallback} />
              ) : (
                <span className="none">{c.name.slice(0, 1).toUpperCase()}</span>
              )}
            </label>
            {avatarUp && <span className="st-shimmer" />}
            {!avatarUp && !c.avatar_url && avatar && <span className="st-cp-tbadge">★ face picture</span>}
            {!avatarUp && c.avatar_url && (
              <button
                type="button"
                className="st-x"
                title="back to the face picture"
                aria-label="clear the thumbnail"
                onClick={() => void patch({ avatar_url: null })}
              >
                ✕
              </button>
            )}
            <input
              id="st-cp-file-avatar"
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (files.length) void setAvatarFile(files);
              }}
            />
          </div>
          <div className="m">
            <span className="st-h">Thumbnail</span>
            <span className="st-cp-hint">Shown on cards and in the bar. Not a reference — Wan never sees it.</span>
          </div>
        </div>

        <div className="st-cp-who">
          <input
            className="st-cp-name"
            aria-label="name"
            value={nameDraft ?? c.name}
            maxLength={CHARACTER_NAME_MAX}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={() => void saveName()}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") setNameDraft(null);
            }}
          />
          <GenderSeg value={c.gender} onChange={(gender) => void patch({ gender })} />
        </div>

        <div className="st-cp-grp outfit">
          <span className="st-h">Default outfit</span>
          <div className="st-cp-outfit">
            {outfit ? (
              <div className="st-slot on st-cp-oslot">
                <button
                  type="button"
                  className="pic"
                  title={`${shortName(outfit)} · choose another`}
                  aria-label="choose the default outfit"
                  onClick={() => setOutfitOpen(true)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl(outfit.url, 200)} alt="" onError={thumbFallback} />
                </button>
                <button
                  type="button"
                  className="st-x"
                  title="no default outfit"
                  aria-label="clear the default outfit"
                  onClick={() => void pickDefaultOutfit(null)}
                >
                  ✕
                </button>
              </div>
            ) : (
              <button type="button" className="st-dash st-cp-oslot" onClick={() => setOutfitOpen(true)}>
                <span className="plus">+</span>
                <span>Pick an outfit</span>
              </button>
            )}
            {alts.map((a) => (
              <button
                key={a.id}
                type="button"
                className="st-cp-alt"
                title={`${shortName(a)} · make it the default`}
                aria-label={`make ${shortName(a)} the default outfit`}
                onClick={() => void pickDefaultOutfit(a)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(a.url, 64)} alt="" loading="lazy" onError={thumbFallback} />
              </button>
            ))}
          </div>
          <span className="st-cp-hint">Worn when {c.name} is picked. A job can choose another, or the clip’s own.</span>
        </div>

        <div className="st-cp-grp">
          <span className="st-h">Defaults for {p.pos} videos</span>
          <label className="st-cp-field">
            <span>Notes <span className="st-capsub">read by Gemini</span></span>
            <textarea
              className="rs-textarea st-cp-notes"
              value={shown.notes}
              placeholder="e.g. She has no tattoos and wears no jewellery."
              onChange={(e) => edit({ notes: e.target.value })}
            />
          </label>
          <label className="st-cp-field">
            <span>Extra instruction</span>
            <textarea
              className="rs-textarea st-cp-extra"
              value={shown.extra}
              placeholder="e.g. change from day to night"
              onChange={(e) => edit({ extra: e.target.value })}
            />
          </label>
          <div className="st-cp-pair">
            <div className="st-cp-field">
              <span>Resolution</span>
              <div className="st-cp-res" role="radiogroup" aria-label="resolution">
                {WAN_RESOLUTIONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={shown.resolution === r}
                    className={shown.resolution === r ? "on" : undefined}
                    onClick={() => edit({ resolution: r })}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <label className="st-cp-field">
              <span>Ratio</span>
              <select
                className="st-cp-ratio"
                value={shown.ratio}
                onChange={(e) => edit({ ratio: e.target.value as WanRatio })}
              >
                {WAN_RATIOS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <span
            className={cls("st-check", shown.describe && "on")}
            role="checkbox"
            aria-checked={shown.describe}
            tabIndex={0}
            onClick={() => edit({ describe: !shown.describe })}
            onKeyDown={(e) => {
              if (e.key !== " " && e.key !== "Enter") return;
              e.preventDefault();
              edit({ describe: !shown.describe });
            }}
          >
            <i />
            Add a short description of what happens
          </span>
        </div>
      </SidePanel>

      <MediaLightbox
        items={gridRows.flatMap((r) => {
          const cg = cAt(r.id);
          if (cg) return [{ id: r.id, url: pickUrl(cg.frame, cg.pick) || undefined, thumb: cg.frame.slides.find((x) => x.status === "done")?.images?.[0], video: false }];
          const job = swaps.get(r.id);
          if (!job) return [];
          const frame = swapFrameOf(job);
          return [{ id: r.id, url: stage.urlOf(frame, stage.pickOf(r.id, frame)), thumb: frame.results[0], video: false }];
        })}
        openId={shellId}
        onOpen={setLbId}
        topLeft={(it) => it.id.slice(0, 4)}
        title={(it) => {
          const cg = cAt(it.id);
          if (cg) return [c.name, "carousel", `${cg.frame.slides.length} slides`].join(" · ");
          const sw = swapOf(swaps.get(it.id) ?? { params: null });
          return [c.name, "image", sw ? `${sw.steps} steps` : null].filter(Boolean).join(" · ");
        }}
        renderMedia={(it) => {
          const cg = cAt(it.id);
          if (cg) return <CarouselStage frame={cg.frame} pick={cg.pick} onPick={cstage.setPick} />;
          const sw = at(it.id);
          return sw ? stage.media(sw.frame, sw.pick) : null;
        }}
        topExtra={(it) => {
          const cg = cAt(it.id);
          if (cg) return <span className="st-lbpos">{cg.pick === 0 ? "original" : `${cg.pick + 1} / ${cg.frame.slides.length + 1}`}</span>;
          const sw = at(it.id);
          return sw ? stage.top(sw.frame, sw.pick) : null;
        }}
        extraKeys={(e, it) => {
          const cg = cAt(it.id);
          if (cg) return cstage.keys(e, cg.frame, cg.pick);
          const sw = at(it.id);
          return sw ? stage.keys(e, sw.frame, sw.pick) : false;
        }}
        keysLine={openCarousel ? cstage.keysLine(openCarousel.frame) : openSwap ? stage.keysLine(openSwap.frame) : undefined}
        renderRail={(it) => {
          const cg = cAt(it.id);
          if (cg) {
            const fid = carouselOf(cg.group.lead)?.faceAssetId?.toLowerCase();
            const face = (fid && c.assets.face.find((a) => a.id.toLowerCase() === fid)?.url) || avatar || "";
            return <CarouselRail frame={cg.frame} pick={cg.pick} onPick={cstage.setPick} who={{ name: c.name, face: avatar ?? "" }} faceUrl={face} />;
          }
          const sw = at(it.id);
          return sw ? <SwapRail job={sw.job} pick={sw.pick} lut={stage.lut} name={c.name} face={avatar ?? ""} /> : null;
        }}
        railFoot={(it) => {
          const cg = cAt(it.id);
          if (cg) {
            return (
              <CarouselFoot
                frame={cg.frame}
                pick={cg.pick}
                zipName={`${slug(c.name) || "carousel"}-${(carouselOf(cg.group.lead)?.id ?? it.id).slice(0, 8)}`}
                onMakeAgain={() => runAgain(it.id)}
              />
            );
          }
          const sw = at(it.id);
          if (!sw) return null;
          return (
            <SwapFoot
              job={sw.job}
              pick={sw.pick}
              lut={stage.lut}
              zipName={`${slug(c.name) || "image"}-${it.id.slice(0, 4)}`}
              onReuseCanvas={() => {
                const url = sw.pick > 0 ? sw.frame.results[sw.pick - 1] : undefined;
                if (!url) return;
                sendStudioCanvas({ url });
                router.push("/");
              }}
              onRunAgain={() => runAgain(it.id)}
            />
          );
        }}
        railDefaultOpen
        onReuse={(it) => {
          setLbId(null);
          runAgain(it.id);
        }}
      />
      <WardrobeFinder
        kind="outfit"
        open={outfitOpen}
        initialFolder={outfit?.folder}
        selectedUrl={outfit?.url ?? null}
        noneLabel="No default outfit"
        onPick={(item) => void pickDefaultOutfit(item)}
        onChange={() => {
          void wardrobe.refresh();
          void reload(true); // a removed picture may have been the default outfit
        }}
        onClose={() => setOutfitOpen(false)}
      />
      <ToastHost />
    </>
  );
}

/** The Videos grid (8-up; 3 on phone), newest first — a ×n swap row takes n columns and is cut where a
 *  row ends (batchPieces over the grid's own column count); a carousel takes its slide count (`count`). */
function VidGrid({ rows, tile, count = pageBatchCount }: {
  rows: VideoRow[];
  tile: (r: VideoRow, pieces: number[] | undefined) => ReactNode;
  count?: (j: ReturnType<typeof rowJob>) => number;
}) {
  const phone = useIsPhone();
  const [ref, cols] = useGridCols(phone ? 3 : 8);
  const pieces = batchPieces(rows.map(rowJob), cols, count);
  return (
    <div className="st-cp-vids" ref={ref}>
      {rows.map((r) => (
        <Fragment key={r.id}>{tile(r, pieces.get(r.id))}</Fragment>
      ))}
    </div>
  );
}

/** A carousel made with the character (2026-10-04): its slides as the Studio's joined group (components/carousel
 *  SlideTile); a click on a done slide opens the page's lightbox on it. */
function CarouselCpTile({ group, pieces, onOpen }: { group: CarouselGroup<VideoRow>; pieces?: readonly number[]; onOpen: (k: number) => void }) {
  const slides = group.slides.map(rowJob);
  const photoUrl = carouselOf(group.lead)?.photoUrl ?? "";
  return (
    <GroupPieces
      id={group.lead.id}
      count={slides.length}
      pieces={pieces}
      cell={(k, at) => (
        <SlideTile
          j={slides[k]}
          index={k}
          count={slides.length}
          col={at.col}
          edgeL={at.edgeL}
          edgeR={at.edgeR}
          box="st-tile st-cp-vid"
          photoUrl={photoUrl}
          who={null}
          download={false}
          onOpen={() => onOpen(k)}
        />
      )}
    />
  );
}

/** One video (or swap image) made with the character, 9:16 — the generation card (GenCard): the first
 *  frame (hover plays muted), its length and what it cost on the Atlas key once done; the tint while
 *  it works; the red tile with the reason when it failed. A click on a video reuses it in the Studio; on
 *  a swap image it opens the lightbox on that picture (`k`). A ×n swap row (pageBatchCount): the joined
 *  group, one card per picture (`pieces` = its cut in the row flow). */
function VideoTile({ r, pieces, onOpen }: { r: VideoRow; pieces?: readonly number[]; onOpen: (k: number) => void }) {
  const secs = rowSeconds(r);
  const usd = r.status === "completed" ? wanAtlasUsd(r) : 0;
  const j = rowJob(r);
  const n = pageBatchCount(j);
  const title = lightboxable(r)
    ? "open full size"
    : isModelRunRow(r)
      ? `${rowLabel(r)} · open its inputs on the Models page`
      : `${rowLabel(r)} · reuse these inputs in the Studio`;
  if (n) {
    return (
      <GroupPieces
        id={r.id}
        count={n}
        pieces={pieces}
        cell={(k, at) => (
          <GenCard
            j={j}
            className={["st-tile st-cp-vid st-gpic", at.edgeL && "l", at.edgeR && "r"].filter(Boolean).join(" ")}
            video={false}
            thumbWidth={200}
            play={null}
            title={title}
            pic={k}
            seed={`${j.id}:${k}`}
            style={{ gridColumn: at.col }}
            ariaLabel={`image ${k + 1} of ${n}`}
            onClick={() => onOpen(k)}
          />
        )}
      />
    );
  }
  return (
    <GenCard
      j={j}
      className="st-tile st-cp-vid"
      video={isVideoRow(r)}
      thumbWidth={200}
      play={secs != null ? { text: clock(secs), className: "tl" } : null}
      title={title}
      onClick={() => onOpen(0)}
    >
      {usd > 0 && <span className="st-badge num br">{fmtUsd(usd)}</span>}
    </GenCard>
  );
}
