"use client";

// THE Copy sheet (slice H2, 2026-10-14 — design/handoff-trending-2026-10-14/CHANGES.md §4, every state; §8 the phone;
// CopySheet.dc.html / P-CopySheet.dc.html are the reference). ONE REEL, from the lightbox (`mode: "one"`, over the Details
// rail, 360 wide). SR3 (Studio round 11, 2026-10-31 — BRIEF decision 8): the set mode (Select's bar, 440 wide under the
// strip, the per-reel rows, Remove from the set, Queue the first N, the queued-set line) is gone — a set goes through the
// Studio panel (trending/panel/StudioPanel) on Trending, a profile's library and Saved; `mode` / `placement` stay as the
// one-reel literals so the lightbox's caller is unchanged. It is the only place that spends, and Queue the only button that
// does; nothing fires before it (AN1, 2026-10-29: the outfit pick is gone — Daniel: "We don't need the guessing of the
// outfits").
//   Header 56: the back chevron ("Back to details"), the title 15/600, the subtitle 12 --m-mute. The phone: `Collapse`. The
//     inputs survive both (H4: the module store in useCopyData — collapse, don't close).
//   Workflow: a 32 px select (Video · Wan 3.0 + "480p · sound on"), its menu = the system workflow, the saved workflows
//     that take a clip and a character, and their presets (the Hairline popover menu — plan call 4).
//   Character: radio chips (32, a 24 px avatar), ONE character per copy.
//   Outfit: Pick… · Own clothes · None (28 px segmented). The default (copyModel.outfitNowOf): her ★ default outfit when
//     she has one (Pick… with it — "★ her default"), else None; a mode chosen stays. An outfit: 76 × 124, "Picked · <name>",
//     its line, Open the Library. Pick… with nothing to wear → the Library window.
//   The note: "Note to the agent" → the run's `extra` (on top of the fixed prompt template).
//   Footer: the total 22/600 + the sub-line, the lines (each rounded on its own), the refused box (over the key's
//     balance), Queue (36, black), the hint; after Queue the queued line.
// The price is the run route's dry run (usePrice → copyModel.priceOf), never a second formula; a zero price is never shown.

import { useEffect, useMemo, useRef, useState } from "react";
import AnchoredPop from "@/components/workflows/editor/AnchoredPop";
import { openLibrary } from "@/components/library";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { runShortId } from "@/lib/displayIds";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { CS_COPY, OUTFIT_MODES, footerOf, lengthOf, lengthWords, outfitNowOf, outfitWords, overOf, phoneLine, priceOf, queueLabel, shortName, money } from "@/components/trending/copy/copyModel";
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
// copySheet.css is loaded by the Trending and Saved pages (src/app/(app)/trending|saved/page.tsx) — the goldens render the
// Lightbox (which reaches this file) under tsx, where a CSS import does not load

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
const I_DOWN = "M6 9l6 6 6-6";
const I_TICK = "M5 12.5l4.5 4.5L19 7.5";
const I_FOLDER = "M3.5 6.5h6l2 2h9v10h-17z";

export default function CopySheet({
  reels,
  phone = false,
  characterHint = null,
  onClose,
  onQueued,
}: {
  /** the one-reel sheet (SR3: the set mode is gone — the Studio panel takes a set) */
  mode: "one";
  /** the reel (the lightbox re-targets it as it steps) */
  reels: readonly CopyReel[];
  /** "rail" = over the lightbox's Details (360, top 0) */
  placement?: "rail";
  phone?: boolean;
  /** the page's Character filter (the default when the reel has no For character) */
  characterHint?: string | null;
  onClose: () => void;
  /** after Queue: the batch and the reel's run, plus the character the copy was queued for */
  onQueued?: (a: QueueAnswer & { character_id: string }) => void;
}) {
  const mode = "one";
  const chars = useCopyCharacters();
  const choices = useWorkflowChoices();
  const balance = useKeyBalance();

  // ── the inputs (H4: collapse, don't close): one object, read from the module store on mount (useCopyData "the sheet's
  // inputs"), written to it on every change; the reel changing (the lightbox's arrows) re-reads it for the new reel — the
  // shared settings stay, each reel brings its own note ──
  const ids = reels.map((r) => r.id);
  const key = inputsKey(mode, ids);
  const epoch = useInputsEpoch(mode);
  const [inp, setInp] = useState<SheetInputs>(() => loadInputs(mode, ids) ?? EMPTY_INPUTS);
  const [bound, setBound] = useState({ key, epoch });
  if (bound.key !== key || bound.epoch !== epoch) {
    // React's "adjust state when a prop changes" (no effect): a cleared scope starts over, a new reel re-reads the store
    setBound({ key, epoch });
    setInp(bound.epoch !== epoch ? EMPTY_INPUTS : (loadInputs(mode, ids) ?? inp));
  }
  const [queued, setQueued] = useState<Record<string, string>>({});
  const isQueued = !!(reels[0] && queued[reels[0].id]);
  useEffect(() => {
    // after Queue the key is cleared (CopySheet.queue) and nothing is written again for it
    if (!isQueued) saveInputs(key, inp);
  }, [key, inp, isQueued]);
  const field =
    <K extends keyof SheetInputs>(k: K) =>
    (v: SheetInputs[K] | ((prev: SheetInputs[K]) => SheetInputs[K])) =>
      setInp((s) => ({ ...s, [k]: typeof v === "function" ? (v as (prev: SheetInputs[K]) => SheetInputs[K])(s[k]) : v }));
  const { choiceKey, charPicked, outfitMode, byHand, notes } = inp;
  const setChoiceKey = field("choiceKey");
  const setCharPicked = field("charPicked");
  const setOutfitMode = field("outfitMode");
  const setByHand = field("byHand");
  const setNotes = field("notes");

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

  // AN1: the outfit as worn now — the default rule (her ★ default outfit, else None) until a mode is chosen
  const def: Hand | null = ch?.outfit ?? null;
  const now = outfitNowOf(outfitMode, byHand, def);

  // the price: one dry run per workflow / preset / character, folded on the reel's seconds
  const { dry, error: priceError } = usePrice(choice.ref, choice.presetId, charId);
  const price = useMemo(() => priceOf(dry, reels.map((r) => r.seconds)), [dry, reels]);
  const cap = dry?.capSeconds ?? 14;
  const { over } = overOf(price, balance?.usd ?? null);
  const footer = footerOf({ queued: isQueued, n: reels.length, over: over || !!error });
  // Pick… always holds an outfit (the Library opens first when there is none to wear) — the guard keeps Queue honest
  const dressed = now.mode !== "pick" || !!now.outfit;
  const canQueue = footer === "ready" && !busy && !!dry && price.total > 0 && !!charId && dressed;

  const pickLibrary = () => {
    openLibrary({
      for: ch?.name,
      folder: "outfits",
      current: now.outfit?.id ?? null,
      onPick: (item) => {
        // None in the Library = she keeps her own clothes
        if (!item) return setOutfitMode("own");
        // H4 addendum: the outfit's name = its description (≤ 60 …), else labels.name humanized, else the file name
        setByHand({ id: item.id, name: displayNameOf(item), url: item.url });
        setOutfitMode("pick");
      },
    });
  };

  const queue = async () => {
    if (!canQueue || !charId) return;
    setBusy(true);
    setError(null);
    try {
      const items = reels.map((r) => ({ reel_id: r.id, outfit: { mode: now.mode, outfit_id: now.mode === "pick" ? (now.outfit?.id ?? null) : null }, note: (notes[r.id] ?? "").trim() }));
      const a = await queueCopy({ ref: choice.ref, presetId: choice.presetId, characterId: charId, items });
      lastUsed.keep("workflow", choice.key);
      lastUsed.keep("character", charId);
      clearInputs({ key });
      for (const it of a.items) {
        patchReelContext(it.reel_id, (c) => ({ ...c, copies: [{ character_id: charId, run_id: it.run_id, batch_id: a.run_id, status: "queued" }, ...c.copies] }));
      }
      setQueued((q) => ({ ...q, ...Object.fromEntries(a.items.map((x) => [x.reel_id, a.run_id])) }));
      onQueued?.({ ...a, character_id: charId });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // ── the parts ──
  const r0 = reels[0];
  const title = CS_COPY.titleOne;
  const subtitle = r0 ? CS_COPY.subOne(r0.handle, lengthOf(r0.seconds, cap)) : "";
  const modeLabels = phone ? CS_COPY.modesPhone : CS_COPY.modes;
  const queuedRun = r0 ? queued[r0.id] : undefined;

  const outfitBlockOne = r0 && (() => {
    if (now.mode === "pick" && now.outfit) {
      const w = outfitWords("pick", now.outfit, now.isDefault);
      return (
        <div className="cs-auto" data-pick={now.isDefault ? "default" : "hand"}>
          <div className="cs-ofit on">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(now.outfit.url, 200)} alt={now.outfit.name} onError={thumbFallback} />
          </div>
          <div className="cs-aside">
            <span className="h">{w.head}</span>
            <span className="r mute">{w.line}</span>
            <div className="cs-again">
              <button type="button" className="cs-lib" onClick={pickLibrary} data-open-library>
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
        <span className="l">{CS_COPY.modeText[now.mode]}</span>
        {now.mode === "pick" && (
          <button type="button" className="cs-lib" onClick={pickLibrary} data-open-library>
            <Svg d={I_FOLDER} size={13} sw={1.8} />
            {CS_COPY.openLibrary}
          </button>
        )}
      </div>
    );
  })();

  const footerPart =
    footer === "queued" && queuedRun ? (
      <>
        <div className="cs-queued" data-queued>
          <Svg d={I_TICK} size={12} sw={3} />
          <span className="t">
            {CS_COPY.queuedOne} <span className="id">{runShortId(queuedRun)}</span>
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
                <span className="s">{CS_COPY.copies(1, lengthWords(price.secondsSum))}</span>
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
          </div>
        )}
        <button type="button" className="cs-queue" aria-disabled={!canQueue} onClick={() => void queue()} data-queue>
          {queueLabel(true, reels.length, price.total)}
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
        <span className="cs-lab">{CS_COPY.outfit}</span>
        <div className="cs-seg" role="radiogroup" aria-label={CS_COPY.outfit}>
          {OUTFIT_MODES.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={now.mode === k}
              className={now.mode === k ? "on" : ""}
              onClick={() => {
                setError(null);
                if (k === "pick" && !(byHand ?? def)) pickLibrary();
                else setOutfitMode(k);
              }}
              data-mode={k}
            >
              {modeLabels[k]}
            </button>
          ))}
        </div>
        {outfitBlockOne}
      </div>
      {r0 && (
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
      <div className="cs-phone rail" data-copy-sheet={mode}>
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
    <aside className="cs-sheet rail" aria-label={title} data-copy-sheet={mode} onClick={(e) => e.stopPropagation()}>
      <div className="cs-head">
        <button type="button" className="cs-x" aria-label={CS_COPY.back} title={CS_COPY.back} onClick={onClose} data-back>
          <Svg d={I_BACK} size={16} />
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
