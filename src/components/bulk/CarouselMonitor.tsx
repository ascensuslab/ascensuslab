"use client";

// Batch monitor for a Bulk › Carousels batch (2026-10-04 — docs/BULK_CAROUSELS.md "The monitor"): SwapMonitor's
// shell and words over photos × one character, each photo ONE carousel (a Gemini reading, then one Nano Banana
// slide per planned style × pose on the user's own Atlas key). A live view of the engine (useBatchEngine —
// runCarousel, the 6 s reconcile, Realtime, the carousel zip) + the batch-level actions:
//   · header: "Elena · 12 photos" + "batch 7af6 · running · started 21:03", Batches ▾, the tab note ("Keep this
//     tab open · N of M photos still to send" / "You can close this tab · the slides finish on their own" /
//     "Paused · press Resume…"), spend;
//   · the aggregate bar over PHOTOS (done --ok · running --text · failed --bad), the counts line + the slides
//     ("40 slides done · 2 declined") and "about N min left" (carouselEtaSec, CAROUSEL_SUBMIT_PARALLEL lanes);
//   · one row per photo: the photo → its slides as ONE joined group by idx (the gallery's joins): a done slide
//     its picture (a click opens the lightbox on it), one still running the photo blurred and drifting (the
//     Wan card's look — Nano Banana reports no progress), a declined one dark with "declined", a failed one red,
//     each of those two with ↺ (POST /api/carousel/retry — that slide only, no reading again); a photo whose
//     reading failed = one red card ("Couldn't read the photo · nothing sent"); then p-001 · name · size · sent ·
//     elapsed, "6 of 8 slides · 1 declined · mirror selfie" / the reason, the status, Retry (the photo's failed
//     slides, or — when the reading failed — the engine's retryLoop: a new reading + every slide);
//   · a click on a row (anywhere but its pictures / buttons) swaps the rail for that photo's detail
//     (CarouselItemDetail); the same row, Escape or "← Batch" brings the batch rail back;
//   · the rail: the character + the plan, the face reference (the version the batch sends, "sent only when her
//     face shows"), the four photo counts, the cost (Nano Banana on the Atlas key · the readings, app), Download
//     n · zip (per photo the original first, then its slides), Resume / Retry n failed, Send to Board, Cancel
//     batch, Reuse these inputs (→ Bulk › Carousels, carouselSeedOf).
// A settled (or cancelled) batch grows the tiles for review, like the other monitors. Desktop only:
// BatchMonitor mounts this under PhoneGate.

import { useEffect, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import SidePanel from "@/components/ui/SidePanel";
import SpendChip from "@/components/costs/SpendChip";
import { ToastHost, toast } from "@/components/ui/feedback";
import { confirm } from "@/components/ui/Dialog";
import SendToBoardChip from "@/components/board/SendToBoardChip";
import BatchesPopover from "@/components/bulk/BatchesPopover";
import CarouselItemDetail from "@/components/bulk/CarouselItemDetail";
import CarouselBulkLightbox from "@/components/bulk/CarouselBulkLightbox";
import TabNote, { type TabNoteState } from "@/components/bulk/TabNote";
import { photoId } from "@/components/bulk/PhotoGrid";
import { batchAvatarUrl, useBatchCharacter } from "@/components/bulk/useBatchCharacter";
import { carouselSeedOf, type CarouselBatchView } from "@/components/bulk/batchData";
import { cancelledBreakdown, carouselEtaSec, shortId } from "@/components/bulk/bulkDerive";
import { CAROUSEL_SUBMIT_PARALLEL, carouselZipEntries, type ItemRow } from "@/components/bulk/batchEngineCore";
import {
  carouselCounts,
  carouselItemView,
  carouselStatus,
  slideTileState,
  slidesLine,
  type CarouselItemView,
  type CarouselPhotoCounts,
} from "@/components/bulk/carouselRowView";
import { carouselLightboxId } from "@/components/carousel/CarouselLightbox";
import { clock, photoName, photoSize } from "@/components/bulk/swapRowView";
import { sendBulkSeed } from "@/lib/bulk-handoff";
import { DECLINED_COPY, faceLine, planSummary, slideLabel } from "@/lib/carousel/types";
import { fmtUsd } from "@/lib/pricing";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";
import "@/components/bulk/bulkCarousel.css";

const hhmm = (iso: string | null | undefined): string | null =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : null;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** Whether this tab still matters (TabNote, the Wan rule): a photo is still to send while it has no carousel
 *  (not failed) or the loop holds it. Once every photo is read and its slides are on Atlas the webhook and the
 *  reconcile finish it with no tab open. */
function tabNoteOf(e: BatchEngine, pc: CarouselPhotoCounts, settled: boolean, cancelled: boolean): { state: TabNoteState; left: number } | null {
  if (cancelled || settled || e.items.length === 0) return null;
  let left = 0;
  for (const it of e.items) {
    const v = carouselItemView(it, e.gens);
    if (e.transient[it.id] || v.state === "reading" || (v.state === "unsent" && !it.error && it.status !== "failed")) left++;
  }
  if (left === 0) return { state: "close", left };
  if (e.running) return { state: "keep", left };
  const resumable = pc.unsent > 0;
  return e.hydrated && resumable ? { state: "paused", left } : null;
}

const onControl = (ev: MouseEvent | KeyboardEvent): boolean => {
  const hit = (ev.target as Element).closest("button, a, input, [role=button], [data-row-stop]");
  return hit != null && hit !== ev.currentTarget;
};

/** The photo's slides as one joined group (see the header). */
function Strip({
  it,
  v,
  canRetry,
  onRetry,
  onOpen,
  now,
}: {
  it: ItemRow;
  v: CarouselItemView;
  canRetry: boolean;
  onRetry: (generationId: string) => void;
  onOpen: (slide: number) => void;
  now: number;
}) {
  if (v.state === "failed") {
    return (
      <div className="bc-fail" title={v.error ?? "Couldn't read the photo"}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbUrl(it.source_url, 200)} onError={thumbFallback} alt="" loading="lazy" />
        <span className="w">Couldn&apos;t read the photo · nothing sent</span>
      </div>
    );
  }
  if (!v.slides.length) return <span className="bc-none" aria-hidden />;
  return (
    <div className="bc-strip" style={{ "--k": v.slides.length } as CSSProperties} data-row-stop>
      {v.slides.map((s) => {
        const st = slideTileState(s);
        const label = slideLabel(s.cp);
        const url = st === "done" ? s.gen.image_urls?.[0] : undefined;
        const secs = (now - Date.parse(s.gen.created_at)) / 1000;
        const tip =
          st === "done"
            ? `done · ${label}`
            : st === "declined"
              ? `declined · ${label} — ${DECLINED_COPY}`
              : st === "failed"
                ? `failed · ${label} · ${s.gen.error ?? "the slide could not be made"}`
                : v.state === "reading"
                  ? "reading the photo"
                  : s.gen.status === "pending"
                    ? "queued"
                    : `generating · ${label} · ${clock(secs)}`;
        const bad = st === "declined" || st === "failed";
        return url ? (
          <button key={s.gen.id} type="button" className="bc-slide done" title={tip} aria-label={tip} onClick={() => onOpen(s.cp.idx)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(url, 200)} onError={thumbFallback} alt="" loading="lazy" />
          </button>
        ) : (
          <span key={s.gen.id} className={`bc-slide ${st}`} title={tip} role="img" aria-label={tip}>
            {/* the original, blurred (running) or under the overlay (declined / failed) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(it.source_url, 200)} onError={thumbFallback} alt="" loading="lazy" />
            {bad && <span className="w">{st}</span>}
            {bad && canRetry && (
              <button type="button" className="rt" title={`↺ Retry ${label} — that slide only, on your Atlas key`} onClick={() => onRetry(s.gen.id)}>
                ↺
              </button>
            )}
          </span>
        );
      })}
    </div>
  );
}

function Row({
  it,
  e,
  onOpen,
  selected,
  onSelect,
  onRetrySlide,
}: {
  it: ItemRow;
  e: BatchEngine;
  onOpen: (itemId: string, slide: number) => void;
  selected: boolean;
  onSelect: (itemId: string) => void;
  onRetrySlide: (generationId: string) => void;
}) {
  const v = carouselItemView(it, e.gens);
  const cancelled = e.batch?.status === "cancelled";
  const sending = !!e.transient[it.id];
  const status = carouselStatus(v, sending, cancelled);
  const name = photoName(it);
  const size = photoSize(it);
  const failed = v.state === "failed" || (v.state === "unsent" && !!it.error);
  const first = v.slides[0]?.gen;
  const sent = hhmm(first?.created_at);
  const settled = v.state === "done" || v.state === "failed";
  const ends = v.slides.map((s) => (s.gen.completed_at ? Date.parse(s.gen.completed_at) : NaN)).filter(Number.isFinite);
  const end = settled && ends.length ? Math.max(...ends) : null;
  const elapsed = first ? ((end ?? (settled ? null : e.now)) ?? NaN) - Date.parse(first.created_at) : NaN;
  const time = sent ? `${sent}${Number.isFinite(elapsed) ? ` · ${clock(elapsed / 1000)}` : ""}` : "—";
  const read = v.slides.find((s) => s.cp.faceVisible)?.cp;
  const facts = read ? [read.shot, read.faceVisible ? faceLine(read.faceVisible).replace(/^.*· /, "").replace(/^no face reference — /, "") : ""].filter(Boolean).join(" · ") : "";
  const line = failed
    ? (v.error ?? it.error ?? "failed").replace(/^submit: /, "")
    : sending
      ? "reading the photo, then sending the slides to Atlas"
      : v.state === "unsent"
        ? cancelled
          ? "never sent — the batch was cancelled"
          : "waiting to be sent"
        : [slidesLine(v), facts].filter(Boolean).join(" · ");
  const badSlides = v.state === "done" || v.state === "running" ? v.slides.filter((s) => s.gen.status === "failed") : [];
  const retryPhoto = failed && !cancelled;
  return (
    <div
      className={`st-mrow st-smrow bc-row${failed ? " bad" : ""}${selected ? " on" : ""}`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`${photoId(it.idx)} · ${name} · ${status.word} — ${selected ? "back to the batch" : "show this photo’s details"}`}
      data-item-id={it.id}
      data-state={v.state}
      onClick={(ev) => {
        if (!onControl(ev)) onSelect(it.id);
      }}
      onKeyDown={(ev) => {
        if (ev.key === "Enter" && !onControl(ev)) {
          ev.preventDefault();
          onSelect(it.id);
        }
      }}
    >
      <div className="src" title={name}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbUrl(it.source_url, 200)} onError={thumbFallback} alt="" loading="lazy" />
      </div>
      <svg className="arr" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 12h15M14 7l5 5-5 5" />
      </svg>
      <Strip it={it} v={v} canRetry={!cancelled} onRetry={onRetrySlide} onOpen={(k) => onOpen(it.id, k)} now={e.now} />
      <div className="meta">
        <div className="l1">
          <span className="id num">{photoId(it.idx)}</span>
          <span className="fn">
            {name}
            {size ? <> · {size}</> : null}
          </span>
          <span className="tm num">{time}</span>
        </div>
        <span className={`l2${failed ? " bad" : ""}`} title={line}>
          {line}
        </span>
      </div>
      <span className={`st ${status.tone}`}>● {status.word}</span>
      <span className="act">
        {retryPhoto && (
          <button
            type="button"
            className="st-link"
            disabled={e.running}
            title="Reads every failed photo again and makes its slides — on your Atlas key"
            onClick={() => void e.retryLoop()}
          >
            Retry
          </button>
        )}
        {badSlides.length > 0 && !cancelled && (
          <button
            type="button"
            className="st-link"
            title={`↺ Retry the ${badSlides.length} declined / failed ${plural(badSlides.length, "slide", "slides")} of this photo — no reading again`}
            onClick={() => badSlides.forEach((s) => onRetrySlide(s.gen.id))}
          >
            Retry {badSlides.length}
          </button>
        )}
      </span>
    </div>
  );
}

function Rail({ e, v, pc, avatar, avatarLoaded, her }: {
  e: BatchEngine;
  v: CarouselBatchView;
  pc: CarouselPhotoCounts;
  avatar: string | null;
  avatarLoaded: boolean;
  /** "her" / "his" (the live character's gender) */
  her: string;
}) {
  const router = useRouter();
  const { batch } = e;
  const cancelled = batch?.status === "cancelled";
  const n = e.items.length || v.photos;
  const ci = e.costInfo;
  const atlas = ci.carouselAtlasUsd ?? 0;
  const read = ci.carouselReadUsd ?? 0;
  const estimated = ci.carouselEstimated ?? 0;
  const files = carouselZipEntries(e.items, e.gens).length;
  const cancellable = batch != null && (batch.status === "preparing" || batch.status === "running") && !e.settled;
  const resumable = !e.settled && !e.running && !cancelled && pc.unsent > 0;
  function reuse() {
    sendBulkSeed(carouselSeedOf(v, e.items));
    router.push("/bulk");
  }
  return (
    <SidePanel bare className="st-mrail st-smrail">
      <div className="st-smrail-body">
        <div className="who">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(avatar, 64)} onError={thumbFallback} alt="" />
          ) : (
            <span className="av">{avatarLoaded ? (v.characterName || "?").charAt(0).toUpperCase() : ""}</span>
          )}
          <div>
            <b>
              {v.characterName || "Character"} · {n} {plural(n, "photo", "photos")}
            </b>
            <span>
              Carousels · Nano Banana · {v.slides} {plural(v.slides, "slide", "slides")} a photo
            </span>
          </div>
        </div>
        <div className="bc-plan">
          <span className="st-label">Slide plan</span>
          <b>{planSummary(v.plan)}</b>
          <span>+ the original in the zip</span>
        </div>
        <div className="bc-face">
          {v.faceUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(v.faceUrl, 200)} onError={thumbFallback} alt="" />
          ) : (
            <i className="none" aria-hidden />
          )}
          <span>
            <b>Face reference</b>
            Sent only when {her} face shows in the photo.
          </span>
        </div>
        <div className="cards">
          {[
            { n: pc.done, k: "done" },
            { n: pc.running, k: "running" },
            { n: pc.queued, k: cancelled ? "never sent" : "queued" },
            { n: pc.failed, k: "failed" },
          ].map((c) => (
            <div key={c.k} className="card">
              <span className="num">{c.n}</span>
              <span>{c.k}</span>
            </div>
          ))}
        </div>
        <div className="cost">
          <span className="st-h">Cost</span>
          <div className="r">
            <span>
              Nano Banana · <span className="num">{ci.carouselSlides ?? 0}</span> slides · Atlas key
              {estimated > 0 && (
                <>
                  {" "}· <span className="num">{estimated}</span> {plural(estimated, "photo", "photos")} still estimated
                </>
              )}
            </span>
            <span className="num">
              {estimated > 0 ? "≈ " : ""}
              {fmtUsd(atlas)}
            </span>
          </div>
          <div className="r">
            <span>Reading the photos · app</span>
            <span className="num">{fmtUsd(read)}</span>
          </div>
          {(pc.declined > 0 || pc.slidesFailed > 0) && (
            <div className="r">
              <span>
                {[pc.declined > 0 ? `${pc.declined} declined` : "", pc.slidesFailed > 0 ? `${pc.slidesFailed} failed` : ""].filter(Boolean).join(" · ")} · not billed
              </span>
              <span className="num">{fmtUsd(0)}</span>
            </div>
          )}
          <div className="r tot">
            <span>{estimated > 0 ? (cancelled ? "So far, with what still runs" : "Projected") : "Total"}</span>
            <span className="num">
              {estimated > 0 ? "≈ " : ""}
              {fmtUsd(atlas + read)}
            </span>
          </div>
        </div>
      </div>
      <div className="btns">
        <button type="button" className="st-mbtn" disabled={e.zipping || files === 0} onClick={() => void e.downloadZip()}>
          {e.zipping ? (e.zipProgress?.label ?? "zipping…") : `Download ${files} · zip`}
        </button>
        {resumable ? (
          <button type="button" className="st-mbtn" onClick={() => void e.runLoop()}>
            Resume
          </button>
        ) : (
          <button
            type="button"
            className="st-mbtn"
            disabled={pc.failed === 0 || e.running || cancelled}
            title={pc.failed > 0 ? "Reads every failed photo again and makes its slides — on your Atlas key" : undefined}
            onClick={() => void e.retryLoop()}
          >
            Retry {pc.failed} failed
          </button>
        )}
        <span className="st-mboard">
          <SendToBoardChip e={e} />
        </span>
        <button
          type="button"
          className="st-mbtn bad"
          disabled={!cancellable}
          onClick={async () => {
            const ok = await confirm({
              title: "Cancel this batch?",
              body: "Nothing more is sent. Slides already on Atlas still finish — your key is billed for them either way.",
              confirmLabel: "Cancel batch",
              cancelLabel: "Keep it running",
              danger: true,
            });
            if (ok) void e.cancel();
          }}
        >
          Cancel batch
        </button>
      </div>
      <button type="button" className="st-mbtn primary" onClick={reuse}>
        Reuse these inputs
      </button>
    </SidePanel>
  );
}

export default function CarouselMonitor({ e, v }: { e: BatchEngine; v: CarouselBatchView }) {
  // the lightbox: "<itemId>" (slide 1) or "<itemId>#k" (slide k) — CarouselLightbox's ids
  const [lbId, setLbId] = useState<string | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const bc = useBatchCharacter(v.characterId);
  const avatar = batchAvatarUrl(bc, v.faceUrl);
  const sel = selId ? (e.items.find((it) => it.id === selId) ?? null) : null;
  const { batch, counts } = e;
  const cancelled = batch?.status === "cancelled";
  const settled = e.settled || batch?.status === "done";
  const big = settled || cancelled;
  const cb = cancelled ? cancelledBreakdown(e.items, e.gens) : null;
  const pc = carouselCounts(e.items, e.gens, e.transient);
  const n = e.items.length || v.photos;
  const started = batch ? new Date(batch.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
  const state = cancelled ? "cancelled" : settled ? "done" : batch?.status === "preparing" ? "preparing" : "running";
  const eta = carouselEtaSec(e.items, e.gens, counts, { slides: v.slides }, CAROUSEL_SUBMIT_PARALLEL);
  const total = Math.max(1, pc.total);
  const tab = tabNoteOf(e, pc, settled, cancelled);
  const leave = tab ? null : " · you can leave";
  const pct = (k: number) => `${(k / total) * 100}%`;
  const items = [...e.items].sort((a, b) => a.idx - b.idx);

  const retrySlide = (generationId: string) => {
    void e.retrySlide(generationId).then((r) => {
      if (!r.ok) toast({ title: "The slide wasn’t sent again", detail: r.error });
    });
  };

  useEffect(() => {
    if (!selId) return;
    const onKey = (ev: globalThis.KeyboardEvent) => {
      if (ev.key !== "Escape" || ev.defaultPrevented || lbId) return;
      if (document.querySelector(".rs-dialog")) return;
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      setSelId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selId, lbId]);

  const open = (itemId: string, slide: number) => setLbId(carouselLightboxId(itemId, slide));

  return (
    <>
      <div className="st-head">
        <span className="st-title">
          {v.characterName || "Batch"} · {n} {plural(n, "photo", "photos")}
        </span>
        <span className="st-sub">
          carousels · batch <span className="num">{shortId(e.batchId)}</span> · {state} · started <span className="num">{started}</span>
        </span>
        <BatchesPopover currentId={e.batchId} />
        <span className="st-spacer" />
        {tab && <TabNote state={tab.state} left={tab.left} total={counts.total} kind="carousels" />}
        <SpendChip />
      </div>
      <div className="st-magg">
        <div className="bar" role="img" aria-label={`${pc.done} of ${pc.total} done`}>
          {pc.done > 0 && <i className="ok" style={{ width: pct(pc.done) }} />}
          {pc.running > 0 && <i className="run" style={{ width: pct(pc.running) }} />}
          {pc.failed > 0 && <i className="bad" style={{ width: pct(pc.failed) }} />}
        </div>
        <div className="cnt">
          <span className="on">
            <span className="num">{pc.done}</span> of <span className="num">{pc.total}</span> done
          </span>
          <span>
            <span className="num">{pc.running}</span> running
          </span>
          <span>
            <span className="num">{pc.queued}</span> {cancelled ? "never sent" : "queued"}
          </span>
          {pc.failed > 0 && (
            <span className="bad">
              <span className="num">{pc.failed}</span> failed
            </span>
          )}
          <span>
            <span className="num">{pc.slidesDone}</span> {plural(pc.slidesDone, "slide", "slides")}
            {pc.declined > 0 && (
              <>
                {" "}· <span className="num">{pc.declined}</span> declined
              </>
            )}
          </span>
          <span className="st-spacer" />
          <span>
            {cancelled ? (
              cb && cb.inFlight > 0 ? (
                <>
                  cancelled · <span className="num">{cb.inFlight}</span> already sent will still land
                </>
              ) : (
                "cancelled"
              )
            ) : settled ? (
              "finished"
            ) : eta != null ? (
              <>
                about <span className="num">{Math.max(1, Math.ceil(eta / 60))} min</span> left{leave}
              </>
            ) : (
              <>about — left{leave}</>
            )}
          </span>
        </div>
        {e.notice && <div className="note">{e.notice}</div>}
      </div>
      <div className={`st-mrows${big ? " big" : ""}`}>
        {items.map((it) => (
          <Row
            key={it.id}
            it={it}
            e={e}
            onOpen={open}
            selected={it.id === selId}
            onSelect={(id) => setSelId((cur) => (cur === id ? null : id))}
            onRetrySlide={retrySlide}
          />
        ))}
        {items.length === 0 && <div className="st-mempty">Loading the photos…</div>}
      </div>
      {sel ? (
        <CarouselItemDetail key={sel.id} it={sel} e={e} v={v} onBack={() => setSelId(null)} onOpen={open} onRetrySlide={retrySlide} />
      ) : (
        <Rail e={e} v={v} pc={pc} avatar={avatar} avatarLoaded={bc.loaded} her={bc.character?.gender === "man" ? "his" : "her"} />
      )}
      <CarouselBulkLightbox e={e} v={v} openId={lbId} onOpen={setLbId} avatar={avatar} onRetrySlide={retrySlide} />
      <ToastHost />
    </>
  );
}
