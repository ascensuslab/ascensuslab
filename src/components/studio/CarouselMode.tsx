"use client";

// The Studio · Carousel (slice ST2, 2026-10-17 — design/handoff-studio-2026-10-17/CHANGES.md §7, §9; Studio-Carousel*.dc.html
// and P-Studio-Carousel*.dc.html are the reference). ST1's skeleton (StudioPage: the mode row, the three flush panes)
// with Carousel's panes: inputs 360 (the photo, the character + her face pictures, how it's made) ∣ the plan 540 (the
// four style tiles with their steppers — the old SlidePlan, kept —, the poses Gemini writes, the price and Run) ∣ the
// stage (the original + a 3-column grid of 3:4 slots that fill in order; the set's actions; the session strip's stacks).
// Phone (§9): the tabs Inputs ∣ Plan ∣ Stage, the action bar (the breakdown + Run) above the tab bar.
// The state and the calls: useCarousel.ts; the words and the rules: carouselView.ts. Only Run and a slide's Retry spend.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { characterAvatar } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { zipFiles } from "@/lib/zip";
import { runShortId } from "@/lib/displayIds";
import { runWorkflow } from "@/lib/workflows/client";
import { useKeyMeta } from "@/components/shell/KeyMeta";
import Sheet from "@/components/shell/Sheet";
import { useAmbient } from "@/components/shell/Ambient";
import { useKeyBalance } from "@/components/playground/usePlaygroundData";
import { toast } from "@/components/ui/feedback";
import { STUDIO_COPY, refusalOf } from "@/components/studio/studioView";
import type { StudioModel } from "@/components/studio/prepareView";
import {
  CAROUSEL_COPY, carouselPriceOf, carouselRunOf, carouselSessionOf, carouselStageOf, carouselTabsOf, faceThumbsOf, photoLinesOf,
  planOf, plannedOf, posesOf, setZipFiles, slideQuotedFromEstimate, slideRateFromEstimate, tilesOf, type CarouselPane, type CarouselRun, type TileView,
} from "@/components/studio/carouselView";
import { Popover, useAnchor } from "@/components/studio/VideoMode";
import PhotoPicker from "@/components/studio/PhotoPicker";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { progressOf } from "@/lib/progressView";
import * as St from "@/components/studio/useStudio";
import * as Car from "@/components/studio/useCarousel";
import OpenedStatus from "@/components/studio/OpenedStatus";
import { OPEN_COPY, openedLineOf } from "@/components/studio/fromRow";

// ── glyphs ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const Chev = ({ size = 9 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M6 9l6 6 6-6" />
  </svg>
);
const Tick = ({ size = 10 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
const PlayGlyph = ({ size = 10 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M7 4.5v15l12-7.5z" />
  </svg>
);
const Plus = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M12 5v14 M5 12h14" />
  </svg>
);
const Down = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 4v11 M7 10l5 5 5-5 M5 20h14" />
  </svg>
);
const Spin = ({ on = false }: { on?: boolean }) => <span className={`sv-spin${on ? " on" : ""}`} aria-hidden />;

// ── the view model the panes share ─────────────────────────────────────────────────────────────────────────────────
/** the dry run's per-slide rate (the run route — nothing run, nothing spent), cached per plan + character; until it
 *  answers, $0.028 (carouselView.carouselPriceOf) */
function useSlideRate(photo: string | null, characterId: string | null, plan: ReturnType<typeof planOf>, rates: Record<string, number | null>): number | null {
  const n = plannedOf(plan).length;
  const key = plan && characterId ? `${JSON.stringify(plan)}|${characterId}` : "";
  const known = key ? rates[key] : undefined;
  useEffect(() => {
    if (!key || !photo || !plan || known !== undefined) return;
    const t = setTimeout(() => {
      Car.setRate(key, null);
      runWorkflow("builtin:carousel", { inputs: { photo, characterId, plan }, characterId, dryRun: true })
        .then((a) => Car.setRate(key, "estimate" in a ? slideRateFromEstimate(a.estimate as never, n) : null, "estimate" in a && slideQuotedFromEstimate(a.estimate as never)))
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [key, photo, plan, characterId, n, known]);
  return known ?? null;
}

function useCar() {
  const s = Car.useCarouselStore();
  const vs = St.useStudioStore();
  const d = s.draft;
  const c = St.characterOf(d.characterId);
  const faces = useMemo(() => c?.assets?.face ?? [], [c]);
  const plan = planOf(d.plan);
  const planned = plannedOf(plan);
  const rate = useSlideRate(d.photo?.url ?? null, c?.id ?? null, plan, s.rates);
  const rateKey = plan && c?.id ? `${JSON.stringify(plan)}|${c.id}` : "";
  const price = carouselPriceOf({ n: planned.length, hasPhoto: !!d.photo, rate, quoted: !!rateKey && s.quotedRates[rateKey] === true });
  const { meta } = useKeyMeta();
  const balance = useKeyBalance();
  const hasKey = meta ? meta.keys.length > 0 : true;
  const refusal = d.photo && planned.length ? refusalOf({ label: CAROUSEL_COPY.model } as StudioModel, { hasKey, balance, usd: price.usd }) : null;
  const rec = d.runId ? (s.runs[d.runId] ?? null) : null;
  const run: CarouselRun | null = d.runId && rec ? carouselRunOf(d.runId, rec.view, d.retries[d.runId], rec.sent ?? undefined) : null;
  const running = !!run && run.status === "running";
  const cname = rec?.characterName || St.characterOf(run?.characterId ?? null)?.name || c?.name || "";
  const stage = carouselStageOf({ hasPhoto: !!d.photo, planned, run, characterName: cname });
  const poses = posesOf(run);
  const canRun = !!d.photo && !!c && planned.length > 0 && !running && !s.photoBusy && !refusal;
  return { s, vs, d, c, faces, plan, planned, price, refusal, run, running, stage, poses, canRun };
}
type V = ReturnType<typeof useCar>;

// ── the inputs pane (§7.1) ──────────────────────────────────────────────────────────────────────────────────────────
function PhotoSection({ v, phone, onPick }: { v: V; phone: boolean; onPick: (a: HTMLElement | null) => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const p = v.d.photo;
  const lines = p ? photoLinesOf(p) : null;
  // a History picture is named after her (the characters may land after the photo did)
  const who = p?.source === "history" ? (St.characterOf(p.characterId ?? null)?.name ?? null) : null;
  return (
    <section className="sv-sec" data-section="photo" data-photo={p?.id ?? undefined}>
      {!phone && (
        <div className="sv-hd">
          <span className="l">{CAROUSEL_COPY.photo}</span>
          <button ref={btn} type="button" className="sv-link" onClick={() => onPick(btn.current)} data-change-photo>
            {p ? CAROUSEL_COPY.change : CAROUSEL_COPY.pick}
            <Chev />
          </button>
        </div>
      )}
      {p && lines ? (
        <div className="sc-photo">
          <div className="sc-phototile">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(p.url, 200)} alt="" onError={thumbFallback} />
          </div>
          <div className="meta">
            <span className="h">{who ?? lines.title}</span>
            <span className="m">{lines.meta}</span>
            <span className="r">{phone ? CAROUSEL_COPY.ridesPhone : CAROUSEL_COPY.rides}</span>
            {phone && (
              <button type="button" className="sv-ol sv-change" onClick={() => onPick(null)} data-change-photo>
                {CAROUSEL_COPY.change}
              </button>
            )}
          </div>
        </div>
      ) : (
        <button type="button" className="sv-noclip" onClick={() => onPick(btn.current)} data-pick-photo>
          <span className="tile wide">
            <Plus />
          </span>
          <span className="tx">
            <b>{v.s.photoBusy ? CAROUSEL_COPY.bringing : CAROUSEL_COPY.noPhoto}</b>
            <span>{CAROUSEL_COPY.noPhotoLine}</span>
          </span>
        </button>
      )}
      {v.s.photoError && <span className="sv-err">{CAROUSEL_COPY.photoFailed(v.s.photoError)}</span>}
    </section>
  );
}

function CharacterList({ v, onDone }: { v: V; onDone: () => void }) {
  const list = v.vs.characters ?? [];
  if (!list.length) return <span className="sv-mute sv-pad">{v.vs.charError ?? STUDIO_COPY.noCharacters}</span>;
  return (
    <div className="sv-menu" role="menu">
      {list.map((c) => {
        const av = characterAvatar(c);
        const on = c.id === v.d.characterId;
        return (
          <button
            key={c.id}
            type="button"
            role="menuitemradio"
            aria-checked={on}
            className={on ? "on" : undefined}
            onClick={() => {
              Car.chooseCharacter(c.id);
              onDone();
            }}
            data-character={c.id}
          >
            {av ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(av, 64)} alt="" onError={thumbFallback} />
            ) : (
              <span className="av" />
            )}
            <span className="n">{c.name}</span>
            {on && <Tick size={12} />}
          </button>
        );
      })}
    </div>
  );
}
/** the same dropdown as Video's (§7.1) */
function CharacterButton({ v, phone }: { v: V; phone: boolean }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const isOpen = open || v.s.askCharacter;
  const at = useAnchor(isOpen && !phone, btn, (r) => ({ left: Math.max(8, r.right - 260), top: r.bottom + 4, width: 260 }));
  const close = useCallback(() => {
    setOpen(false);
    Car.closeAskCharacter();
  }, [setOpen]);
  const av = v.c ? characterAvatar(v.c) : null;
  return (
    <>
      <button ref={btn} type="button" className={`sv-charbtn${phone ? " phone" : ""}`} aria-haspopup="menu" aria-expanded={isOpen} onClick={() => setOpen((x) => !x)} data-character-btn>
        {av ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(av, 64)} alt="" onError={thumbFallback} />
        ) : (
          <span className="av" />
        )}
        <span className="n">{v.c?.name ?? (v.d.opened?.characterName || STUDIO_COPY.pickCharacter)}</span>
        <Chev size={phone ? 12 : 9} />
      </button>
      {isOpen &&
        (phone ? (
          <Sheet title={STUDIO_COPY.character} onClose={close}>
            <CharacterList v={v} onDone={close} />
          </Sheet>
        ) : (
          <Popover at={at} label={STUDIO_COPY.character} onClose={close} className="sv-charpop">
            <CharacterList v={v} onDone={close} />
          </Popover>
        ))}
    </>
  );
}

/** her face pictures only, as thumbs: ★ first, the selected ringed; no +, no Library, no Upload (§7.1) */
function FaceRow({ v, phone }: { v: V; phone: boolean }) {
  const thumbs = faceThumbsOf(v.faces, v.d.faceAssetId);
  return (
    <>
      <div className="sv-slot" role="radiogroup" aria-label={CAROUSEL_COPY.face} data-slot="face">
        <span className="lab">{CAROUSEL_COPY.face}</span>
        {thumbs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={t.on}
            title={t.title}
            className={`sv-th${t.on ? " on" : ""}`}
            style={{ width: phone ? 46 : 40 }}
            onClick={() => Car.chooseFace(t.id)}
            data-face={t.id}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(t.url, 200)} alt="" onError={thumbFallback} draggable={false} />
            {t.star && (
              <span className="star" aria-label={STUDIO_COPY.starBadge}>
                ★
              </span>
            )}
          </button>
        ))}
        {v.c && !thumbs.length && <span className="sv-line">{CAROUSEL_COPY.noFace}</span>}
      </div>
      <span className="sc-faceline">{phone ? CAROUSEL_COPY.faceLinePhone : CAROUSEL_COPY.faceLine}</span>
    </>
  );
}

function InputsPane({ v, phone, onPick }: { v: V; phone: boolean; onPick: (a: HTMLElement | null) => void }) {
  return (
    <>
      <PhotoSection v={v} phone={phone} onPick={onPick} />
      <section className="sv-sec" data-section="character">
        {phone ? (
          <CharacterButton v={v} phone />
        ) : (
          <div className="sv-hd row">
            <span className="l">{STUDIO_COPY.character}</span>
            <CharacterButton v={v} phone={false} />
          </div>
        )}
        <FaceRow v={v} phone={phone} />
      </section>
      <section className="sv-sec last sc-how" data-section="how">
        <span className="sv-hd l">{CAROUSEL_COPY.how}</span>
        {phone ? (
          <span className="t">{CAROUSEL_COPY.howPhone}</span>
        ) : (
          <>
            <span className="t">{CAROUSEL_COPY.how1}</span>
            <span className="m">{CAROUSEL_COPY.how2}</span>
          </>
        )}
      </section>
    </>
  );
}

// ── the plan pane (§7.2–§7.4) ───────────────────────────────────────────────────────────────────────────────────────
function Stepper({ t, phone }: { t: TileView; phone: boolean }) {
  return (
    <div className={phone ? "sc-pstep" : "sc-step"}>
      <button type="button" aria-label={`${t.name}: ${CAROUSEL_COPY.fewer}`} aria-disabled={!t.canDec} className={t.canDec ? undefined : "fade"} onClick={() => t.canDec && Car.stepStyle(t.style, -1)} data-dec={t.style}>
        −
      </button>
      <span className="v" data-count={t.style}>
        {t.n}
      </span>
      <button type="button" aria-label={`${t.name}: ${CAROUSEL_COPY.more}`} aria-disabled={!t.canInc} className={t.canInc ? undefined : "fade"} onClick={() => t.canInc && Car.stepStyle(t.style, 1)} data-inc={t.style}>
        +
      </button>
    </div>
  );
}
function Tiles({ v }: { v: V }) {
  return (
    <div className={`sc-tiles${v.running ? " lock" : ""}`} aria-disabled={v.running || undefined}>
      {tilesOf(v.d.plan).map((t) => (
        <div key={t.style} className={`sc-tile${t.on ? "" : " off"}`} data-tile={t.style} data-on={t.on}>
          <div className="top">
            <button type="button" role="checkbox" aria-checked={t.on} aria-label={t.name} className={`sc-box${t.on ? "" : " off"}`} onClick={() => Car.toggleStyle(t.style)} data-toggle={t.style}>
              {t.on && <Tick />}
            </button>
            <span className="n">{t.name}</span>
            <span className="cap">{t.cap}</span>
          </div>
          <span className="mean">{t.meaning}</span>
          <div className="ps">
            <span className="l">{CAROUSEL_COPY.poses}</span>
            <Stepper t={t} phone={false} />
          </div>
        </div>
      ))}
    </div>
  );
}
function PlanRows({ v }: { v: V }) {
  return (
    <div className={`sc-prows${v.running ? " lock" : ""}`}>
      {tilesOf(v.d.plan).map((t) => (
        <div key={t.style} className={`sc-prow${t.on ? "" : " off"}`} data-tile={t.style} data-on={t.on}>
          <button type="button" role="checkbox" aria-checked={t.on} aria-label={t.name} className="box44" onClick={() => Car.toggleStyle(t.style)} data-toggle={t.style}>
            <span className={`sc-box big${t.on ? "" : " off"}`}>{t.on && <Tick size={13} />}</span>
          </button>
          <div className="tx">
            <span className="n">{t.name}</span>
            <span className="m">{t.phone}</span>
          </div>
          <Stepper t={t} phone />
        </div>
      ))}
    </div>
  );
}
function Poses({ v, phone = false }: { v: V; phone?: boolean }) {
  const p = v.poses;
  if (phone) {
    if (p.kind !== "lines") return null;
    return (
      <div className="sc-pposes" data-poses="lines">
        <span className="hd">{CAROUSEL_COPY.posesPhone}</span>
        {p.rows.map((r) => (
          <div key={r.key} className="sc-pose" data-pose={r.key}>
            <span className="k">{r.key}</span>
            <span className={`t ${r.tone}`}>{r.text}</span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="sc-poses" data-poses={p.kind}>
      <div className="hd">
        <span className="l">{CAROUSEL_COPY.thePoses}</span>
        {p.kind !== "wait" && <span className="s">{p.sub}</span>}
      </div>
      {p.kind === "wait" && <span className="wait">{p.text}</span>}
      {p.kind === "reading" && (
        <span className="wait reading">
          <Spin />
          {p.text}
        </span>
      )}
      {p.kind === "lines" &&
        p.rows.map((r) => (
          <div key={r.key} className="sc-pose" data-pose={r.key}>
            <span className="k">{r.key}</span>
            <span className={`t ${r.tone}`}>{r.text}</span>
          </div>
        ))}
    </div>
  );
}
function RunButton({ v, phone = false, onRan }: { v: V; phone?: boolean; onRan?: () => void }) {
  const label = v.running ? (v.stage.making ?? STUDIO_COPY.runningBtn) : v.run ? CAROUSEL_COPY.runAgain : CAROUSEL_COPY.run;
  const go = () => {
    if (!v.canRun) return;
    void Car.run();
    onRan?.();
  };
  return (
    <button type="button" className={phone ? "sv-prun sc" : "sv-run"} aria-disabled={!v.canRun} title={v.price.tip} onClick={go} data-run>
      {v.running ? <Spin on /> : <PlayGlyph size={phone ? 11 : 10} />}
      {label}
      {!v.running && v.price.runPrice && <span className="p">{v.price.runPrice}</span>}
    </button>
  );
}
/** OS1: the opened run's line (`Opened from run 8d2a · the photo, the plan and her face · the slides are made again, not
 *  the poses · Open the run`), "Opening run 8d2a…" while it reads, the refusal when it could not */
function OpenedBlock({ v, phone = false }: { v: V; phone?: boolean }) {
  const o = v.d.opened;
  if (!v.s.opening && !v.s.openError && !o) return null;
  return (
    <div className={`sv-status${phone ? " phone" : ""}`} data-status={v.s.opening ? "opening" : v.s.openError ? "notOpened" : "opened"}>
      {v.s.opening ? (
        <span>{OPEN_COPY.opening(runShortId(v.s.opening))}</span>
      ) : v.s.openError ? (
        <div className="sv-red">
          <span className="w">
            <b>{OPEN_COPY.notOpened}</b>
            {` — ${v.s.openError}`}
          </span>
        </div>
      ) : (
        o && <OpenedStatus line={openedLineOf(o, { sig: "" })} />
      )}
    </div>
  );
}

function PlanPane({ v }: { v: V }) {
  return (
    <>
      <div className="sv-phd">
        <span className="t">{CAROUSEL_COPY.plan}</span>
        <span className="c" data-plan-count>
          {CAROUSEL_COPY.count(v.planned.length)}
        </span>
        <span className="sp" />
        <button type="button" className="sv-startover" disabled={v.running} onClick={Car.resetPlan} data-plan-reset>
          {CAROUSEL_COPY.reset}
        </button>
      </div>
      <OpenedBlock v={v} />
      <Tiles v={v} />
      <Poses v={v} />
      <div className="sv-foot">
        {v.refusal ? (
          <div className="sv-red foot" data-refused={v.refusal.kind}>
            <span className="w">{v.refusal.text}</span>
            <Link href={v.refusal.href} className="sv-ol sm">
              {v.refusal.action}
            </Link>
          </div>
        ) : (
          <span className="sv-price" data-price>
            {v.price.breakdown}
          </span>
        )}
        <RunButton v={v} />
      </div>
    </>
  );
}

// ── the stage (§7.5) ─────────────────────────────────────────────────────────────────────────────────────────────────
function Slot({ v, s, phone }: { v: V; s: V["stage"]["slots"][number]; phone: boolean }) {
  const cls = s.state === "made" ? "made" : s.state === "making" ? "making" : s.state === "declined" || s.state === "failed" ? "bad" : "";
  return (
    <div className={`sc-slot ${cls}`} data-slot-key={s.key} data-state={s.state}>
      {s.state === "made" && s.url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumbUrl(s.url, phone ? 200 : 400)} alt={s.key} onError={thumbFallback} />
      )}
      {(s.state === "declined" || s.state === "failed") && (
        <div className="dec">
          <span className="w">{s.words}</span>
          {s.retry && v.run && (
            <button type="button" title={CAROUSEL_COPY.retryTip(s.key)} onClick={() => void Car.retrySlide(v.run!.runId, s.i)} data-retry={s.key}>
              {CAROUSEL_COPY.retry}
            </button>
          )}
        </div>
      )}
      <span className="k">{s.key}</span>
    </div>
  );
}
function SetActions({ v, phone }: { v: V; phone: boolean }) {
  const r = v.run;
  const [busy, setBusy] = useState(false);
  if (!r) return null;
  const download = async () => {
    const files = setZipFiles(r.photo, r.slides);
    if (!files.length || busy) return;
    setBusy(true);
    try {
      const res = await zipFiles(files, `carousel-${runShortId(r.runId)}`);
      if (res.skipped) toast({ kind: "err", title: `${res.skipped} of ${files.length} could not be fetched` });
    } catch (e) {
      toast({ kind: "err", title: "Could not zip the set", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={phone ? "sv-acts phone" : "sc-acts"}>
      {r.made > 0 && (
        <button type="button" className="sv-ol" disabled={busy} onClick={() => void download()} data-download-all>
          {!phone && <Down />}
          {CAROUSEL_COPY.downloadAll}
        </button>
      )}
      <Link href={`/history/${r.runId}`} className="sv-ol" data-open-history>
        {phone ? CAROUSEL_COPY.history : CAROUSEL_COPY.openHistory}
      </Link>
      <button type="button" className="sv-ol" title={CAROUSEL_COPY.reuseTip} onClick={() => void Car.reuse(r.runId)} data-reuse>
        {CAROUSEL_COPY.reuse}
      </button>
    </div>
  );
}
function StageBody({ v, phone, onPick }: { v: V; phone: boolean; onPick: (a: HTMLElement | null) => void }) {
  const st = v.stage;
  const photo = v.run?.photo ?? v.d.photo?.url ?? null;
  if (st.kind === "drop") {
    return (
      <div
        className="sv-drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) Car.uploadPhoto(f);
        }}
        data-drop
      >
        <span className="t">{CAROUSEL_COPY.dropTitle}</span>
        <span className="l">{CAROUSEL_COPY.dropLine}</span>
        <div className="b">
          {CAROUSEL_COPY.sources.map((s) => (
            <button key={s} type="button" className="sv-ol" onClick={(e) => onPick(phone ? null : (e.currentTarget as HTMLElement))} data-source={s}>
              {s}
            </button>
          ))}
        </div>
      </div>
    );
  }
  const orig = photo && (
    <div className="sc-orig">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={thumbUrl(photo, 400)} alt="" onError={thumbFallback} />
      <span className="tl">{CAROUSEL_COPY.original}</span>
    </div>
  );
  const hint = phone ? st.hintPhone : st.hint;
  if (phone) {
    return (
      <>
        <div className="sc-pgrid" data-grid={st.kind}>
          {orig}
          {st.slots.map((s) => (
            <Slot key={s.key} v={v} s={s} phone />
          ))}
        </div>
        {(st.kind === "done" || st.kind === "failed") && <SetActions v={v} phone />}
        {hint && <span className="sv-under">{hint}</span>}
        <Poses v={v} phone />
      </>
    );
  }
  return (
    <div className="sc-in">
      <div className="sc-set" data-grid={st.kind}>
        {orig}
        <div className="sc-grid">
          {st.slots.map((s) => (
            <Slot key={s.key} v={v} s={s} phone={false} />
          ))}
        </div>
      </div>
      {(st.kind === "done" || st.kind === "failed") && <SetActions v={v} phone={false} />}
      {st.kind === "failed" && v.run?.error && <span className="sc-under err">{v.run.error}</span>}
      {hint && <span className="sc-under">{hint}</span>}
    </div>
  );
}
function SessionStrip({ v, phone }: { v: V; phone: boolean }) {
  const runs = Object.entries(v.s.runs)
    .filter(([, r]) => r.inSession)
    .map(([runId, r]) => ({ runId, startedAt: r.startedAt, run: carouselRunOf(runId, r.view, v.d.retries[runId], r.sent ?? undefined) }));
  const ses = carouselSessionOf(runs, v.d.runId);
  return (
    <div className={`sv-session${phone ? " phone" : ""}`} data-session>
      <div className="hd">
        <span className="l">{ses.head}</span>
        <Link href="/history" className="a">
          {phone ? STUDIO_COPY.phoneHistory : STUDIO_COPY.allHistory}
        </Link>
      </div>
      <div className="tiles stacks">
        {ses.tiles.map((t) => (
          <button key={t.runId} type="button" title={t.title} className={`t stack${t.current ? " on" : ""}${t.running ? " run" : ""}`} onClick={() => Car.showRun(t.runId)} data-session-run={t.runId}>
            {t.b && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="b" src={thumbUrl(t.b, 200)} alt="" onError={thumbFallback} />
            )}
            {t.a && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="a" src={thumbUrl(t.a, 200)} alt="" onError={thumbFallback} />
            )}
            <span className="c">{t.count}</span>
            {t.running && <Spin on />}
            {t.running && <ProgressBar pct={t.pct} media />}
          </button>
        ))}
        {!ses.tiles.length && <span className="e">{STUDIO_COPY.sessionEmpty}</span>}
      </div>
    </div>
  );
}

/** PG1 (2026-10-19): while the set is made, a 2 px bar across the stage's header filling by slides made / planned */
function SetBar({ st }: { st: { kind: string; made: number; n: number; sub: string } }) {
  if (st.kind !== "running") return null;
  const p = progressOf({ done: st.made, total: st.n });
  return <ProgressBar pct={p.pct} label={p.words} />;
}

// ── the mode ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export default function CarouselMode({ phone, pane0 = "inputs" }: { phone: boolean; /** the phone tab it opens on (the golden renders each) */ pane0?: CarouselPane }) {
  const v = useCar();
  useAmbient(v.d.photo?.url ?? null);
  const [picker, setPicker] = useState<{ anchor: DOMRect | null } | null>(null);
  const openPicker = useCallback((a: HTMLElement | null) => setPicker({ anchor: a?.getBoundingClientRect() ?? null }), []);
  const [pane, setPane] = useState<CarouselPane>(pane0);
  // ⌘⏎ runs (the Run tooltip)
  const runRef = useRef<() => void>(() => {});
  const { canRun } = v;
  useEffect(() => {
    runRef.current = () => {
      if (canRun) void Car.run();
    };
  }, [canRun]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !document.querySelector("[data-library-host] > *, .sv-pop")) {
        e.preventDefault();
        runRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const pickerNode = picker && <PhotoPicker phone={phone} anchor={picker.anchor} current={v.d.photo?.url ?? null} onClose={() => setPicker(null)} />;
  const st = v.stage;

  if (phone) {
    const tabs = carouselTabsOf(pane, v.running || st.kind === "done");
    return (
      <div className="sv-phone" data-studio="carousel">
        <div className="sv-ptabs">
          <div className="hl-segc s36 fill" role="tablist" aria-label={CAROUSEL_COPY.paneLabel}>
            {tabs.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={t.on} className={t.on ? "on" : undefined} onClick={() => setPane(t.key)} data-pane={t.key}>
                {t.label}
                {t.dot && <span className="dot" aria-hidden />}
              </button>
            ))}
          </div>
        </div>
        <div className="sv-pmain" data-pane-body={pane}>
          {pane === "inputs" && <InputsPane v={v} phone onPick={openPicker} />}
          {pane === "plan" && (
            <>
              <div className="sc-phd">
                <span className="c" data-plan-count>
                  {CAROUSEL_COPY.count(v.planned.length)}
                </span>
                <button type="button" disabled={v.running} onClick={Car.resetPlan} data-plan-reset>
                  {CAROUSEL_COPY.reset}
                </button>
              </div>
              <OpenedBlock v={v} phone />
              <PlanRows v={v} />
              <span className="sc-pwait">{CAROUSEL_COPY.posesWaitPhone}</span>
            </>
          )}
          {pane === "stage" && (
            <div className="sv-pstage sc-pstage">
              <div className="hd">
                <span className="t">{st.title}</span>
                {st.subPhone && <span className="s">{st.subPhone}</span>}
                <SetBar st={st} />
              </div>
              <StageBody v={v} phone onPick={openPicker} />
              <SessionStrip v={v} phone />
            </div>
          )}
        </div>
        <div className="sv-pbar" data-action-bar>
          <span className="hl-glass up" aria-hidden />
          {v.refusal ? (
            <Link href={v.refusal.href} className="sv-pref" data-refused={v.refusal.kind}>
              <span>{v.refusal.phone}</span>
              <b>{v.refusal.action}</b>
            </Link>
          ) : (
            <span className="sc-pprice" data-price>
              {v.price.breakdown}
            </span>
          )}
          <RunButton v={v} phone onRan={() => setPane("stage")} />
        </div>
        {pickerNode}
      </div>
    );
  }

  return (
    <div className="sv-panes" data-studio="carousel">
      <aside className="sv-in" aria-label="Inputs">
        <InputsPane v={v} phone={false} onPick={openPicker} />
      </aside>
      <main className="sv-mid" aria-label={CAROUSEL_COPY.plan}>
        <PlanPane v={v} />
      </main>
      <section className="sv-stage" aria-label={CAROUSEL_COPY.stage}>
        <div className="sv-shd">
          <span className="t">{st.title}</span>
          {st.sub && <span className="s">{st.sub}</span>}
          <SetBar st={st} />
        </div>
        <div className="sc-sbody">
          <StageBody v={v} phone={false} onPick={openPicker} />
        </div>
        <SessionStrip v={v} phone={false} />
      </section>
      {pickerNode}
    </div>
  );
}

