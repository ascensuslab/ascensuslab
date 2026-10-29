"use client";

// THE Copy sheet (slice H2, 2026-10-14 — design/handoff-trending-2026-10-14/CHANGES.md §4, every state; §8 the phone;
// CopySheet.dc.html / P-CopySheet.dc.html are the reference). One component for one reel (the lightbox, `mode: "one"`,
// over the Details rail, 360 wide) and a set (Select's bar — slice H3 mounts it, `mode: "set"`, 440 wide under the
// strip). It is the only place that spends, and Queue the only button that does; nothing fires before it (AN1, 2026-10-29:
// the outfit pick is gone — Daniel: "We don't need the guessing of the outfits").
//   Header 56: back chevron (one: "Back to details") / the collapse glyph (set: "Collapse — your settings stay", H4), the
//     title 15/600, the subtitle 12 --m-mute. The phone: `Collapse` (was Cancel). The inputs survive both (H4: the module
//     store in useCopyData — collapse, don't close).
//   Workflow: a 32 px select (Video · Wan 3.0 + "480p · sound on"), its menu = the system workflow, the saved workflows
//     that take a clip and a character, and their presets (the Hairline popover menu — plan call 4).
//   Character: radio chips (32, a 24 px avatar), ONE character per copy.
//   Outfit: Pick… · Own clothes · None (28 px segmented). The default (copyModel.outfitNowOf): her ★ default outfit when
//     she has one (Pick… with it — "★ her default"), else None; a mode chosen stays. One reel + an outfit: the outfit
//     76 × 124, "Picked · <name>", its line, Open the Library. Pick… with nothing to wear → the Library window.
//     Set: one line under the control, then the rows (thumb 44 × 78, handle, price, ×, the outfit, the mode button for
//     this reel only, the note).
//   The note (one reel): "Note to the agent" → the run's `extra` (on top of the fixed prompt template).
//   Footer: the total 22/600 + the sub-line, the lines (each rounded on its own), the refused box (over the key's balance:
//     "Queue the first N" — the Run popover's maths), Queue (36, black), the hint; after Queue the queued line.
// The price is the run route's dry run (usePrice → copyModel.priceOf), never a second formula; a zero price is never shown.

import { useEffect, useMemo, useRef, useState } from "react";
import AnchoredPop from "@/components/workflows/editor/AnchoredPop";
import { openLibrary } from "@/components/library";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { runShortId } from "@/lib/displayIds";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import {
  CS_COPY,
  OUTFIT_MODES,
  approx,
  footerOf,
  lengthOf,
  lengthWords,
  nextMode,
  outfitNowOf,
  outfitWords,
  overOf,
  phoneLine,
  priceOf,
  queueLabel,
  shortName,
  money,
} from "@/components/trending/copy/copyModel";
import {
  DEFAULT_CHOICE,
  EMPTY_INPUTS,
  clearInputs,
  inputsKey,
  lastUsed,
  loadInputs,
  patchReelContext,
  queueCopy,
  saveInputs,
  useCopyCharacters,
  useInputsEpoch,
  useKeyBalance,
  usePrice,
  useWorkflowChoices,
  type Hand,
  type QueueAnswer,
  type SheetInputs,
  type WorkflowChoice,
} from "@/components/trending/copy/useCopyData";
// copySheet.css is loaded by the Trending page (src/app/(app)/trending/page.tsx) — the sheet only opens there, and the
// goldens render the Lightbox (which reaches this file) under tsx, where a CSS import does not load

export type CopyReel = {
  /** the feed item's id (the agency's) */
  id: string;
  handle: string;
  /** its length in seconds (0 = not known yet) */
  seconds: number;
  /** a still of it (the agency's poster / our copy's) */
  thumb: string | null;
  /** the reel's own character (Trending's For), when it has one */
  forCharacterId?: string | null;
};

/** the dashed-frame glyph (CHANGES §5: every control that leads to a copy) */
export function CopyGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 4.5h7v15h-7z" />
      <path d="M13.5 4.5h7v15h-7z" strokeDasharray="2.2 2" />
    </svg>
  );
}
const Svg = ({ d, size = 16, sw = 2 }: { d: string; size?: number; sw?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const I_BACK = "M15 5l-7 7 7 7";
const I_X = "M6 6l12 12 M18 6L6 18";
/** the collapse glyph (H4): two chevrons pointing right — the set sheet folds away, its inputs kept */
const I_COLLAPSE = "M6 6l6 6-6 6 M12 6l6 6-6 6";
const I_DOWN = "M6 9l6 6 6-6";
const I_TICK = "M5 12.5l4.5 4.5L19 7.5";
const I_FOLDER = "M3.5 6.5h6l2 2h9v10h-17z";

export default function CopySheet({
  mode,
  reels,
  placement = "rail",
  phone = false,
  characterHint = null,
  onClose,
  onQueued,
  onRemove,
}: {
  mode: "one" | "set";
  /** the reels in the order shown (the grid order); one reel in "one" mode — the lightbox re-targets it */
  reels: readonly CopyReel[];
  /** "rail" = over the lightbox's Details (360, top 0); "page" = Select's (440, under the strip) */
  placement?: "rail" | "page";
  phone?: boolean;
  /** the page's Character filter (the default when the reels do not share a For character) */
  characterHint?: string | null;
  onClose: () => void;
  /** after Queue: the batch and each reel's run */
  /** the answer, plus the character the copies were queued for (Fable, H3 review: a proper contract for the page's tile patch) */
  onQueued?: (a: QueueAnswer & { character_id: string }) => void;
  /** a set's ×: the host drops the reel from its selection too */
  onRemove?: (id: string) => void;
}) {
  const one = mode === "one";
  const chars = useCopyCharacters();
  const choices = useWorkflowChoices();
  const balance = useKeyBalance();

  // ── the inputs (H4: collapse, don't close): one object, read from the module store on mount (useCopyData "the sheet's
  // inputs"), written to it on every change; the reels changing (the lightbox's arrows, a tile toggled while the set is
  // open) re-reads it for the new reels — the shared settings stay, each reel brings its own note ──
  const ids = reels.map((r) => r.id);
  const key = inputsKey(mode, ids);
  const epoch = useInputsEpoch(mode);
  const [inp, setInp] = useState<SheetInputs>(() => loadInputs(mode, ids) ?? EMPTY_INPUTS);
  const [bound, setBound] = useState({ key, epoch });
  if (bound.key !== key || bound.epoch !== epoch) {
    // React's "adjust state when a prop changes" (no effect): a cleared scope starts over, new reels re-read the store
    setBound({ key, epoch });
    setInp(bound.epoch !== epoch ? EMPTY_INPUTS : (loadInputs(mode, ids) ?? inp));
  }
  const [cut, setCut] = useState<number | null>(null);
  const [queued, setQueued] = useState<Record<string, string>>({});
  const [queuedSet, setQueuedSet] = useState<{ run: string; n: number } | null>(null);
  const isQueued = one ? !!(reels[0] && queued[reels[0].id]) : !!queuedSet;
  useEffect(() => {
    // after Queue the key is cleared (CopySheet.queue) and nothing is written again for it
    if (!isQueued) saveInputs(key, inp);
  }, [key, inp, isQueued]);
  const field =
    <K extends keyof SheetInputs>(k: K) =>
    (v: SheetInputs[K] | ((prev: SheetInputs[K]) => SheetInputs[K])) =>
      setInp((s) => ({ ...s, [k]: typeof v === "function" ? (v as (prev: SheetInputs[K]) => SheetInputs[K])(s[k]) : v }));
  const { choiceKey, charPicked, outfitMode, rowMode, byHand, rowHand, notes, removed } = inp;
  const setChoiceKey = field("choiceKey");
  const setCharPicked = field("charPicked");
  const setOutfitMode = field("outfitMode");
  const setRowMode = field("rowMode");
  const setByHand = field("byHand");
  const setRowHand = field("rowHand");
  const setNotes = field("notes");
  const setRemoved = field("removed");

  // ── the shared settings (the workflow, the character, the outfit mode) — they stay when the lightbox re-targets ──
  const choice: WorkflowChoice = choices.find((c) => c.key === (choiceKey ?? lastUsed.workflow() ?? DEFAULT_CHOICE.key)) ?? choices[0] ?? DEFAULT_CHOICE;
  const shared = reels.length && reels.every((r) => r.forCharacterId && r.forCharacterId === reels[0]!.forCharacterId) ? reels[0]!.forCharacterId! : null;
  const charDefault = [shared, characterHint, lastUsed.character()].find((id) => id && chars?.some((c) => c.id === id)) ?? chars?.[0]?.id ?? null;
  const charId = charPicked && chars?.some((c) => c.id === charPicked) ? charPicked : charDefault;
  const ch = chars?.find((c) => c.id === charId) ?? null;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null);

  const live = reels.filter((r) => !removed[r.id]);
  const inRun = cut === null ? live : live.slice(0, cut);
  // AN1: the outfit as worn now — the default rule (her ★ default outfit, else None) until a mode is chosen; a row's own
  // mode / hand pick over the shared ones
  const def: Hand | null = ch?.outfit ?? null;
  const sharedNow = outfitNowOf(outfitMode, byHand, def);
  const nowOf = (id: string) => outfitNowOf(rowMode[id] ?? outfitMode, rowHand[id] ?? byHand, def);

  // the price: one dry run per workflow / preset / character, folded per reel
  const { dry, error: priceError } = usePrice(choice.ref, choice.presetId, charId);
  const price = useMemo(() => priceOf(dry, inRun.map((r) => r.seconds)), [dry, inRun]);
  const cap = dry?.capSeconds ?? 14;
  const perReel = useMemo(() => priceOf(dry, live.map((r) => r.seconds)), [dry, live]);
  const { over, fit } = overOf(price, balance?.usd ?? null);
  const footer = footerOf({ queued: isQueued, n: inRun.length, over: over || !!error });
  // Pick… always holds an outfit (the Library opens first when there is none to wear) — the guard keeps Queue honest
  const dressed = inRun.every((r) => nowOf(r.id).mode !== "pick" || !!nowOf(r.id).outfit);
  const canQueue = footer === "ready" && !busy && !!dry && price.total > 0 && !!charId && dressed;

  const pickLibrary = (forId: string | null) => {
    const cur = forId ? nowOf(forId).outfit : sharedNow.outfit;
    openLibrary({
      for: ch?.name,
      folder: "outfits",
      current: cur?.id ?? null,
      onPick: (item) => {
        if (!item) {
          // None in the Library = she keeps her own clothes
          if (forId) setRowMode((m) => ({ ...m, [forId]: "own" }));
          else setOutfitMode("own");
          return;
        }
        // H4 addendum: the outfit's name = its description (≤ 60 …), else labels.name humanized, else the file name
        const h = { id: item.id, name: displayNameOf(item), url: item.url };
        if (forId) {
          setRowHand((m) => ({ ...m, [forId]: h }));
          setRowMode((m) => ({ ...m, [forId]: "pick" }));
        } else {
          setByHand(h);
          setOutfitMode("pick");
        }
      },
    });
  };

  const queue = async () => {
    if (!canQueue || !charId) return;
    setBusy(true);
    setError(null);
    try {
      const items = inRun.map((r) => {
        const n = nowOf(r.id);
        return { reel_id: r.id, outfit: { mode: n.mode, outfit_id: n.mode === "pick" ? (n.outfit?.id ?? null) : null }, note: (notes[r.id] ?? "").trim() };
      });
      const a = await queueCopy({ ref: choice.ref, presetId: choice.presetId, characterId: charId, items });
      lastUsed.keep("workflow", choice.key);
      lastUsed.keep("character", charId);
      clearInputs({ key });
      for (const it of a.items) {
        patchReelContext(it.reel_id, (c) => ({ ...c, copies: [{ character_id: charId, run_id: it.run_id, batch_id: a.run_id, status: "queued" }, ...c.copies] }));
      }
      if (one) setQueued((q) => ({ ...q, ...Object.fromEntries(a.items.map((x) => [x.reel_id, a.run_id])) }));
      else setQueuedSet({ run: a.run_id, n: a.items.length });
      onQueued?.({ ...a, character_id: charId });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // ── the parts ──
  const r0 = reels[0];
  const title = one ? CS_COPY.titleOne : CS_COPY.titleSet(live.length);
  const subtitle = one && r0 ? CS_COPY.subOne(r0.handle, lengthOf(r0.seconds, cap)) : CS_COPY.subSet(lengthWords(perReel.secondsSum || live.reduce((s, r) => s + r.seconds, 0)));
  const modeLabels = phone ? CS_COPY.modesPhone : CS_COPY.modes;
  const queuedRun = one ? (r0 ? queued[r0.id] : undefined) : queuedSet?.run;

  const outfitBlockOne = r0 && (() => {
    const n = nowOf(r0.id);
    if (n.mode === "pick" && n.outfit) {
      const w = outfitWords("pick", n.outfit, n.isDefault);
      return (
        <div className="cs-auto" data-pick={n.isDefault ? "default" : "hand"}>
          <div className="cs-ofit on">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(n.outfit.url, 200)} alt={n.outfit.name} onError={thumbFallback} />
          </div>
          <div className="cs-aside">
            <span className="h">{w.head}</span>
            <span className="r mute">{w.line}</span>
            <div className="cs-again">
              <button type="button" className="cs-lib" onClick={() => pickLibrary(null)} data-open-library>
                <Svg d={I_FOLDER} size={13} sw={1.8} />
                {CS_COPY.openLibrary}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="cs-mtext">
        <span className="l">{CS_COPY.modeText[n.mode]}</span>
        {n.mode === "pick" && (
          <button type="button" className="cs-lib" onClick={() => pickLibrary(null)} data-open-library>
            <Svg d={I_FOLDER} size={13} sw={1.8} />
            {CS_COPY.openLibrary}
          </button>
        )}
      </div>
    );
  })();

  const rows = !one && (
    <div className="cs-rows">
      <div className="cs-rowhd">
        <span>{CS_COPY.rows(live.length)}</span>
        {!phone && <span className="n">{CS_COPY.rowsNote}</span>}
      </div>
      {live.map((r, i) => {
        const n = nowOf(r.id);
        const w = outfitWords(n.mode, n.outfit, n.isDefault);
        const isCut = cut !== null && i >= cut;
        const usd = perReel.perReel[i] ?? 0;
        return (
          <div key={r.id} className={`cs-row${isCut ? " cut" : ""}`} data-reel={r.id}>
            <div className="th">
              {r.thumb && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(r.thumb, 200)} alt="" onError={thumbFallback} />
              )}
              <span className="len">{lengthOf(r.seconds, cap).split(" → ")[0]}</span>
            </div>
            <div className="bd">
              <div className="top">
                <span className="hd">{r.handle}</span>
                <span className={`pr${isCut ? " mute" : ""}`}>{isCut ? CS_COPY.cut : (approx(usd) ?? "")}</span>
                <button type="button" className="x" aria-label={phone ? CS_COPY.removeOf(r.handle) : CS_COPY.remove} title={CS_COPY.remove} onClick={() => (setRemoved((x) => ({ ...x, [r.id]: true })), onRemove?.(r.id))}>
                  <Svg d={I_X} size={phone ? 11 : 10} sw={2.6} />
                </button>
              </div>
              <div className="of">
                <div className={`ot${n.mode === "pick" && n.outfit ? " on" : ""}`}>
                  {n.mode === "pick" && n.outfit && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumbUrl(n.outfit.url, 64)} alt={n.outfit.name} onError={thumbFallback} />
                  )}
                </div>
                <div className="ow">
                  <span className="h">{w.head}</span>
                  <span className={`r${w.muted ? " mute" : ""}`}>{w.line}</span>
                  {!phone && (
                    <div className="act">
                      <button type="button" className="cs-ol sm mode" title={CS_COPY.rowModeTip} onClick={() => cycleRow(r.id)}>
                        {CS_COPY.rowModes[n.mode]}
                        <Svg d={I_DOWN} size={9} sw={2.6} />
                      </button>
                      {rowMode[r.id] && rowMode[r.id] !== sharedNow.mode && <span className="only">{CS_COPY.thisReelOnly}</span>}
                    </div>
                  )}
                </div>
              </div>
              {phone && (
                <div className="act">
                  <button type="button" className="cs-ol sm mode" onClick={() => cycleRow(r.id)}>
                    {CS_COPY.rowModes[n.mode]}
                    <Svg d={I_DOWN} size={10} sw={2.6} />
                  </button>
                </div>
              )}
              <label className="cs-sr" htmlFor={`cs-note-${r.id}`}>
                {CS_COPY.rowNoteLabel(r.handle)}
              </label>
              <input id={`cs-note-${r.id}`} className="cs-in sm" type="text" value={notes[r.id] ?? ""} placeholder={CS_COPY.rowNotePlaceholder} maxLength={1000} onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))} />
            </div>
          </div>
        );
      })}
    </div>
  );
  function cycleRow(id: string) {
    const next = nextMode(nowOf(id).mode);
    if (next === "pick" && !(rowHand[id] ?? byHand ?? def)) {
      pickLibrary(id);
      return;
    }
    setRowMode((m) => ({ ...m, [id]: next }));
  }

  const footerPart =
    footer === "queued" && queuedRun ? (
      <>
        <div className="cs-queued" data-queued>
          <Svg d={I_TICK} size={12} sw={3} />
          <span className="t">
            {one ? CS_COPY.queuedOne : CS_COPY.queuedSet(queuedSet?.n ?? 0)} <span className="id">{runShortId(queuedRun)}</span>
          </span>
          <a href={`/history?run=${encodeURIComponent(queuedRun)}`}>{CS_COPY.openHistory}</a>
        </div>
        <span className="cs-hint">{CS_COPY.queuedHint}</span>
      </>
    ) : (
      <>
        {footer !== "nothing" && price.total > 0 && (
          phone ? (
            <span className="cs-pline">{phoneLine(price)}</span>
          ) : (
            <>
              <div className="cs-total">
                <span className="v">{price.totalText}</span>
                <span className="s">{one ? CS_COPY.copies(1, lengthWords(price.secondsSum)) : CS_COPY.copies(inRun.length, lengthWords(price.secondsSum))}</span>
              </div>
              {price.lines.map((l) => (
                <div key={l.label} className="cs-line">
                  <span className="l">{l.label}</span>
                  <span className="v">{l.amount}</span>
                </div>
              ))}
            </>
          )
        )}
        {(over || error) && footer !== "nothing" && (
          <div className="cs-over" data-refused>
            <span className="t">{error ?? CS_COPY.over(money(balance?.usd ?? 0) ?? "$0")}</span>
            {!error && fit > 0 && (
              <button type="button" className="cs-ol" onClick={() => setCut(fit)} data-first-n>
                {CS_COPY.firstN(fit)}
              </button>
            )}
          </div>
        )}
        <button type="button" className="cs-queue" aria-disabled={!canQueue} onClick={() => void queue()} data-queue>
          {queueLabel(one, inRun.length, price.total)}
        </button>
        {!phone && <span className="cs-hint">{priceError && !dry ? priceError : CS_COPY.hint}</span>}
      </>
    );

  const body = (
    <>
      <div className="cs-sec">
        <span className="cs-lab">{CS_COPY.workflow}</span>
        <button ref={menuBtn} type="button" className="cs-select" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((o) => !o)} data-workflow>
          <span className="n">{choice.name}</span>
          <span className="s">{dry?.settings || choice.sub}</span>
          <Svg d={I_DOWN} size={phone ? 12 : 10} sw={2.4} />
        </button>
        <AnchoredPop anchor={menuBtn} open={menu} onClose={() => setMenu(false)} className="cs-menu" label={CS_COPY.workflow}>
          {choices.map((c) => (
            <button
              key={c.key}
              type="button"
              role="menuitem"
              className={c.key === choice.key ? "on" : ""}
              onClick={() => {
                setChoiceKey(c.key);
                setMenu(false);
              }}
            >
              <span className="n">{c.name}</span>
              {c.sub && <span className="s">{c.sub}</span>}
            </button>
          ))}
        </AnchoredPop>
      </div>
      <div className="cs-sec">
        <span className="cs-lab">{CS_COPY.character}</span>
        <div className="cs-chars" role="radiogroup" aria-label={CS_COPY.character}>
          {(chars ?? []).map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={c.id === charId}
              className={c.id === charId ? "on" : ""}
              onClick={() => {
                setCharPicked(c.id);
                setCut(null);
                setError(null);
              }}
            >
              {c.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(c.avatar, 64)} alt="" onError={thumbFallback} />
              ) : (
                <span className="av" />
              )}
              {phone ? shortName(c.name) : c.name}
            </button>
          ))}
        </div>
      </div>
      <div className="cs-sec outfit">
        <span className="cs-lab">{one ? CS_COPY.outfit : CS_COPY.outfitSet}</span>
        <div className="cs-seg" role="radiogroup" aria-label={CS_COPY.outfit}>
          {OUTFIT_MODES.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={sharedNow.mode === k}
              className={sharedNow.mode === k ? "on" : ""}
              onClick={() => {
                setRowMode({});
                setError(null);
                if (k === "pick" && !(byHand ?? def)) pickLibrary(null);
                else setOutfitMode(k);
              }}
              data-mode={k}
            >
              {modeLabels[k]}
            </button>
          ))}
        </div>
        {!one && <span className="cs-mhint">{sharedNow.mode === "pick" ? CS_COPY.modeHintPick : CS_COPY.modeText[sharedNow.mode]}</span>}
        {one && outfitBlockOne}
      </div>
      {rows}
      {one && r0 && (
        <div className="cs-sec note">
          <label className="cs-lab" htmlFor="cs-note">
            {CS_COPY.noteOne}
          </label>
          <input
            id="cs-note"
            className="cs-in"
            type="text"
            maxLength={1000}
            value={notes[r0.id] ?? ""}
            placeholder={phone ? CS_COPY.notePlaceholderPhone : CS_COPY.notePlaceholderOne}
            onChange={(e) => setNotes((n) => ({ ...n, [r0.id]: e.target.value }))}
            data-note
          />
          {!phone && <span className="cs-hint">{CS_COPY.noteHint}</span>}
        </div>
      )}
    </>
  );

  if (phone) {
    return (
      <div className={`cs-phone ${placement}`} data-copy-sheet={mode}>
        <button type="button" className="cs-scrim" aria-label={CS_COPY.collapse} onClick={onClose} />
        <section className="cs-psheet" aria-label={title}>
          <span className="grab" aria-hidden="true" />
          <div className="cs-phead">
            <div className="tx">
              <span className="t">{title}</span>
              <span className="s">{subtitle}</span>
            </div>
            <button type="button" className="cancel" title={CS_COPY.collapseTip} onClick={onClose} data-collapse>
              {CS_COPY.collapse}
            </button>
          </div>
          <div className="cs-body">{body}</div>
          <div className="cs-foot">{footerPart}</div>
        </section>
      </div>
    );
  }
  return (
    <aside className={`cs-sheet ${placement}`} aria-label={title} data-copy-sheet={mode} onClick={(e) => e.stopPropagation()}>
      <div className="cs-head">
        <button type="button" className="cs-x" aria-label={one ? CS_COPY.back : CS_COPY.collapse} title={one ? CS_COPY.back : CS_COPY.collapseTip} onClick={onClose} data-back data-collapse={one ? undefined : ""}>
          {one ? <Svg d={I_BACK} size={16} /> : <Svg d={I_COLLAPSE} size={14} />}
        </button>
        <div className="tx">
          <span className="t">{title}</span>
          <span className="s">{subtitle}</span>
        </div>
      </div>
      <div className="cs-body">{body}</div>
      <div className="cs-foot">{footerPart}</div>
    </aside>
  );
}
