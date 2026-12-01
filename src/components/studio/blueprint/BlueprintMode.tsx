"use client";

// Blueprint mode (Create · Studio slice 4, 2026-12-01 — handoff/studio README section 9; Bartolic: "implement that too
// instead of old blueprint mode"). One blueprint on many reels with one character: a batch. No feed: the blueprint is
// the page, read top to bottom.
//   - The line under the bar: Image | Video | Blueprint · the blueprint pick · the batch pick (New batch; this
//     blueprint's batches by count and date, with where each waits). The view control (− + · sound) sits on that line,
//     right, as in the Studio.
//   - A new batch: the Reels row first (the + cell opens the library sheet: Trending, Saved, upload; drop video files;
//     drag to reorder; × removes; the character pick in its header).
//   - Steps you check are rows (the step, its model, "8 of 10 OK", OK all, Run), a 9:16 tile per reel; the steps that
//     run by themselves are chips between the rows (a green tick when done for every reel). Every reel is a column: the
//     same place in every row. A step not reached yet is a slim dashed line with its price; the next one is solid.
//   - The black button sits on the next step to run: "Run for N · $X" (the steps before it and the step, for every reel
//     OK'd so far). Nothing paid runs without a press. A tile's tick is the OK; OK all in the header.
// The logic is src/lib/blueprintMode (spec.ts, view.ts, golden: npm run blueprint-mode:golden); the state is
// useBlueprintMode.ts. Slice 5 adds the lightbox as the check, the magnifying glass and the Blueprints dialog.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { BLUEPRINTS, pressSteps, stopOf, type BlueprintSpec, type CheckGroup, type ChipIcon } from "@/lib/blueprintMode/spec";
import { rowWords, stepsUsd, type BatchSummary, type ChipView, type RowView, type Tile } from "@/lib/blueprintMode/view";
import { herPictures, missingFor, missingShort, missingWords, pictureInputs } from "@/lib/blueprintMode/pictures";
import { characterAvatar } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { posterUrlOf } from "@/lib/poster";
import { useIsPhone } from "@/lib/useIsPhone";
import { kindOfUrl, type StudioPic } from "@/lib/studio/play";
import { ROW_H, ROW_H_PHONE } from "@/components/feed/feedItems";
import Lightbox from "@/components/lightbox/Lightbox";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import AnchoredPop from "@/components/ui/AnchoredPop";
import VideoStill from "@/components/ui/VideoStill";
import { DropHint, useMediaDrop } from "@/components/ui/useMediaDrop";
import { useReorder } from "@/components/ui/useReorder";
import { SoundTool, VT_COPY, VT_ICON, VtButton, VtDivider, ViewToolsView, useViewTools } from "@/components/shell/ViewTools";
import { Icon, clock } from "@/components/blueprints/bits";
import PickSheet from "@/components/studio/play/PickSheet";
import { money } from "@/components/studio/play/shared";
import StudioKinds from "@/components/studio/create/StudioKinds";
import { markOf } from "@/components/studio/create/helper/LlmMenu";
import { useBlueprintMode, type BlueprintModeState, type DraftReel } from "./useBlueprintMode";

export const BLUEPRINT_COPY = {
  batch: "Batch",
  newBatch: "New batch",
  reels: "Reels",
  character: "Character",
  addReels: "Add reels: Trending, Saved, or drop video files here.",
  reelsOnly: "Reels only: a blueprint's batch takes videos.",
  okAll: "OK all",
  run: (n: number) => `Run for ${n}`,
  starting: "Starting…",
  each: (usd: number) => `${price(usd)} each`,
  about: (usd: number) => `≈ ${price(usd)} each`,
  pickHer: "Pick a character first.",
  waiting: "Waiting",
  leaveOut: "Leave this reel out",
  leaveSure: "Leave out?",
  remove: "Take this reel out",
  auto: "Runs by itself, before the next step.",
  noBatch: "No batch with that id.",
  copying: (n: number) => `Copying ${n} ${n === 1 ? "reel" : "reels"} to our storage…`,
  reading: "Reading the batch…",
  batchLine: (n: number, at: string) => `${n} ${n === 1 ? "reel" : "reels"} · ${at}`,
  herPictures: (name: string) => `${name}'s pictures`,
  sends: "What this blueprint sends of her, and at which step.",
  missing: "missing",
  addOnHerPage: "Add on her page",
  waits: (s: BatchSummary) =>
    [...s.waits.map((w) => `${w.n} at ${w.label}`), ...(s.running ? [`${s.running} running`] : []), ...(!s.waits.length && !s.running ? [s.status === "done" ? "Done" : s.status] : [])].join(" · "),
} as const;

/** a price as the rows say it: cents from 10 cents up, a tenth of a cent below */
const price = (usd: number) => (usd >= 0.1 ? `$${usd.toFixed(2)}` : money(usd));
const SIZE_KEY = "blueprint-mode:size";
const SIZE_DEFAULT = 2;

const dayOf = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "");
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

const P = { width: 12, height: 12, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
/** the chips' marks (the handoff's round 12) */
const CHIP_ICON: Record<ChipIcon | "ok", ReactNode> = {
  read: <svg {...P}><path d="M8 2.2l1.4 3.4 3.4 1.4-3.4 1.4L8 11.8 6.6 8.4 3.2 7l3.4-1.4z" /></svg>,
  spark: <svg {...P}><path d="M8 2.2l1.4 3.4 3.4 1.4-3.4 1.4L8 11.8 6.6 8.4 3.2 7l3.4-1.4z" /></svg>,
  clip: <svg {...P}><rect x="2" y="4.5" width="12" height="7" rx="1.2" /><path d="M5 4.5v7M11 4.5v7" /></svg>,
  depth: <svg {...P}><circle cx="8" cy="8" r="5.5" /><path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor" /></svg>,
  export: <svg {...P}><rect x="2" y="3" width="12" height="10" rx="1.2" /><path d="M5 3v10M8 3v10M11 3v10" /></svg>,
  ok: <svg {...P} strokeWidth={1.8}><path d="M3.5 8.5l3 3 6-7" /></svg>,
};
const BLUEPRINT_ICON = (
  <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="2" y="2.5" width="4.5" height="4.5" rx="1" />
    <rect x="9.5" y="9" width="4.5" height="4.5" rx="1" />
    <path d="M6.5 4.75h2.75a1.5 1.5 0 0 1 1.5 1.5V9" />
  </svg>
);

export default function BlueprintMode() {
  const m = useBlueprintMode();
  const phone = useIsPhone();
  const [size, setSize] = useState(SIZE_DEFAULT);
  useEffect(() => {
    try {
      const v = Number(window.localStorage.getItem(SIZE_KEY));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- a one-time read of localStorage, after mount
      if (Number.isInteger(v) && v >= 0 && v <= 4 && window.localStorage.getItem(SIZE_KEY) !== null) setSize(v);
    } catch {
      /* no storage */
    }
  }, []);
  const resize = useCallback((v: number) => {
    const n = Math.max(0, Math.min(4, v));
    setSize(n);
    try {
      window.localStorage.setItem(SIZE_KEY, String(n));
    } catch {
      /* no storage */
    }
  }, []);
  useViewTools(
    <ViewToolsView phone={phone}>
      {!phone && (
        <>
          <VtButton d={VT_ICON.minus} size={15} sw={2} label={VT_COPY.smaller} off={size <= 0} onClick={() => resize(size - 1)} tool="smaller" />
          <VtButton d={VT_ICON.plus} size={15} sw={2} label={VT_COPY.bigger} off={size >= 4} onClick={() => resize(size + 1)} tool="bigger" />
          <VtDivider />
        </>
      )}
      <SoundTool phone={phone} />
    </ViewToolsView>,
  );
  // a tile at least this wide; the columns share the page's width (12 at 1440 on the middle size), 9:16 each
  const h = (phone ? ROW_H_PHONE : ROW_H)[size];
  const w = Math.floor((h * 9) / 16) - 2;

  // the library sheet (the Reels row's + cell) and a tile seen big
  const [sheet, setSheet] = useState(false);
  const [lb, setLb] = useState<{ check: string; key: string } | null>(null);
  const draftUrls = useMemo(() => new Set(m.draft?.reels.map((r) => r.url) ?? []), [m.draft]);
  const toDraft = useCallback((ps: readonly StudioPic[]) => ps.filter((p) => p.kind === "video").map((p): DraftReel => ({ url: p.url, label: p.label, from: p.from, seconds: null })), []);

  const rows = useMemo(() => (m.view?.items ?? []).filter((i): i is RowView => i.type === "check"), [m.view]);
  const lbItems = useMemo<LbItem[]>(() => {
    const row = rows.find((r) => r.check.key === lb?.check);
    if (!row) return [];
    return row.tiles
      .filter((t) => t.url && (t.state === "ready" || t.state === "ok" || t.state === "out"))
      .map((t) => {
        const video = row.check.kind === "video";
        return {
          key: t.reel, url: t.url as string, video, ar: 9 / 16, ratio: "9:16", id: `Reel ${t.index + 1}`, name: `${row.check.label} · reel ${t.index + 1}`, sub: t.label,
          seconds: 0, sources: [], info: [{ label: "Reel", value: t.label || `#${t.index + 1}` }, { label: "State", value: t.state === "ok" ? "OK" : t.state === "out" ? "Left out" : "To check" }],
          file: { type: video ? "MP4" : "PNG", bytes: null }, link: null, thumb: video ? (posterUrlOf(t.url) ?? t.url) : t.url,
        };
      });
  }, [rows, lb?.check]);

  // the items, with the chips that follow each other on one line
  const lines = useMemo(() => {
    const out: (RowView | ChipView[])[] = [];
    for (const it of m.view?.items ?? []) {
      if (it.type === "check") out.push(it);
      else if (Array.isArray(out.at(-1))) (out.at(-1) as ChipView[]).push(it);
      else out.push([it]);
    }
    return out;
  }, [m.view]);

  const draft = !m.batchId;
  return (
    <div className="bm-root" style={{ ["--bm-w" as string]: `${w}px` }} data-testid="blueprint-mode" data-size={size}>
      <div className="bm-row" data-bm-row>
        <StudioKinds on="blueprint" />
        <BlueprintPick spec={m.spec} />
        <BatchPick m={m} />
        <span className="sp" />
      </div>
      <div className="bm-scroll" data-flush="1">
        {draft ? <ReelsRow m={m} onAdd={() => setSheet(true)} toDraft={toDraft} /> : null}
        {draft && m.copying ? <div className="bm-note">{BLUEPRINT_COPY.copying(m.copying)}</div> : null}
        {!draft && m.batch ? <HerPictures m={m} /> : null}
        {m.batchId && !m.batch ? <div className="bm-note">{m.missing ? <>{BLUEPRINT_COPY.noBatch} <button type="button" className="bm-lnk" onClick={() => m.openBatch(null)}>{BLUEPRINT_COPY.newBatch}</button></> : BLUEPRINT_COPY.reading}</div> : null}
        {m.view
          ? lines.map((l) =>
              Array.isArray(l) ? (
                <div key={l.map((c) => c.chip.key).join("+")} className="bm-auto">
                  {l.map((c) => (
                    <Chip key={c.chip.key} c={c} draft={draft} />
                  ))}
                </div>
              ) : (
                <CheckRow key={l.check.key} r={l} m={m} onOpen={(key) => setLb({ check: l.check.key, key })} />
              ),
            )
          : null}
      </div>
      <Lightbox items={lbItems} openKey={lb?.key ?? null} onOpen={(key) => setLb(key && lb ? { check: lb.check, key } : null)} />
      {sheet && m.draft ? (
        <PickSheet
          start="trending"
          reel={null}
          characters={m.characters}
          characterId={m.characterId}
          agencyName={m.character?.agency_names?.[0] ?? null}
          takesVideo
          has={(url) => draftUrls.has(url)}
          onToggle={(p) => (draftUrls.has(p.url) ? m.removeReel(p.url) : m.addReels(toDraft([p])))}
          onAdd={(p) => m.addReels(toDraft([p]))}
          onDropped={(ps) => m.addReels(toDraft(ps))}
          onClose={() => setSheet(false)}
        />
      ) : null}
    </div>
  );
}

// ── the line under the bar ──

function BlueprintPick({ spec }: { spec: BlueprintSpec }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button ref={btn} type="button" className="bm-fld" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-bm-blueprint>
        {BLUEPRINT_ICON}
        <span className="v">{spec.name}</span>
        {Icon.chevron(12)}
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} className="hb-pop bm-pop" role="menu" label="Blueprints">
        <div className="hb-list">
          {BLUEPRINTS.map((b) => (
            <Link key={b.id} role="menuitemradio" aria-checked={b.id === spec.id} className={`hb-row bm-prow${b.id === spec.id ? " on" : ""}`} href={`?blueprint=${b.id}`} onClick={() => setOpen(false)}>
              <span className="ck">{b.id === spec.id ? Icon.check(12) : null}</span>
              <span className="bm-pt">
                <span className="nm">{b.name}</span>
                <span className="ln">{b.line}</span>
                <span className="nd">{b.needs.map((n, i) => `${i + 1} ${n}`).join(" · ")}</span>
              </span>
            </Link>
          ))}
        </div>
      </AnchoredPop>
    </>
  );
}

function BatchPick({ m }: { m: BlueprintModeState }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const cur = m.batches?.find((b) => b.id === m.batchId) ?? null;
  const label = !m.batchId ? BLUEPRINT_COPY.newBatch : m.batch ? BLUEPRINT_COPY.batchLine(m.batch.reels.length, dayOf(m.batch.createdAt)) : cur ? BLUEPRINT_COPY.batchLine(cur.reels, dayOf(cur.createdAt)) : "…";
  const pick = (id: string | null) => {
    setOpen(false);
    m.openBatch(id);
  };
  return (
    <>
      <button ref={btn} type="button" className="bm-fld" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-bm-batch>
        <span className="k">{BLUEPRINT_COPY.batch}</span>
        <span className="v">{label}</span>
        {Icon.chevron(12)}
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} className="hb-pop bm-pop" role="menu" label="Batches">
        <div className="hb-list">
          <button type="button" role="menuitemradio" aria-checked={!m.batchId} className={`hb-row${!m.batchId ? " on" : ""}`} onClick={() => pick(null)}>
            <span className="ck">{!m.batchId ? Icon.check(12) : Icon.plus(12)}</span>
            <span className="nm">{BLUEPRINT_COPY.newBatch}</span>
          </button>
          {(m.batches ?? []).map((b) => (
            <button key={b.id} type="button" role="menuitemradio" aria-checked={b.id === m.batchId} className={`hb-row bm-brow${b.id === m.batchId ? " on" : ""}`} onClick={() => pick(b.id)} data-bm-batch-id={b.id}>
              <span className="ck">{b.id === m.batchId ? Icon.check(12) : null}</span>
              <span className="nm">{BLUEPRINT_COPY.batchLine(b.reels, `${dayOf(b.createdAt)}, ${timeOf(b.createdAt)}`)}</span>
              <span className="tk">{BLUEPRINT_COPY.waits(b)}</span>
            </button>
          ))}
        </div>
      </AnchoredPop>
    </>
  );
}

// ── the Reels row (a new batch) ──

function ReelsRow({ m, onAdd, toDraft }: { m: BlueprintModeState; onAdd: () => void; toDraft: (ps: readonly StudioPic[]) => DraftReel[] }) {
  const reels = m.draft?.reels ?? [];
  const drop = useMediaDrop({ accept: "media", onPics: (ps) => m.addReels(toDraft(ps)) });
  const order = useReorder(m.moveReel);
  const [secs, setSecs] = useState<Record<string, number>>({});
  return (
    <section className="bm-band" data-bm-reels>
      <div className="bm-bh">
        <span className="nm">{BLUEPRINT_COPY.reels}</span>
        <span className="n">{reels.length || ""}</span>
        <span className="sp" />
        <span className="k">{BLUEPRINT_COPY.character}</span>
        <CharacterPick m={m} />
      </div>
      <div className={`bm-grid${drop.over ? " over" : ""}`} {...drop.bind}>
        {reels.map((r, i) => (
          <div
            key={r.url}
            className={`bm-tile st-reel${order.dragging === i ? " drag" : ""}${order.target === i && order.dragging !== i ? " tgt" : ""}`}
            title={r.from || r.label}
            {...order.itemProps(i)}
            data-bm-reel={i}
          >
            {kindOfUrl(r.url) === "video" ? (
              <VideoStill src={r.url} poster={posterUrlOf(r.url)} className="bm-media" onDuration={(s) => setSecs((x) => (x[r.url] === s ? x : { ...x, [r.url]: s }))} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="bm-media" src={thumbUrl(r.url, 400)} onError={thumbFallback} alt="" />
            )}
            {secs[r.url] ? <span className="dur">{clock(secs[r.url])}</span> : null}
            <button type="button" className="bm-x" aria-label={BLUEPRINT_COPY.remove} title={BLUEPRINT_COPY.remove} onClick={() => m.removeReel(r.url)}>
              {Icon.x(10)}
            </button>
          </div>
        ))}
        <button type="button" className="bm-tile bm-add" onClick={onAdd} aria-label="Add reels" data-bm-add>
          {Icon.plus(18)}
          {!reels.length ? <span className="t">{BLUEPRINT_COPY.addReels}</span> : null}
        </button>
        {drop.over || drop.busy ? <DropHint drop={drop} /> : null}
      </div>
      <HerPictures m={m} />
      {m.error?.at === "reels" ? <div className="bm-err">{m.error.text}</div> : null}
    </section>
  );
}

/** her pictures the blueprint sends: each with where it is needed; a missing one dashed, with a link to her page */
function HerPictures({ m }: { m: BlueprintModeState }) {
  const c = m.character;
  if (!c) return null;
  const pics = herPictures(m.spec, c);
  if (!pics.length) return null;
  const gone = pics.some((p) => !p.urls.length);
  return (
    <div className={`bm-her${gone ? " gone" : ""}`} title={BLUEPRINT_COPY.sends} data-bm-her>
      <span className="k">{BLUEPRINT_COPY.herPictures(c.name)}</span>
      {pics.map((p) => (
        <span key={p.need.key} className={`pc${p.urls.length ? "" : " no"}`} title={p.need.why} data-bm-pic={p.need.key} data-have={p.urls.length ? "1" : "0"}>
          {p.urls.length ? (
            p.urls.slice(0, 2).map((u) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={u} className="th" src={thumbUrl(u, 64)} onError={thumbFallback} alt="" />
            ))
          ) : (
            <span className="th" />
          )}
          <span className="tx">
            <span className="a">
              {p.need.label}
              {p.urls.length > 2 ? ` ×${p.urls.length}` : ""}
            </span>
            <span className="b">{p.urls.length ? [p.from, p.at].filter(Boolean).join(" · ") : `${BLUEPRINT_COPY.missing} · ${p.at ?? ""}`}</span>
          </span>
        </span>
      ))}
      {gone ? (
        <Link className="bm-lnk" href={`/characters/${c.id}`} data-bm-her-add>
          {BLUEPRINT_COPY.addOnHerPage}
        </Link>
      ) : null}
    </div>
  );
}

function CharacterPick({ m }: { m: BlueprintModeState }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const c = m.character;
  const avatar = c ? characterAvatar(c) : null;
  return (
    <>
      <button ref={btn} type="button" className="bm-fld sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-bm-character>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {avatar ? <img className="av" src={thumbUrl(avatar, 64)} onError={thumbFallback} alt="" /> : null}
        <span className="v">{c?.name ?? BLUEPRINT_COPY.pickHer}</span>
        {Icon.chevron(11)}
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} align="right" className="hb-pop bm-pop" role="menu" label="Character">
        <div className="hb-list">
          {(m.characters ?? []).map((x) => {
            const a = characterAvatar(x);
            return (
              <button key={x.id} type="button" role="menuitemradio" aria-checked={x.id === m.characterId} className={`hb-row${x.id === m.characterId ? " on" : ""}`} onClick={() => { m.setCharacter(x.id); setOpen(false); }}>
                <span className="ck">{x.id === m.characterId ? Icon.check(12) : null}</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {a ? <img className="av" src={thumbUrl(a, 64)} onError={thumbFallback} alt="" /> : <span className="av" />}
                <span className="nm">{x.name}</span>
              </button>
            );
          })}
        </div>
      </AnchoredPop>
    </>
  );
}

// ── the steps ──

function Chip({ c, draft }: { c: ChipView; draft: boolean }) {
  const all = c.of > 0 && c.done === c.of;
  const state = all ? "ok" : c.running ? "run" : c.done ? "some" : "wait";
  return (
    <span className={`bm-chip ${state}`} title={`${BLUEPRINT_COPY.auto}${!draft && c.of ? ` Done for ${c.done} of ${c.of}.` : ""}`} data-bm-chip={c.chip.key} data-state={state}>
      <span className="i">{all ? CHIP_ICON.ok : CHIP_ICON[c.chip.icon]}</span>
      {c.chip.label}
      {state === "run" || state === "some" ? <span className="n">{c.done}/{c.of}</span> : null}
    </span>
  );
}

function Model({ c }: { c: CheckGroup }) {
  if (!c.model) return null;
  return (
    <span className="bm-mdl" title={c.model.id}>
      <span className="hb-mk">{markOf(c.model.name)}</span>
      {c.model.name}
    </span>
  );
}

/** her pictures this check's press sends that she has none of (nothing missing while her list is still loading) */
function missingOf(m: BlueprintModeState, check: string) {
  return m.character ? missingFor(m.spec, check, pictureInputs(m.spec, m.character)) : [];
}

function RunButton({ r, m, next }: { r: RowView; m: BlueprintModeState; next: boolean }) {
  const n = r.run.reels.length;
  if (!n) return null;
  const her = !!m.batchId || !!m.characterId;
  const miss = missingOf(m, r.check.key);
  const off = !!m.busy || !her || miss.length > 0;
  return (
    <button
      type="button"
      className={`bm-run${next ? " on" : ""}`}
      aria-disabled={off || undefined}
      title={!her ? BLUEPRINT_COPY.pickHer : miss.length && m.character ? missingWords(m.character.name, r.check.label, miss) : undefined}
      onClick={off ? undefined : () => void m.press(r.check.key)}
      data-bm-run={r.check.key}
    >
      {m.busy === r.check.key ? BLUEPRINT_COPY.starting : BLUEPRINT_COPY.run(n)}
      <span className="pr">{price(r.run.usd)}</span>
    </button>
  );
}

/** "Needs her expressions picture" where a step's Run sits, while she has none of a picture it sends */
function MissNote({ r, m }: { r: RowView; m: BlueprintModeState }) {
  const miss = missingOf(m, r.check.key);
  if (!miss.length || !m.character) return null;
  return (
    <span className="bm-miss" title={missingWords(m.character.name, r.check.label, miss)} data-bm-miss={r.check.key}>
      {missingShort(miss)}
      {" · "}
      <Link href={`/characters/${m.character.id}`}>{BLUEPRINT_COPY.addOnHerPage}</Link>
    </span>
  );
}

/** a check's price for one reel, as the slot says it ("$0.11 each"; the video "≈ $0.57 each · 480p") */
function Each({ r, m }: { r: RowView; m: BlueprintModeState }) {
  const usd = stepsUsd(m.batch?.stepUsd ?? {}, pressSteps(m.spec, r.check.key));
  const video = r.check.kind === "video";
  const res = m.spec.settings.find((s) => s.key === "resolution");
  const value = m.batch?.settings.resolution ?? res?.default ?? "";
  return (
    <span className="bm-each">
      {usd > 0 ? (video ? BLUEPRINT_COPY.about(usd) : BLUEPRINT_COPY.each(usd)) : null}
      {video && res ? (
        <>
          {" · "}
          {!m.batchId ? (
            <button type="button" className="bm-set" title={`${res.label}: ${res.options.join(" or ")}`} onClick={() => m.setSetting(res.key, res.options[(res.options.indexOf(value) + 1) % res.options.length])} data-bm-setting={res.key}>
              {value}
            </button>
          ) : (
            value
          )}
        </>
      ) : null}
    </span>
  );
}

function CheckRow({ r, m, onOpen }: { r: RowView; m: BlueprintModeState; onOpen: (reel: string) => void }) {
  const next = m.view?.next === r.check.key;
  const err = m.error?.at === r.check.key ? <div className="bm-err">{m.error.text}</div> : null;
  if (!r.started) {
    return (
      <>
        <div className={`bm-slot${next ? " next" : ""}`} data-bm-check={r.check.key} data-started="0">
          <span className="nm">{r.check.label}</span>
          <Model c={r.check} />
          <span className="sp" />
          <MissNote r={r} m={m} />
          {next ? null : <Each r={r} m={m} />}
          <RunButton r={r} m={m} next={next} />
        </div>
        {err}
      </>
    );
  }
  const ready = r.tiles.filter((t) => t.state === "ready").map((t) => t.reel);
  return (
    <section className="bm-band" data-bm-check={r.check.key} data-started="1">
      <div className="bm-bh">
        <span className="nm">{r.check.label}</span>
        <Model c={r.check} />
        <span className="st">
          {r.done ? <span className="okd">{CHIP_ICON.ok}</span> : null}
          {rowWords(r)}
        </span>
        <span className="sp" />
        {ready.length && !r.done ? (
          <button type="button" className="bm-btn" onClick={() => void m.ok(r.check.key, ready, true)} data-bm-okall={r.check.key}>
            {BLUEPRINT_COPY.okAll}
          </button>
        ) : null}
        {r.run.reels.length ? <MissNote r={r} m={m} /> : null}
        <RunButton r={r} m={m} next={next} />
      </div>
      {err}
      <div className="bm-grid">
        {r.tiles.map((t) => (
          <TileView key={t.reel} t={t} r={r} m={m} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}

function TileView({ t, r, m, onOpen }: { t: Tile; r: RowView; m: BlueprintModeState; onOpen: (reel: string) => void }) {
  const [arm, setArm] = useState(false);
  const video = r.check.kind === "video";
  const media = t.url ? (
    video ? (
      <VideoStill src={t.url} poster={posterUrlOf(t.url)} className="bm-media" />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element
      <img className="bm-media" src={thumbUrl(t.url, 400)} onError={thumbFallback} alt="" loading="lazy" />
    )
  ) : null;
  const canOpen = !!t.url && (t.state === "ready" || t.state === "ok" || t.state === "out");
  const tickable = (t.state === "ready" || t.state === "ok") && !r.done;
  const reel = m.batch?.reels.find((x) => x.id === t.reel);
  // leave out: on the row the reel waits at (its tile there), not on the rows it has passed
  const canLeave = !!reel && reel.status === "paused" && reel.stopAfter === stopOf(r.check) && (t.state === "ready" || t.state === "ok");
  return (
    <div className={`bm-tile st-${t.state}`} title={t.error ?? t.label} onMouseLeave={() => setArm(false)} data-bm-tile={t.index} data-state={t.state}>
      {media}
      {canOpen ? <button type="button" className="bm-lk" aria-label={`Reel ${t.index + 1}: see it big`} onClick={() => onOpen(t.reel)} /> : null}
      {tickable ? (
        <button
          type="button"
          className={`bm-ck${t.state === "ok" ? "" : " no"}`}
          role="checkbox"
          aria-checked={t.state === "ok"}
          aria-label={`OK reel ${t.index + 1}`}
          onClick={() => void m.ok(r.check.key, [t.reel], t.state !== "ok")}
          data-bm-tick
        >
          {t.state === "ok" ? Icon.check(12) : null}
        </button>
      ) : null}
      {canLeave ? (
        <button type="button" className={`bm-out${arm ? " arm" : ""}`} title={BLUEPRINT_COPY.leaveOut} aria-label={BLUEPRINT_COPY.leaveOut} onClick={() => (arm ? void m.leaveOut(t.reel, r.check.key) : setArm(true))}>
          {arm ? BLUEPRINT_COPY.leaveSure : Icon.x(10)}
        </button>
      ) : null}
      {t.state === "running" ? (
        <span className="bm-doing">
          <span className="t">{t.doing}…</span>
          <span className="bar" />
        </span>
      ) : null}
      {t.state === "failed" ? <span className="bm-fail">{t.error}</span> : null}
    </div>
  );
}
