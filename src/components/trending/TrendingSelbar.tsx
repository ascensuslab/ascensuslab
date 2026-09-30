"use client";

// Trending · multi-select (2026-09-30, Daniel: "select several reels and send them to Bulk as one batch").
// The app's selection bar (ui/unified Selbar — "n selected · 2 reels · 1 carousel · verbs · Done esc"),
// sticky at the foot of the grid like History's; the tiles pick with GridTile's check / ⌘-click / ⇧-range
// (TrendingPage owns the selection). Verbs, each counted and disabled at 0:
//   Send n reels to Bulk › Clips      — every selected reel's file → ONE Bulk › Clips batch
//   Send n carousels to Bulk › Photos — every picture slide of every selected carousel, in order → ONE photos batch
//   Download n                        — each file (ours saved one by one; the agency's opened in tabs), ≤ 20
//   Mark n done / Mark n todo         — one PATCH per item, each tile flipping as its answer lands
// Bulk takes MAX_WAN_CLIPS (50) per batch: past it the verb reads "Send 50 of 63 …", only the first 50 go,
// and a toast on Bulk says why. A Send sends only its kind; what stays selected (the other kind, the ones
// past 50) is kept for the way back (sessionStorage PICKED_KEY). The copy goes in chunks of ≈ CHUNK_FILES
// files through POST /api/trending/copy { items } so the bar can say "Copying 8 of 23…"; any failure stops
// it and stages nothing ("@handle: <reason>" in the toast; an item gone from the feed leaves the list).
// Then sendBulkSeed once, /bulk, and the sent items are marked done (kept here; a keepalive PATCH each).

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { Selbar } from "@/components/ui/unified";
import { toast, type ToastInput } from "@/components/ui/feedback";
import { MAX_WAN_CLIPS, sendBulkSeed } from "@/lib/bulk-handoff";
import { downloadUrl } from "@/lib/download";
import { isOwnStorageUrl } from "@/lib/media";
import type { TrendingCopiedItemFile, TrendingItem, TrendingMedia, TrendingStatus } from "@/lib/trending/types";

/** what stays selected after a Send, for the way back from Bulk */
export const PICKED_KEY = "rs.trending.picked";
/** files per copy request — the bar's progress steps */
const CHUNK_FILES = 8;
/** Download n: at most this many at once */
const MAX_DOWNLOAD = 20;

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
}: {
  /** the selected items, in grid order */
  picks: TrendingItem[];
  onDone: () => void;
  onGone: (id: string) => void;
  setStatusMany: (list: TrendingItem[], s: TrendingStatus, onEach?: (done: number) => void) => Promise<void>;
  markSent: (list: TrendingItem[], onFail?: (n: number, of: number) => void) => void;
}) {
  const router = useRouter();
  const [progress, setProgress] = useState<string | null>(null);
  const busy = progress !== null;

  // ── what each verb would take ──
  const reels = picks.filter((i) => i.type === "reel" && !!i.media[0]?.url);
  const sendReels = reels.slice(0, MAX_WAN_CLIPS);
  const cars = picks.filter((i) => i.type === "carousel" && i.media.some((m) => m.kind === "image" && m.url));
  const slides = cars.flatMap((item) => item.media.flatMap((m, n) => (m.kind === "image" && m.url ? [{ item, n }] : [])));
  const sendSlides = slides.slice(0, MAX_WAN_CLIPS);
  const files = picks.flatMap((i): TrendingMedia[] => (i.type === "reel" ? i.media.slice(0, 1) : i.media)).filter((m) => !!m.url);
  const allDone = picks.length > 0 && picks.every((i) => i.status === "done");
  const markTarget: TrendingStatus = allDone ? "todo" : "done";
  const toMark = allDone ? picks : picks.filter((i) => i.status !== "done");

  const reelVerb =
    reels.length > MAX_WAN_CLIPS ? `Send ${MAX_WAN_CLIPS} of ${reels.length} reels to Bulk › Clips` : `Send ${plural(reels.length, "reel")} to Bulk › Clips`;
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
    markSent(sent, (bad, of) => toastOnBulk({ title: `Couldn't mark ${bad} of ${of} done on the agency side`, detail: "they are marked done in Trending, in this browser" }));
    if (capNote) toastOnBulk(capNote);
    router.push("/bulk");
  }

  function sendClips() {
    const capNote =
      reels.length > MAX_WAN_CLIPS
        ? { kind: "ok" as const, title: `Bulk takes ${MAX_WAN_CLIPS} clips per batch`, detail: `sent the first ${MAX_WAN_CLIPS} of ${reels.length} reels — the other ${reels.length - MAX_WAN_CLIPS} stay selected in Trending` }
        : null;
    void copyAndGo(
      sendReels.map((item) => ({ item, media: [0] })),
      (got) => sendBulkSeed({ wan: { clips: got.map((f) => ({ url: f.url, name: f.name, ...(f.seconds ? { seconds: f.seconds } : {}) })) } }),
      sendReels,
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
      toast({ title: `Download ${MAX_DOWNLOAD} at a time`, detail: `${plural(files.length, "file")} selected — pick fewer` });
      return;
    }
    // the agency's files: new tabs, opened NOW inside the click (a browser allows one pop-up per click unless
    // the site may open pop-ups) — no CORS there, so they can't be saved from here
    const theirs = files.filter((m) => !isOwnStorageUrl(m.url));
    let blocked = 0;
    for (const m of theirs) {
      const w = window.open(m.url, "_blank");
      if (w) w.opener = null;
      else blocked++;
    }
    if (blocked) toast({ title: `The browser blocked ${blocked} of ${theirs.length} tabs`, detail: "allow pop-ups for this site, then Download again" });
    // ours: saved one after the other
    const ours = files.filter((m) => isOwnStorageUrl(m.url));
    for (let k = 0; k < ours.length; k++) {
      setProgress(`Downloading ${k + 1} of ${ours.length}…`);
      await downloadUrl(ours[k].url);
    }
    setProgress(null);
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
          disabled={busy || reels.length === 0}
          title={reels.length ? "copy the clips to your storage (originals, untouched), then stage them in Bulk › Clips as one batch" : "no reels selected"}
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
        <Button variant="ghost" size="sm" disabled={busy || files.length === 0} title={`${plural(files.length, "file")} — ${MAX_DOWNLOAD} at a time`} onClick={download}>
          Download {files.length}
        </Button>
        <Button variant="ghost" size="sm" disabled={busy || toMark.length === 0} onClick={markAll}>
          Mark {toMark.length} {markTarget}
        </Button>
      </Selbar>
    </div>
  );
}
