"use client";

// The Run popover (slice U3a, 2026-10-12; design/handoff-agent-2026-10-12/CHANGES.md §8.9, the prototypes
// H-Workflows-Run.dc.html — compact, over the balance — and WF-Inputs.dc.html — Change inputs, fits). The workflow
// runner from the editor (the Run sheet is retired for workflows — HAIRLINE_PLAN D9: bulk = Change inputs). 400 px on
// the popup glass (640 with Change inputs open), under the toolbar at right 12 / top 54 (it is the toolbar's child: the
// toolbar's glass sits on a child span, so this blurs the page — the layering rule).
//   header   "Run {workflow}" + "Preset · {preset}" (" · edited") / "No preset"
//   compact  Clips (the first 5 picks 18 × 32, "{n} from Trending", Change) · Character (the 24 px avatar, the name — a
//            menu of the account's characters —, the outfit 18 × 24 + its name, Change → the Library) · Notes (one line,
//            Change)
//   inputs   ClipPicker (Trending · History · Upload, the grid, All / None) · Character (30 px, "Change in the Library")
//            · Notes (the textarea, 2 rows)
//   estimate the total + "{n} clips · {length} of video", the lines (popoverView.estimateLines on the route's dry run
//            of ONE run — estimate.ts — re-priced on the picks' seconds), then the over-balance box with "Run the first
//            N" or "{left} left on your Atlas key after this run."; nothing picked: no total, no lines (a zero price is
//            never displayed); a missing value / wire: the needs line in red, Run disabled
//   footer   Change inputs / Done · Save as preset · Run {n}
// Esc closes it (open point 16 — the Editor's key handler); a click inside does nothing to the board.

import { useEffect, useMemo, useRef, useState } from "react";
import { BRAND } from "@/lib/brand";
import AnchoredPop from "@/components/workflows/editor/AnchoredPop";
import { openLibrary } from "@/components/library";
import { characterAvatar, type CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { WardrobeItem } from "@/lib/wardrobe";
import { runWorkflow, WorkflowsApiError } from "@/lib/workflows/client";
import type { InputSpec, WorkflowDefinition } from "@/lib/workflows/types";
import ClipPicker, { orderedPicks, type PickerPools } from "./ClipPicker";
import { outfitOf, readPeople, type PersonValue } from "./people";
import { blockedReasons, componentOf, isEmptyValue, missingKeysOf, needsKey } from "./runSheetView";
import type { ProviderKeyStates } from "@/lib/providerKeys";
import {
  POP_WORDS,
  clipCost,
  clipsValue,
  estimateLines,
  firstThatFit,
  fitLabel,
  fmtMoney2,
  leftWords,
  overWords,
  popTitle,
  runLabel,
  subLine,
  subtitle,
  type EstStep,
  type LineStep,
  type Source,
} from "./popoverView";

type Obj = Record<string, unknown>;
const DRY_RUN_WAIT_MS = 400;
/** the dry run prices ONE run: a clip that is not on our storage yet (a Trending pick) stands in as this — never run,
 *  never read (the route's value check wants a file of ours; the estimate reads no file) */
export const STAND_IN_CLIP = `${BRAND.storageUrl}/estimate/stand-in.mp4`;
/** "Keeps her own clothes" (§8.5, the Character node's outfit when none is worn) */
export const OWN_CLOTHES = "Keeps her own clothes";

/** the input the picker fills (the first clip input) */
export const mediaInputOf = (def: Pick<WorkflowDefinition, "inputs">): InputSpec | null => def.inputs.find((i) => componentOf(i) === "clip") ?? null;
/** the run's values as the route takes them: the empty ones left out */
export function engineOf(inputs: readonly InputSpec[], values: Obj): Obj {
  const out: Obj = {};
  for (const i of inputs) if (!isEmptyValue(values[i.key])) out[i.key] = values[i.key];
  return out;
}

export type PopoverBalance = { usd: number; text: string } | null;

export default function RunPopover({
  name,
  wfRef,
  def,
  preset,
  edited,
  values,
  setValue,
  pools,
  inputsOpen,
  setInputsOpen,
  lineSteps,
  capSeconds,
  blockedWire,
  characters,
  outfits,
  keySaved,
  keyStates = null,
  balance,
  onSavePreset,
  onRun,
  phone = false,
  onClose,
}: {
  name: string;
  wfRef: string | null;
  def: WorkflowDefinition;
  preset: { id: string; name: string } | null;
  edited: boolean;
  values: Obj;
  setValue: (key: string, v: unknown) => void;
  pools: PickerPools;
  inputsOpen: boolean;
  setInputsOpen: (open: boolean) => void;
  lineSteps: LineStep[];
  capSeconds: number | null;
  /** the needs line of a missing wire ("Needs a prompt. Run waits until it’s wired.") — Run waits */
  blockedWire: string | null;
  characters: readonly CharacterWithAssets[];
  outfits: readonly WardrobeItem[];
  keySaved: boolean | null;
  /** PK1: every provider's keys (the shell's) — the OpenRouter / RunPod ones gate Run like the Atlas one */
  keyStates?: ProviderKeyStates | null;
  balance: PopoverBalance;
  onSavePreset: () => void;
  onRun: (picks: ReturnType<typeof orderedPicks>) => void;
  /** the phone (CHANGES phone §5 "Run sheet" / "Change inputs"): the bottom sheet, and Change inputs as its own tall sheet */
  phone?: boolean;
  onClose?: () => void;
}) {
  const inputs = def.inputs;
  const media = mediaInputOf(def);
  const peopleInput = inputs.find((i) => componentOf(i) === "people") ?? null;
  const charInput = inputs.find((i) => componentOf(i) === "character") ?? null;
  const notesInput = inputs.find((i) => componentOf(i) === "notes") ?? null;
  const picks = media ? orderedPicks(pools) : [];
  const n = media ? picks.length : 1;
  const sent = (s: number | null) => (s === null ? 0 : capSeconds ? Math.min(s, capSeconds) : s);
  const seconds = picks.map((c) => Math.round(sent(c.seconds)));

  // ── the price: the route's dry run of ONE run (the picks differ only by their clip), only while nothing local blocks
  // (the route would refuse the same thing — and a refused call is a console error) ──
  const engine = useMemo(() => engineOf(inputs, values), [inputs, values]);
  // why Run waits
  // the picked clips are the media input's (nothing picked: Run waits, quietly — no total, no needs line, §8.9 States)
  const reasons = blockedReasons({
    inputs: media ? inputs.filter((i) => i.key !== media.key) : inputs, values: engine, needsKey: needsKey(def.steps), keySaved,
    missingKeys: missingKeysOf(def.steps, keyStates, engine), uploading: picks.some((c) => c.busy),
  });

  const dryBody = useMemo(() => {
    const v: Obj = { ...engine };
    if (media) v[media.key] = picks.find((c) => c.url)?.url ?? STAND_IN_CLIP;
    return v;
    // the clip's own URL never changes the price — only whether one is there
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, media]);
  const dryKey = JSON.stringify(dryBody);
  const [dry, setDry] = useState<{ key: string; steps: EstStep[] | null; error: string | null } | null>(null);
  const localBlock = reasons.length > 0 || !!blockedWire;
  useEffect(() => {
    if (!wfRef || localBlock) return;
    let on = true;
    const t = setTimeout(() => {
      runWorkflow(wfRef, { inputs: dryBody, dryRun: true })
        .then((a) => on && setDry({ key: dryKey, steps: "estimate" in a ? ((a.estimate as { steps?: EstStep[] }).steps ?? []) : [], error: null }))
        .catch((e: unknown) => {
          if (!on) return;
          const msg = e instanceof WorkflowsApiError && e.errors?.length ? e.errors[0].message : e instanceof Error ? e.message : String(e);
          setDry({ key: dryKey, steps: null, error: msg });
        });
    }, DRY_RUN_WAIT_MS);
    return () => {
      on = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dryKey, wfRef, localBlock]);
  const est = dry?.steps && !localBlock ? estimateLines(dry.steps, lineSteps, n, media ? seconds : [0]) : null;

  const needs = blockedWire ?? reasons[0] ?? (dry?.error && dry.key === dryKey ? dry.error : null);
  // over the balance: what the KEY pays against the Atlas key's balance (Fable, 2026-10-12: the app-billed LLM part is not
  // on the key), "Run the first N" walking the picks' key costs
  const over = !!est && !!balance && est.keyTotal > balance.usd + 1e-9;
  const fit = over && est && balance ? firstThatFit(est.perClipKey, balance.usd) : 0;
  const canRun = !!wfRef && n > 0 && !needs && !over;

  // ── the character, the outfit ──
  const people = peopleInput ? readPeople(values[peopleInput.key]) : [];
  const charId = people[0]?.characterId ?? (charInput && typeof values[charInput.key] === "string" ? (values[charInput.key] as string) : null);
  const ch = charId ? characters.find((c) => c.id === charId) : undefined;
  const outfit = peopleInput ? outfitOf(people[0], ch, outfits) : null;
  const outfitName = outfit ? (outfit.name ?? "") : ch ? OWN_CLOTHES : "";
  const [charMenu, setCharMenu] = useState(false);
  const charBtn = useRef<HTMLButtonElement>(null);
  const pickCharacter = (c: CharacterWithAssets) => {
    setCharMenu(false);
    if (peopleInput) {
      const next: PersonValue[] = people.length ? people.map((p, k) => (k === 0 ? { characterId: c.id } : p)) : [{ characterId: c.id }];
      setValue(peopleInput.key, next);
    } else if (charInput) setValue(charInput.key, c.id);
  };
  const pickOutfit = (item: WardrobeItem | null) => {
    if (!peopleInput || !people[0]) return;
    setValue(
      peopleInput.key,
      people.map((p, k) => (k === 0 ? { ...p, outfitId: item ? item.id : null } : p)),
    );
  };

  const bySource = (["Trending", "Saved", "History", "Upload"] as Source[]).map((s) => ({ source: s, n: picks.filter((c) => c.source === s).length }));
  const notes = notesInput ? String(values[notesInput.key] ?? "") : "";
  const charRow = (big: boolean) =>
    (peopleInput || charInput) && (
      <div className={`hw-prow${big ? " big" : ""}`}>
        <span className="l">{POP_WORDS.character}</span>
        <span className="hw-charwrap">
          <button ref={charBtn} type="button" className="hw-charbtn" aria-haspopup="menu" aria-expanded={charMenu} onClick={() => setCharMenu(!charMenu)}>
            {ch && characterAvatar(ch) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="av" src={thumbUrl(characterAvatar(ch)!, 200)} onError={thumbFallback} alt="" />
            )}
            <span className="nm">{ch?.name ?? "—"}</span>
          </button>
          <AnchoredPop anchor={charBtn} open={charMenu} onClose={() => setCharMenu(false)}>
            {characters.map((c) => (
              <button key={c.id} type="button" role="menuitem" className={c.id === charId ? "on" : ""} onClick={() => pickCharacter(c)}>
                {c.name}
              </button>
            ))}
          </AnchoredPop>
        </span>
        {peopleInput && ch && (
          <>
            {outfit && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="of" src={thumbUrl(outfit.url, 200)} onError={thumbFallback} alt="" />
            )}
            <span className="ofn">{outfitName}</span>
          </>
        )}
        <span className="sp" />
        {peopleInput && ch && (
          <button type="button" className="hw-link" onClick={() => openLibrary({ for: ch.name, folder: "outfits", current: outfit?.id ?? null, onPick: pickOutfit })}>
            {big ? POP_WORDS.changeInLibrary : POP_WORDS.change}
          </button>
        )}
      </div>
    );

  // the parts both looks share
  const compactRows = (
    <div className="hw-pcompact">
      {media && (
        <div className="hw-prow">
          <span className="l">{POP_WORDS.clips}</span>
          {picks.length > 0 && (
            <span className="mini">
              {picks.slice(0, 5).map((c) =>
                c.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={c.id} src={c.source === "Trending" || c.source === "Saved" ? c.thumb : thumbUrl(c.thumb, 200)} onError={thumbFallback} alt="" />
                ) : (
                  <span key={c.id} className="blank" />
                ),
              )}
            </span>
          )}
          <span className="v">{clipsValue(bySource)}</span>
          <button type="button" className="hw-link" onClick={() => setInputsOpen(true)}>
            {POP_WORDS.change}
          </button>
        </div>
      )}
      {charRow(false)}
      {notesInput && (
        <div className="hw-prow">
          <span className="l">{POP_WORDS.notes}</span>
          <span className="v line">{notes}</span>
          <button type="button" className="hw-link" onClick={() => setInputsOpen(true)}>
            {POP_WORDS.change}
          </button>
        </div>
      )}
    </div>
  );
  const totals = (
    <>
      {(est?.totalText || media) && (
        <div className="tot">
          {est?.totalText && <span className="big">{est.totalText}</span>}
          {media && <span className="sub">{subLine(picks.length, seconds.reduce((a, b) => a + b, 0))}</span>}
        </div>
      )}
    </>
  );
  const balanceLine = (
    <>
      {needs && <span className="needs">{needs}</span>}
      {!needs && over && balance && (
        <div className="over">
          <span>{overWords(balance.text)}</span>
          {fit > 0 && (
            <button type="button" onClick={() => pools.keep(picks.slice(0, fit).map((c) => c.id))}>
              {fitLabel(fit)}
            </button>
          )}
        </div>
      )}
      {!needs && !over && est && est.keyTotal > 0 && balance && <span className="left">{leftWords(fmtMoney2(Math.max(0, balance.usd - est.keyTotal)))}</span>}
    </>
  );
  const lines = est && est.lines.length > 0 && (
    <div className="lines">
      {est.lines.map((l) => (
        <div key={l.label}>
          <span className="a">{l.label}</span>
          <span className="b">{l.amount}</span>
        </div>
      ))}
    </div>
  );
  const runButton = (cls: string) => (
    <button type="button" className={cls} aria-disabled={!canRun} title={blockedWire ? POP_WORDS.runWaits : undefined} onClick={() => canRun && onRun(picks)}>
      <svg width={phone ? 12 : 10} height={phone ? 12 : 10} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M7 4.5v15l12-7.5z" />
      </svg>
      {runLabel(media ? picks.length : null)}
    </button>
  );

  if (phone) {
    // the phone: the Run sheet (auto height), or Change inputs as a tall sheet (Done goes back to the Run sheet; the
    // scrim closes both)
    if (!inputsOpen)
      return (
        <>
          <button type="button" className="hl-sheet-scrim" aria-label={POP_WORDS.close} onClick={onClose} />
          <section className="hl-sheet hw-runsheet" aria-label={popTitle(name)}>
            <span className="grab" aria-hidden="true" />
            <div className="hw-rshead">
              <span className="tt">
                <span className="t">{popTitle(name)}</span>
                <span className="s">{subtitle(preset?.name ?? null, edited)}</span>
              </span>
              <button type="button" className="x" aria-label={POP_WORDS.close} onClick={onClose}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M6 6l12 12 M18 6L6 18" />
                </svg>
              </button>
            </div>
            {compactRows}
            <div className="hw-pest">
              {totals}
              {lines}
              {balanceLine}
            </div>
            <div className="hw-rsfoot">
              <button type="button" className="sec" onClick={onSavePreset}>
                {POP_WORDS.saveAsPreset}
              </button>
              {runButton("pri")}
            </div>
          </section>
        </>
      );
    return (
      <>
        <button type="button" className="hl-sheet-scrim" aria-label={POP_WORDS.close} onClick={onClose} />
        <section className="hl-sheet tall hw-insheet" aria-label={POP_WORDS.changeInputs}>
          <span className="grab" aria-hidden="true" />
          <div className="head">
            <span className="t">{POP_WORDS.changeInputs}</span>
            <button type="button" className="done" onClick={() => setInputsOpen(false)}>
              {POP_WORDS.done}
            </button>
          </div>
          <div className="hw-inscroll">
            {media && <ClipPicker phone pools={pools} capSeconds={capSeconds} costOf={(sec) => (dry?.steps ? clipCost(dry.steps, lineSteps, sec) : null)} />}
            {(peopleInput || charInput) && <span className="hw-inlabel">{POP_WORDS.character}</span>}
            {charRow(true)}
            {notesInput && (
              <>
                <span className="hw-inlabel">{POP_WORDS.notes}</span>
                <div className="hw-innotes">
                  <textarea rows={3} value={notes} onChange={(e) => setValue(notesInput.key, e.target.value)} aria-label={POP_WORDS.notes} />
                </div>
              </>
            )}
          </div>
          <div className="hw-infoot">
            {totals}
            {balanceLine}
            {runButton("pri")}
          </div>
        </section>
      </>
    );
  }

  return (
    <div className={`hw-pop hl-pop${inputsOpen ? " wide" : ""}`} role="dialog" aria-label={popTitle(name)} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      <div className="hw-phead">
        <span className="t">{popTitle(name)}</span>
        <span className="s">{subtitle(preset?.name ?? null, edited)}</span>
      </div>

      {!inputsOpen ? (
        <div className="hw-pcompact">
          {media && (
            <div className="hw-prow">
              <span className="l">{POP_WORDS.clips}</span>
              {picks.length > 0 && (
                <span className="mini">
                  {picks.slice(0, 5).map((c) =>
                    c.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={c.id} src={c.source === "Trending" || c.source === "Saved" ? c.thumb : thumbUrl(c.thumb, 200)} onError={thumbFallback} alt="" />
                    ) : (
                      <span key={c.id} className="blank" />
                    ),
                  )}
                </span>
              )}
              <span className="v">{clipsValue(bySource)}</span>
              <button type="button" className="hw-link" onClick={() => setInputsOpen(true)}>
                {POP_WORDS.change}
              </button>
            </div>
          )}
          {charRow(false)}
          {notesInput && (
            <div className="hw-prow">
              <span className="l">{POP_WORDS.notes}</span>
              <span className="v line">{notes}</span>
              <button type="button" className="hw-link" onClick={() => setInputsOpen(true)}>
                {POP_WORDS.change}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="hw-pinputs">
          {media && <ClipPicker pools={pools} capSeconds={capSeconds} costOf={(sec) => (dry?.steps ? clipCost(dry.steps, lineSteps, sec) : null)} />}
          {charRow(true)}
          {notesInput && (
            <div className="hw-pnotes">
              <span className="l">{POP_WORDS.notes}</span>
              <textarea rows={2} value={notes} onChange={(e) => setValue(notesInput.key, e.target.value)} aria-label={POP_WORDS.notes} />
            </div>
          )}
        </div>
      )}

      <div className="hw-pest">
        {(est?.totalText || media) && (
          <div className="tot">
            {est?.totalText && <span className="big">{est.totalText}</span>}
            {media && <span className="sub">{subLine(picks.length, seconds.reduce((a, b) => a + b, 0))}</span>}
          </div>
        )}
        {est && est.lines.length > 0 && (
          <div className="lines">
            {est.lines.map((l) => (
              <div key={l.label}>
                <span className="a">{l.label}</span>
                <span className="b">{l.amount}</span>
              </div>
            ))}
          </div>
        )}
        {needs && <span className="needs">{needs}</span>}
        {!needs && over && balance && (
          <div className="over">
            <span>{overWords(balance.text)}</span>
            {fit > 0 && (
              <button type="button" onClick={() => pools.keep(picks.slice(0, fit).map((c) => c.id))}>
                {fitLabel(fit)}
              </button>
            )}
          </div>
        )}
        {!needs && !over && est && est.keyTotal > 0 && balance && <span className="left">{leftWords(fmtMoney2(Math.max(0, balance.usd - est.keyTotal)))}</span>}
      </div>

      <div className="hw-pfoot">
        <button type="button" className="hw-btn" onClick={() => setInputsOpen(!inputsOpen)}>
          {inputsOpen ? POP_WORDS.done : POP_WORDS.changeInputs}
        </button>
        <button type="button" className="hw-btn quiet" onClick={onSavePreset}>
          {POP_WORDS.saveAsPreset}
        </button>
        <span className="sp" />
        <button
          type="button"
          className="hw-btn primary"
          aria-disabled={!canRun}
          title={blockedWire ? POP_WORDS.runWaits : undefined}
          onClick={() => canRun && onRun(picks)}
        >
          <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M7 4.5v15l12-7.5z" />
          </svg>
          {runLabel(media ? picks.length : null)}
        </button>
      </div>
    </div>
  );
}

