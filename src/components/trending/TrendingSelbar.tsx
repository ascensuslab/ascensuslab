"use client";

// Trending · multi-select (2026-09-30, Daniel: "select several reels and send them to Bulk as one batch").
// The app's selection bar (ui/unified Selbar — "n selected · 2 reels · 1 carousel · verbs · Done esc"),
// sticky at the foot of the grid like History's; the tiles pick with GridTile's check / ⌘-click / ⇧-range
// (TrendingPage owns the selection). Verbs, each counted and disabled at 0:
//   Send n reels to Bulk › Clips      — every selected reel's file → ONE Bulk › Clips batch (2026-10-02: plus
//                                       every VIDEO slide of the selected carousels — "Send n clips …" then; a
//                                       carousel counts as sent when all its video slides went, like Photos' rule)
//   Send n carousels to Bulk › Photos — every picture slide of every selected carousel, in order → ONE photos batch
//   Download n                        — ONE zip (Daniel, 2026-09-30 — no tabs): the files are copied to our storage
//                                       first (the same { items } copy — HEAD-and-reuse, so a later Send copies
//                                       nothing), then zipped from there by boardApi's zipFiles (CORS cache-buster,
//                                       dead files skipped, a manifest.json of id / handle / original_url /
//                                       caption) → "trending-<date>.zip" (a profile's: "<handle>-<date>.zip"), ≤ 50
//   Mark n done / Mark n todo         — one PATCH per item, each tile flipping as its answer lands
// Bulk takes MAX_WAN_CLIPS (50) per batch: past it the verb reads "Send 50 of 63 …", only the first 50 go,
// and a toast on Bulk says why. A Send sends only its kind; what stays selected (the other kind, the ones
// past 50) is kept for the way back (sessionStorage PICKED_KEY). The copy goes in chunks of ≈ CHUNK_FILES
// files through POST /api/trending/copy { items } so the bar can say "Copying 8 of 23…"; any failure stops
// it and stages nothing ("@handle: <reason>" in the toast; an item gone from the feed leaves the list).
// Then sendBulkSeed once, /bulk, and — with a model X chosen — the sent items are marked done for X (a keepalive
// PATCH each); with All models nothing is marked (a Send never retires).
// Done by (2026-09-30, Adam's model selector): the last verbs follow the Model chip — a model X chosen →
// "Done for X (n)" / "Undo for X (n)" (each item's models_done ± X); All models → "Retire n" / "Unretire n"
// (status — done for every model) and "Done by n…" (the picker once; each item gets its own list ∪ the
// ticked models). One PATCH per item, one after the other, one toast if any fail.

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { Selbar } from "@/components/ui/unified";
import { toast, type ToastInput } from "@/components/ui/feedback";
import { MAX_WAN_CLIPS, sendBulkSeed } from "@/lib/bulk-handoff";
import { zipFiles } from "@/components/board/boardApi";
import type { TrendingCopiedItemFile, TrendingItem, TrendingMedia, TrendingStatus } from "@/lib/trending/types";
import { doneFor } from "@/lib/trending/format";
import { ModelPicker } from "@/components/trending/TrendingDoneBy";

/** what stays selected after a Send, for the way back from Bulk */
export const PICKED_KEY = "rs.trending.picked";
/** files per copy request — the bar's progress steps */
const CHUNK_FILES = 8;
/** Download n: at most this many files in one zip */
const MAX_DOWNLOAD = MAX_WAN_CLIPS;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** the ids kept for the way back (read once) */
export function takePicked(): string[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(PICKED_KEY) ?? "[]");
    sessionStorage.removeItem(PICKED_KEY);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function keepPicked(ids: string[]) {
  try {
    if (ids.length) sessionStorage.setItem(PICKED_KEY, JSON.stringify(ids));
    else sessionStorage.removeItem(PICKED_KEY);
  } catch {
    // private window: the selection is simply gone on the way back
  }
}

/** a toast for the page we are going to (this page unmounts; Bulk has its own ToastHost) */
function toastOnBulk(t: ToastInput) {
  const t0 = Date.now();
  const iv = setInterval(() => {
    if (location.pathname.startsWith("/bulk")) {
      clearInterval(iv);
      setTimeout(() => toast(t), 700);
    } else if (Date.now() - t0 > 15_000) clearInterval(iv);
  }, 200);
}

class CopyFail extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly id?: string,
  ) {
    super(message);
  }
}

/** POST /api/trending/copy { items } in chunks of ≈ CHUNK_FILES files → every file, in order; throws CopyFail */
async function copyInChunks(entries: { item: TrendingItem; media: number[] }[], onProgress: (done: number) => void): Promise<TrendingCopiedItemFile[]> {
  const chunks: (typeof entries)[] = [];
  let cur: typeof entries = [];
  let files = 0;
  for (const e of entries) {
    cur.push(e);
    files += e.media.length;
    if (files >= CHUNK_FILES) {
      chunks.push(cur);
      cur = [];
      files = 0;
    }
  }
  if (cur.length) chunks.push(cur);
  const out: TrendingCopiedItemFile[] = [];
  for (const chunk of chunks) {
    const res = await fetch("/api/trending/copy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: chunk.map((e) => ({ id: e.item.id, media: e.media })) }),
    });
    const d = (await res.json().catch(() => null)) as { files?: TrendingCopiedItemFile[]; error?: unknown; id?: unknown } | null;
    const want = chunk.reduce((s, e) => s + e.media.length, 0);
    if (!res.ok || !Array.isArray(d?.files) || d.files.length !== want) {
      throw new CopyFail(
        typeof d?.error === "string" ? d.error : `the copy failed (HTTP ${res.status})`,
        res.status,
        typeof d?.id === "string" ? d.id : undefined,
      );
    }
    out.push(...d.files);
    onProgress(out.length);
  }
  return out;
}

export default function TrendingSelbar({
  picks,
  onDone,
  onGone,
  setStatusMany,
  markSent,
  modelX,
  allModels,
  setModelsDoneMany,
  zipName = "trending",
}: {
  /** the selected items, in grid order */
  picks: TrendingItem[];
  onDone: () => void;
  onGone: (id: string) => void;
  setStatusMany: (list: TrendingItem[], s: TrendingStatus, onEach?: (done: number) => void) => Promise<void>;
  markSent: (list: TrendingItem[], onFail?: (n: number, of: number) => void) => void;
  /** the Model chip's model (undefined = All models) */
  modelX?: string;
  /** every model the picker offers */
  allModels: string[];
  setModelsDoneMany: (list: { item: TrendingItem; names: string[] }[], onEach?: (done: number) => void) => Promise<void>;
  /** the zip's name before its date: "trending", or a profile's handle */
  zipName?: string;
}) {
  const router = useRouter();
  const [progress, setProgress] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const busy = progress !== null;

  // ── what each verb would take ──
  const reels = picks.filter((i) => i.type === "reel" && !!i.media[0]?.url);
  // the clips: each reel's file, and each video slide of a carousel (a carousel can hold videos), in grid order
  const clips = picks.flatMap((item) =>
    item.type === "reel"
      ? item.media[0]?.url
        ? [{ item, n: 0 }]
        : []
      : item.media.flatMap((m, n) => (m.kind === "video" && m.url ? [{ item, n }] : [])),
  );
  const sendClipList = clips.slice(0, MAX_WAN_CLIPS);
  const clipWord = clips.length > reels.length ? "clip" : "reel";
  const cars = picks.filter((i) => i.type === "carousel" && i.media.some((m) => m.kind === "image" && m.url));
  const slides = cars.flatMap((item) => item.media.flatMap((m, n) => (m.kind === "image" && m.url ? [{ item, n }] : [])));
  const sendSlides = slides.slice(0, MAX_WAN_CLIPS);
  const files = picks.flatMap((i): TrendingMedia[] => (i.type === "reel" ? i.media.slice(0, 1) : i.media)).filter((m) => !!m.url);
  const allDone = picks.length > 0 && picks.every((i) => i.status === "done");
  // with a model chosen: done for it, or not yet
  const allDoneX = !!modelX && picks.length > 0 && picks.every((i) => doneFor(i, modelX));
  const forX = modelX ? (allDoneX ? picks : picks.filter((i) => !doneFor(i, modelX))) : [];
  const markTarget: TrendingStatus = allDone ? "todo" : "done";
  const toMark = allDone ? picks : picks.filter((i) => i.status !== "done");

  const reelVerb =
    clips.length > MAX_WAN_CLIPS
      ? `Send ${MAX_WAN_CLIPS} of ${clips.length} ${clipWord}s to Bulk › Clips`
      : `Send ${plural(clips.length, clipWord)} to Bulk › Clips`;
  const carVerb =
    slides.length > MAX_WAN_CLIPS
      ? `Send ${MAX_WAN_CLIPS} of ${slides.length} photos to Bulk › Photos`
      : `Send ${plural(cars.length, "carousel")} to Bulk › Photos`;
  const nReels = picks.filter((i) => i.type === "reel").length;
  const breakdown = [nReels ? plural(nReels, "reel") : null, picks.length - nReels ? plural(picks.length - nReels, "carousel") : null]
    .filter(Boolean)
    .join(" · ");

  /** the copy, then (on success) the seed + /bulk; false = nothing was sent (said why) */
  async function copyAndGo(entries: { item: TrendingItem; media: number[] }[], seed: (files: TrendingCopiedItemFile[]) => void, sent: TrendingItem[], capNote: ToastInput | null) {
    const total = entries.reduce((s, e) => s + e.media.length, 0);
    setProgress(`Copying 0 of ${total}…`);
    let got: TrendingCopiedItemFile[];
    try {
      got = await copyInChunks(entries, (done) => setProgress(`Copying ${done} of ${total}…`));
    } catch (e) {
      const f = e instanceof CopyFail ? e : new CopyFail(e instanceof Error ? e.message : String(e), 0);
      const who = f.id ? picks.find((i) => i.id === f.id)?.author_handle : undefined;
      toast({ title: "Nothing was sent", detail: f.status === 404 && who ? `${who}: ${f.message}` : f.message });
      if (f.status === 404 && f.id) onGone(f.id);
      setProgress(null);
      return;
    }
    seed(got);
    // what stays selected for the way back: everything this Send didn't take
    const gone = new Set(sent.map((i) => i.id));
    keepPicked(picks.filter((i) => !gone.has(i.id)).map((i) => i.id));
    // done for the chosen model (All models: nothing) — useTrending.markSent
    markSent(sent, (bad, of) => toastOnBulk({ title: `Couldn't mark ${bad} of ${of} done for ${modelX ?? "the model"} on the agency side`, detail: "the Send went through; mark them again from Trending" }));
    if (capNote) toastOnBulk(capNote);
    router.push("/bulk");
  }

  function sendClips() {
    // grouped per item, in order (a carousel's video slides in one entry); an item is "sent" when every clip of it went
    const entries: { item: TrendingItem; media: number[] }[] = [];
    for (const c of sendClipList) {
      const last = entries[entries.length - 1];
      if (last && last.item.id === c.item.id) last.media.push(c.n);
      else entries.push({ item: c.item, media: [c.n] });
    }
    const whole = entries.filter((e) => e.media.length === clips.filter((c) => c.item.id === e.item.id).length).map((e) => e.item);
    const capNote =
      clips.length > MAX_WAN_CLIPS
        ? { kind: "ok" as const, title: `Bulk takes ${MAX_WAN_CLIPS} clips per batch`, detail: `sent the first ${MAX_WAN_CLIPS} of ${clips.length} ${clipWord}s — the rest stay selected in Trending` }
        : null;
    void copyAndGo(
      entries,
      (got) => sendBulkSeed({ wan: { clips: got.map((f) => ({ url: f.url, name: f.name, ...(f.seconds ? { seconds: f.seconds } : {}) })) } }),
      whole,
      capNote,
    );
  }

  function sendPhotos() {
    // grouped per carousel, in order; a carousel is "sent" only when every picture of it went
    const entries: { item: TrendingItem; media: number[] }[] = [];
    for (const s of sendSlides) {
      const last = entries[entries.length - 1];
      if (last && last.item.id === s.item.id) last.media.push(s.n);
      else entries.push({ item: s.item, media: [s.n] });
    }
    const whole = cars.filter((c) => {
      const all = c.media.filter((m) => m.kind === "image" && m.url).length;
      return entries.find((e) => e.item.id === c.id)?.media.length === all;
    });
    const capNote =
      slides.length > MAX_WAN_CLIPS
        ? { kind: "ok" as const, title: `Bulk takes ${MAX_WAN_CLIPS} photos per batch`, detail: `sent the first ${MAX_WAN_CLIPS} of ${slides.length} pictures — the carousels not sent whole stay selected in Trending` }
        : null;
    void copyAndGo(
      entries,
      (got) =>
        sendBulkSeed({
          swap: { photos: got.map((f) => ({ url: f.url, name: f.name, ...(f.width > 0 && f.height > 0 ? { width: f.width, height: f.height } : {}) })) },
        }),
      whole,
      capNote,
    );
  }

  async function download() {
    if (files.length > MAX_DOWNLOAD) {
      toast({ title: `Download ${MAX_DOWNLOAD} files at a time`, detail: `${plural(files.length, "file")} selected — select fewer` });
      return;
    }
    // every file of every pick (a reel's one, a carousel's slides) — onto our storage first (the agency's
    // host sends no CORS header, so the browser can't read its files), then one zip from there
    const entries = picks
      .map((item) => ({ item, media: (item.type === "reel" ? [0] : item.media.map((_, n) => n)).filter((n) => !!item.media[n]?.url) }))
      .filter((e) => e.media.length > 0);
    const total = entries.reduce((n, e) => n + e.media.length, 0);
    setProgress(`Copying 0 of ${total}…`);
    let got: TrendingCopiedItemFile[];
    try {
      got = await copyInChunks(entries, (done) => setProgress(`Copying ${done} of ${total}…`));
    } catch (e) {
      const f = e instanceof CopyFail ? e : new CopyFail(e instanceof Error ? e.message : String(e), 0);
      const who = f.id ? picks.find((i) => i.id === f.id)?.author_handle : undefined;
      toast({ title: "Nothing was downloaded", detail: f.status === 404 && who ? `${who}: ${f.message}` : f.message });
      if (f.status === 404 && f.id) onGone(f.id);
      setProgress(null);
      return;
    }
    setProgress("Zipping…");
    const byId = new Map(picks.map((i) => [i.id, i]));
    const extOf = (url: string) => url.split("?")[0].match(/\.([a-z0-9]{2,4})$/i)?.[1]?.toLowerCase() ?? "bin";
    const list = got.map((f) => ({ url: f.url, name: `${f.name}.${extOf(f.url)}` }));
    const manifest = got.map((f, k) => {
      const it = byId.get(f.id);
      return { file: list[k].name, id: f.id, handle: it?.author_handle ?? null, original_url: it?.original_url || null, caption: it?.caption ?? null };
    });
    try {
      const { skipped } = await zipFiles(list, zipName, manifest);
      if (skipped) toast({ title: `${skipped} of ${list.length} files couldn't be zipped`, detail: "skipped — the rest are in the zip" });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast(/exceed|1\.2 ?GB/i.test(msg) ? { title: "Too big for one zip — select fewer", detail: msg } : { title: "The zip failed", detail: msg });
    } finally {
      setProgress(null);
    }
  }

  async function saveMany(list: { item: TrendingItem; names: string[] }[]) {
    setProgress(`Saving 0 of ${list.length}…`);
    await setModelsDoneMany(list, (d) => setProgress(`Saving ${d} of ${list.length}…`));
    setProgress(null);
  }
  function doneForX() {
    if (!modelX) return;
    void saveMany(forX.map((item) => ({ item, names: allDoneX ? item.models_done.filter((m) => m !== modelX) : [...new Set([...item.models_done, modelX])] })));
  }
  function doneByPicked(names: string[]) {
    if (names.length === 0) return;
    void saveMany(picks.map((item) => ({ item, names: [...new Set([...item.models_done, ...names])] })));
  }

  async function markAll() {
    setProgress(`Marking 0 of ${toMark.length}…`);
    await setStatusMany(toMark, markTarget, (d) => setProgress(`Marking ${d} of ${toMark.length}…`));
    setProgress(null);
  }

  return (
    <div className="st-hselbar st-tr-selbar">
      <Selbar count={picks.length} breakdown={breakdown} why={progress ?? undefined} onDone={onDone}>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy || clips.length === 0}
          title={clips.length ? "copy the clips to your storage (originals, untouched), then stage them in Bulk › Clips as one batch" : "no reels or video slides selected"}
          onClick={sendClips}
        >
          {reelVerb}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy || cars.length === 0}
          title={cars.length ? `${plural(slides.length, "picture")} → Bulk › Photos as one batch` : "no carousels selected"}
          onClick={sendPhotos}
        >
          {carVerb}
        </Button>
        <Button variant="ghost" size="sm" disabled={busy || files.length === 0} title={`one zip of ${plural(files.length, "file")} (copied to your storage first) — ${MAX_DOWNLOAD} at a time`} onClick={download}>
          Download {files.length}
        </Button>
        {modelX ? (
          <Button variant="ghost" size="sm" disabled={busy || forX.length === 0} title={allDoneX ? `take ${modelX} off their done-by lists` : `add ${modelX} to their done-by lists`} onClick={doneForX}>
            {allDoneX ? "Undo" : "Done"} for {modelX} ({forX.length})
          </Button>
        ) : (
          <>
            <Button variant="ghost" size="sm" disabled={busy || toMark.length === 0} title={allDone ? "back to todo" : "done for every model"} onClick={markAll}>
              {allDone ? "Unretire" : "Retire"} {toMark.length}
            </Button>
            <span className="st-tr-fwrap">
              <Button variant="ghost" size="sm" disabled={busy} aria-haspopup="listbox" aria-expanded={picking} onMouseDown={(e) => e.stopPropagation()} onClick={() => setPicking((o) => !o)}>
                Done by {picks.length}…
              </Button>
              <ModelPicker
                key={picking ? "open" : "shut"}
                open={picking}
                onClose={() => setPicking(false)}
                mode="pick"
                names={allModels}
                title={`Done by — adds to each of the ${picks.length}`}
                style={{ top: "auto", bottom: "calc(100% + 6px)", left: "auto", right: 0 }}
                onSave={doneByPicked}
              />
            </span>
          </>
        )}
      </Selbar>
    </div>
  );
}
