"use client";

// The Carousel (/studio/carousel; CR1, 2026-11-29 — Bartolic: "remake the carousel UI … more in line with the other pages
// in studio"; CR1c: "it needs to be good clear UX"): the Image Studio's page (Blueprints' look: blueprints.css + the
// Studio's play.css) in its A4 layout (SL1): three numbered steps on the left — 1 her (the character card and menu)
// beside the fixed engine, then her face; 2 the photo (the chosen one as a card, then Trending · My results · Upload over
// one grid, a tap uses it; the step takes a drop); 3 the slides (her pose: now · big · moment · pro; the scene, SC1:
// angle · spot · prop — each on / off with its count); Run and its price pinned at the foot. The bar: the title, Start over and the way to the Image Studio.
// The right side: the output
// card — ONE big slide (the photo, or the selected slide at the largest 3:4 the card allows), the strip of the photo and
// every slot under it, that slide's and the set's actions, its pose — and this session's sets below it. The phone: one
// column (the controls first until there is a set, then the output first), Run kept in view.
// The state and the calls: useCarousel.ts; the words and the rules: carouselView.ts. Only Run and a slide's Retry spend.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent } from "react";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { zipFiles } from "@/lib/zip";
import { runShortId } from "@/lib/displayIds";
import { runWorkflow } from "@/lib/workflows/client";
import { useIsPhone } from "@/lib/useIsPhone";
import { useKeyMeta } from "@/components/shell/KeyMeta";
import { useAmbient } from "@/components/shell/Ambient";
import { useAccount } from "@/components/shell/AppShell";
import { useKeyBalance } from "@/components/playground/usePlaygroundData";
import { toast } from "@/components/ui/feedback";
import { DropHint, useMediaDrop } from "@/components/ui/useMediaDrop";
import { Icon } from "@/components/blueprints/bits";
import { downloadUrl } from "@/lib/download";
import Lightbox, { type LbItem } from "@/components/lightbox/Lightbox";
import { STUDIO_COPY, STUDIO_PROVIDERS, missingProvidersOf, refusalOf } from "@/components/studio/studioView";
import type { StudioModel } from "@/components/studio/prepareView";
import { studioUserOf } from "@/components/studio/door/doorView";
import {
  CAROUSEL_COPY, carouselLightboxItemsOf, carouselPriceOf, carouselRunOf, carouselSessionOf, carouselStageOf, carouselStripOf, faceThumbsOf, photoLinesOf,
  pickFocus, planOf, plannedOf, positionOf, posesOf, setZipFiles, slideQuotedFromEstimate, slideRateFromEstimate, stageFocusOf, stepKeyOf, tilesOf,
  type CarouselRun, type StageFocus, type StripEntry, type TileView,
} from "@/components/studio/carouselView";
import PhotoPicker, { readHistoryPhotos, readTrendingPosts, type Tile } from "@/components/studio/PhotoPicker";
import CharacterMenu from "@/components/studio/play/CharacterMenu";
import { openLibrary } from "@/components/library";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { progressOf } from "@/lib/progressView";
import { isSceneStyle } from "@/lib/carousel/types";
import * as St from "@/components/studio/useStudio";
import * as Car from "@/components/studio/useCarousel";
import OpenedStatus from "@/components/studio/OpenedStatus";
import { OPEN_COPY, openedLineOf } from "@/components/studio/fromRow";

const Spin = ({ on = false }: { on?: boolean }) => <span className={`sv-spin${on ? " on" : ""}`} aria-hidden />;
const Arrow = ({ d }: { d: 1 | -1 }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
  </svg>
);

// ── the view model the parts share ─────────────────────────────────────────────────────────────────────────────────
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
  const { meta, states } = useKeyMeta();
  const balance = useKeyBalance();
  const hasKey = meta ? meta.keys.length > 0 : true;
  const missing = missingProvidersOf(states, STUDIO_PROVIDERS.carousel);
  // a missing key names the model ("No key for Nano Banana 2 yet. …"), never the provider
  const refusal = d.photo && planned.length ? refusalOf({ label: CAROUSEL_COPY.model } as StudioModel, { hasKey, balance, usd: price.usd, missing, modelNamed: true }) : null;
  const rec = d.runId ? (s.runs[d.runId] ?? null) : null;
  const run: CarouselRun | null = d.runId && rec ? carouselRunOf(d.runId, rec.view, d.retries[d.runId], rec.sent ?? undefined) : null;
  const running = !!run && run.status === "running";
  const cname = rec?.characterName || St.characterOf(run?.characterId ?? null)?.name || c?.name || "";
  const stage = carouselStageOf({ hasPhoto: !!d.photo, planned, run, characterName: cname });
  // the strip — the photo (the run's, else the page's) first, then the slots
  const strip = carouselStripOf({ stage, run, photo: run?.photo ?? d.photo?.url ?? null });
  const poses = posesOf(run);
  const canRun = !!d.photo && !!c && planned.length > 0 && !running && !s.photoBusy && !refusal;
  const empty = !d.photo && !d.characterId && !d.runId && !s.photoBusy;
  return { s, vs, d, c, faces, plan, planned, price, refusal, run, running, stage, strip, cname, poses, canRun, empty };
}
type V = ReturnType<typeof useCar>;

/** a picture dropped on a photo area becomes the photo (uploaded as Add › Upload does — DD1, useMediaDrop); of several,
 *  the first */
function usePhotoDrop() {
  return useMediaDrop({ accept: "image", onPics: ([p]) => p && Car.takePhoto({ url: p.url, source: "upload", id: null, title: p.label }) });
}

// ── the side: three numbered steps (the Studio's A4 layout, SL1) ───────────────────────────────────────────────────
function StepHead({ no, title, children }: { no: number; title: string; children?: React.ReactNode }) {
  return (
    <div className="st-sthd">
      <span className="st-no">{no}</span>
      <b>{title}</b>
      {children}
    </div>
  );
}

/** step 1: her (the Studio's character card and menu) beside the engine (fixed: shown, not picked), then her face
 *  pictures as tiles: ★ first, the chosen ringed */
function CharacterStep({ v }: { v: V }) {
  const thumbs = faceThumbsOf(v.faces, v.d.faceAssetId);
  return (
    <section className="bp-sec st-step" data-section="character">
      <StepHead no={1} title={CAROUSEL_COPY.stepCharacter} />
      <div className="st-s1 sc-s1">
        <div className="st-char">
          {/* the Carousel needs her: "Nobody" keeps the one picked */}
          <CharacterMenu characters={v.vs.characters} value={v.d.characterId} onPick={(id) => id && Car.chooseCharacter(id)} />
        </div>
        <div className="bp-model sc-engine" title={CAROUSEL_COPY.engineTip} data-engine>
          <span className="tx">
            <span className="k">{CAROUSEL_COPY.engine}</span>
            <span className="n">{CAROUSEL_COPY.model}</span>
          </span>
        </div>
      </div>
      {v.vs.charError && !v.vs.characters ? <span className="bp-err">{v.vs.charError}</span> : null}
      {v.vs.characters && !v.vs.characters.length ? <span className="bp-note">{STUDIO_COPY.noCharacters}</span> : null}
      {v.c && (
        <div className="st-group">
          <div className="st-glabel" title={CAROUSEL_COPY.faceLine}>
            {CAROUSEL_COPY.face}
          </div>
          {thumbs.length ? (
            <div className="st-row" role="radiogroup" aria-label={CAROUSEL_COPY.face} data-slot="face">
              {thumbs.map((t) => (
                <button key={t.id} type="button" role="radio" aria-checked={t.on} title={t.title} className={`st-qt sc-face${t.on ? " on" : ""}`} onClick={() => Car.chooseFace(t.id)} data-face={t.id}>
                  <span className="m">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(t.url, 200)} alt="" onError={thumbFallback} draggable={false} />
                    {t.on && <span className="ck on">{Icon.check(10)}</span>}
                    {t.star && (
                      <span className="star" aria-label={STUDIO_COPY.starBadge}>
                        ★
                      </span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <span className="bp-note">{CAROUSEL_COPY.noFace}</span>
          )}
        </div>
      )}
    </section>
  );
}

/** a tab's tiles, read once per visit (the module keeps them): Trending's newest carousel posts (one tile a post, its
 *  first photo; copied onto our storage, free, when used), or the account's newest finished pictures */
type PhotoTab = (typeof CAROUSEL_COPY.tabs)[number][0];
const GRID = 8;
const tileCache: Partial<Record<PhotoTab, Promise<Tile[]>>> = {};
const readTiles: Record<Exclude<PhotoTab, "upload">, () => Promise<Tile[]>> = {
  trending: () =>
    readTrendingPosts().then((all) => {
      const seen = new Set<string>();
      return all.filter((t) => t.post && !seen.has(t.post.id) && !!seen.add(t.post.id));
    }),
  history: readHistoryPhotos,
};
function useTiles(tab: PhotoTab): Tile[] | null {
  const [got, setGot] = useState<{ tab: PhotoTab; tiles: Tile[] } | null>(null);
  useEffect(() => {
    if (tab === "upload") return;
    let on = true;
    const p = (tileCache[tab] ??= readTiles[tab]().catch(() => (delete tileCache[tab], [])));
    void p.then((tiles) => on && setGot({ tab, tiles: tiles.slice(0, GRID) }));
    return () => {
      on = false;
    };
  }, [tab]);
  return got?.tab === tab ? got.tiles : null;
}

/** step 2: the photo the set is made from — the chosen one as a card (or the drop card), then where photos come from:
 *  Trending · My results · Upload over one grid (a tap uses it); Browse all opens the full picker on that tab. The whole
 *  step takes a dropped picture. */
function PhotoStep({ v, onBrowse }: { v: V; onBrowse: (a: HTMLElement | null, src: "Trending" | "History") => void }) {
  const p = v.d.photo;
  const lines = p ? photoLinesOf(p) : null;
  // a History picture is named after her (the characters may land after the photo did)
  const who = p?.source === "history" ? (St.characterOf(p.characterId ?? null)?.name ?? null) : null;
  const [tab, setTab] = useState<PhotoTab>("trending");
  const tiles = useTiles(tab);
  const drop = usePhotoDrop();
  const file = useRef<HTMLInputElement>(null);
  const busy = v.s.photoBusy || v.running;
  const shownPost = p?.source === "trending" ? (p.id ?? "").split("#")[0] : null;
  const isOn = (t: Tile) => (t.post ? t.post.id === shownPost : !!p && t.photo?.url === p.url);
  const use = (t: Tile) => {
    if (t.photo) Car.takePhoto(t.photo);
    else if (t.post) void Car.takeTrending(t.post.id, t.post.index);
  };
  const library = () =>
    openLibrary({
      for: CAROUSEL_COPY.photo,
      current: p?.url ?? null,
      none: false,
      onPick: (item) => item && Car.takePhoto({ url: item.url, source: "library", id: item.id, title: displayNameOf(item) }),
    });
  return (
    <section className={`bp-sec st-step bp-dropzone${drop.over ? " over" : ""}`} data-section="photo" data-photo={p?.id ?? undefined} {...drop.bind}>
      <DropHint drop={drop} label={p ? CAROUSEL_COPY.dropInstead : CAROUSEL_COPY.dropUse} />
      <StepHead no={2} title={CAROUSEL_COPY.photo} />
      {p ? (
        <div className="sc-chosen" title={CAROUSEL_COPY.rides} data-chosen>
          <span className="th">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(p.url, 200)} alt="" onError={thumbFallback} draggable={false} />
            {v.s.photoBusy && <ProgressBar pct={null} sweep media />}
          </span>
          <span className="tx">
            <span className="n">{who ?? lines?.title}</span>
            <span className="s">{lines?.meta}</span>
            <span className="s">{CAROUSEL_COPY.rides}</span>
          </span>
        </div>
      ) : (
        <button type="button" className="sc-chosen empty" onClick={() => file.current?.click()} disabled={v.s.photoBusy} data-pick-photo>
          <span className="th">{v.s.photoBusy ? <Spin on /> : Icon.plus(16)}</span>
          <span className="tx">
            <span className="n">{v.s.photoBusy ? CAROUSEL_COPY.bringing : CAROUSEL_COPY.photoEmpty}</span>
            <span className="s">{CAROUSEL_COPY.photoEmptyLine}</span>
          </span>
        </button>
      )}
      {v.s.photoError && <span className="bp-err">{CAROUSEL_COPY.photoFailed(v.s.photoError)}</span>}
      <div className="hd st-addhd">
        <span className="l">{p ? CAROUSEL_COPY.changeFrom : CAROUSEL_COPY.pickFrom}</span>
      </div>
      <div className="st-tabs st-addtabs" role="tablist" aria-label={CAROUSEL_COPY.pickFrom}>
        {CAROUSEL_COPY.tabs.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "on" : undefined} onClick={() => setTab(key)} data-tab={key}>
            {label}
          </button>
        ))}
      </div>
      <div className="st-addbody" role="tabpanel">
        {tab === "upload" ? (
          <div className="sc-up">
            <span className="c">{CAROUSEL_COPY.uploadLine}</span>
            <span className="b">
              <button type="button" className="bp-hbtn" onClick={() => file.current?.click()} disabled={v.s.photoBusy} data-upload-choose>
                {Icon.plus(12)}
                {CAROUSEL_COPY.chooseFile}
              </button>
              <button type="button" className="bp-hbtn" onClick={library} data-open-library>
                {CAROUSEL_COPY.library}
              </button>
            </span>
          </div>
        ) : (
          <>
            <div className="st-addline">
              <span className="c">{tab === "trending" ? CAROUSEL_COPY.trendingLine : CAROUSEL_COPY.historyLine}</span>
              <span className="sp" />
              <button type="button" className="lnk" onClick={(e) => onBrowse(e.currentTarget, tab === "trending" ? "Trending" : "History")} data-browse>
                {CAROUSEL_COPY.browseAll}
              </button>
            </div>
            <div className="st-addgrid sc-grid" data-grid={tab}>
              {tiles === null
                ? Array.from({ length: 8 }, (_, i) => (
                    <span key={i} className="st-pt">
                      <span className="m">
                        <span className="rs-skel" />
                      </span>
                    </span>
                  ))
                : tiles.map((t) => {
                    const on = isOn(t);
                    return (
                      <button key={t.id} type="button" className={`st-pt${on ? " on" : ""}`} aria-pressed={on} title={t.title} disabled={busy} onClick={() => use(t)} data-tile={t.id}>
                        <span className="m">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={thumbUrl(t.thumb, 200)} alt="" loading="lazy" onError={thumbFallback} draggable={false} />
                          <span className={`ck${on ? " on" : ""}`}>{on ? Icon.check(11) : null}</span>
                        </span>
                        <span className="nm">{t.title.split(" · ")[0]}</span>
                      </button>
                    );
                  })}
            </div>
            {tiles && !tiles.length ? <div className="bp-note">{tab === "trending" ? CAROUSEL_COPY.noTrending : CAROUSEL_COPY.noHistory}</div> : null}
          </>
        )}
      </div>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) Car.uploadPhoto(f);
        }}
      />
    </section>
  );
}

function Stepper({ t }: { t: TileView }) {
  return (
    <div className="sc-step">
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

/** the opened run's line (`Opened from run 8d2a · …`), "Opening run 8d2a…" while it reads, the refusal when it could not */
function OpenedBlock({ v }: { v: V }) {
  const o = v.d.opened;
  if (!v.s.opening && !v.s.openError && !o) return null;
  return (
    <div className="sc-opened" data-status={v.s.opening ? "opening" : v.s.openError ? "notOpened" : "opened"}>
      {v.s.opening ? (
        <span className="bp-note">{OPEN_COPY.opening(runShortId(v.s.opening))}</span>
      ) : v.s.openError ? (
        <span className="bp-err">
          <b>{OPEN_COPY.notOpened}</b>
          {` — ${v.s.openError}`}
        </span>
      ) : (
        o && <OpenedStatus line={openedLineOf(o, { sig: "" })} />
      )}
    </div>
  );
}

/** step 3: the seven styles in two groups — her pose (the camera and her place stay) and the scene (SC1: the same
 *  shoot, the camera and her place in it move) — a row each: the box, the name and what it means, − n +; locked while
 *  the set is made */
function SlidesStep({ v }: { v: V }) {
  const tiles = tilesOf(v.d.plan);
  const group = (scene: boolean) => (
    <div className="st-group">
      <div className="st-glabel" title={scene ? CAROUSEL_COPY.sceneTip : CAROUSEL_COPY.poseTip}>
        {scene ? CAROUSEL_COPY.sceneGroup : CAROUSEL_COPY.poseGroup}
      </div>
      <div className={`sc-styles${v.running ? " lock" : ""}`} aria-disabled={v.running || undefined} data-group={scene ? "scene" : "pose"}>
        {tiles
          .filter((t) => isSceneStyle(t.style) === scene)
          .map((t) => (
            <div key={t.style} className={`sc-style${t.on ? " on" : " off"}`} data-tile={t.style} data-on={t.on} title={t.meaning}>
              <button type="button" role="checkbox" aria-checked={t.on} className="sc-check" onClick={() => Car.toggleStyle(t.style)} data-toggle={t.style}>
                <span className={`sc-box${t.on ? "" : " off"}`}>{t.on && Icon.check(10)}</span>
                <span className="n">{t.name}</span>
                <span className="h">{t.phone}</span>
              </button>
              <Stepper t={t} />
            </div>
          ))}
      </div>
    </div>
  );
  return (
    <section className="bp-sec st-step" data-section="slides">
      <StepHead no={3} title={CAROUSEL_COPY.plan}>
        <span className="c" data-plan-count>
          {CAROUSEL_COPY.count(v.planned.length)}
        </span>
        <span className="sp" />
        <button type="button" className="lnk" disabled={v.running} onClick={Car.resetPlan} data-plan-reset>
          {CAROUSEL_COPY.reset}
        </button>
      </StepHead>
      {group(false)}
      {group(true)}
    </section>
  );
}

/** the side's foot, pinned: the count line (or why it cannot run) and Run with its estimate, ⌘↵ */
function Foot({ v }: { v: V }) {
  const label = v.running ? (v.stage.making ?? STUDIO_COPY.runningBtn) : v.run ? CAROUSEL_COPY.runAgain : CAROUSEL_COPY.run;
  return (
    <div className="bp-foot st-foot sc-foot">
      {v.refusal ? (
        <span className="sc-refused bp-err" data-refused={v.refusal.kind}>
          {v.refusal.text}{" "}
          <Link href={v.refusal.href} className="sc-fix">
            {v.refusal.action}
          </Link>
        </span>
      ) : (
        <span className="est" data-price title={v.price.breakdown}>
          {v.price.runPrice ? CAROUSEL_COPY.footLine(v.planned.length) : v.price.breakdown}
        </span>
      )}
      <span className="sp" />
      <button type="button" className="bp-gen" disabled={!v.canRun} title={v.price.tip} onClick={() => v.canRun && void Car.run()} data-run>
        {v.running ? <Spin on /> : Icon.play(12)}
        {label}
        {!v.running && v.price.runPrice && <span className="pr">{v.price.runPrice}</span>}
        {!v.running && <span className="k">⌘↵</span>}
      </button>
    </div>
  );
}

// ── the output: ONE big slide, the strip of the others, the actions ─────────────────────────────────────────────────
/** which entry is big, and the moves: the stage's rule (carouselView.stageFocusOf) kept in the page's state — set
 *  during render when the rule moves it (React's "adjusting state when a prop changes"; it settles in one pass) */
type Focus = { entries: StripEntry[]; sel: StripEntry | null; position: string; pick: (key: string) => void; step: (d: 1 | -1) => void };
function useStageFocus(v: V, stage0?: string): Focus {
  const entries = v.strip;
  const runId = v.run?.runId ?? null;
  const [focus, setFocus] = useState<StageFocus | null>(() => (stage0 ? pickFocus(runId, stage0) : null));
  const want = stageFocusOf(focus, { runId, entries, making: v.run?.status === "running" });
  if (want !== focus) setFocus(want);
  const key = want?.key ?? null;
  const pick = (k: string) => setFocus(pickFocus(runId, k));
  return {
    entries,
    sel: entries.find((e) => e.key === key) ?? null,
    position: positionOf(entries, key),
    pick,
    step: (d) => {
      const k = stepKeyOf(entries, key, d);
      if (k) pick(k);
    },
  };
}
const canOpenEntry = (e: StripEntry | null): e is StripEntry & { url: string } => !!e?.url && (e.kind === "photo" || e.state === "made");
const stateCls = (e: StripEntry): string =>
  e.kind === "photo" ? "photo" : e.state === "made" ? "made" : e.state === "making" ? "making" : e.state === "declined" || e.state === "failed" ? "bad" : "wait";

/** the selected entry at the largest 3:4 the card allows: the photo / a made slide (the original over its 400 thumb; a
 *  click opens it full size), a slide being made (the photo dimmed + the sweep), a slot not started (dashed), a declined
 *  one (its words); the arrows at its edges (on hover; always on touch); a swipe moves on touch */
function BigSlide({ f, onOpen, onPhotoAr }: { f: Focus; onOpen: (key: string) => void; onPhotoAr: (ar: number) => void }) {
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(0);
  const e = f.sel;
  if (!e) return null;
  const photo = f.entries.find((x) => x.kind === "photo")?.url ?? null;
  const cls = stateCls(e);
  const open = canOpenEntry(e);
  const src = open ? e.url : cls === "making" ? photo : null;
  const prev = stepKeyOf(f.entries, e.key, -1);
  const next = stepKeyOf(f.entries, e.key, 1);
  return (
    <div className="sc-bigwrap">
      <div
        className={`sc-big ${cls}${open ? " open" : ""}`}
        data-big={e.key}
        data-state={e.state}
        role={open ? "button" : undefined}
        aria-label={open ? `${CAROUSEL_COPY.open} ${e.label}` : e.label}
        title={open ? CAROUSEL_COPY.openTip : undefined}
        onClick={open ? () => Date.now() - swiped.current > 400 && onOpen(e.key) : undefined}
        onTouchStart={(t) => {
          const p = t.touches[0];
          touch.current = p && t.touches.length === 1 ? { x: p.clientX, y: p.clientY } : null;
        }}
        onTouchEnd={(t) => {
          const a = touch.current;
          const p = t.changedTouches[0];
          touch.current = null;
          if (!a || !p) return;
          const dx = p.clientX - a.x;
          const dy = p.clientY - a.y;
          if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
          swiped.current = Date.now();
          f.step(dx < 0 ? 1 : -1);
        }}
      >
        {src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={src}
            src={cls === "making" ? thumbUrl(src, 400) : src}
            alt=""
            draggable={false}
            style={cls === "making" ? undefined : { backgroundImage: `url("${thumbUrl(src, 400)}")` }}
            onLoad={e.kind === "photo" ? (ev) => ev.currentTarget.naturalHeight > 0 && onPhotoAr(ev.currentTarget.naturalWidth / ev.currentTarget.naturalHeight) : undefined}
          />
        )}
        {cls === "making" && <ProgressBar pct={null} sweep media label={e.label} />}
        {cls === "bad" && <span className="w">{e.words}</span>}
        <span className="tl">{e.label}</span>
        {prev && (
          <button type="button" className="sc-nav l" aria-label={CAROUSEL_COPY.prev} onClick={(ev) => (ev.stopPropagation(), f.step(-1))} data-nav="prev">
            <Arrow d={-1} />
          </button>
        )}
        {next && (
          <button type="button" className="sc-nav r" aria-label={CAROUSEL_COPY.next} onClick={(ev) => (ev.stopPropagation(), f.step(1))} data-nav="next">
            <Arrow d={1} />
          </button>
        )}
      </div>
    </div>
  );
}

/** the strip under the big slide: the photo ("Photo") then every slot in order, 3:4 thumbs; the selected one ringed; it
 *  keeps the selection in view (the strip alone scrolls — scrollIntoView would move the page too); the wheel over it
 *  scrolls it sideways; touch drags it natively */
function Strip({ f }: { f: Focus }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = f.sel?.key ?? null;
  const photo = f.entries.find((x) => x.kind === "photo")?.url ?? null;
  useEffect(() => {
    const el = ref.current;
    if (!el || !key) return;
    const th = [...el.querySelectorAll<HTMLElement>("[data-entry]")].find((x) => x.dataset.entry === key);
    if (!th) return;
    // the keys moved it while a thumb had focus: the focus follows (no scroll — the strip's own below)
    if (el.contains(document.activeElement) && document.activeElement !== th) th.focus({ preventScroll: true });
    const l = th.offsetLeft - 4;
    const r = th.offsetLeft + th.offsetWidth + 4;
    if (l < el.scrollLeft) el.scrollTo({ left: l, behavior: "smooth" });
    else if (r > el.scrollLeft + el.clientWidth) el.scrollTo({ left: r - el.clientWidth, behavior: "smooth" });
  }, [key]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // a native listener: React's wheel handler is passive (it cannot keep the page from scrolling)
    const onWheel = (w: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(w.deltaY) <= Math.abs(w.deltaX)) return;
      w.preventDefault();
      el.scrollLeft += w.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  if (!f.entries.length) return null;
  return (
    <div ref={ref} className="sc-strip" aria-label={CAROUSEL_COPY.strip} data-strip>
      {f.entries.map((e) => {
        const cls = stateCls(e);
        const on = e.key === key;
        const src = canOpenEntry(e) ? e.url : cls === "making" ? photo : null;
        return (
          <button
            key={e.key}
            type="button"
            className={`sc-th ${cls}${on ? " on" : ""}`}
            title={e.words ? `${e.label} · ${e.words}` : e.label}
            aria-label={e.label}
            aria-current={on || undefined}
            onClick={() => f.pick(e.key)}
            data-entry={e.key}
            data-state={e.state}
          >
            {src && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(src, 200)} alt="" onError={thumbFallback} draggable={false} />
            )}
            {cls === "making" && <ProgressBar pct={null} sweep media />}
            {e.kind === "photo" && <span className="tg">{e.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** the big slide's own actions: Open (the lightbox) · Download (this picture, the original), or its Retry when declined */
function SlideActions({ v, f, onOpen }: { v: V; f: Focus; onOpen: (key: string) => void }) {
  const e = f.sel;
  const r = v.run;
  if (!e) return null;
  return (
    <>
      {canOpenEntry(e) && (
        <>
          <button type="button" className="bp-hbtn" title={CAROUSEL_COPY.openTip} onClick={() => onOpen(e.key)} data-open-slide>
            {Icon.open(12)}
            {CAROUSEL_COPY.open}
          </button>
          <button type="button" className="bp-hbtn" title={CAROUSEL_COPY.downloadTip} onClick={() => void downloadUrl(e.url)} data-download-slide>
            {Icon.download(12)}
            {CAROUSEL_COPY.download}
          </button>
        </>
      )}
      {e.retry && r && (
        <button type="button" className="bp-hbtn" title={CAROUSEL_COPY.retryTip(e.key)} onClick={() => void Car.retrySlide(r.runId, e.i)} data-retry={e.key}>
          {Icon.undo(12)}
          {CAROUSEL_COPY.retry}
        </button>
      )}
    </>
  );
}
/** the set's own actions: Download all (the zip), Open in History, Reuse */
function SetActions({ v }: { v: V }) {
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
    <>
      {r.made > 0 && (
        <button type="button" className="bp-hbtn" disabled={busy} onClick={() => void download()} data-download-all>
          {busy ? <Spin on /> : Icon.download(12)}
          {CAROUSEL_COPY.downloadAll}
        </button>
      )}
      <Link href={`/history/${r.runId}`} className="bp-hbtn" data-open-history>
        {CAROUSEL_COPY.openHistory}
      </Link>
      <button type="button" className="bp-hbtn" title={CAROUSEL_COPY.reuseTip} onClick={() => void Car.reuse(r.runId)} data-reuse>
        {CAROUSEL_COPY.reuse}
      </button>
    </>
  );
}

/** the line under the actions: the big slide's pose (red when it was declined), else what is going on */
function UnderLine({ v, f }: { v: V; f: Focus }) {
  const st = v.stage;
  const p = v.poses;
  const key = f.sel?.kind === "slide" ? f.sel.key : null;
  const row = key && p.kind === "lines" ? p.rows.find((r) => r.key === key) : null;
  if (row?.text)
    return (
      <div className="ft sc-pose" data-pose={row.key}>
        <span className="k">{CAROUSEL_COPY.pose}</span>
        <span className={`t ${row.tone}`}>{row.text}</span>
      </div>
    );
  if (st.kind === "failed" && v.run?.error) return <div className="ft sc-under err">{v.run.error}</div>;
  if (p.kind === "reading")
    return (
      <div className="ft sc-under">
        <Spin on />
        {p.text}
      </div>
    );
  if (st.kind === "running") return <div className="ft sc-under">{CAROUSEL_COPY.hintRunning}</div>;
  return null;
}

/** while the set is made, a 2 px bar across the output's header filling by slides made / planned */
function SetBar({ st }: { st: { kind: string; made: number; n: number } }) {
  if (st.kind !== "running") return null;
  const p = progressOf({ done: st.made, total: st.n });
  return <ProgressBar pct={p.pct} label={p.words} />;
}

function Output({ v, f, onPick, onOpen, onPhotoAr, onKey }: { v: V; f: Focus; onPick: (a: HTMLElement | null) => void; onOpen: (key: string) => void; onPhotoAr: (ar: number) => void; onKey: (e: RKeyboardEvent) => void }) {
  const st = v.stage;
  const drop = usePhotoDrop();
  const own = canOpenEntry(f.sel) || (!!f.sel?.retry && !!v.run);
  const setOn = st.kind === "done" || st.kind === "failed";
  return (
    <section className="bp-out sc-out" aria-label={CAROUSEL_COPY.stage} tabIndex={-1} onKeyDown={onKey} data-stage>
      <div className="hd">
        <b>{st.title}</b>
        <span className="st">{st.sub || CAROUSEL_COPY.outputIdle}</span>
        <span className="sp" />
        {f.position && (
          <span className="pos" data-pos>
            {f.position}
          </span>
        )}
        <SetBar st={st} />
      </div>
      {st.kind === "drop" ? (
        <div className={`stage bp-dropzone sc-drop${drop.over ? " over" : ""}`} {...drop.bind} data-drop>
          <DropHint drop={drop} label={CAROUSEL_COPY.dropUse} />
          <div className="bp-emptyout">
            <span className="ic">{Icon.image(26)}</span>
            <b>{CAROUSEL_COPY.dropTitle}</b>
            <span>{CAROUSEL_COPY.dropLine}</span>
            <button type="button" className="bp-hbtn" onClick={(e) => onPick(e.currentTarget)} data-source="pick">
              {CAROUSEL_COPY.pickPhoto}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="stage sc-stage">
            <BigSlide f={f} onOpen={onOpen} onPhotoAr={onPhotoAr} />
          </div>
          <Strip f={f} />
          {(own || setOn) && (
            <div className="sc-acts" data-stage-acts>
              {own && (
                <div className="g" data-slide-acts>
                  <SlideActions v={v} f={f} onOpen={onOpen} />
                </div>
              )}
              {setOn && (
                <div className="g" data-set-acts>
                  <SetActions v={v} />
                </div>
              )}
            </div>
          )}
          <UnderLine v={v} f={f} />
        </>
      )}
    </section>
  );
}

/** this session's sets, newest first: each its first slide (the photo until one lands), its slide count; a tap shows it */
function Sets({ v }: { v: V }) {
  const runs = Object.entries(v.s.runs)
    .filter(([, r]) => r.inSession)
    .map(([runId, r]) => ({ runId, startedAt: r.startedAt, run: carouselRunOf(runId, r.view, v.d.retries[runId], r.sent ?? undefined) }));
  const ses = carouselSessionOf(runs, v.d.runId);
  if (!ses.tiles.length) return null;
  return (
    <div className="bp-runs" data-session>
      <div className="hd">
        <b>{CAROUSEL_COPY.sets}</b>
        <span className="m">{ses.head}</span>
        <span className="sp" />
        <Link className="lnk" href="/history">
          {STUDIO_COPY.allHistory}
        </Link>
      </div>
      <div className="bp-strip">
        {ses.tiles.map((t) => (
          <button key={t.runId} type="button" title={t.title} className={`bp-try sc-set${t.current ? " on" : ""}${t.running ? " run" : ""}`} onClick={() => Car.showRun(t.runId)} data-session-run={t.runId}>
            {t.a && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(t.a, 200)} alt="" onError={thumbFallback} />
            )}
            <span className="no">{t.count}</span>
            {t.running && <ProgressBar pct={t.pct} media />}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── the page ────────────────────────────────────────────────────────────────────────────────────────────────────────
export default function CarouselMode({ phone: phoneProp, stage0, onStartOver }: {
  /** the golden renders each; the page reads it from the screen */
  phone?: boolean;
  /** the stage entry it opens on, as a click would pick it (the golden renders each) */
  stage0?: string;
  /** Start over (the page: the draft and the address's hand-off); none = no button */
  onStartOver?: () => void;
}) {
  const isPhone = useIsPhone();
  const phone = phoneProp ?? isPhone;
  const v = useCar();
  useAmbient(v.d.photo?.url ?? null);
  const [picker, setPicker] = useState<{ anchor: DOMRect | null; src?: "Trending" | "History" } | null>(null);
  const openPicker = useCallback((a: HTMLElement | null) => setPicker({ anchor: phone ? null : (a?.getBoundingClientRect() ?? null) }), [phone]);
  const openBrowse = useCallback((a: HTMLElement | null, src: "Trending" | "History") => setPicker({ anchor: phone ? null : (a?.getBoundingClientRect() ?? null), src }), [phone]);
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
  // which entry is big; Open → the lightbox on the photo + the made slides — its own ← / → move the stage too
  const f = useStageFocus(v, stage0);
  const [photoAr, setPhotoAr] = useState<number | null>(null);
  const [lb, setLb] = useState<string | null>(null);
  const lbItems = carouselLightboxItemsOf({ entries: f.entries, run: v.run, name: v.cname, photoAr }) as unknown as LbItem[];
  /** ← / → while the output has focus (a click inside it, a thumb, an arrow); the lightbox owns its keys while open */
  const onStageKey = (e: RKeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    const t = e.target as HTMLElement;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
    e.preventDefault();
    f.step(e.key === "ArrowRight" ? 1 : -1);
  };

  return (
    <div className="bp st sc" data-studio="carousel">
      <header className="bp-bar st-bar sc-bar">
        <span className="bp-glass" aria-hidden />
        <div className="bp-title">
          <span className="t">{CAROUSEL_COPY.title}</span>
        </div>
        <div className="bp-next">
          {onStartOver && !v.empty && (
            <button type="button" className="bp-go ghost" onClick={onStartOver} data-start-over>
              {STUDIO_COPY.startOver}
            </button>
          )}
          <Link className="bp-go ghost" href="/studio/images">
            {CAROUSEL_COPY.imageStudio}
          </Link>
        </div>
      </header>
      <div className="bp-body">
        <aside className="bp-side">
          <span className="bp-glass side" aria-hidden />
          <div className="bp-scroll">
            <OpenedBlock v={v} />
            <CharacterStep v={v} />
            <PhotoStep v={v} onBrowse={openBrowse} />
            <SlidesStep v={v} />
          </div>
          <Foot v={v} />
        </aside>
        <main className={`bp-main${v.stage.kind === "drop" ? " empty" : ""}`}>
          <Output v={v} f={f} onPick={openPicker} onOpen={setLb} onPhotoAr={setPhotoAr} onKey={onStageKey} />
          <Sets v={v} />
        </main>
      </div>
      {picker && <PhotoPicker phone={phone} anchor={picker.anchor} current={v.d.photo?.url ?? null} source={picker.src} onClose={() => setPicker(null)} />}
      <Lightbox
        items={lbItems}
        openKey={lb && lbItems.some((x) => x.key === lb) ? lb : null}
        onOpen={(k) => {
          setLb(k);
          if (k) f.pick(k);
        }}
      />
    </div>
  );
}

/** /studio/carousel: the hand-off from the address (?photo=, ?for=, ?from=) into the store, and Start over (the draft and
 *  the hand-off: a reload would bring the photo back) */
export function CarouselPage() {
  const sp = useSearchParams();
  const router = useRouter();
  const search = sp?.toString() ?? "";
  const user = studioUserOf(useAccount());
  useEffect(() => {
    Car.begin(user, search ? `?${search}` : "");
  }, [user, search]);
  const startOver = useCallback(() => {
    Car.startOver();
    if (search) router.replace("/studio/carousel");
  }, [search, router]);
  return <CarouselMode onStartOver={startOver} />;
}
