"use client";

// The Bulk › Photos monitor's lightbox (bulk-k, 2026-09-29): THE MediaLightbox shell, one item per
// photo (← → move between photos, in the rows' order), drawn as the Studio draws a swap row
// (studio/Lightbox.tsx — lightbox-4a / grid-groups, Daniel's overrides):
//   stage — SwapCompare's plain strip: outputs 1…n, then the original LAST; 1–n pick an output, 0 the
//     original, ↑ ↓ walk the strip, C = Compare (the top bar's pill, "2 / 4" or "original" beside it);
//     the pick, Compare and its line last while the lightbox stays open (a new photo opens on output 1);
//   rail — SwapRail (studio/SwapRailParts): the state, the character, the exact inputs with their
//     tokens (a hovered thumb lights its <imageN> in the Written prompt), notes · canvas · settings ·
//     seed · cost · file (following the pick), the Written prompt fold;
//   foot — SwapFoot: Download (the picked picture, untouched), Download all n · zip, Reuse as canvas
//     (the picked output → Studio › Image's canvas, lib/studio-handoff) and Run again — the Studio's
//     own Run again: this photo's exact inputs back in Studio › Image (/?reuse=<row>, a new seed when
//     the batch rolled one). R = Run again. A photo with no row yet: Run again = the photo as the canvas.
// A photo not finished shows its state on the stage (the ticks' words, "failed at <stage> — reason",
// "not sent yet") with the rail as it stands. Opened from a row's picture k as "<itemId>#k"
// (SwapCompare's swapLightboxId).
// lut-toggle (2026-09-29): the Studio's LUT | no LUT pill (L) before Compare, the same rules — LUT on each
// open; off, the picked output's raw decode (the picture, "2 / 4 · raw", the rail's file, Download n, ↓ / D)
// and the zip of the raw files; kept across outputs and photos; disabled on the original; hidden without raws.

import { useState } from "react";
import { useRouter } from "next/navigation";
import MediaLightbox, { type LightboxItem } from "@/components/ui/MediaLightbox";
import SwapCompare, { LutPill, parseSwapLightboxId, rawShown } from "@/components/studio/SwapCompare";
import { SwapFoot, SwapRail, slug } from "@/components/studio/SwapRailParts";
import { swapOf, swapTooltip, type StudioJob } from "@/components/studio/studioJobs";
import { photoId } from "@/components/bulk/PhotoGrid";
import { shortId } from "@/components/bulk/bulkDerive";
import type { SwapBatchView } from "@/components/bulk/batchData";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";
import type { GenRow, ItemRow } from "@/components/bulk/batchEngineCore";
import {
  lastPhaseOf,
  photoFailedAt,
  photoGen,
  photoJobOrSnapshot,
  photoName,
  photoState,
  type PhotoState,
} from "@/components/bulk/swapRowView";
import { sendStudioCanvas } from "@/lib/studio-handoff";

type Entry = { job: StudioJob; gen: GenRow | undefined; item: ItemRow; idx: number; st: PhotoState; pick: number };

export default function SwapBulkLightbox({
  e,
  v,
  openId,
  onOpen,
  avatar,
}: {
  e: BatchEngine;
  v: SwapBatchView;
  /** "<itemId>" or "<itemId>#k" (output k) — null = closed */
  openId: string | null;
  onOpen: (id: string | null) => void;
  /** the character's picture (useBatchCharacter) — the rail's face */
  avatar: string | null;
}) {
  const router = useRouter();
  const cancelled = e.batch?.status === "cancelled";
  // the open photo's pick: 0 = the original, k = output k — the Studio lightbox's state, kept until the
  // lightbox moves to another photo or closes; Compare and its line (X %) last while it stays open
  const want = parseSwapLightboxId(openId);
  const [seen, setSeen] = useState(openId);
  const [picked, setPicked] = useState<number | null>(null);
  const [compare, setCompare] = useState(false);
  const [split, setSplit] = useState(50);
  // the LUT switch (true = the graded files): LUT on each open, kept across outputs and photos
  const [lut, setLut] = useState(true);
  if (seen !== openId) {
    setSeen(openId);
    setPicked(null);
    if (openId === null) {
      setCompare(false);
      setSplit(50);
      setLut(true);
    }
  }
  const clampTo = (n: number, k: number) => Math.min(Math.max(1, n), Math.max(1, k));
  const frameOf = (en: Pick<Entry, "job" | "st">) => ({
    results: en.st === "done" ? (en.job.images ?? []) : [],
    raws: en.st === "done" ? (en.job.rawImages ?? []) : [],
    original: swapOf(en.job)?.canvasUrl ?? "",
  });

  const byId = new Map<string, Entry>();
  const items: LightboxItem[] = e.groups.map((g): LightboxItem => {
    const slot = g.slots[0];
    const it = slot.item;
    const gen = photoGen(slot, e.gens);
    const st = photoState(slot, gen);
    const job = photoJobOrSnapshot(slot, gen, v, e.now, lastPhaseOf(gen?.id));
    const { results, raws, original } = frameOf({ job, st });
    const want1 = want?.id === it.id ? (picked ?? want.result) : 1;
    const pick = want1 === 0 && original && results.length ? 0 : clampTo(results.length, want1);
    byId.set(it.id, { job, gen, item: it, idx: g.firstIdx, st, pick });
    const failedAt = st === "failed" ? photoFailedAt(job, gen) : null;
    return {
      id: it.id,
      url: results.length ? (pick === 0 ? original : rawShown(raws, pick, lut) || results[pick - 1]) : undefined,
      thumb: results[0] ?? it.source_url,
      video: false,
      statusWord:
        st === "failed"
          ? `failed${failedAt ? ` at ${failedAt}` : ""} — ${g.error ?? gen?.error ?? it.error ?? ""}`
          : st === "unsent"
            ? cancelled
              ? "never sent"
              : "not sent yet"
            : swapTooltip(job, e.now) || "working…",
    };
  });
  const openKey = want && byId.has(want.id) ? want.id : openId;
  const openEntry = openKey ? byId.get(openKey) : undefined;
  /** pick a picture of the open photo (0 = the original) → false when it has no such picture */
  const select = (en: Entry, k: number): boolean => {
    const { results, original } = frameOf(en);
    if (!results.length || k < 0 || k > results.length || (k === 0 && !original)) return false;
    setPicked(k);
    return true;
  };
  const openFrame = openEntry ? frameOf(openEntry) : null;
  const close = () => onOpen(null);
  /** Run again: the Studio's own (this photo's exact inputs in Studio › Image); no row yet → the photo
   *  as the canvas */
  const runAgain = (en: Entry) => {
    if (en.gen) router.push(`/?reuse=${en.gen.id}`);
    else {
      sendStudioCanvas({ url: en.item.source_url, name: photoName(en.item) });
      router.push("/");
    }
  };

  return (
    <MediaLightbox
      items={items}
      openId={openKey}
      onOpen={onOpen}
      topLeft={(it) => {
        const en = byId.get(it.id);
        return en ? photoId(en.idx) : "····";
      }}
      kindLabel={(it) => {
        const en = byId.get(it.id);
        return en ? `${photoName(en.item)} · ${v.steps} steps` : "image";
      }}
      topContext={`${v.characterName || "batch"} · batch ${shortId(e.batchId)}`}
      renderRail={(it) => {
        const en = byId.get(it.id);
        if (!en) return null;
        return <SwapRail job={en.job} pick={en.pick} lut={lut} name={v.characterName} face={avatar ?? v.refs.head} />;
      }}
      railFoot={(it) => {
        const en = byId.get(it.id);
        if (!en) return null;
        const { results } = frameOf(en);
        return (
          <SwapFoot
            job={en.job}
            pick={en.pick}
            lut={lut}
            zipName={`${slug(v.characterName) || "image"}-${photoId(en.idx)}`}
            onReuseCanvas={() => {
              const url = en.pick > 0 ? results[en.pick - 1] : undefined;
              if (!url) return;
              sendStudioCanvas({ url });
              router.push("/");
            }}
            onRunAgain={() => runAgain(en)}
          />
        );
      }}
      renderMedia={(it) => {
        const en = byId.get(it.id);
        if (!en) return null;
        const { results, raws, original } = frameOf(en);
        if (!results.length) return null; // working / failed / not sent: the status word
        return (
          <SwapCompare
            original={original}
            results={results}
            raws={raws}
            pick={en.pick}
            onPick={(k) => select(en, k)}
            lut={lut}
            onLut={() => setLut((x) => !x)}
            compare={compare}
            onCompare={() => setCompare((c) => !c)}
            split={split}
            onSplit={setSplit}
          />
        );
      }}
      topExtra={(it) => {
        // "2 / 4" ("2 / 4 · raw", or "original"), then LUT | no LUT (L) and Compare (C) — both disabled on
        // the original (Compare off-looking there)
        const en = byId.get(it.id);
        if (!en) return null;
        const { results, raws, original } = frameOf(en);
        if (!results.length) return null;
        const on = compare && en.pick > 0;
        const raw = rawShown(raws, en.pick, lut);
        return (
          <>
            <span className="st-lbpos">{en.pick === 0 ? "original" : `${en.pick} / ${results.length}${raw ? " · raw" : ""}`}</span>
            {raws.length > 0 && <LutPill lut={lut} disabled={en.pick === 0} onToggle={() => setLut((x) => !x)} />}
            {original && (
              <button
                type="button"
                className={`st-lbcmp${on ? " on" : ""}`}
                aria-pressed={on}
                disabled={en.pick === 0}
                title="Compare with the original · C"
                onClick={() => setCompare((c) => !c)}
              >
                Compare<span className="k">C</span>
              </button>
            )}
          </>
        );
      }}
      extraKeys={(ev, it) => {
        // 1–n pick an output, 0 the original, ↑ ↓ walk the strip, C = Compare, L = LUT | no LUT (the Studio's keys)
        if (ev.metaKey || ev.ctrlKey || ev.altKey) return false;
        const en = byId.get(it.id);
        if (!en) return false;
        const { results, raws, original } = frameOf(en);
        if (!results.length) return false;
        if (ev.key === "c" || ev.key === "C") {
          ev.preventDefault();
          if (en.pick > 0 && original) setCompare((c) => !c);
          return true;
        }
        if ((ev.key === "l" || ev.key === "L") && raws.length) {
          ev.preventDefault();
          if (en.pick > 0) setLut((x) => !x);
          return true;
        }
        if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
          // the strip's visual order: outputs 1…n, the original last; clamped at both ends
          ev.preventDefault();
          const order = [...results.map((_, i) => i + 1), ...(original ? [0] : [])];
          const at = Math.max(0, order.indexOf(en.pick));
          select(en, order[Math.min(order.length - 1, Math.max(0, at + (ev.key === "ArrowDown" ? 1 : -1)))]);
          return true;
        }
        if (!/^[0-9]$/.test(ev.key) || !select(en, Number(ev.key))) return false;
        ev.preventDefault();
        return true;
      }}
      railDefaultOpen
      onReuse={(it) => {
        const en = byId.get(it.id);
        if (!en) return;
        close();
        runAgain(en);
      }}
      keysLine={
        openFrame?.results.length ? `↑ ↓ · ${openFrame.original ? 0 : 1}–${openFrame.results.length} · esc` : "← → · i · esc"
      }
    />
  );
}
