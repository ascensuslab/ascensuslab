"use client";
/* eslint-disable @next/next/no-img-element -- thumbs on our storage (thumbUrl) and 11 px marks: no optimisation to gain */

// Blueprints (CSW5 — the character-swap handoff, README 13, screens 10–14): the video recipe on many reels. Its own
// page in the old Studio's layout: the title row ("Blueprints" over the bar's column; Run · Trending · Saved; the batch
// menu, New batch, the tile size), the bar (480, folded away unless a new batch is being put together or a magnifying
// glass is open) and the run: a band per step that makes something (Keyframe · Swap · Cut-out · Video), a column per
// reel, the chips between them, ticks at the cut-outs and the one black button. The state is useBlueprints.ts; the
// page is drawn from lib/blueprintMode/view.ts. Nothing paid runs without a press; the batch keeps running when the
// page is closed.

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { BrandMark } from "@/components/shell/BrandMark";
import Lightbox from "@/components/lightbox/Lightbox";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { toast } from "@/components/ui/feedback";
import { Icon, Seg, clock } from "@/components/blueprints/bits";
import CharacterMenu from "@/components/studio/play/CharacterMenu";
import { readTrendingReels, reelOfItem, type ReelItem } from "@/components/studio/play/PickSheet";
import { money } from "@/components/studio/play/shared";
import { readSavedList } from "@/components/saved/useSaved";
import { reelPictures } from "@/lib/blueprintMode/pictures";
import { bandOf, pressSteps, type BandGroup, type ChipGroup } from "@/lib/blueprintMode/spec";
import { againSteps, bandWords, stepsUsd, type BandView, type ChipView, type ReelRead, type Tile } from "@/lib/blueprintMode/view";
import { posterUrlOf } from "@/lib/poster";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { KeyframeTool } from "./KeyframeTool";
import { useBlueprints, type BlueprintsState, type DraftReel } from "./useBlueprints";

export const BLUEPRINTS_COPY = {
  title: "Blueprints",
  newBatch: "New batch",
  drop: "Drop reels here, or add",
  hint: "Tick reels, then drag them into the bar",
  slotLine: "Neon writes the motion prompt first",
  chipTip: "Runs by itself. Click to look into it.",
  smaller: "Smaller tiles",
  bigger: "Bigger tiles",
} as const;

/** the tile widths (− +); 106 with the bar folded is the drawn one */
const SIZES = [72, 88, 106, 128, 156] as const;
const REEL_DRAG = "application/x-ascensus-reels";
type Tab = "run" | "trending" | "saved";
type Look = { band: string; reel: string | null };

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");
const reelsWord = (n: number) => `${n} ${n === 1 ? "reel" : "reels"}`;
/** a price: "≈ $1.70" when a step paid by the word (Neon) is in the sum */
const priced = (usd: number, approx: boolean) => `${approx ? "≈ " : ""}${money(usd)}`;

function ModelMark({ mark, name }: { mark: string; name: string }) {
  return (
    <span className="bps-mark" aria-hidden>
      {mark ? <img src={`/studio/marks/${mark}`} alt="" width={11} height={11} /> : <b>{name.slice(0, 1)}</b>}
    </span>
  );
}

export default function BlueprintsPage() {
  const m = useBlueprints();
  const [tab, setTab] = useState<Tab>("trending");
  const [look, setLook] = useState<Look | null>(null);
  const [size, setSize] = useState(2);
  const [lb, setLb] = useState<{ band: string; key: string } | null>(null);
  const composing = !m.batchId;
  // a batch opens on its run; a new batch on Trending (README 13)
  const shownFor = useRef<string | null>(null);
  useEffect(() => {
    const k = m.batchId ?? "new";
    if (shownFor.current === k) return;
    shownFor.current = k;
    queueMicrotask(() => {
      setTab(m.batchId ? "run" : "trending");
      setLook(null);
    });
  }, [m.batchId]);
  const barOut = composing || !!look;
  const drop = useReelDrop(m);

  const bands = useMemo(() => (m.view?.items ?? []).filter((i): i is BandView => i.type === "band"), [m.view]);
  const lbItems = useMemo<LbItem[]>(() => {
    const band = bands.find((b) => b.band.key === lb?.band);
    if (!band) return [];
    return band.tiles
      .filter((t) => t.url)
      .map((t) => {
        const video = band.band.kind === "video";
        return {
          key: t.reel, url: t.url as string, video, ar: 9 / 16, ratio: "9:16", id: `Reel ${t.index + 1}`, name: `${band.band.label} · reel ${t.index + 1}`, sub: t.label,
          seconds: 0, sources: [], info: [{ label: "Reel", value: t.label || `#${t.index + 1}` }, { label: "Step", value: band.band.label }],
          file: { type: video ? "MP4" : "PNG", bytes: null }, link: null, thumb: video ? (posterUrlOf(t.url) ?? t.url) : t.url,
        } as LbItem;
      });
  }, [bands, lb?.band]);

  useEffect(() => {
    if (m.error) toast({ kind: "err", title: "Not done", detail: m.error });
  }, [m.error]);

  return (
    <div className={`bp st bps${barOut ? "" : " fold"}`} style={{ ["--tw" as string]: `${SIZES[size]}px` }} data-testid="blueprints">
      <header className="bp-bar bps-bar">
        <span className="bp-glass" aria-hidden />
        <div className="bp-title">
          <span className="t">{BLUEPRINTS_COPY.title}</span>
        </div>
        <Seg label="Show" value={tab} options={[{ value: "run", label: "Run" }, { value: "trending", label: "Trending" }, { value: "saved", label: "Saved" }]} onPick={(v) => setTab(v as Tab)} />
        <div className="bp-next">
          <BatchMenu m={m} />
          {composing ? null : (
            <button type="button" className="bp-go ghost" onClick={() => m.openBatch(null)}>
              {Icon.plus(13)} {BLUEPRINTS_COPY.newBatch}
            </button>
          )}
          <div className="bps-size" role="group" aria-label="Tile size">
            <button type="button" title={BLUEPRINTS_COPY.smaller} aria-label={BLUEPRINTS_COPY.smaller} disabled={size === 0} onClick={() => setSize((s) => Math.max(0, s - 1))}>
              <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden><path d="M3 8h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
            </button>
            <button type="button" title={BLUEPRINTS_COPY.bigger} aria-label={BLUEPRINTS_COPY.bigger} disabled={size === SIZES.length - 1} onClick={() => setSize((s) => Math.min(SIZES.length - 1, s + 1))}>
              {Icon.plus(13)}
            </button>
          </div>
        </div>
      </header>
      <div className="bp-body">
        {barOut ? (
          <aside className="bp-side bps-side">
            <span className="bp-glass side" aria-hidden />
            {look ? <LookBar m={m} look={look} setLook={setLook} /> : <NewBatchBar m={m} drop={drop} onAdd={() => setTab("trending")} />}
          </aside>
        ) : null}
        <main className="bps-main" data-flush="1">
          {tab === "run" ? (
            <RunView m={m} look={look} setLook={setLook} quiet={!!look} onOpen={(band, key) => setLb({ band, key })} />
          ) : (
            <ReelFeed key={tab} source={tab} m={m} onAdd={composing && !look ? drop.add : null} />
          )}
        </main>
      </div>
      <Lightbox items={lbItems} openKey={lb?.key ?? null} onOpen={(key) => setLb(key && lb ? { band: lb.band, key } : null)} />
    </div>
  );
}

// ── the batch menu ──
function BatchMenu({ m }: { m: BlueprintsState }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const nameOf = (characterId: string | null | undefined) => m.characters?.find((c) => c.id === characterId)?.name ?? "Her";
  const cur = m.batchId ? m.batches?.find((b) => b.id === m.batchId) : null;
  const label = m.batchId
    ? `${m.spec.name} · ${nameOf(cur?.characterId ?? m.batch?.characterId)} · ${reelsWord(cur?.reels ?? m.batch?.reels.length ?? 0)} · ${fmtDate(cur?.createdAt ?? m.batch?.createdAt ?? null)}`
    : BLUEPRINTS_COPY.newBatch;
  return (
    <>
      <button ref={btn} type="button" className="bps-batch" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="bps-eng" aria-hidden>
          <BrandMark size={11} />
        </span>
        <span className="v">{label}</span>
        {Icon.chevron(12)}
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} align="right" className="bp-menu bps-batchmenu" role="menu" label="Batches">
        <button type="button" role="menuitem" className={`bp-mrow${m.batchId ? "" : " on"}`} onClick={() => (setOpen(false), m.openBatch(null))}>
          <span className="tx">
            <span className="n">{BLUEPRINTS_COPY.newBatch}</span>
          </span>
        </button>
        {(m.batches ?? []).map((b) => (
          <button key={b.id} type="button" role="menuitem" className={`bp-mrow${b.id === m.batchId ? " on" : ""}`} onClick={() => (setOpen(false), m.openBatch(b.id))}>
            <span className="bps-eng" aria-hidden>
              <BrandMark size={11} />
            </span>
            <span className="tx">
              <span className="n">{`${m.spec.name} · ${nameOf(b.characterId)} · ${reelsWord(b.reels)} · ${fmtDate(b.createdAt)}`}</span>
              <span className="s">{[...b.waits.map((w) => `${w.n} at ${w.label}`), b.running ? `${b.running} running` : ""].filter(Boolean).join(" · ") || b.status}</span>
            </span>
          </button>
        ))}
      </AnchoredPop>
    </>
  );
}

// ── a new batch: the bar ──
function useReelDrop(m: BlueprintsState) {
  const [over, setOver] = useState(false);
  const [copying, setCopying] = useState(0);
  const add = useCallback(async (items: ReelItem[]) => {
    const fresh = items.filter((r) => !m.draft?.reels.some((x) => x.itemId === r.id));
    if (!fresh.length) return;
    setCopying((n) => n + fresh.length);
    const got = await Promise.all(
      fresh.map(async (r): Promise<DraftReel | null> => {
        try {
          const res = await fetch("/api/studio/clip", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reel_id: r.id }) });
          const c = (await res.json().catch(() => null)) as { url?: string; seconds?: number; handle?: string; poster?: string | null; error?: string } | null;
          if (!res.ok || !c?.url) throw new Error(c?.error ?? `HTTP ${res.status}`);
          return { url: c.url, label: `@${(c.handle || r.handle).replace(/^@/, "")}`, seconds: c.seconds ?? r.seconds, poster: c.poster ?? r.poster, itemId: r.id };
        } catch (e) {
          toast({ kind: "err", title: "A reel was not added", detail: e instanceof Error ? e.message : String(e) });
          return null;
        } finally {
          setCopying((n) => n - 1);
        }
      }),
    );
    m.addReels(got.filter((r): r is DraftReel => !!r));
  }, [m]);
  const bind = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(REEL_DRAG)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      setOver(true);
    },
    onDragLeave: (e: DragEvent) => {
      if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      setOver(false);
      const raw = e.dataTransfer.getData(REEL_DRAG);
      if (!raw) return;
      e.preventDefault();
      try {
        void add(JSON.parse(raw) as ReelItem[]);
      } catch {
        /* not ours */
      }
    },
  };
  return { over, copying, add, bind };
}

type ReelDrop = ReturnType<typeof useReelDrop>;

function NewBatchBar({ m, drop, onAdd }: { m: BlueprintsState; drop: ReelDrop; onAdd: () => void }) {
  const reels = m.draft?.reels ?? [];
  const her = m.character ? reelPictures(m.character) : null;
  const herThree = her ? [her.face, ...her.bodyRefs.slice(0, 2)] : [null, null, null];
  const perReel = stepsUsd(m.batch?.stepUsd ?? {}, pressSteps(m.spec, m.checks[0].key));
  const n = reels.length;
  return (
    <div className={`bps-barin${drop.over ? " over" : ""}`} {...drop.bind}>
      <div className="bp-scroll">
        <div className="st-s1">
          <div className="st-model">
            <div className="bp-model vp-trigger bps-static" aria-label={`Engine: ${m.spec.name}`}>
              <span className="vp-mark bps-own" style={{ width: 30, height: 30 }} aria-hidden>
                <BrandMark size={15} />
              </span>
              <span className="tx">
                <span className="k">Engine</span>
                <span className="n">
                  <span className="v">{m.spec.name}</span>
                </span>
              </span>
            </div>
          </div>
          <div className="st-char">
            <CharacterMenu characters={m.characters} value={m.characterId} onPick={m.setCharacter} />
          </div>
        </div>
        <section className="bps-reels" aria-label="Reels">
          {n ? (
            <div className="bps-r5">
              {reels.map((r) => (
                <div key={r.url} className="rc" title={r.label}>
                  <ReelThumb url={r.url} poster={r.poster} />
                  {r.seconds ? <span className="len">{clock(r.seconds)}</span> : null}
                  <button type="button" className="rm" aria-label={`Remove ${r.label}`} title="Remove" onClick={() => m.removeReel(r.url)}>
                    {Icon.x(10)}
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          <div className="bps-place">
            <button type="button" className="dz" onClick={onAdd}>
              {Icon.plus(13)} {drop.over ? "Drop it here" : BLUEPRINTS_COPY.drop}
              <span className="c">{drop.copying ? `Adding ${drop.copying}…` : reelsWord(n)}</span>
            </button>
            {n ? (
              <button type="button" className="lnk" onClick={m.clearReels}>
                Clear
              </button>
            ) : null}
          </div>
        </section>
        <div className="bps-her" aria-label="Her pictures">
          {herThree.map((u, i) => (
            <span key={i} className={`p${u ? "" : " empty"}`} title={["Her face", "Her bust", "Her body"][i]}>
              {u ? <img src={thumbUrl(u, 200)} onError={thumbFallback} alt="" /> : null}
            </span>
          ))}
        </div>
      </div>
      <div className="bp-foot bps-foot">
        <div className="bps-q">
          <span className="l">Quality</span>
          <Seg label="Quality" value={m.draft?.settings.resolution ?? "720p"} options={[{ value: "480p", label: "480p" }, { value: "720p", label: "720p" }]} onPick={(v) => m.setSetting("resolution", v)} />
        </div>
        <button type="button" className="bp-go bps-gen" disabled={!n || !m.characterId || !!m.busy || drop.copying > 0} onClick={() => void m.start()}>
          {Icon.spark(14)} {m.busy === "start" ? "Starting…" : `Generate ${n}`} <span className="pr">{priced(n * perReel, true)}</span>
          <span className="kb" aria-hidden>⌘↵</span>
        </button>
      </div>
    </div>
  );
}

function ReelThumb({ url, poster }: { url: string; poster: string | null }) {
  const still = poster ?? posterUrlOf(url);
  return still ? <img src={thumbUrl(still, 200)} onError={thumbFallback} alt="" draggable={false} /> : <video src={`${url}#t=0.5`} muted playsInline preload="metadata" tabIndex={-1} />;
}

// ── the right side: a feed to take reels from ──
function ReelFeed({ source, m, onAdd }: { source: "trending" | "saved"; m: BlueprintsState; onAdd: ((items: ReelItem[]) => Promise<void>) | null }) {
  const [reels, setReels] = useState<ReelItem[] | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    const read = source === "trending"
      ? readTrendingReels(null, 60)
      : readSavedList(null, true, { limit: 200 }).then((a) => a.entries.filter((e) => e.slide === null).map((e) => reelOfItem(e.item)).filter((r): r is ReelItem => !!r));
    read.then(
      (r) => live && setReels(r),
      (e: unknown) => {
        if (!live) return;
        setReels([]);
        toast({ kind: "err", title: `${source === "trending" ? "Trending" : "Saved"} could not be read`, detail: e instanceof Error ? e.message : String(e) });
      },
    );
    return () => {
      live = false;
    };
  }, [source]);
  const inBatch = useMemo(() => new Set((m.draft?.reels ?? []).map((r) => r.itemId).filter(Boolean)), [m.draft]);
  const toggle = (id: string) => setTicked((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));
  const dragStart = (e: DragEvent, r: ReelItem) => {
    const take = ticked.includes(r.id) ? (reels ?? []).filter((x) => ticked.includes(x.id) && !inBatch.has(x.id)) : [r];
    e.dataTransfer.setData(REEL_DRAG, JSON.stringify(take));
    e.dataTransfer.effectAllowed = "copy";
  };
  const add = (items: ReelItem[]) => {
    if (!onAdd) {
      toast({ kind: "ok", title: "Start a new batch first", detail: "New batch brings the bar out; then add reels to it." });
      return;
    }
    void onAdd(items);
    setTicked((t) => t.filter((id) => !items.some((x) => x.id === id)));
  };
  return (
    <div className="bps-feed">
      <div className="bps-frow">
        <span className="bps-fl">
          <b>Reels</b> {reels ? reels.length : ""}
        </span>
        {ticked.length && onAdd ? (
          <button type="button" className="bp-go ghost" onClick={() => add((reels ?? []).filter((r) => ticked.includes(r.id) && !inBatch.has(r.id)))}>
            {Icon.plus(13)} Add {ticked.length}
          </button>
        ) : null}
        <span className="sp" />
        <span className="hint">{BLUEPRINTS_COPY.hint}</span>
      </div>
      {reels === null ? <div className="bps-empty">Reading…</div> : !reels.length ? <div className="bps-empty">No reels here yet.</div> : null}
      <div className="bps-grid">
        {(reels ?? []).map((r) => {
          const isIn = inBatch.has(r.id);
          const on = isIn || ticked.includes(r.id);
          return (
            <div
              key={r.id}
              className={`tile${on ? " on" : ""}${isIn ? " in" : ""}`}
              draggable={!isIn}
              onDragStart={(e) => dragStart(e, r)}
              aria-label={isIn ? `A trending reel, ${r.seconds ? clock(r.seconds) : ""}, in the batch` : `@${r.handle}`}
            >
              {r.poster ? <img src={thumbUrl(r.poster, 400)} onError={thumbFallback} alt="" draggable={false} /> : null}
              {r.seconds ? <span className="len">{clock(r.seconds)}</span> : null}
              <button type="button" className="tk" role="checkbox" aria-checked={on} aria-label="Tick" disabled={isIn} onClick={() => toggle(r.id)}>
                {on ? Icon.check(11) : null}
              </button>
              {isIn ? null : (
                <button type="button" className="add" aria-label="Add to the batch" title="Add to the batch" onClick={() => add([r])}>
                  {Icon.plus(13)}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── the run ──
function RunView({ m, look, setLook, quiet, onOpen }: { m: BlueprintsState; look: Look | null; setLook: (l: Look | null) => void; quiet: boolean; onOpen: (band: string, key: string) => void }) {
  if (m.batchId && !m.batch) return <div className="bps-empty">{m.missing ? "This batch is not yours, or it is gone." : "Reading the batch…"}</div>;
  if (!m.view || !m.batch) return null;
  // bands and the chips between them (hidden chips draw nothing)
  const lines: (BandView | ChipView[])[] = [];
  for (const it of m.view.items) {
    if (it.type === "band") lines.push(it);
    else if (!it.chip.hidden) {
      if (Array.isArray(lines.at(-1))) (lines.at(-1) as ChipView[]).push(it);
      else lines.push([it]);
    }
  }
  const n = m.batch.reels.length;
  return (
    <div className="bps-run" style={{ ["--n" as string]: String(Math.max(1, n)) }}>
      {!n ? <div className="bps-empty">Put reels in the bar, then Generate: every reel runs to its cut-out and waits for your ticks.</div> : null}
      {lines.map((l) =>
        Array.isArray(l) ? (
          <div key={l.map((c) => c.chip.key).join("+")} className="bps-chips">
            {l.map((c) => (
              <ChipBtn key={c.chip.key} c={c} on={look?.band === c.chip.key} onClick={() => setLook({ band: c.chip.key, reel: look?.reel ?? null })} />
            ))}
          </div>
        ) : l.slot && l.band.check && l.band.key !== m.checks[0].key ? (
          <Slot key={l.band.key} m={m} band={l.band} quiet={quiet} />
        ) : (
          <Band key={l.band.key} m={m} v={l} look={look} setLook={setLook} onOpen={onOpen} />
        ),
      )}
    </div>
  );
}

function ChipBtn({ c, on, onClick }: { c: ChipView; on: boolean; onClick: () => void }) {
  const done = c.of > 0 && c.done === c.of;
  return (
    <button type="button" className={`bps-chip${done ? " done" : ""}${on ? " now" : ""}`} title={BLUEPRINTS_COPY.chipTip} onClick={onClick}>
      {done ? Icon.check(11) : <span className="dot" />}
      {c.chip.label}
      {!done && c.of && c.done ? <span className="c">{`${c.done}/${c.of}`}</span> : null}
    </button>
  );
}

function BandHead({ band, words, children }: { band: BandGroup; words: string; children?: React.ReactNode }) {
  return (
    <div className="bh">
      <b className="nm">{band.label}</b>
      {band.model ? (
        <span className="md">
          <ModelMark mark={band.model.mark} name={band.model.name} />
          {band.model.name}
        </span>
      ) : band.note ? (
        <span className="md">{band.note}</span>
      ) : null}
      {words ? <span className="ct">{words}</span> : null}
      <span className="sp" />
      {children}
    </div>
  );
}

function Band({ m, v, look, setLook, onOpen }: { m: BlueprintsState; v: BandView; look: Look | null; setLook: (l: Look | null) => void; onOpen: (band: string, key: string) => void }) {
  const b = v.band;
  const ready = v.tiles.filter((t) => t.state === "ready").map((t) => t.reel);
  const glass = look?.band === b.key;
  return (
    <section className="bps-band" aria-label={b.label}>
      <BandHead band={b} words={bandWords(v)}>
        {v.stale.reels.length ? (
          <button type="button" className="bp-go ghost sm" disabled={!!m.busy} onClick={() => void m.again(b.key, v.stale.reels)}>
            {`${b.verb} for ${v.stale.reels.length}`} <span className="pr">{priced(v.stale.usd, b.key === "swap" || b.key === "keyframe")}</span>
          </button>
        ) : null}
        {b.check && ready.length ? (
          <button type="button" className="bp-go ghost sm" onClick={() => void m.ok(b.key, ready, true)}>
            OK all
          </button>
        ) : null}
        <button type="button" className={`mg${glass && !look?.reel ? " on" : ""}`} aria-label={`Look into ${b.label} for all`} title={`Look into ${b.label} for all`} onClick={() => setLook({ band: b.key, reel: null })}>
          <MagIcon />
        </button>
      </BandHead>
      <div className="brow">
        {v.tiles.map((t) => (
          <TileView key={t.reel} t={t} band={b} now={glass && look?.reel === t.reel} onTick={(on) => void m.ok(b.key, [t.reel], on)} onLook={() => setLook({ band: b.key, reel: t.reel })} onOpen={() => onOpen(b.key, t.reel)} />
        ))}
      </div>
    </section>
  );
}

function MagIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5L14 14" />
    </svg>
  );
}

function TileView({ t, band, now, onTick, onLook, onOpen }: { t: Tile; band: BandGroup; now: boolean; onTick: (on: boolean) => void; onLook: () => void; onOpen: () => void }) {
  const tickable = band.check && (t.state === "ready" || t.state === "ok");
  const media = t.url ? (
    band.kind === "video" ? (
      <video src={`${t.url}#t=0.1`} poster={posterUrlOf(t.url) ?? undefined} muted playsInline preload="metadata" tabIndex={-1} onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})} onMouseLeave={(e) => e.currentTarget.pause()} />
    ) : (
      <img src={thumbUrl(t.url, 400)} onError={thumbFallback} alt="" draggable={false} />
    )
  ) : null;
  return (
    <div className={`bt s-${t.state}${band.key === "cutout" ? " chk" : ""}${t.stale ? " stale" : ""}${now ? " now" : ""}`} title={t.error ?? t.label}>
      {t.url && t.state !== "running" ? (
        <button type="button" className="open" aria-label={`Open ${band.label} of reel ${t.index + 1}`} onClick={onOpen}>
          {media}
        </button>
      ) : null}
      {t.state === "running" ? (
        <span className="run">
          <span className="pc">{t.pct}%</span>
          <span className="pb">
            <span style={{ width: `${t.pct}%` }} />
          </span>
        </span>
      ) : null}
      {t.state === "failed" ? (
        <span className="fail">
          <span className="rd" />
          <span className="why">{t.error}</span>
        </span>
      ) : null}
      {tickable ? (
        <button type="button" className={`ck${t.state === "ok" ? " on" : ""}`} role="checkbox" aria-checked={t.state === "ok"} aria-label="OK" title="OK" onClick={() => onTick(t.state !== "ok")}>
          {t.state === "ok" ? Icon.check(11) : null}
        </button>
      ) : null}
      {t.state !== "waiting" ? (
        <button type="button" className={`mg${now ? " on" : ""}`} aria-label={`Look into ${band.label} for reel ${t.index + 1}`} title="Look into it" onClick={onLook}>
          <MagIcon />
        </button>
      ) : null}
    </div>
  );
}

function Slot({ m, band, quiet }: { m: BlueprintsState; band: BandGroup; quiet: boolean }) {
  const next = m.view?.next?.check === band.key ? m.view.next : null;
  const res = m.batch?.settings.resolution ?? "720p";
  const n = next?.reels.length ?? 0;
  return (
    <div className="bps-slot">
      <b className="nm">{band.label}</b>
      {band.model ? (
        <span className="md">
          <ModelMark mark={band.model.mark} name={band.model.name} />
          {`${band.model.name} · ${res}`}
        </span>
      ) : null}
      <span className="md">{BLUEPRINTS_COPY.slotLine}</span>
      <span className="sp" />
      <button type="button" className={`bp-go${quiet ? " ghost" : ""}`} disabled={!n || !!m.busy} onClick={() => void m.pressNext()}>
        {Icon.film(14)} {m.busy === "next" ? "Starting…" : n ? `Make ${n} ${n === 1 ? "video" : "videos"}` : "Tick cut-outs to make videos"}
        {n ? <span className="pr">{priced(next?.usd ?? 0, true)}</span> : null}
      </button>
    </div>
  );
}

// ── the magnifying glass: the bar out, on one step ──
function LookBar({ m, look, setLook }: { m: BlueprintsState; look: Look; setLook: (l: Look | null) => void }) {
  const reels = useMemo(() => [...(m.batch?.reels ?? [])].sort((a, b) => a.index - b.index), [m.batch]);
  const band = bandOf(m.spec, look.band);
  const chip = m.spec.groups.find((g): g is ChipGroup => g.type === "chip" && g.key === look.band) ?? null;
  const label = band?.label ?? chip?.label ?? look.band;
  const i = look.reel ? reels.findIndex((r) => r.id === look.reel) : -1;
  const reel = i >= 0 ? reels[i] : null;
  const go = (d: number) => {
    if (!reels.length) return;
    const j = ((i < 0 ? 0 : i) + d + reels.length) % reels.length;
    setLook({ band: look.band, reel: reels[j].id });
  };
  return (
    <div className="bps-look">
      <div className="bps-scope">
        <MagIcon />
        <b className="nm">{label}</b>
        <Seg label="Reel or all" value={reel ? "one" : "all"} options={[{ value: "one", label: `Reel ${(reel?.index ?? 0) + 1}` }, { value: "all", label: `All ${reels.length}` }]} onPick={(v) => setLook({ band: look.band, reel: v === "one" ? (reel?.id ?? reels[0]?.id ?? null) : null })} />
        <span className="sp" />
        {reel ? (
          <>
            <button type="button" className="ib" aria-label="The reel before" title="The reel before" onClick={() => go(-1)}>
              {Icon.prev(13)}
            </button>
            <button type="button" className="ib" aria-label="The next reel" title="The next reel" onClick={() => go(1)}>
              {Icon.next(13)}
            </button>
          </>
        ) : null}
        <button type="button" className="ib" aria-label="Close" title="Close" onClick={() => setLook(null)}>
          {Icon.x(12)}
        </button>
      </div>
      {band?.tool === "keyframe" && reel ? (
        <KeyframeTool key={reel.id} reel={reel} busy={m.busy === "frame"} onTake={(at) => void m.takeFrame(reel.id, at)} />
      ) : band ? (
        <StepBar m={m} band={band} reel={reel} reels={reels} />
      ) : chip ? (
        <ChipLook chip={chip} reel={reel} reels={reels} />
      ) : null}
    </div>
  );
}

/** a band's own engine for one reel or all: its pictures, its prompt, the again button */
function StepBar({ m, band, reel, reels }: { m: BlueprintsState; band: BandGroup; reel: ReelRead | null; reels: readonly ReelRead[] }) {
  const her = m.character ? reelPictures(m.character) : null;
  const waiting = (reel ? [reel] : reels).filter((r) => r.status === "paused" && r.steps[band.out]?.status === "done");
  const usd = waiting.reduce((s, r) => s + stepsUsd(m.batch?.stepUsd ?? {}, againSteps(m.spec, r, band)), 0);
  const approx = waiting.some((r) => againSteps(m.spec, r, band).some((k) => ["scene", "describe"].includes(k)));
  const pics: { tag: string; url: string | null; count?: number }[] = [];
  if (band.key === "swap") {
    const depthOf = (r: ReelRead) => r.steps.depth?.url ?? null;
    pics.push({ tag: "img1", url: reel ? depthOf(reel) : (reels.map(depthOf).find(Boolean) ?? null), ...(reel ? {} : { count: reels.length }) });
    [her?.face ?? null, ...(her?.bodyRefs.slice(0, 2) ?? [])].forEach((u, k) => pics.push({ tag: `img${k + 2}`, url: u }));
  } else if (band.key === "cutout") {
    pics.push({ tag: "img1", url: reel ? (reel.steps.picked?.url ?? null) : (reels.map((r) => r.steps.picked?.url).find(Boolean) ?? null), ...(reel ? {} : { count: reels.length }) });
  } else if (band.key === "video") {
    pics.push({ tag: "img1", url: reel ? (reel.steps.cutout?.url ?? null) : null }, { tag: "img2", url: her?.face ?? null }, { tag: "img3", url: her?.expressions ?? null });
  }
  const prompt = band.key === "swap" ? (reel ?? reels.find((r) => r.steps.swapPrompt?.text))?.steps.swapPrompt?.text ?? null : band.key === "video" ? (reel?.steps.motionCheck?.text ?? reel?.steps.motion?.text ?? null) : null;
  const para = band.key === "swap" ? (reel ?? reels.find((r) => r.steps.descCheck?.text))?.steps.descCheck?.text ?? null : null;
  const verb = reel ? band.verb : `${band.verb.replace(/ again$/, "")} all ${waiting.length} again`;
  return (
    <>
      <div className="bp-scroll">
        <div className="st-s1">
          <div className="st-model">
            <div className="bp-model vp-trigger bps-static" aria-label={`Engine: ${band.model?.name ?? band.label}`}>
              <span className="vp-mark" style={{ width: 30, height: 30 }} aria-hidden>
                {band.model?.mark ? <img src={`/studio/marks/${band.model.mark}`} alt="" width={18} height={18} /> : <span className="mg">{(band.model?.name ?? band.label).slice(0, 1)}</span>}
              </span>
              <span className="tx">
                <span className="k">Engine</span>
                <span className="n">
                  <span className="v">{band.model?.name ?? band.label}</span>
                </span>
              </span>
            </div>
          </div>
          <div className="st-char">
            <CharacterMenu characters={m.characters} value={m.batch?.characterId ?? null} onPick={() => toast({ kind: "ok", title: "Her pictures are the batch's", detail: "A batch keeps its character. Start a new batch for another." })} />
          </div>
        </div>
        {pics.length ? (
          <div className="bps-pics">
            {pics.map((p) => (
              <span key={p.tag} className={`pc${p.count ? " stk" : ""}${p.url ? "" : " empty"}`}>
                {p.url ? <img src={thumbUrl(p.url, 200)} onError={thumbFallback} alt="" /> : null}
                <span className="tg">{p.tag}</span>
                {p.count ? <span className="cq">{p.count}</span> : null}
              </span>
            ))}
          </div>
        ) : null}
        {prompt ? (
          <div className="bps-prompt" aria-label="The prompt">
            <PromptText prompt={prompt} para={para} all={!reel} />
          </div>
        ) : null}
        {!waiting.length ? <div className="bp-note">{reel ? "This reel is not waiting here: it runs, failed, or has not reached this step." : "No reel is waiting with this step made."}</div> : null}
      </div>
      {band.again.length ? (
        <div className="bp-foot bps-foot">
          <span className="sp" />
          <button type="button" className="bp-go bps-gen" disabled={!waiting.length || !!m.busy} onClick={() => void m.again(band.key, waiting.map((r) => r.id))}>
            {Icon.undo(14)} {m.busy === `again:${band.key}` ? "Starting…" : verb} <span className="pr">{priced(usd, approx)}</span>
          </button>
        </div>
      ) : null}
    </>
  );
}

/** the prompt with Neon's paragraph marked (one reel) or as a chip (all: each reel's own) */
function PromptText({ prompt, para, all }: { prompt: string; para: string | null; all: boolean }) {
  const at = para ? prompt.indexOf(para) : -1;
  if (!para || at < 0) return <p>{prompt}</p>;
  return (
    <p>
      {prompt.slice(0, at)}
      {all ? <span className="chip">Neon&apos;s paragraph, each reel&apos;s own</span> : <mark>{para}</mark>}
      {prompt.slice(at + para.length)}
    </p>
  );
}

function ChipLook({ chip, reel, reels }: { chip: ChipGroup; reel: ReelRead | null; reels: readonly ReelRead[] }) {
  const out = (r: ReelRead) => chip.steps.map((k) => r.steps[k]).find((s) => s?.url || s?.text) ?? null;
  const list = reel ? [reel] : reels;
  return (
    <div className="bp-scroll">
      <div className="bp-note">{chip.label} runs by itself for every reel. What it made:</div>
      <div className="bps-chipouts">
        {list.map((r) => {
          const o = out(r);
          return (
            <div key={r.id} className="co">
              <span className="rn">Reel {r.index + 1}</span>
              {o?.url ? <img src={thumbUrl(o.url, 200)} onError={thumbFallback} alt="" /> : o?.text ? <p>{o.text}</p> : <span className="bp-note">Not yet.</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
