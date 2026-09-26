"use client";

// Bulk · Carousel tab — every staged image becomes its own four-slide set on
// the user's Atlas key ($0 in-app). The firing loop lives in bulkCarouselCore
// (navigation-surviving); webhooks settle the slides after "fired". The footer
// (BulkCarouselFooter) is swapped in by BulkInspectorFooter when this tab is
// active — same label/blockWhy ladder discipline as the batch footer.

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useBulk } from "@/components/bulk/useBulkStaging";
import Button, { BlockWhy } from "@/components/ui/Button";
import { Banner } from "@/components/ui/feedback";
import { Hint } from "@/components/ui/fields";
import { CAROUSEL_SLIDE_USD, estCarouselUsd, fmtUsdFlat } from "@/lib/pricing";
import { RATIOS as CAROUSEL_RATIOS, RECIPES, type Ratio } from "@/lib/carousels";
import { BULK_CAROUSEL_CAP, bulkCarouselCore as core } from "@/components/bulk/bulkCarouselCore";
import { useKeyMeta } from "@/components/rail/AccountPopover";

function useCoreSnap() {
  return useSyncExternalStore(core.subscribe, core.getSnapshot, core.getSnapshot);
}

export function BulkCarouselTab() {
  const s = useBulk();
  const snap = useCoreSnap();
  const router = useRouter();
  // the key status is the app shell's (useKeyMeta: server-read, re-read on focus, updated
  // by every save/remove) — mirror it into the core so a key saved mid-session unlocks the
  // CTA without a reload (2026-09-26: replaces the core's own fetch)
  const { meta: keyMeta } = useKeyMeta();
  useEffect(() => { core.syncKeyMeta(keyMeta); }, [keyMeta]);

  const firing = snap.phase === "firing";
  return (
    <>
      <Hint>
        Every staged image becomes its own four-slide carousel — the system reads each
        photo once, then generates four edits on your Atlas key.
      </Hint>
      {s.srcMode !== "images" && (
        <div style={{ marginTop: 9 }}>
          <Banner>Carousels run from images. Switch Sources to images to stage photos.</Banner>
        </div>
      )}

      <div className="rs-grouphead"><h4>Shape</h4><span className="ln" /></div>
      <div className="rs-rats">
        {(Object.keys(CAROUSEL_RATIOS) as Ratio[]).map((r) => (
          <button key={r} type="button" disabled={firing}
            className={`rs-rat ${snap.ratio === r ? "on" : ""}`}
            onClick={() => core.setRatio(r)}>
            <span className="bx"><i style={{
              width: r === "9:16" ? 16 : r === "3:4" ? 21 : 22,
              height: r === "4:5" ? 27 : 28,
            }} /></span>
            <span className="lb">{r}</span>
            <span className="sb">{CAROUSEL_RATIOS[r].w} × {CAROUSEL_RATIOS[r].h}</span>
            <span className="tag">{CAROUSEL_RATIOS[r].tag}</span>
          </button>
        ))}
      </div>
      <Hint>
        <b>Chosen once, applied to every set in this run.</b> A carousel with mixed
        shapes crops badly in the feed.
      </Hint>

      <div className="rs-grouphead">
        <h4>What each image gets</h4><span className="ln" /><span className="rs-tag">always four</span>
      </div>
      <div className="rs-recipe">
        {RECIPES.map((r, i) => (
          <div key={r.key}>
            <span className="o rs-mono">{i + 1}</span>
            <span className="n">{r.label}</span>
            <span className="d">{r.desc}</span>
          </div>
        ))}
      </div>

      {snap.keyMeta !== null && !snap.keyMeta.set && (
        <>
          <div className="rs-grouphead"><h4>Atlas key</h4><span className="ln" /></div>
          <Banner>Carousels run on your own Atlas key — save it on the Carousels page first. $0 in-app.</Banner>
          <div style={{ marginTop: 8 }}>
            <Button variant="ghost" onClick={() => router.push("/carousels")}>Open Carousels</Button>
          </div>
        </>
      )}

      {snap.phase !== "idle" && (
        <>
          <div className="rs-grouphead"><h4>This run</h4><span className="ln" /></div>
          <div className="rs-costline">
            <span className="n rs-mono">{snap.done} of {snap.total} created</span>
            <span className="sp" />
            <span className="v rs-mono">{snap.fired} firing</span>
          </div>
          {snap.phase === "done" && snap.fired > 0 && (
            <Hint>
              Slides finish on their own — watch them land on Carousels.
            </Hint>
          )}
          {snap.failures.length > 0 && (
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 5 }}>
              {snap.failures.map((f, i) => (
                <div key={i} className="rs-hint bad" style={{ marginTop: 0 }}>
                  <b>{f.name}</b> — {f.error}
                  {f.carouselId && (
                    <>
                      {" · "}
                      <button type="button" className="rs-btn quiet sm"
                        onClick={() => router.push(`/carousels/${f.carouselId}`)}>
                        open
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

export function BulkCarouselFooter() {
  const s = useBulk();
  const snap = useCoreSnap();
  const router = useRouter();
  const n = s.staged.length;
  const over = n > BULK_CAROUSEL_CAP;
  const firing = snap.phase === "firing";

  if (snap.phase === "done") {
    const failedN = snap.failures.length;
    return (
      <div className="rs-foot">
        {failedN > 0 && (
          <div style={{ marginBottom: 9 }}>
            <Banner>{failedN} of {snap.total} didn&apos;t start — open them on Carousels to retry.</Banner>
          </div>
        )}
        <div className="rs-mono" style={{ fontSize: "var(--rs-t-meta)", color: "var(--rs-text-dim)", marginBottom: 9 }}>
          {snap.fired} of {snap.total} sets firing — slides finish in the background
        </div>
        <Button block onClick={() => router.push("/carousels")}>See Carousels →</Button>
        <div style={{ display: "flex", gap: 7, marginTop: 7 }}>
          <Button variant="ghost" size="sm" block onClick={core.reset}>Start another</Button>
        </div>
      </div>
    );
  }

  const label = firing
    ? `Creating ${snap.done}/${snap.total}…`
    : n === 0
      ? s.srcMode !== "images" ? "Switch to images first" : "Add images first"
      : `Create ${n} carousel${n === 1 ? "" : "s"}`;
  // the CTA keeps its verb — the blocker is a reason line, not a label (§1a)
  const blockWhy = firing || n === 0
    ? null
    : s.srcMode !== "images"
      ? "switch sources to images — carousels run from photos"
      : snap.keyMeta && !snap.keyMeta.set
        ? "save your Atlas key first (Carousels page)"
        : over
          ? `carousels fire up to ${BULK_CAROUSEL_CAP} at a time — remove some`
          : s.phase !== "idle"
            ? "a batch is being staged — wait for it to finish"
            : null;
  const disabled = firing || n === 0 || s.srcMode !== "images"
    || snap.keyMeta?.set !== true || over || s.phase !== "idle";

  return (
    <div className="rs-foot">
      <div className="rs-mono" style={{ fontSize: "var(--rs-t-meta)", color: "var(--rs-text-dim)", marginBottom: 9 }}>
        {n > 0
          ? `${n} set${n === 1 ? "" : "s"} × 4 slides ≈ ${fmtUsdFlat(estCarouselUsd(n * 4))} on your Atlas key · $0 in-app`
          : `4 slides per image · ${fmtUsdFlat(CAROUSEL_SLIDE_USD)} each on your Atlas key · $0 in-app`}
      </div>
      <Button block disabled={disabled} onClick={() => { if (!disabled) void core.fire(s.staged); }}>
        {label}
      </Button>
      {blockWhy && <BlockWhy>{blockWhy}</BlockWhy>}
    </div>
  );
}
