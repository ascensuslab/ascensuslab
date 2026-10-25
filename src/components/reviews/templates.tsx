"use client";

// The five opened templates' boards (Hairline A1, 2026-10-12 — round 7 CHANGES §5 Plan / Sources, §6 Results / Compare /
// Custom + "Blocks and choice controls"; the phone package CHANGES §3). Every template = columns by decision (to-do ·
// yes · no at 2fr / 3fr / 1fr; marking moves the card; pressing the pressed button clears it = undo; "no" stays visible,
// grey) except Custom (rows: a rank has no yes / no). Per item, always (the Agent brief §4.3): Copy id (the mono id),
// open the media big (the Panel lightbox), a note back to the agent. Pure on the review + the handlers: ReviewPage wires
// them (the golden renders these).
import { useState, type ReactNode } from "react";
import { Icon, isVideo, Media, useCopy } from "@/components/reviews/parts";
import VideoStill from "@/components/ui/VideoStill";
import Segmented from "@/components/shell/Segmented";
import {
  approx,
  BULK_LABEL,
  bulkYes,
  CLEAR_RANKING,
  clock,
  columnOf,
  columnsOf,
  countsOf,
  DECISION_COLUMNS,
  effectiveOutfit,
  keepsFailing,
  MARK_FILTERS,
  MARK_WORDS,
  markLine,
  markOf,
  noAria,
  outfitOptions,
  placeOf,
  planEstimate,
  pressPick,
  pressRank,
  pressSide,
  pressMark,
  pressYesNo,
  REVIEW_COPY,
  resultsColumns,
  SOURCES_FILTERS,
  SOURCES_STATE,
  splitLabel,
  viewsWord,
  yesAria,
  YES_NO,
  type DecisionColumnKey,
} from "@/lib/reviews/logic";
import { MARKS, type CompareItem, type CustomItem, type ItemDecision, type MarkWord, type PlanItem, type ResultOutput, type ResultsItem, type ReviewRow, type SourcesItem } from "@/lib/reviews/types";

export type TemplateProps = {
  r: ReviewRow;
  locked: boolean;
  phone: boolean;
  /** the phone's one decision column (Sources: the filter on both — todo = All) */
  col: DecisionColumnKey;
  /** Sources' desktop filter sets it (U10) */
  setCol?: (k: DecisionColumnKey) => void;
  mark: (items: Record<string, ItemDecision | null>) => void;
  openBig: (key: string) => void;
  /** a plan's folder tile → the Library (U5's openLibrary) */
  pickOutfit?: (it: PlanItem) => void;
  /** pictures picked in the Library that the agent did not offer (id → url) */
  extraOutfits?: Record<string, { url: string; name: string }>;
};

const dec = (r: ReviewRow, k: string): ItemDecision => r.decisions.items?.[k] ?? {};

// ── the shared blocks ─────────────────────────────────────────────────────────────────────────────────────────────
/** The yes / no pair (CHANGES §5 "Yes / no pair"): tick 13 / × 11, stroke 2.6; on = filled (yes) / --m-sel (no — not red). */
export function YesNo({ kind, d, what, onPress, phone }: { kind: "plan" | "sources" | "results"; d: ItemDecision; what: string; onPress: (w: "yes" | "no") => void; phone: boolean }) {
  const col = columnOf(kind, d);
  const w = YES_NO[kind];
  return (
    <span className="rv-yn">
      <button type="button" className="yes" aria-pressed={col === "yes"} title={w.yesTitle} aria-label={yesAria(kind, what)} onClick={() => onPress("yes")}>
        {Icon.tick(phone ? 16 : 13, phone ? 2.4 : 2.6)}
      </button>
      <button type="button" className="no" aria-pressed={col === "no"} title={w.noTitle} aria-label={noAria(kind, what)} onClick={() => onPress("no")}>
        {Icon.cross(phone ? 14 : 11, phone ? 2.4 : 2.6)}
      </button>
    </span>
  );
}

/** Copy id: the item's mono id, "Copied" for 1.4 s. */
export function CopyId({ id }: { id: string }) {
  const [copied, copy] = useCopy();
  if (!id) return null;
  return (
    <button type="button" className="rv-id" title={REVIEW_COPY.copyId} aria-label={`${REVIEW_COPY.copyId} ${id}`} onClick={() => copy(id, id)}>
      {copied ? REVIEW_COPY.copied : id}
    </button>
  );
}

/** The note field / line under a card. */
export function NoteField({ d, onSave, locked, open }: { d: ItemDecision; onSave: (note: string) => void; locked: boolean; open: boolean }) {
  const [text, setText] = useState(d.note ?? "");
  if (!open) return d.note ? <div className="rv-notetext">{d.note}</div> : null;
  return (
    <div className="rv-extra">
      <textarea className="rv-note" placeholder={REVIEW_COPY.noteToAgent} aria-label={REVIEW_COPY.noteToAgent} value={text} readOnly={locked}
        onChange={(e) => setText(e.target.value)} onBlur={() => text !== (d.note ?? "") && onSave(text)} data-note />
    </div>
  );
}

/** a card's note: closed (the note shows as a line when there is one) / open (the field) */
function useNote() {
  return useState(false);
}

function Column({ k, label, count, right, children, empty, gridCols }: { k: DecisionColumnKey; label: string; count: number; right?: ReactNode; children: ReactNode; empty: string | null; gridCols: number }) {
  return (
    <section className={`rv-col ${k}`} aria-label={label} data-col={k}>
      <div className="rv-ch"><b>{label}</b><span className="n">{count}</span>{right}</div>
      <div className="rv-cb">
        {empty ? <div className="rv-empty">{empty}</div> : <div className="rv-grid" style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0,1fr))` }}>{children}</div>}
      </div>
    </section>
  );
}

/** The phone's one column: the bulk line, then the cards (one per row; Sources two across). */
function PhoneColumn({ bulk, children, empty, two = false }: { bulk?: ReactNode; children: ReactNode; empty: string | null; two?: boolean }) {
  return (
    <>
      {bulk && <div className="rv-pbulk">{bulk}</div>}
      {empty ? <div className="rv-empty">{empty}</div> : <div className={`rv-pcards${two ? " two" : ""}`}>{children}</div>}
    </>
  );
}

// ── Plan (CHANGES §5 "Plan — opened, board by decision") ──────────────────────────────────────────────────────────
function PlanCard({ it, p }: { it: PlanItem; p: TemplateProps }) {
  const d = dec(p.r, it.key);
  const col = columnOf("plan", d);
  const no = col === "no";
  const { id } = splitLabel(it.label);
  const place = placeOf(it.label);
  const of = effectiveOutfit(it, d);
  const ofUrl = of ? of.url || p.extraOutfits?.[of.id]?.url || "" : "";
  const options = outfitOptions(it);
  const [noteOpen, setNoteOpen] = useNote();
  const [promptOpen, setPromptOpen] = useState(false);
  const set = (next: ItemDecision) => !p.locked && p.mark({ [it.key]: next });
  const pickOutfit = (oid: string | null) => {
    if (p.locked) return;
    set(oid ? { ...d, outfit: oid, keep_own_clothes: false } : { ...d, outfit: null, keep_own_clothes: true });
  };
  const refs = it.references ? (["face", "body", "expressions"] as const).flatMap((k) => (it.references?.[k] ? [{ k, ...it.references[k]! }] : [])) : [];
  return (
    <div className="rv-card" data-item={it.key} data-col={col}>
      <div className={`rv-pair${no ? " rv-no" : ""}`}>
        <div className={`rv-media big${p.r.status === "queued" && col === "yes" ? " run" : ""}`} title={place} onClick={() => p.openBig(`${it.key}:source`)} role="button" aria-label={REVIEW_COPY.openBig(id)}>
          <Media url={it.source.url} poster={it.source.poster} alt={`Clip ${place}`} />
          <span className="rv-grad" />
          {it.flag && <span className="rv-flag">{it.flag}</span>}
          {clock(it.source.seconds) && <span className="rv-len">{clock(it.source.seconds)}</span>}
        </div>
        <div className="rv-media">
          {ofUrl ? (
            <Media url={ofUrl} alt={of!.name} />
          ) : !of && it.companion ? (
            <Media url={it.companion.url} alt={it.companion.label} />
          ) : (
            <span className="rv-own">{Icon.hanger(p.phone ? 24 : 22, p.phone ? 1.7 : 1.6)}Own clothes</span>
          )}
        </div>
      </div>
      <div className={`rv-outfits${no ? " rv-no" : ""}`} role="radiogroup" aria-label={`Outfit for ${place}`}>
        {options.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={of?.id === o.id} className="o" title={o.name} aria-label={o.name} onClick={() => pickOutfit(o.id)}>
            <Media url={o.url} alt={o.name} width={200} />
          </button>
        ))}
        {of && !options.some((o) => o.id === of.id) && (
          <button type="button" role="radio" aria-checked className="o" title={of.name} aria-label={of.name}>
            {ofUrl ? <Media url={ofUrl} alt={of.name} width={200} /> : null}
          </button>
        )}
        <button type="button" role="radio" aria-checked={!of} className="o own" title="Own clothes" aria-label="Own clothes" onClick={() => pickOutfit(null)}>
          {Icon.hanger(p.phone ? 16 : 14, 1.8)}
        </button>
        <button type="button" className="lib" title="More from the Library" aria-label="Pick from the Library" onClick={() => !p.locked && p.pickOutfit?.(it)} data-library>
          {Icon.folder(p.phone ? 16 : 14)}
        </button>
      </div>
      <div className="rv-line">
        <CopyId id={id} />
        <span className={`place${no ? " dim" : ""}`}>{place}</span>
        <span className="rv-yn" style={{ marginLeft: "auto" }}>
          <NoteToggleInline open={noteOpen} setOpen={setNoteOpen} has={!!d.note} locked={p.locked} />
        </span>
        <YesNo kind="plan" d={d} what={place} phone={p.phone} onPress={(w) => set(pressYesNo("plan", d, w))} />
      </div>
      {(it.reason || refs.length > 0 || it.prompt) && (
        <div className="rv-extra">
          {(refs.length > 0 || it.reason) && (
            <div className="rv-refs">
              {refs.map((x) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={x.k} src={x.url} alt={x.label ?? x.k} title={x.label ? `${x.k} · ${x.label}` : x.k} />
              ))}
              {it.reason && <span style={{ marginLeft: refs.length ? 4 : 0 }}>{it.reason}</span>}
            </div>
          )}
          {it.prompt && (
            <>
              <button type="button" className="rv-fold" aria-expanded={promptOpen} onClick={() => setPromptOpen((o) => !o)}>
                {promptOpen ? Icon.chevD(9) : Icon.chevR(9, 2.6)}Prompt
              </button>
              {promptOpen && <pre className="rv-prompt">{it.prompt}</pre>}
            </>
          )}
        </div>
      )}
      <NoteField d={d} open={noteOpen} locked={p.locked} onSave={(note) => p.mark({ [it.key]: { ...d, note: note || undefined } })} />
    </div>
  );
}
function NoteToggleInline({ open, setOpen, has, locked }: { open: boolean; setOpen: (f: (o: boolean) => boolean) => void; has: boolean; locked: boolean }) {
  return (
    <button type="button" className={`rv-mini${open || has ? " on" : ""}`} title={REVIEW_COPY.noteToAgent} aria-label={REVIEW_COPY.noteToAgent} aria-expanded={open}
      disabled={locked && !has} onClick={() => setOpen((o) => !o)} data-note-toggle>
      {Icon.note(13)}
    </button>
  );
}

export function PlanBoard(p: TemplateProps) {
  const items = p.r.items as PlanItem[];
  const cols = columnsOf("plan", items, p.r.decisions);
  const est = planEstimate(items, p.r.decisions);
  const words = DECISION_COLUMNS.plan;
  const bulk = !p.locked && cols.todo.length > 0 ? (
    <button type="button" className="rv-bulk" onClick={() => p.mark(bulkYes("plan", items, p.r.decisions))} data-bulk>{BULK_LABEL.plan}</button>
  ) : null;
  const fig = est && est > 0 ? <span className="fig">{approx(est)}</span> : null;
  const cards = (k: DecisionColumnKey) => cols[k].map((it) => <PlanCard key={it.key} it={it as PlanItem} p={p} />);
  if (p.phone) {
    const k = p.col;
    const pb = k === "todo" && bulk ? <button type="button" onClick={() => p.mark(bulkYes("plan", items, p.r.decisions))} data-bulk><span>{BULK_LABEL.plan}</span></button> : k === "yes" ? fig : null;
    return <PhoneColumn bulk={pb} empty={cols[k].length ? null : words.find((w) => w.key === k)!.empty}>{cards(k)}</PhoneColumn>;
  }
  return (
    <div className="rv-body">
      {words.map((w, i) => (
        <Column key={w.key} k={w.key} label={w.label} count={cols[w.key].length} gridCols={[2, 3, 1][i]}
          right={w.key === "todo" ? bulk : w.key === "yes" ? fig : null} empty={cols[w.key].length ? null : w.empty}>
          {cards(w.key)}
        </Column>
      ))}
    </div>
  );
}

// ── Sources (CHANGES §5 "Sources"; U10 2026-10-14 — Daniel: "I can't really see well here … the selection needs to be
// more visible, I should be able to play the videos"): ONE grid of every reel at full width, no columns (Fable's layout
// call on his screenshot) — tiles ≥ 280 px on the desktop (4 a row at 1440), 2 a row on the phone, 9:16, the real poster.
// A filter above it (All · Picked · Skipped) filters the same grid. Picking happens ON the tile (and in the lightbox):
// ✓ = Picked (a 2 px --m-ink ring + a 24 px ink disc with the check, the footer word "Picked"), ✕ = Skipped (the media
// at 55 % + a small ✕ disc); pressing again undoes. The clip plays muted on hover (desktop) or on a tap on its ▶ (the
// phone; a second tap pauses) — VideoStill's own player; a tap / click elsewhere on the media opens the lightbox.
function SourceTile({ it, p, characterName }: { it: SourcesItem; p: TemplateProps; characterName: string }) {
  const d = dec(p.r, it.key);
  const col = columnOf("sources", d);
  const { id } = splitLabel(it.label);
  const done = !!p.r.character_id && (it.done_for ?? []).includes(p.r.character_id);
  const [noteOpen, setNoteOpen] = useNote();
  const [hover, setHover] = useState(false);
  const [play, setPlay] = useState<"off" | "on" | "paused">("off");
  const video = isVideo(it.source.url);
  const handle = it.source.handle ? (it.source.handle.startsWith("@") ? it.source.handle : `@${it.source.handle}`) : null;
  const len = clock(it.source.seconds);
  const views = it.source.views != null && it.source.views !== "" ? viewsWord(it.source.views) : null;
  const insta = (it.source.platform ?? "instagram").toLowerCase().includes("insta");
  return (
    <div className={`rv-card rv-src ${col}`} data-item={it.key} data-col={col} data-picked={col === "yes" || undefined}>
      <div className="rv-media rv-reel" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
        {video ? (
          <VideoStill src={it.source.url} poster={it.source.poster} thumbWidth={400} hoverPlay playing={p.phone ? play !== "off" : hover} touchPlay={p.phone} paused={p.phone && play === "paused"} />
        ) : (
          <Media url={it.source.url} poster={it.source.poster} alt={`Reel ${id}`} />
        )}
        <span className="tg" /><span className="bg" />
        <span className="hd">{insta && Icon.insta(14, 1.8)}{handle && <b>{handle}</b>}</span>
        {done && <span className="rv-done" title={`Already made for ${characterName}`}>{Icon.tick(9, 3.2)}Done</span>}
        {it.flag && <span className="fl">{it.flag}</span>}
        {views && <span className="vw">{`${views} views`}</span>}
        <a href="#" className="rv-hit" title={REVIEW_COPY.openBig(id)} aria-label={REVIEW_COPY.openBig(id)} onClick={(e) => { e.preventDefault(); p.openBig(`${it.key}:source`); }} />
        {video && p.phone ? (
          <button type="button" className="rv-play" aria-label={`${play === "on" ? "Pause" : "Play"} ${id}`} aria-pressed={play === "on"} data-play
            onClick={() => setPlay((s) => (s === "on" ? "paused" : "on"))}>
            <span>{play === "on" ? Icon.pause(9) : Icon.play(9)}{len && <i>{len}</i>}</span>
          </button>
        ) : video ? (
          <span className="rv-play rest" aria-hidden="true"><span>{Icon.play(9)}{len && <i>{len}</i>}</span></span>
        ) : null}
        {col === "yes" && <span className="rv-pkd" aria-hidden="true">{Icon.tick(13, 3)}</span>}
        {col === "no" && <span className="rv-skd" aria-hidden="true">{Icon.cross(9, 3)}</span>}
      </div>
      <div className="rv-act-row">
        <CopyId id={id} />
        {SOURCES_STATE[col] && <span className={`rv-st ${col}`} data-state>{SOURCES_STATE[col]}</span>}
        <span style={{ marginLeft: "auto", display: "flex" }}><NoteToggleInline open={noteOpen} setOpen={setNoteOpen} has={!!d.note} locked={p.locked} /></span>
        <YesNo kind="sources" d={d} what={id} phone={p.phone} onPress={(w) => !p.locked && p.mark({ [it.key]: pressYesNo("sources", d, w) })} />
      </div>
      <NoteField d={d} open={noteOpen} locked={p.locked} onSave={(note) => p.mark({ [it.key]: { ...d, note: note || undefined } })} />
    </div>
  );
}

export function SourcesBoard(p: TemplateProps & { characterName: string }) {
  const items = p.r.items as SourcesItem[];
  const cols = columnsOf("sources", items, p.r.decisions);
  const shown = p.col === "todo" ? items : (cols[p.col] as SourcesItem[]);
  const empty = shown.length ? null : SOURCES_FILTERS.find((f) => f.key === p.col)!.empty;
  const doBulk = () => p.mark(bulkYes("sources", items, p.r.decisions));
  const canBulk = !p.locked && cols.todo.length > 0;
  const tiles = shown.map((it) => <SourceTile key={it.key} it={it} p={p} characterName={p.characterName} />);
  if (p.phone) {
    return (
      <PhoneColumn two bulk={p.col === "todo" && canBulk ? <button type="button" onClick={doBulk} data-bulk><span>{BULK_LABEL.sources}</span></button> : null} empty={empty}>
        {tiles}
      </PhoneColumn>
    );
  }
  return (
    <div className="rv-sbody" data-sources-grid>
      <div className="rv-sfilter">
        <Segmented label="Show" value={p.col} onChange={(k) => p.setCol?.(k as DecisionColumnKey)}
          items={sourcesSegments(p.r).map((s) => ({ key: s.key, label: s.label, count: s.count || undefined }))} />
        {canBulk && <button type="button" className="rv-bulk" onClick={doBulk} data-bulk>{BULK_LABEL.sources}</button>}
      </div>
      <div className="rv-sscroll">{empty ? <div className="rv-empty">{empty}</div> : <div className="rv-sgrid">{tiles}</div>}</div>
    </div>
  );
}

/** the Sources filter's segments with their counts (All = every reel) — the desktop filter and the phone's segments */
export function sourcesSegments(r: ReviewRow): { key: DecisionColumnKey; label: string; count: number }[] {
  const c = countsOf(r);
  return SOURCES_FILTERS.map((f) => ({ key: f.key, label: f.label, count: f.key === "todo" ? c.total : f.key === "yes" ? c.yes : c.no }));
}

// ── Results (CHANGES §6 "Results") ────────────────────────────────────────────────────────────────────────────────
function OutputCard({ it, o, p }: { it: ResultsItem; o: ResultOutput; p: TemplateProps }) {
  const d = dec(p.r, o.id);
  const failed = o.status === "failed";
  const col = failed ? "no" : columnOf("results", d);
  const [noteOpen, setNoteOpen] = useNote();
  return (
    <div className="rv-card" data-item={o.id} data-col={col} data-failed={failed || undefined}>
      {failed ? (
        <div className="rv-media rv-out">
          {!p.phone && (
            <span className="rv-inset dim"><Media url={it.source.url} poster={it.source.poster} alt="Source" width={200} /></span>
          )}
          <span className="rv-failed">
            <b>{REVIEW_COPY.failed}</b>
            <span>{o.error ?? ""}</span>
            {keepsFailing(it, o) && <span>{REVIEW_COPY.keepsFailing}</span>}
          </span>
        </div>
      ) : (
        <div className={`rv-media rv-out big${col === "no" ? " rv-no" : ""}`} onClick={() => p.openBig(o.id)} role="button" aria-label={REVIEW_COPY.openBig(o.id)}>
          <Media url={o.url ?? ""} poster={o.poster} alt={`Output ${o.id}`} />
          <span className="rv-ograd" />
          {!p.phone && (
            <span className="rv-onote" onClick={(e) => e.stopPropagation()}>
              <NoteToggleInline open={noteOpen} setOpen={setNoteOpen} has={!!d.note} locked={p.locked} />
            </span>
          )}
          {!p.phone && (
            <span className="rv-inset" title="Source"><Media url={it.source.url} poster={it.source.poster} alt="Source" width={200} /></span>
          )}
          {o.label && <span className="rv-olab">{o.label}</span>}
        </div>
      )}
      {p.phone ? (
        <>
          <div className="rv-pid"><CopyId id={o.id} /></div>
          {!failed && (
            <div className="rv-ppair">
              <YesNo kind="results" d={d} what={o.id} phone onPress={(w) => !p.locked && p.mark({ [o.id]: pressYesNo("results", d, w) })} />
            </div>
          )}
        </>
      ) : (
        <div className="rv-obar">
          <CopyId id={o.id} />
          {!failed && (
            <>
              <YesNo kind="results" d={d} what={o.id} phone={false} onPress={(w) => !p.locked && p.mark({ [o.id]: pressYesNo("results", d, w) })} />
            </>
          )}
        </div>
      )}
      <NoteField d={d} open={noteOpen} locked={p.locked} onSave={(note) => p.mark({ [o.id]: { ...d, note: note || undefined } })} />
    </div>
  );
}

export function ResultsBoard(p: TemplateProps) {
  const items = p.r.items as ResultsItem[];
  const cols = resultsColumns(items, p.r.decisions);
  const words = DECISION_COLUMNS.results;
  const count = (k: DecisionColumnKey) => cols[k].reduce((s, g) => s + g.outputs.length, 0);
  const groups = (k: DecisionColumnKey) =>
    cols[k].flatMap((g) => {
      const { id, place } = splitLabel(g.item.label);
      return [
        <div key={`${g.item.key}:h`} className="rv-gh">
          <span className="th"><Media url={g.item.source.url} poster={g.item.source.poster} width={64} /></span>
          <span className="ag-mono">{id}</span>
          <span className="pl">{place ? placeOf(g.item.label) : ""}</span>
        </div>,
        ...g.outputs.map((o) => <OutputCard key={o.id} it={g.item} o={o} p={p} />),
      ];
    });
  if (p.phone) {
    const k = p.col;
    return cols[k].length ? (
      <div className="rv-pcards" style={{ gap: 10 }}>
        {cols[k].map((g) => {
          const { id } = splitLabel(g.item.label);
          return (
            <div key={g.item.key}>
              <div className="rv-pgh"><span className="ag-mono">{id}</span><span className="pl">{placeOf(g.item.label)}</span></div>
              <div className="rv-prow">
                <div className="rv-psrc"><div className="rv-media"><Media url={g.item.source.url} poster={g.item.source.poster} alt="Source" width={200} /><span className="rv-tag">Source</span></div></div>
                {g.outputs.map((o) => <OutputCard key={o.id} it={g.item} o={o} p={p} />)}
              </div>
            </div>
          );
        })}
      </div>
    ) : (
      <div className="rv-empty">{words.find((w) => w.key === k)!.empty}</div>
    );
  }
  return (
    <div className="rv-body">
      {words.map((w, i) => (
        <Column key={w.key} k={w.key} label={w.label} count={count(w.key)} gridCols={[3, 4, 2][i]} empty={count(w.key) ? null : w.empty}>
          {groups(w.key)}
        </Column>
      ))}
    </div>
  );
}

// ── Compare (CHANGES §6 "Compare") ────────────────────────────────────────────────────────────────────────────────
function PairCard({ it, p }: { it: CompareItem; p: TemplateProps }) {
  const d = dec(p.r, it.key);
  const pick = d.pick;
  const { id } = splitLabel(it.label);
  const [noteOpen, setNoteOpen] = useNote();
  const side = (w: "before" | "after") => {
    const s = it[w];
    const on = pick === w;
    const other = pick === "before" || pick === "after" ? !on : false;
    return (
      <button type="button" className={`rv-side${on ? " picked" : ""}${other ? " dim" : ""}`} aria-pressed={on} aria-label={`${w === "before" ? "Before" : "After"} for ${id}`}
        title={s.label} onClick={() => !p.locked && p.mark({ [it.key]: pressSide(d, w) })}>
        <span className="rv-media" style={{ display: "block" }}>
          <Media url={s.url} poster={s.poster} alt={s.label} />
          <span className="rv-tag">{w === "before" ? "Before" : "After"}</span>
          {on && <span className="rv-badge">{Icon.tick(p.phone ? 14 : 12, 3)}</span>}
        </span>
      </button>
    );
  };
  return (
    <div className="rv-card" data-item={it.key} data-col={columnOf("compare", d)}>
      <div className={`rv-pair${pick === "neither" ? " rv-no" : ""}`}>{side("before")}{side("after")}</div>
      <div className="rv-cbar">
        <CopyId id={id} />
        <span className="pl">{placeOf(it.label)}</span>
        <span style={{ marginLeft: "auto", display: "flex" }}><NoteToggleInline open={noteOpen} setOpen={setNoteOpen} has={!!d.note} locked={p.locked} /></span>
        <button type="button" className="rv-neither" style={{ marginLeft: 0 }} aria-pressed={pick === "neither"} title="Neither" aria-label={`Neither for ${id}`}
          onClick={() => !p.locked && p.mark({ [it.key]: pressSide(d, "neither") })}>
          {Icon.cross(p.phone ? 12 : 10, 2.4)}Neither
        </button>
      </div>
      <NoteField d={d} open={noteOpen} locked={p.locked} onSave={(note) => p.mark({ [it.key]: { ...d, note: note || undefined } })} />
    </div>
  );
}

export function CompareBoard(p: TemplateProps) {
  const items = p.r.items as CompareItem[];
  const cols = columnsOf("compare", items, p.r.decisions);
  const words = DECISION_COLUMNS.compare;
  const doBulk = () => p.mark(bulkYes("compare", items, p.r.decisions));
  const bulk = !p.locked && cols.todo.length > 0 ? <button type="button" className="rv-bulk" onClick={doBulk} data-bulk>{BULK_LABEL.compare}</button> : null;
  const cards = (k: DecisionColumnKey) => cols[k].map((it) => <PairCard key={it.key} it={it as CompareItem} p={p} />);
  if (p.phone) {
    const k = p.col;
    return (
      <PhoneColumn bulk={k === "todo" && bulk ? <button type="button" onClick={doBulk} data-bulk><span>{BULK_LABEL.compare}</span></button> : null}
        empty={cols[k].length ? null : words.find((w) => w.key === k)!.empty}>
        {cards(k)}
      </PhoneColumn>
    );
  }
  return (
    <div className="rv-body">
      {words.map((w, i) => (
        <Column key={w.key} k={w.key} label={w.label} count={cols[w.key].length} gridCols={[2, 3, 1][i]}
          right={w.key === "todo" ? bulk : null} empty={cols[w.key].length ? null : w.empty}>
          {cards(w.key)}
        </Column>
      ))}
    </div>
  );
}

// ── Custom (CHANGES §6 "Custom") ──────────────────────────────────────────────────────────────────────────────────
function CustomRow({ it, p }: { it: CustomItem; p: TemplateProps }) {
  const d = dec(p.r, it.key);
  const { id } = splitLabel(it.label);
  const place = placeOf(it.label);
  const rank = d.rank ?? [];
  const meta = it.meta ?? [id, clock(it.media?.seconds)].filter(Boolean).join(" · ");
  const [note, setNote] = useState(d.note ?? "");
  const press = (oid: string) => {
    if (p.locked) return;
    if (it.choice === "rank" || it.choice === "multi") p.mark({ [it.key]: pressRank(d, oid) });
    else if (it.choice === "pick_one") p.mark({ [it.key]: pressPick(d, oid) });
  };
  const options = it.options.map((o) => {
    const n = rank.indexOf(o.id) + 1;
    const picked = it.choice === "pick_one" ? d.pick === o.id : n > 0;
    const anyMarked = it.choice === "pick_one" ? !!d.pick : rank.length > 0;
    const cls = `rv-copt${picked ? (it.choice === "rank" && n === 1 ? " r1" : it.choice === "pick_one" ? " r1" : " rn") : anyMarked ? " dim" : ""}`;
    const aria = it.choice === "rank" ? (n ? `${o.label}, ranked ${n}. Click to clear` : `Rank ${o.label}`) : o.label;
    return (
      <button key={o.id} type="button" className={cls} title={o.label} aria-label={aria} aria-pressed={picked} onClick={() => press(o.id)}>
        <Media url={o.url} alt={o.label} />
        {it.choice === "rank" && n > 0 && <span className="rv-rank">{n}</span>}
        {it.choice !== "rank" && picked && <span className="rv-badge">{Icon.tick(12, 3)}</span>}
      </button>
    );
  });
  const yesNo = it.choice === "yes_no" && (
    <span className="rv-yn" style={{ marginLeft: 0 }}>
      <button type="button" className="yes" aria-pressed={d.decision === "yes"} title="Yes" aria-label={`Yes to ${place}`} onClick={() => !p.locked && p.mark({ [it.key]: pressYesNo("results", d, "yes") })}>{Icon.tick(13)}</button>
      <button type="button" className="no" aria-pressed={d.decision === "no"} title="No" aria-label={`No to ${place}`} onClick={() => !p.locked && p.mark({ [it.key]: pressYesNo("results", d, "no") })}>{Icon.cross(11)}</button>
    </span>
  );
  const clear = !p.locked && (rank.length > 0 || !!d.pick) && (
    <button type="button" className="rv-clear" onClick={() => p.mark({ [it.key]: { ...d, rank: undefined, pick: undefined } })}>{CLEAR_RANKING}</button>
  );
  const noteBox = it.note && (
    <textarea className="rv-note" placeholder={REVIEW_COPY.noteToAgent} aria-label={REVIEW_COPY.noteToAgent} value={note}
      onChange={(e) => setNote(e.target.value)} onBlur={() => note !== (d.note ?? "") && !p.locked && p.mark({ [it.key]: { ...d, note: note || undefined } })} />
  );
  const src = it.media && (
    <div className="rv-csrc big" onClick={() => p.openBig(`${it.key}:source`)} role="button" aria-label={REVIEW_COPY.openBig(id)}>
      <Media url={it.media.url} poster={it.media.poster} alt={`Clip ${place}`} />
    </div>
  );
  if (p.phone) {
    return (
      <div className="rv-pcrow" data-item={it.key}>
        <div className="rv-pctop">{src}<div className="rv-pcopts" role="group" aria-label={`Rank the options for ${place}`}>{options}</div></div>
        <div className="rv-pctext">
          <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}><span className="pl">{place}</span><span className="mt">{meta}</span></span>
          {yesNo}{clear}
        </div>
        {noteBox && <div className="rv-pcnote">{noteBox}</div>}
      </div>
    );
  }
  return (
    <div className="rv-crow" data-item={it.key}>
      {src}
      <div className="rv-copts" role="group" aria-label={`Rank the options for ${place}`}>{options}</div>
      <div className="rv-ctext">
        <span className="pl">{place}</span>
        <span className="mt"><CopyId id={id} />{meta.startsWith(id) ? meta.slice(id.length) : ` · ${meta}`}</span>
        {yesNo}
        <span style={{ flex: 1 }} />
        {noteBox}
        {clear}
      </div>
    </div>
  );
}

// ── R1 (2026-10-15): a media list with marks — the custom "mark" item (docs/MCP_CHEATSHEET.md). The Results review is the
// model (Daniel's own pages in the 14–15 Oct session: "source beside result, sound on hover, click anywhere to select"):
// the pair (left, e.g. the source) beside the media (right, the result), each plays WITH SOUND on hover (VideoStill — at
// the app's one volume since VT2, 2026-10-25; a browser that refuses unmuted play plays it muted), a click anywhere on the card marks it Good (again =
// clear), the three marks Good · Needs fix · Skip under it, the owner's note field always there. A filter above the
// grid (All · To mark · Good · Needs fix · Skip) and "3 good · 2 need a fix" beside it. The phone: a ▶ per media.
function MarkCell({ m, tag, side, hover, setHover, phone, onBig, alt }: {
  m: { url: string; poster?: string };
  tag: string | null;
  side: "pair" | "media";
  hover: "pair" | "media" | null;
  setHover: (s: "pair" | "media" | null) => void;
  phone: boolean;
  onBig: () => void;
  alt: string;
}) {
  const [play, setPlay] = useState(false);
  const video = isVideo(m.url);
  return (
    <div className="rv-mcell" onMouseEnter={() => setHover(side)} onMouseLeave={() => setHover(null)} data-side={side}>
      {video ? (
        <VideoStill src={m.url} poster={m.poster ?? null} thumbWidth={400} hoverPlay playing={phone ? play : hover === side} touchPlay={phone} />
      ) : (
        <Media url={m.url} poster={m.poster} alt={alt} />
      )}
      {tag && <span className="rv-tag">{tag}</span>}
      <button type="button" className="rv-mbig" title={REVIEW_COPY.openBig(alt)} aria-label={REVIEW_COPY.openBig(alt)} onClick={(e) => { e.stopPropagation(); onBig(); }}>
        {Icon.chevR(10)}
      </button>
      {video && phone && (
        <button type="button" className="rv-play" aria-label={`${play ? "Pause" : "Play"} ${alt}`} aria-pressed={play} data-play
          onClick={(e) => { e.stopPropagation(); setPlay((x) => !x); }}>
          <span>{play ? Icon.pause(9) : Icon.play(9)}</span>
        </button>
      )}
    </div>
  );
}

function MarkCard({ it, p }: { it: CustomItem; p: TemplateProps }) {
  const d = dec(p.r, it.key);
  const m = markOf(d);
  const { id } = splitLabel(it.label);
  const [hover, setHover] = useState<"pair" | "media" | null>(null);
  const [note, setNote] = useState(d.note ?? "");
  const press = (w: MarkWord) => !p.locked && p.mark({ [it.key]: pressMark(d, w) });
  const media = it.media!;
  return (
    <div className={`rv-card rv-mark ${m ?? "todo"}`} data-item={it.key} data-mark={m ?? "todo"}
      onClick={() => press("good")} role="group" aria-label={it.label}>
      <div className={`rv-mmedia${it.pair ? " two" : ""}`}>
        {it.pair && <MarkCell m={it.pair} tag={it.pair.label ?? "Source"} side="pair" hover={hover} setHover={setHover} phone={p.phone} onBig={() => p.openBig(`${it.key}:pair`)} alt={`${id} · ${it.pair.label ?? "source"}`} />}
        <MarkCell m={media} tag={it.pair ? "Result" : null} side="media" hover={hover} setHover={setHover} phone={p.phone} onBig={() => p.openBig(`${it.key}:source`)} alt={id} />
        {m === "good" && <span className="rv-pkd" aria-hidden="true">{Icon.tick(13, 3)}</span>}
      </div>
      <div className="rv-mtext">
        <span className="rv-mlab"><CopyId id={id} /><span className="pl">{placeOf(it.label)}</span></span>
        {it.meta && <span className="mt">{it.meta}</span>}
      </div>
      <div className="rv-marks" role="radiogroup" aria-label={`Mark ${it.label}`} onClick={(e) => e.stopPropagation()}>
        {MARKS.map((w) => (
          <button key={w} type="button" role="radio" className={w} aria-checked={m === w} disabled={p.locked} onClick={() => press(w)} data-mark-button={w}>
            {MARK_WORDS[w]}
          </button>
        ))}
      </div>
      <textarea className="rv-note" placeholder={REVIEW_COPY.noteToAgent} aria-label={`${REVIEW_COPY.noteToAgent} · ${it.label}`} value={note} readOnly={p.locked}
        onClick={(e) => e.stopPropagation()} onChange={(e) => setNote(e.target.value)}
        onBlur={() => note !== (d.note ?? "") && !p.locked && p.mark({ [it.key]: { ...d, note: note || undefined } })} data-note />
    </div>
  );
}

export function MarkList({ p, items }: { p: TemplateProps; items: CustomItem[] }) {
  const [filter, setFilter] = useState<(typeof MARK_FILTERS)[number]["key"]>("all");
  const of = (k: (typeof MARK_FILTERS)[number]["key"]) =>
    items.filter((it) => (k === "all" ? true : k === "todo" ? !markOf(dec(p.r, it.key)) : markOf(dec(p.r, it.key)) === k));
  const shown = of(filter);
  const empty = shown.length ? null : MARK_FILTERS.find((f) => f.key === filter)!.empty;
  const line = markLine(p.r);
  return (
    <div className={p.phone ? "rv-mbody phone" : "rv-sbody rv-mbody"} data-mark-grid>
      <div className="rv-sfilter">
        <Segmented label="Show" value={filter} onChange={(k) => setFilter(k as typeof filter)}
          items={MARK_FILTERS.map((f) => ({ key: f.key, label: f.label, count: of(f.key).length || undefined }))} />
        {line && <span className="rv-mline" data-mark-line>{line}</span>}
      </div>
      <div className="rv-sscroll">{empty ? <div className="rv-empty">{empty}</div> : <div className="rv-mgrid">{shown.map((it) => <MarkCard key={it.key} it={it} p={p} />)}</div>}</div>
    </div>
  );
}

export function CustomList(p: TemplateProps) {
  const items = p.r.items as CustomItem[];
  const marks = items.filter((it) => it.choice === "mark");
  // R1: a review of mark items only is the media grid; mixed, the marks come after the rows
  if (marks.length === items.length) return <MarkList p={p} items={marks} />;
  const rows = items.filter((it) => it.choice !== "mark");
  return p.phone ? (
    <div className="rv-pcards">{rows.map((it) => <CustomRow key={it.key} it={it} p={p} />)}{marks.map((it) => <MarkCard key={it.key} it={it} p={p} />)}</div>
  ) : (
    <div className="rv-list">{rows.map((it) => <CustomRow key={it.key} it={it} p={p} />)}{marks.length > 0 && <div className="rv-mgrid">{marks.map((it) => <MarkCard key={it.key} it={it} p={p} />)}</div>}</div>
  );
}

/** The phone's decision segments ("To mark 5 · Approved 10 · Rejected 1"); the counts cover every item. */
export function segmentsOf(r: ReviewRow): { key: DecisionColumnKey; label: string; count: number }[] {
  if (r.kind === "custom") return [];
  if (r.kind === "sources") return sourcesSegments(r);
  const c = countsOf(r);
  return DECISION_COLUMNS[r.kind].map((w) => ({ key: w.key, label: w.label, count: w.key === "todo" ? c.todo : w.key === "yes" ? c.yes : c.no }));
}
