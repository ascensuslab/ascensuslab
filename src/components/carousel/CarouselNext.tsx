"use client";
// /carousels/[id] — the composer (drop-11). One photo, four predefined slides.
// The page auto-starts the run on first arrival (create = generate); the
// .rs-runbar is the only whole-set element and disappears on a clean 4-of-4.
// Ordinal = position (renumbers on drag); the caption under the tile is the
// slide and travels with it. No percentages anywhere, by design.
import SidePanel from "@/components/ui/SidePanel";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCarouselEngine, useTick } from "./useCarouselEngine";
import { copyFirstSlide, exportCarouselZip, exportSizes, type ExportFormat, type ExportSize } from "./exportZip";
import Button from "@/components/ui/Button";
import { Chip } from "@/components/ui/chips";
import { Hint } from "@/components/ui/fields";
import { ToastHost } from "@/components/ui/feedback";
import SpendChip from "@/components/costs/SpendChip";
import MediaLightbox from "@/components/ui/MediaLightbox";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { BILLING_MODE, estCarouselUsd, fmtUsdFlat } from "@/lib/pricing";
import {
  COPY, doneSlides, exportName, failureCopy, failedSlides, fmtElapsed, partialBody,
  partialTitle, RATIOS, recipeLabel, type SlideRow,
} from "@/lib/carousels";

export default function CarouselNext({ carouselId }: { carouselId: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const { engine, snap } = useCarouselEngine(carouselId);
  const [selId, setSelId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(search.get("export") === "1");
  const [dragId, setDragId] = useState<string | null>(null);
  const [lbId, setLbId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const now = useTick(Boolean(snap.runStartedAt));

  const c = snap.carousel;
  const slides = snap.slides;
  const done = doneSlides(slides);
  const failed = failedSlides(slides);
  const generating = slides.filter((s) => s.status === "generating");
  const active = snap.analyzing || generating.length > 0;
  const sel = slides.find((s) => s.id === selId && s.status === "done") ?? null;
  const spent = slides.reduce((n, s) => n + (s.status === "done" || s.status === "generating" ? s.credit_cost : 0), 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setExporting(false); setSelId(null); }
      if ((e.key === "e" || e.key === "E") && done.length > 0 && !active &&
        !(e.target instanceof HTMLInputElement)) setExporting(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [done.length, active]);

  const cancelRead = useCallback(async () => {
    // analysis is free — cancelling deletes the carousel outright; the claim
    // guard makes the in-flight Luna call charge and start nothing
    await fetch("/api/carousels", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: carouselId }),
    }).catch(() => {});
    router.push("/carousels");
  }, [carouselId, router]);

  if (!snap.loaded) {
    return <><div className="rs-main"><div className="rs-hempty"><div className="t">Loading…</div></div></div></>;
  }
  if (snap.notFound || !c) {
    return (
      <><div className="rs-main">
        <div className="rs-hempty">
          <div className="t">Carousel not found (or it isn&apos;t yours).</div>
          <div className="d"><Link href="/carousels">Back to Carousels</Link></div>
        </div>
      </div></>
    );
  }

  const statWord = snap.analyzing ? "reading"
    : snap.analysisError ? "not started"
    : generating.length ? "generating"
    : failed.length ? `${done.length} of 4`
    : done.length === 4 ? "done" : `${done.length} of 4`;
  const tip = snap.analyzing ? "about 30 seconds · you can leave the page"
    : generating.length ? "slides land out of order · order on the page never moves"
    : failed.length ? "retry uses the instruction already written for that slide"
    : snap.analysisError ? "no slides were started"
    : "drag to reorder · export follows this order";
  const elapsed = snap.runStartedAt ? fmtElapsed(now - snap.runStartedAt) : "00:00";

  // ── drag-reorder (finished sets only) ────────────────────────────────────
  const orderable = !active && done.length + failed.length === slides.length && slides.length > 0;
  const orderedIds = [...slides].sort((a, b) => a.idx - b.idx).map((s) => s.id);
  const commitDrop = () => {
    if (dragId == null || dropAt == null) { setDragId(null); setDropAt(null); return; }
    const without = orderedIds.filter((id) => id !== dragId);
    const at = Math.min(Math.max(dropAt, 0), without.length);
    without.splice(at, 0, dragId);
    setDragId(null);
    setDropAt(null);
    if (without.join() !== orderedIds.join()) void engine.reorder(without);
  };

  return (
    <>
      <div className="rs-main">
        <div className="rs-topbar">
          <span className="rs-crumb"><Link href="/carousels">Carousels</Link> <b>/ {c.name}</b></span>
          <span className="rs-spacer" />
          <span className="rs-cstat rs-mono">4 slides · {c.ratio} · {statWord}</span>
          <SpendChip />
        </div>
        <div className="rs-secthead">
          <h2 className="rs-sectionhead">Slides</h2>
          <span className="n rs-mono">{done.length} of 4{done.length ? " done" : ""}</span>
          <span className="f"><span className="rs-ctip">{tip}</span></span>
        </div>

        <div className="rs-srcbar">
          <span className="th">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(c.source_url, 64)} alt="" onError={thumbFallback} />
          </span>
          <span className="m">
            <span className="k">Source</span>
            <span className="nm">{c.name}</span>
          </span>
          <span className="promise">
            <span><b>Same person, same place, same moment.</b> All four slides are built from this one photo, with the face, the outfit and the background held fixed.</span>
          </span>
        </div>

        <div className="rs-cbody">
          {/* ── the run band — one component, four states, absent when clean ── */}
          {snap.analyzing ? (
            <div className="rs-runbar read">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span className="th"><img src={thumbUrl(c.source_url, 64)} alt="" onError={thumbFallback} /></span>
              <span className="m">
                <h3>{COPY.readingTitle}</h3>
                <p>{COPY.readingBody}</p>
              </span>
              <span className="r">
                <span className="el">{elapsed} elapsed</span>
                <Button variant="ghost" onClick={cancelRead}>Cancel</Button>
              </span>
              <span className="wire"><i /></span>
            </div>
          ) : snap.analysisError ? (
            <div className="rs-runbar bad">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span className="th"><img src={thumbUrl(c.source_url, 64)} alt="" onError={thumbFallback} /></span>
              <span className="m">
                <h3>{COPY.analysisFailedTitle}</h3>
                <p>{COPY.analysisFailedBody}</p>
              </span>
              <span className="r">
                <Button onClick={() => void engine.startAnalysis()}>Retry analysis</Button>
              </span>
            </div>
          ) : generating.length > 0 ? (
            <div className="rs-runbar">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span className="th"><img src={thumbUrl(c.source_url, 64)} alt="" onError={thumbFallback} /></span>
              <span className="m">
                <h3>{COPY.generatingTitle}</h3>
                <p>{COPY.generatingBody}</p>
              </span>
              <span className="r">
                <span className="tally">
                  {done.length > 0 && <span className="dn"><i />{done.length} done</span>}
                  <span className="on"><i />{generating.length} generating</span>
                </span>
                <span className="el">{elapsed}</span>
              </span>
              <span className="wire"><i /></span>
            </div>
          ) : failed.length > 0 ? (
            <div className="rs-runbar ok">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span className="th"><img src={thumbUrl(c.source_url, 64)} alt="" onError={thumbFallback} /></span>
              <span className="m">
                <h3>{partialTitle(done.length, failed.length)}</h3>
                <p>{partialBody(done.length, failed.length)}</p>
              </span>
              <span className="r">
                {done.length > 0 && <span className="tally"><span className="dn"><i />{done.length} done</span></span>}
                <Button onClick={() => failed.forEach((s) => void engine.retry(s.id))}>
                  Retry {failed.length === 1 ? "it" : failed.length === 2 ? "both" : `all ${failed.length}`}
                </Button>
              </span>
            </div>
          ) : null}

          <div className={`rs-slides ${RATIOS[c.ratio].cls} ${dragId ? "drg" : ""}`}>
            {[...slides].sort((a, b) => a.idx - b.idx).map((s, i) => (
              <SlotView
                key={s.id}
                s={s}
                pos={i + 1}
                selected={selId === s.id}
                elapsed={s.status === "generating" ? elapsed.replace(/^0/, "") : null}
                orderable={orderable}
                dragging={dragId === s.id}
                showLineBefore={dragId != null && dropAt === i}
                onSelect={() => { setSelId(s.id); setExporting(false); }}
                onRetry={() => void engine.retry(s.id)}
                onOpen={() => s.image_url && setLbId(s.id)}
                onDragStart={() => setDragId(s.id)}
                onDragOverAt={(before) => setDropAt(before ? i : i + 1)}
                onDrop={commitDrop}
                onDragEnd={() => { setDragId(null); setDropAt(null); }}
              />
            ))}
            {dragId != null && dropAt === slides.length && <div className="rs-dropline" />}
          </div>
        </div>
      </div>

      <SidePanel bare>
        <div className="rs-insp-body">
          {exporting ? (
            <ExportPanel c={{ ...c, slides }} onDone={() => setExporting(false)} engineSetZip={engine.setZip} zip={snap.zip} />
          ) : active ? (
            <RunPane
              analyzing={snap.analyzing} doneN={done.length} genN={generating.length}
              failedN={failed.length} elapsed={elapsed} spent={spent} slides={slides}
            />
          ) : sel ? (
            <SlidePane key={sel.id} s={sel} name={c.name} ratio={c.ratio}
              pos={orderedIds.indexOf(sel.id) + 1}
              onOpen={() => sel.image_url && setLbId(sel.id)}
              onReroll={() => { setSelId(null); void engine.retry(sel.id); }} />
          ) : (
            <CarouselPane key={`${c.id}:${c.name}`} name={c.name} ratio={c.ratio}
              doneN={done.length} spent={spent} sourceUrl={c.source_url}
              onRename={(n) => void engine.rename(n)} />
          )}
          {snap.notice && <div className="rs-hint bad">{snap.notice}</div>}
        </div>
        <div className="rs-insp-foot">
          <div className="rs-costline">
            <span className="n">{snap.analyzing ? "Charged · nothing yet" : `${done.length || slides.length} slides · ${c.ratio}`}</span>
            <span className="sp" />
            <span className="v">
              {BILLING_MODE === "credits" ? `${spent} cr` : fmtUsdFlat(estCarouselUsd(done.length + generating.length))}
            </span>
            {!snap.analyzing && <span className="d">{active ? "in flight" : "on your Atlas key"}</span>}
          </div>
          {exporting ? null : done.length > 0 && !active ? (
            <Button block onClick={() => setExporting(true)} hint="E">
              Export {done.length === 1 ? "1 slide" : `${done.length} slides`}
            </Button>
          ) : null}
        </div>
      </SidePanel>
      <MediaLightbox
        items={[
          { id: "src", url: c.source_url, statusWord: "source" },
          ...done.map((d) => ({
            id: d.id, url: d.image_url,
            statusWord: recipeLabel(d.recipe).toLowerCase(),
          })),
        ]}
        openId={lbId}
        onOpen={setLbId}
        topLeft={(it) => {
          if (it.id === "src") return "source photo";
          const i = done.findIndex((d) => d.id === it.id);
          return `slide ${i + 1} · ${recipeLabel(done[i]?.recipe ?? "").toLowerCase()}`;
        }}
        topContext={c.name}
        keysLine="← → prev/next · esc close · i inspector · D download"
      />
      <ToastHost />
    </>
  );
}

// ── one slot: tile + caption ────────────────────────────────────────────────
function SlotView({ s, pos, selected, elapsed, orderable, dragging, showLineBefore, onSelect, onRetry, onOpen, onDragStart, onDragOverAt, onDrop, onDragEnd }: {
  s: SlideRow; pos: number; selected: boolean; elapsed: string | null;
  orderable: boolean; dragging: boolean; showLineBefore: boolean;
  onSelect: () => void; onRetry: () => void; onOpen: () => void;
  onDragStart: () => void; onDragOverAt: (before: boolean) => void;
  onDrop: () => void; onDragEnd: () => void;
}) {
  const fail = s.status === "failed" ? failureCopy(s.error) : null;
  return (
    <>
      {showLineBefore && <div className="rs-dropline" />}
      <div
        className={`rs-slot ${s.status === "wait" ? "wait" : ""}`}
        onDragOver={(e) => {
          if (!orderable) return;
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          onDragOverAt(e.clientX < r.left + r.width / 2);
        }}
        onDrop={(e) => { e.preventDefault(); onDrop(); }}
      >
        <div
          className={`rs-sl ${s.status} ${selected ? "on" : ""} ${dragging ? "drag" : ""}`}
          draggable={orderable && s.status === "done"}
          onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; onDragStart(); }}
          onDragEnd={onDragEnd}
          onClick={s.status === "done" ? onSelect : undefined}
        >
          <span className="rs-ord rs-mono">{pos}</span>
          {s.status === "done" && s.image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(s.image_url, 400)} alt="" onError={thumbFallback} />
          )}
          {s.status === "generating" && (
            <>
              <span className="sk" />
              <span className="rs-st run"><i />generating</span>
            </>
          )}
          {s.status === "done" && s.nsfw && <span className="rs-st flag"><i />flagged</span>}
          {fail && (
            <span className="rs-fx">
              <em>{fail.em}</em>
              <span>{fail.text}</span>
              <button type="button" className="rs-btn ghost sm" onClick={(e) => { e.stopPropagation(); onRetry(); }}>Retry</button>
            </span>
          )}
          {s.status === "done" && (
            <>
              <span className="rs-slacts">
                <button type="button" title="Open" onClick={(e) => { e.stopPropagation(); onOpen(); }}>↗</button>
              </span>
              {orderable && <span className="rs-grab" title="drag to reorder">⠿</span>}
            </>
          )}
        </div>
        <div className="rs-rcap">
          <b>{recipeLabel(s.recipe)}</b>
          <span className="sp" />
          {s.status === "generating" && elapsed && <span className="s run rs-mono">{elapsed}</span>}
          {s.status === "failed" && <span className="s bad rs-mono">not charged</span>}
        </div>
      </div>
    </>
  );
}

// ── inspector panes ─────────────────────────────────────────────────────────
function RunPane({ analyzing, doneN, genN, failedN, elapsed, spent, slides }: {
  analyzing: boolean; doneN: number; genN: number; failedN: number;
  elapsed: string; spent: number; slides: SlideRow[];
}) {
  return (
    <>
      <div className="rs-grouphead"><h4>{analyzing ? "Reading" : "Run"}</h4><span className="ln" /><span className="rs-tag">{elapsed}</span></div>
      <div className="rs-stats3">
        <div><div className="k">Done</div><div className="v rs-mono">{doneN}</div></div>
        <div><div className="k">Running</div><div className="v rs-mono">{analyzing ? "—" : genN}</div></div>
        <div><div className="k">Charged</div><div className="v rs-mono">{analyzing ? "0" : `${spent} cr`}</div></div>
      </div>
      <div className="rs-csrows">
        {[...slides].sort((a, b) => a.idx - b.idx).map((s) => (
          <div className="rs-csrow" key={s.id}>
            <span className="rs-ord mini rs-mono">{s.idx}</span>
            <span className="nm">{recipeLabel(s.recipe)}</span>
            <span className={`jst ${s.status === "generating" ? "run" : s.status === "failed" ? "bad" : ""} rs-mono`}>
              <i />{analyzing ? "waiting" : s.status === "wait" ? "waiting" : s.status}
            </span>
          </div>
        ))}
      </div>
      <Hint>
        {analyzing
          ? "One read per carousel — the four instructions it writes are stored with the set and reused by every retry."
          : "Leaving the page is fine: the slides keep rendering and land on their own."}
      </Hint>
    </>
  );
}

function SlidePane({ s, name, ratio, pos, onOpen, onReroll }: {
  s: SlideRow; name: string; ratio: keyof typeof RATIOS; pos: number;
  onOpen: () => void; onReroll: () => void;
}) {
  const r = RATIOS[ratio];
  return (
    <>
      <div className="rs-grouphead">
        <h4>Slide {pos} · {recipeLabel(s.recipe).toLowerCase()}</h4>
        <span className="ln" /><span className="rs-tag">selected</span>
      </div>
      <div className="rs-cprev" style={{ aspectRatio: `${r.w}/${r.h}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {s.image_url && <img src={thumbUrl(s.image_url, 400)} alt="" onError={thumbFallback} />}
      </div>
      {s.instruction && <div className="rs-instr">{s.instruction}</div>}
      <div className="rs-instrbar"><span>written from the photo</span><span className="sp" /><span>re-roll reuses it</span></div>
      <div className="rs-kv"><span>Output</span><b className="rs-mono">{r.w} × {r.h}</b></div>
      <div className="rs-kv"><span>Exports as</span><b className="rs-mono">{exportName(name, pos, "jpg").replace(/\.jpg$/, "")}</b></div>
      <div className="two" style={{ marginTop: 9 }}>
        <Button variant="ghost" onClick={onOpen}>Open</Button>
        <Button variant="ghost" onClick={onReroll}>Re-roll</Button>
      </div>
      <Hint>Re-rolling replaces this slide with a new attempt at the same instruction. The other three are untouched.</Hint>
      {s.error && <Hint bad>{s.error}</Hint>}
    </>
  );
}

function CarouselPane({ name, ratio, doneN, spent, sourceUrl, onRename }: {
  name: string; ratio: string; doneN: number; spent: number; sourceUrl: string;
  onRename: (n: string) => void;
}) {
  const [draft, setDraft] = useState(name);
  const commit = () => { const v = draft.trim(); if (v && v !== name) onRename(v); };
  return (
    <>
      <div className="rs-mhead">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <span className="rs-cover c34"><img src={thumbUrl(sourceUrl, 200)} alt="" onError={thumbFallback} /></span>
        <span className="m">
          <span className="h">{name}</span>
          <span className="p rs-mono">{doneN} of 4 · {ratio}</span>
        </span>
      </div>
      <label className="rs-label">Name</label>
      <input value={draft} spellCheck={false} maxLength={60}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
      <Hint>Renaming changes the export filenames and nothing else.</Hint>
      <div className="rs-stats3" style={{ marginTop: 11 }}>
        <div><div className="k">Slides</div><div className="v rs-mono">{doneN}</div></div>
        <div><div className="k">Shape</div><div className="v rs-mono">{ratio}</div></div>
        <div><div className="k">Cost</div><div className="v rs-mono">{BILLING_MODE === "credits" ? `${spent} cr` : fmtUsdFlat(estCarouselUsd(doneN))}</div></div>
      </div>
      <Hint>Click a finished slide to see the instruction the reader wrote for it.</Hint>
    </>
  );
}

function ExportPanel({ c, onDone, engineSetZip, zip }: {
  c: Parameters<typeof exportCarouselZip>[0]["carousel"];
  onDone: () => void;
  engineSetZip: (z: { at: number; label: string } | null) => void;
  zip: { at: number; label: string } | null;
}) {
  const [format, setFormat] = useState<ExportFormat>("jpg");
  const sizes = exportSizes(c.ratio);
  const [size, setSize] = useState<ExportSize>(sizes[0]);
  const [includeSource, setIncludeSource] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const done = doneSlides(c.slides);
  const ext = format;

  const run = async () => {
    setErr(null);
    try {
      await exportCarouselZip({
        carousel: c, format, size, includeSource,
        onProgress: (at, label) => engineSetZip({ at, label }),
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      engineSetZip(null);
    }
  };
  const copy = async () => {
    setErr(null);
    try {
      await copyFirstSlide(c);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      <div className="rs-grouphead"><h4>Export</h4><span className="ln" /><span className="rs-tag">{done.length} {done.length === 1 ? "slide" : "slides"}</span></div>
      <label className="rs-label">Format</label>
      <div style={{ display: "flex", gap: 4, marginTop: 4 }}>
        <Chip outline on={format === "jpg"} onClick={() => setFormat("jpg")}>JPG · quality 92</Chip>
        <Chip outline on={format === "png"} onClick={() => setFormat("png")}>PNG</Chip>
      </div>
      <label className="rs-label" style={{ marginTop: 9 }}>Size</label>
      <div style={{ display: "flex", gap: 4, marginTop: 4 }}>
        {sizes.map((s) => (
          <Chip key={s.label} outline on={size.label === s.label}
            onClick={() => setSize(s)} >{s.label}</Chip>
        ))}
      </div>
      <Hint>{sizes[0].label} is the native {c.ratio} output. Instagram re-compresses anything larger on upload.</Hint>
      <div className="rs-grouphead"><h4>Filenames</h4><span className="ln" /></div>
      <div className="rs-fnames">
        {includeSource && (
          <div className="src">
            <span className="o">00</span>
            <span className="f">{exportName(c.name, 0, ext)}</span>
            <span className="z">source</span>
          </div>
        )}
        {done.map((s, i) => (
          <div key={s.id}>
            <span className="o">{String(i + 1).padStart(2, "0")}</span>
            <span className="f">{exportName(c.name, i + 1, ext)}</span>
          </div>
        ))}
      </div>
      <Hint><b>Zero-padded and prefixed with the carousel name.</b> Renaming the carousel renames the files.</Hint>
      <div className="rs-kv"><span>Source image</span>
        <b>
          <button type="button" className="rs-linkbtn" onClick={() => setIncludeSource((v) => !v)}>
            {includeSource ? "included as 00" : "left out"}
          </button>
        </b>
      </div>
      <Hint>The source is numbered 00 so it sorts ahead of the set and never lands inside it.</Hint>
      <div className="two" style={{ marginTop: 10 }}>
        <Button variant="ghost" onClick={copy}>{copied ? "Copied ✓" : "Copy slide 1"}</Button>
        <Button variant="ghost" onClick={onDone}>Back</Button>
      </div>
      <div style={{ marginTop: 8 }}>
        <Button block onClick={run} disabled={Boolean(zip)}>
          {zip ? `${zip.label} ${zip.at}%` : "Download zip"}
        </Button>
      </div>
      {err && <Hint bad>{err}</Hint>}
    </>
  );
}
