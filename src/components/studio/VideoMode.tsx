"use client";

// The Studio · Video (slice ST1, 2026-10-17 — design/handoff-studio-2026-10-17/CHANGES.md §3–§6, §9; Studio-Video.dc.html
// and P-Studio-Video.dc.html are the reference). Three flush panes under the mode row: inputs 360 ∣ the prompt 540 ∣ the
// stage. The state and the calls are useStudio.ts; the words and the rules studioView.ts.
// Desktop: the inputs (clip · character + a thumb row per slot · outfit · note · model), the prompt pane (header with
// Prepare, the status block, the prompt, the settings, the price and Run), the stage (the original, her version beside
// it, the session strip). Phone (§9): the panes are the tabs Inputs ∣ Prompt ∣ Stage; Prepare and Run in a 72 px action
// bar above the tab bar; the pickers are sheets; Run moves you to Stage.
// Round 11 (slice SR2, 2026-10-31 — design/2026-10-31-saturday-studio-brief/handoff/studio-round-11 CHANGES §3, §8;
// opus5-changes/2026-10-31-studio-round-11/BRIEF.md "SR2"): the mode IS the model — `model` comes from the route (/studio/wan
// · /studio/seedance; SR1) and there is no Model switch. Wan 3.0's inputs: her pictures as ONE grid of ticks
// (inputs/HerPictures — the numbering and the payload studioView.herNumberingOf), the outfit as one row (inputs/OutfitRow:
// her ★ default · Library · ×), Background and Props as two rows (inputs/BackgroundPropsRows); the Extras section and the
// Props paragraph are gone. Seedance 2.5 keeps today's slot rows, Voice and Extras (BRIEF decision 3) with the same outfit
// row. The prompt pane's words are §3.7's (the status block's second line `Open the run · Open the workflow`, the typed
// line, "Her pictures changed since Prepare…", the red chip "No picture in this place now", the refused block naming the
// model); RULE-actions: Revert / Library are quiet buttons, `Her page ↗`, no "…".
// SR6 (2026-11-05 — opus5-changes/2026-11-05-wan-bulk-round-12/BRIEF-SR6-less-text.md; Daniel: "there's a lot of text … it
// should be intuitive what goes where"): the clip shows its tile, its @handle and only the over-the-cap line (no `From
// Trending · …`, no `All 10 s go in…`); the prompt's header no character count; the status block no `Prepare writes it…`
// (Open the workflow stays); the stage `Stage` alone until a run, no `Her version lands next to it…`, the session strip
// only once a run started here; the price line `480p · 10 s · on your key` (the arithmetic is its title; Run carries the
// total). Her pictures / the outfit / the background lose their names (inputs/*). The phone: the same cuts.
// SR7 (2026-11-05 — opus5-changes/2026-11-05-wan-bulk-round-12/BRIEF-SR7-bigger-media.md; Daniel: "also in stage panel"):
// the clip (and, after a run, the original ∣ her version) fills the stage's height — under the `Stage` header to above the
// session strip / the bottom edge, less the stage's padding and the line or the actions drawn under it (`data-below`) —
// its width by 9:16, centred, never wider than the stage (the pair shares it with today's gap). The phone: unchanged.

import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { characterAvatar, type JobRole } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { downloadUrl } from "@/lib/download";
import { posterUrlOf } from "@/lib/poster";
import { workflowRunOf } from "@/lib/jobs";
import { runWorkflow } from "@/lib/workflows/client";
import { useKeyMeta } from "@/components/shell/KeyMeta";
import Sheet from "@/components/shell/Sheet";
import { useAmbient } from "@/components/shell/Ambient";
import { useKeyBalance } from "@/components/playground/usePlaygroundData";
import { useModelRuns } from "@/components/playground/useModelRuns";
import { clock } from "@/components/trending/copy/copyModel";
import { STUDIO_MODELS, studioModelOf, type StudioKey, type StudioModel, type TokenSlot } from "@/components/studio/prepareView";
import {
  MAX_PROPS, SLOT_ROLES, STUDIO_COPY, STUDIO_PROVIDERS, THUMB_W, missingProvidersOf, THUMB_W_PHONE, clipLinesOf, phoneTabsOf, priceOf, quoteFromEstimate, rateFromEstimate, type RateQuote, refusalOf, sessionOf, settingsRows, slotMenuOf, slotRowOf,
  slotTokensOf, stageHasTwo, stageLightboxItemsOf, stageOf, statusOf, sentSecondsOf, outfitSigOf, videoExtrasOf, videoTokenThumbsOf, type PhonePane, type SettingRow, type StageRun,
  WORKFLOW_NAMES, herExtrasOfNumbering, picksOfNumbering, picsSigOf, wanGridTokenThumbsOf, workflowHref,
} from "@/components/studio/studioView";
import Lightbox, { type LbItem } from "@/components/lightbox/Lightbox";
import PromptEditor, { type SlotThumbs, type TokenThumbs } from "@/components/studio/PromptEditor";
import HerPictures from "@/components/studio/inputs/HerPictures";
import OutfitRow from "@/components/studio/inputs/OutfitRow";
import BackgroundPropsRows from "@/components/studio/inputs/BackgroundPropsRows";
import ClipPicker from "@/components/studio/ClipPicker";
import * as St from "@/components/studio/useStudio";
import OpenedStatus from "@/components/studio/OpenedStatus";
import { OPEN_COPY, openedLineOf, openedSigVideo } from "@/components/studio/fromRow";
import { runShortId } from "@/lib/displayIds";
import { applyVolume, audibleOf, followVolume, toggleVolumeMuted, useAppVolume } from "@/lib/ui/volume";

// ── glyphs ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const Chev = ({ size = 9, d = "M6 9l6 6 6-6" }: { size?: number; d?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
const Tick = ({ size = 11 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
const PlayGlyph = ({ size = 10 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M7 4.5v15l12-7.5z" />
  </svg>
);
const SparkLines = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 6h10 M4 12h16 M4 18h12 M18 3.5l.8 1.7 1.7.8-1.7.8-.8 1.7-.8-1.7-1.7-.8 1.7-.8z" />
  </svg>
);
/** ST4: the speaker on a stage card TOGGLES the sound (it was a drawing with no handler — Daniel: "there's no way to
 *  disable sound, the sound toggle doesn't work"); VT2 (2026-10-25, Daniel's change B): it is the app's ONE mute now
 *  (src/lib/ui/volume.ts — the floating control's sound button is the same switch), no per-page sound state */
const Speaker = ({ on }: { on: boolean }) => (
  <button
    type="button"
    className={`spk${on ? "" : " off"}`}
    aria-pressed={on}
    aria-label={STUDIO_COPY.sound}
    title={on ? STUDIO_COPY.soundOn : STUDIO_COPY.soundOff}
    onClick={(e) => {
      e.stopPropagation();
      toggleVolumeMuted();
    }}
    onMouseEnter={(e) => e.stopPropagation()}
    data-sound={on ? "on" : "off"}
  >
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={on ? "M4 9.5h4l5-4v13l-5-4H4z M16.5 9a4 4 0 0 1 0 6" : "M4 9.5h4l5-4v13l-5-4H4z M16 9.5l5 5 M21 9.5l-5 5"} />
    </svg>
  </button>
);
const Plus = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M12 5v14 M5 12h14" />
  </svg>
);
const Down = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 4v11 M7 10l5 5 5-5 M5 20h14" />
  </svg>
);
const Spin = ({ on = false }: { on?: boolean }) => <span className={`sv-spin${on ? " on" : ""}`} aria-hidden />;

// ── a clip that plays on hover, with sound (§3.1, §5: "Hover plays it with sound") ─────────────────────────────────
// VT2 (2026-10-25): at the app's one volume (src/lib/ui/volume.ts — was SOUND_VOLUME 0.5 + the draft's own sound)
export function HoverClip({ url, poster, className, children, style, title, onOpen }: {
  url: string;
  poster: string | null;
  className?: string;
  children?: ReactNode;
  style?: CSSProperties;
  title?: string;
  /** ST4: a click opens it full size (the stage's cards → the lightbox) */
  onOpen?: () => void;
}) {
  const v = useRef<HTMLVideoElement>(null);
  const sound = audibleOf(useAppVolume());
  // the app's volume, followed at once while it plays (the speaker, the floating control's slider)
  useEffect(() => {
    const el = v.current;
    if (!el) return;
    return followVolume(el);
  }, []);
  const play = () => {
    const el = v.current;
    if (!el) return;
    applyVolume(el);
    void el.play().catch(() => {
      // a browser that wants a press first plays it silent
      el.muted = true;
      void el.play().catch(() => {});
    });
  };
  const stop = () => {
    const el = v.current;
    if (!el) return;
    el.pause();
    el.currentTime = 0;
  };
  return (
    <div
      className={`${className ?? ""}${onOpen ? " open" : ""}`}
      style={style}
      title={title ?? (sound ? STUDIO_COPY.hoverPlays : STUDIO_COPY.hoverPlaysMuted)}
      onMouseEnter={play}
      onMouseLeave={stop}
      onClick={onOpen}
      data-sound-state={sound ? "on" : "off"}
    >
      {/* at rest only the poster (no bytes of the clip); a clip without one shows its first frame */}
      <video ref={v} src={url} poster={poster ?? undefined} preload={poster ? "none" : "metadata"} playsInline loop muted />
      {children}
    </div>
  );
}

// ── a popover on the popup glass, fixed under / beside its anchor (a pane scrolls; a popover inside it would clip) ──
export function useAnchor(open: boolean, anchor: React.RefObject<HTMLElement | null>, place: (r: DOMRect) => CSSProperties): CSSProperties | null {
  const [at, setAt] = useState<CSSProperties | null>(null);
  useEffect(() => {
    if (!open) return;
    const r = anchor.current?.getBoundingClientRect();
    if (r) queueMicrotask(() => setAt(place(r)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return open ? at : null;
}
export function Popover({ at, label, onClose, className, children }: { at: CSSProperties | null; label: string; onClose: () => void; className?: string; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      <button type="button" className="sv-scrim" aria-label={STUDIO_COPY.cancel} onClick={onClose} />
      <section role="dialog" aria-label={label} className={`sv-pop hl-pop ${className ?? ""}`} style={at ?? { visibility: "hidden" }}>
        {children}
      </section>
    </>,
    document.body,
  );
}

// ── the view model the panes share ─────────────────────────────────────────────────────────────────────────────────
/** the dry run's rate and whether it was quoted on the user's key (QP1) */
type RateInfo = { rate: number | null; quote: RateQuote | null };
type Rate = { key: string; info: RateInfo | null };
const NO_RATE: RateInfo = { rate: null, quote: null };
const RATES = new Map<string, RateInfo>();
/** the model's rate at the resolution from the run route's dry run (nothing run, nothing spent — QP1: its model step
 *  quoted on the user's key), cached per workflow + resolution + character; until it answers, studioView.FALLBACK_RATE */
export function useRate(m: StudioModel, resolution: string, characterId: string | null): RateInfo {
  const key = `${m.workflow}|${resolution}|${characterId ?? ""}`;
  const [r, setR] = useState<Rate>({ key, info: RATES.get(key) ?? null });
  useEffect(() => {
    if (!characterId || RATES.has(key)) return;
    let on = true;
    const t = setTimeout(() => {
      runWorkflow(m.workflow, {
        inputs: { clip: `${BRAND.storageUrl}/estimate/stand-in.mp4`, characters: [{ characterId }], resolution, ...(m.key === "wan" ? { analyze: false } : {}) },
        characterId,
        dryRun: true,
      })
        .then((a) => {
          const est = "estimate" in a ? (a.estimate as { steps?: { kind: string; usd: number; text: string; quoted?: boolean; partial?: boolean }[] }) : null;
          const rate = rateFromEstimate(est?.steps ?? null);
          const info: RateInfo = { rate, quote: rate !== null ? quoteFromEstimate(est?.steps ?? null) : null };
          RATES.set(key, info);
          if (on) setR({ key, info });
        })
        .catch(() => {});
    }, 200);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [key, m, resolution, characterId]);
  return (r.key === key ? r.info : RATES.get(key)) ?? NO_RATE;
}

function useVideo(model: StudioKey) {
  const s = St.useStudioStore();
  const d = s.draft;
  // round 11: the mode IS the model (the route's — BRIEF SR1 §2); the draft follows it (St.lockModel, VideoMode's effect)
  const m = studioModelOf(model) ?? STUDIO_MODELS[0];
  const c = St.characterOf(d.characterId);
  const st = d.settings[m.key];
  const { rate, quote } = useRate(m, st.resolution, c?.id ?? null);
  const { meta, states } = useKeyMeta();
  const balance = useKeyBalance();
  const hasKey = meta ? meta.keys.length > 0 : true;
  const missing = missingProvidersOf(states, STUDIO_PROVIDERS.video); // PK1: Prepare's analysis runs on the LLM key
  const hasPrompt = !!d.prompt.trim();
  const price = priceOf(m, { clipSeconds: d.clip ? d.clip.seconds : null, settings: st, rate, hasPrompt, quote });
  // SR6: the footer's line without the arithmetic — priceOf's words (pinned by the quote golden) become its title
  const priceLine = d.clip ? STUDIO_COPY.priceShort(st.resolution, price.seconds, !!price.quoted) + (hasPrompt ? "" : STUDIO_COPY.needsPrompt) : price.breakdown;
  const priceTitle = d.clip ? [price.breakdown, price.tip].filter(Boolean).join("\n") : undefined;
  // round 11 (BRIEF decision 13): the model is named, never the provider — "No key for Wan 3.0 yet. …"
  const refusal = d.clip ? refusalOf(m, { hasKey, balance, usd: price.usd, missing, modelNamed: true }) : null;
  const run = d.runId ? (s.session.find((r) => r.runId === d.runId) ?? null) : null;
  const running = run?.status === "running";
  const outfit = St.outfitChoiceOf(d);
  // round 11 (SR2): Wan's pictures are ONE grid of ticks — the numbering, the payload, the places (studioView.herNumberingOf)
  const n = m.key === "wan" ? St.wanNumberingOf(d) : null;
  const herPicks = n ? St.herPicksOf(d) : null;
  const wanPicks = n ? picksOfNumbering(n) : null;
  const noFace = !!n && !!c && n.noFace;
  const edited = !!d.prepared && (d.prompt !== d.prepared.text || JSON.stringify(st) !== JSON.stringify(d.prepared.settings));
  const status = statusOf({
    model: m,
    hasClip: !!d.clip,
    prep: d.prep,
    prepared: d.prepared,
    edited,
    // the default outfit before her characters are read is not a change (the preparation dressed her from what was there)
    outfitSig: d.outfit.mode === null && !c ? (d.prepared?.outfitSig ?? "") : outfitSigOf(outfit),
    running: running && run ? { runId: run.runId, cancelledPrepared: !!d.prepared?.cancelled } : null,
    runFailed: run?.status === "failed" ? { runId: run.runId, words: run.error ?? "" } : null,
    opened: d.opened
      ? openedLineOf(d.opened, {
          prompt: d.prompt,
          sig: openedSigVideo({
            clip: d.clip, picks: wanPicks ?? d.picks, outfitUrl: outfit.mode === "own" || outfit.mode === "none" ? null : outfit.url, background: d.background,
            // round 11: the grid's extras as sent (her Extras pictures by id, else the first props)
            props: n?.extraProps.length ? [...n.extraProps.map((p) => ({ ...p, name: p.label })), ...d.props] : d.props, settings: st, herExtras: n ? herExtrasOfNumbering(n) : d.herExtras,
          }),
        })
      : null,
    // round 11 (CHANGES §3.7): her pictures' places vs the preparation's; the typed line; the outfit's token now
    picsSig: n && c ? picsSigOf(n) : null,
    typed: !!d.simple && hasPrompt,
    outfitTok: n ? n.outfit : null,
  });
  const preparing = d.prep.state === "preparing";
  // round 11 (CHANGES §3.3): no face ticked → Prepare, Simple prompt and Run wait (the red line under the grid says why)
  const canPrepare = !!d.clip && !!c && !preparing && !running && !noFace;
  const canRun = hasPrompt && !!d.clip && !!c && !running && !preparing && !refusal && !noFace;
  // ST4: the tokens as the slots are now (an emptied slot moves the ones after it up); Simple prompt (Wan only)
  // EX2: her extras toggled on take their tokens (Wan: the first props; Seedance: after the outfit)
  const toks = slotTokensOf(m, { body: !!d.picks.body, expressions: !!d.picks.expressions, outfit: !!outfit.url, background: m.key === "wan" && !!d.background, props: m.key === "wan" ? d.props.length : 0, extras: d.herExtras.length });
  const canSimple = m.key === "wan" && !!c && !noFace && !!wanPicks?.face && !preparing && !running;
  return { s, d, m, c, st, price, priceLine, priceTitle, refusal, run, running, outfit, edited, status, preparing, canPrepare, canRun, toks, canSimple, n, herPicks, noFace };
}
type V = ReturnType<typeof useVideo>;

/** the thumbs the prompt's chips carry: the picture NOW in each slot */
function slotThumbsOf(v: V): SlotThumbs {
  const out: SlotThumbs = {};
  const { d } = v;
  if (d.clip) out.clip = { thumb: d.clip.poster ? thumbUrl(d.clip.poster, 64) : null, title: STUDIO_COPY.slotName.clip };
  for (const role of SLOT_ROLES) {
    const p = d.picks[role];
    out[role] = { thumb: p ? thumbUrl(p.url, 64) : null, title: STUDIO_COPY.slotName[role] };
  }
  out.outfit = { thumb: v.outfit.url ? thumbUrl(v.outfit.url, 64) : null, title: STUDIO_COPY.slotName.outfit };
  if (d.voice) out.voice = { thumb: null, title: STUDIO_COPY.slotName.voice };
  return out;
}

// ── the inputs pane (§3) ──────────────────────────────────────────────────────────────────────────────────────────
function ClipSection({ v, phone, onPick }: { v: V; phone: boolean; onPick: (anchor: HTMLElement | null) => void }) {
  const { d, m, s } = v;
  const btn = useRef<HTMLButtonElement>(null);
  const lines = d.clip ? clipLinesOf(m, d.clip) : null;
  return (
    <section className="sv-sec" data-section="clip">
      {!phone && (
        <div className="sv-hd">
          <span className="l">
            {STUDIO_COPY.clip} {m.tokens.clip && <span className="tok">{m.tokens.clip}</span>}
          </span>
          <button ref={btn} type="button" className="sv-link" onClick={() => onPick(btn.current)} data-change-clip>
            {/* round 11 (RULE-actions): `Pick ▾` — no "…" */}
            {d.clip ? STUDIO_COPY.change : STUDIO_COPY.pickClip}
            <Chev />
          </button>
        </div>
      )}
      {d.clip && lines ? (
        <div className="sv-clip">
          <HoverClip url={d.clip.url} poster={d.clip.poster} className="sv-cliptile">
            <span className="len">{clock(d.clip.seconds)}</span>
            <span className="bar">
              <span style={{ width: `${lines.usedPct}%` }} />
            </span>
          </HoverClip>
          <div className="meta">
            <span className="h">{lines.handle}</span>
            {/* SR6: no `From Trending · Instagram · 0:10` (the mode row's source line), no `All 10 s go in…` — only the line
                over the cap (a state the price depends on) */}
            {lines.trimInk && <span className="tr ink">{lines.trim}</span>}
            {phone && (
              <button type="button" className="sv-ol sv-change" onClick={() => onPick(null)} data-change-clip>
                {STUDIO_COPY.change}
              </button>
            )}
          </div>
        </div>
      ) : (
        <button type="button" className="sv-noclip" onClick={() => onPick(btn.current)} data-pick-clip>
          <span className="tile">
            <Plus />
          </span>
          <span className="tx">
            <b>{s.clipBusy ? STUDIO_COPY.preparingClip : STUDIO_COPY.noClip}</b>
            <span>{STUDIO_COPY.noClipLineOf(m.label, m.cap)}</span>
          </span>
        </button>
      )}
      {s.clipError && <span className="sv-err">{STUDIO_COPY.clipFailed(s.clipError)}</span>}
    </section>
  );
}

function CharacterMenuList({ v, onDone }: { v: V; onDone: () => void }) {
  const list = v.s.characters ?? [];
  if (!list.length) return <span className="sv-mute sv-pad">{v.s.charError ?? STUDIO_COPY.noCharacters}</span>;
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
              St.chooseCharacter(c.id);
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

function CharacterButton({ v, phone }: { v: V; phone: boolean }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const ask = v.s.askCharacter;
  const isOpen = open || ask;
  const at = useAnchor(isOpen && !phone, btn, (r) => ({ left: Math.max(8, r.right - 260), top: r.bottom + 4, width: 260 }));
  const close = useCallback(() => {
    setOpen(false);
    St.closeAskCharacter();
  }, [setOpen]);
  const c = v.c;
  const av = c ? characterAvatar(c) : null;
  return (
    <>
      <button ref={btn} type="button" className={`sv-charbtn${phone ? " phone" : ""}`} aria-haspopup="menu" aria-expanded={isOpen} onClick={() => setOpen((x) => !x)} data-character-btn>
        {av ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(av, 64)} alt="" onError={thumbFallback} />
        ) : (
          <span className="av" />
        )}
        <span className="n">{c?.name ?? (v.d.opened?.characterName || STUDIO_COPY.pickCharacter)}</span>
        <Chev size={phone ? 12 : 9} />
      </button>
      {isOpen &&
        (phone ? (
          <Sheet title={STUDIO_COPY.character} onClose={close}>
            <CharacterMenuList v={v} onDone={close} />
          </Sheet>
        ) : (
          <Popover at={at} label={STUDIO_COPY.character} onClose={close} className="sv-charpop">
            <CharacterMenuList v={v} onDone={close} />
          </Popover>
        ))}
    </>
  );
}

/** the slot menu (EX2 — a slot is a POSITION): every picture of hers, grouped (the slot's kind ★ first, the other kinds,
 *  her extras by label — EX1's menu), then No picture (Body / Expressions; the Face is required), Library…, Upload */
function SlotMenuBody({ v, role, phone, onDone }: { v: V; role: JobRole; phone: boolean; onDone: () => void }) {
  const menu = slotMenuOf(v.m, v.c, role, v.d.picks[role], v.toks[role]);
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className={`sv-slotmenu${phone ? " phone" : ""}`} data-slot-menu={role}>
      {!phone && (
        <div className="hd">
          <span className="t">
            {menu.title} <span className="tok">{menu.token}</span>
          </span>
          <span className="c">{menu.count}</span>
        </div>
      )}
      {menu.groups.map((g) => (
        <div key={g.kind} className="grp" role="group" aria-label={g.title} data-slot-group={g.kind}>
          <span className="gh">{g.title}</span>
          {g.rows.map((r) => (
            <button
              key={r.key}
              type="button"
              role="menuitemradio"
              aria-checked={r.on}
              className={`row${r.on ? " on" : ""}`}
              onClick={() => {
                St.pickAssetFor(role, r.assetId);
                onDone();
              }}
              data-slot-row={r.assetId}
              data-kind={r.kind}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(r.url, 200)} alt="" onError={thumbFallback} />
              <span className="tx">
                <span className="n">{r.name}</span>
                <span className="m">{r.meta}</span>
              </span>
              {r.on && <Tick size={12} />}
            </button>
          ))}
        </div>
      ))}
      {menu.none && (
        <button
          type="button"
          role="menuitemradio"
          aria-checked={menu.none.on}
          className={`row none${menu.none.on ? " on" : ""}`}
          onClick={() => {
            St.clearPicture(role);
            onDone();
          }}
          data-slot-none
        >
          <span className="nt" style={{ width: Math.round((THUMB_W[role] * 44) / 56) }} aria-hidden />
          <span className="tx">
            <span className="n">{menu.none.label}</span>
            <span className="m">{menu.none.meta}</span>
          </span>
          {menu.none.on && <Tick size={12} />}
        </button>
      )}
      <span className="sep" />
      <button
        type="button"
        className="act"
        onClick={() => {
          onDone();
          St.pictureFromLibrary(role);
        }}
        data-slot-library
      >
        {STUDIO_COPY.library}
      </button>
      <button type="button" className="act" onClick={() => file.current?.click()} data-slot-upload>
        {STUDIO_COPY.upload}
      </button>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) {
            St.pictureUpload(role, f);
            onDone();
          }
        }}
      />
    </div>
  );
}

function SlotRowView({ v, role, phone }: { v: V; role: JobRole; phone: boolean }) {
  const row = slotRowOf(v.m, v.c, role, v.d.picks[role], v.toks[role]);
  const more = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const at = useAnchor(open && !phone, more, (r) => ({ left: Math.min(r.right + 8, window.innerWidth - 348), top: Math.max(56, Math.min(r.top - 40, window.innerHeight - 440)), width: 340 }));
  const close = useCallback(() => setOpen(false), [setOpen]);
  return (
    <div className="sv-slot" role="radiogroup" aria-label={row.label} data-slot={role}>
      <span className="lab">
        {row.label}
        {row.token && <span className="tok">{row.token}</span>}
      </span>
      {row.empty && (
        <button
          type="button"
          role="radio"
          aria-checked
          title={row.emptyTitle}
          className="sv-th none on"
          style={{ width: phone ? THUMB_W_PHONE[role] : THUMB_W[role] }}
          onClick={() => setOpen(true)}
          data-thumb="none"
        >
          <Plus size={phone ? 16 : 14} />
        </button>
      )}
      {row.thumbs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="radio"
          aria-checked={t.on}
          title={t.title}
          className={`sv-th${t.on ? " on" : ""}`}
          style={{ width: phone ? (t.widthPhone ?? THUMB_W_PHONE[role]) : t.width }}
          onClick={() => (t.assetId ? St.pickAssetFor(role, t.assetId) : undefined)}
          data-thumb={t.assetId ?? "picked"}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(t.url, 200)} alt="" onError={thumbFallback} draggable={false} />
          {t.star && (
            <span className="star" aria-label={STUDIO_COPY.starBadge}>
              ★
            </span>
          )}
          {t.fromRun && <span className="run">{STUDIO_COPY.fromRun}</span>}
        </button>
      ))}
      <button ref={more} type="button" className={`sv-more${open ? " on" : ""}`} aria-label={row.moreLabel} title={row.moreLabel} onClick={() => setOpen((x) => !x)} data-more={role}>
        {row.more}
      </button>
      {open &&
        (phone ? (
          <Sheet title={`${row.label}${row.token ? ` ${row.token}` : ""}`} onClose={close}>
            <SlotMenuBody v={v} role={role} phone onDone={close} />
          </Sheet>
        ) : (
          <Popover at={at} label={`${row.label} pictures`} onClose={close} className="sv-slotpop">
            <SlotMenuBody v={v} role={role} phone={false} onDone={close} />
          </Popover>
        ))}
    </div>
  );
}

function VoiceRow({ v }: { v: V }) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="sv-slot voice" data-slot="voice">
      <span className="lab">
        {STUDIO_COPY.voice}
        <span className="tok">{v.m.tokens.voice}</span>
      </span>
      {v.d.voice ? (
        <span className="sv-voice">
          <span className="n">{v.d.voice.name}</span>
          <button type="button" className="sv-link mute" onClick={St.clearVoice}>
            {STUDIO_COPY.voiceRemove}
          </button>
        </span>
      ) : (
        <button type="button" className="sv-voiceadd" onClick={() => file.current?.click()} data-voice-add>
          {STUDIO_COPY.voiceAdd}
        </button>
      )}
      <input
        ref={file}
        type="file"
        accept="audio/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) St.setVoice(f);
        }}
      />
    </div>
  );
}

/** Extras (EX2 — opus5-changes/2026-10-25-extras/BRIEFS.md decision 4): her Extras pictures as toggles (by label, off by
 *  default, the label under each, its @Image when it goes) — Seedance only since round 11 (Wan's extras are her grid's):
 *  after the outfit. None of hers → the line and her page. */
function ExtrasSection({ v, phone }: { v: V; phone: boolean }) {
  const { d, m, c } = v;
  if (!c) return null;
  const x = videoExtrasOf(m, c, d.herExtras, { picks: d.picks, outfit: !!v.outfit.url, background: !!d.background, props: d.props.length });
  return (
    <section className="sv-sec" data-section="extras">
      <div className="sv-hd">
        <span className="l">{STUDIO_COPY.extras}</span>
        {!x.none && <span className="tok">{x.count}</span>}
      </div>
      {x.none ? (
        <span className="sv-line" data-extras-none>
          {STUDIO_COPY.extrasNone}{" "}
          <Link href={`/characters/${encodeURIComponent(c.id)}`} className="sv-link inl">
            {STUDIO_COPY.herPage}
          </Link>
        </span>
      ) : (
        <>
          <div className="si-extras" data-her-extras={x.toggles.filter((t) => t.on).length}>
            {x.toggles.map((t) => (
              <div key={t.assetId} className={`si-her${t.on ? " on" : ""}`} data-her-extra={t.assetId} data-on={t.on ? "1" : "0"}>
                <button type="button" aria-pressed={t.on} title={t.title} className={`sv-th${t.on ? " on" : ""}`} style={{ width: phone ? t.widthPhone : t.width }} onClick={() => St.toggleHerExtra(t.assetId)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl(t.url, 200)} alt="" onError={thumbFallback} draggable={false} />
                  {t.tok && <span className="tg">{t.tok}</span>}
                </button>
                <span className={`lb${t.bad ? " bad" : ""}`}>{t.label}</span>
              </div>
            ))}
          </div>
          <span className="sv-line">{x.line}</span>
        </>
      )}
    </section>
  );
}

function NoteSection({ v, phone, tag = null }: { v: V; phone: boolean; tag?: string | null }) {
  const label = (
    <label htmlFor={`sv-note${phone ? "-p" : ""}`} className="sv-hd l">
      {STUDIO_COPY.note}
    </label>
  );
  return (
    <section className="sv-sec last" data-section="note">
      {/* round 11 (SR4 — CHANGES §3.6): a bulk reel's own note carries `Only this reel` on the label row */}
      {tag ? (
        <div className="sv-hd row">
          {label}
          <span className="sv-own" data-only-this-reel="note">{tag}</span>
        </div>
      ) : (
        label
      )}
      <input
        id={`sv-note${phone ? "-p" : ""}`}
        className="sv-input"
        type="text"
        value={v.d.note}
        maxLength={1000}
        placeholder={STUDIO_COPY.notePlaceholder}
        onChange={(e) => St.setNote(e.target.value)}
        data-note
      />
    </section>
  );
}

/** a reel opened from the bulk (round 11 SR4; round 12 SR5 — wan-bulk-round-12 CHANGES §3, BRIEF F6): no band (the way back
 *  and ‹ › are in the mode row); `Only this reel` on her pictures and the note when it has its own; the Outfit, Background
 *  and Props rows ARE the reel's own pictures (no tag, never her ★ default — the outfit it was given, or none) */
export type VideoBulkProps = { own: Partial<Record<"pics" | "note", boolean>>; tag: string };
function InputsPane({ v, phone, onPickClip, bulk = null }: { v: V; phone: boolean; onPickClip: (anchor: HTMLElement | null) => void; bulk?: VideoBulkProps | null }) {
  const { d, n } = v;
  const wan = v.m.key === "wan";
  // AN1: her ★ default outfit until the row is changed; round 11: × = no outfit picture (Own clothes and None are one)
  const now = St.outfitNow(d);
  const own = (k: keyof VideoBulkProps["own"]) => (bulk?.own[k] ? bulk.tag : null);
  return (
    <>
      <ClipSection v={v} phone={phone} onPick={onPickClip} />
      <section className="sv-sec" data-section="character">
        {phone ? (
          <CharacterButton v={v} phone />
        ) : (
          <div className="sv-hd row">
            <span className="l">{STUDIO_COPY.character}</span>
            <CharacterButton v={v} phone={false} />
          </div>
        )}
        {wan ? (
          <HerPictures
            character={v.c}
            ticked={v.herPicks?.ticked ?? []}
            added={v.herPicks?.added ?? []}
            tokens={n?.tokens ?? {}}
            onToggle={St.toggleHerPicture}
            addLibrary={St.herPictureFromLibrary}
            upload={St.herPictureUpload}
            tag={own("pics")}
          />
        ) : (
          <>
            {SLOT_ROLES.map((r) => (
              <SlotRowView key={r} v={v} role={r} phone={phone} />
            ))}
            <VoiceRow v={v} />
          </>
        )}
      </section>
      <OutfitRow hasCharacter={!!v.c} outfit={now.outfit} isDefault={bulk ? false : now.isDefault} token={wan ? (n?.outfit ?? null) : v.toks.outfit} onLibrary={St.openOutfits} onNone={St.outfitNone} />
      {!wan && <ExtrasSection v={v} phone={phone} />}
      {wan && (
        <BackgroundPropsRows
          background={d.background}
          backgroundToken={n?.background ?? null}
          props={d.props}
          propTokens={n?.props ?? []}
          room={MAX_PROPS - (n?.extras.length ?? 0) - d.props.length}
          onBackground={St.pickBackground}
          onProps={St.propFromLibrary}
          onPropLabel={St.setPropLabel}
          onPropRemove={St.removeProp}
        />
      )}
      <NoteSection v={v} phone={phone} tag={own("note")} />
    </>
  );
}

// ── the prompt pane (§4) ──────────────────────────────────────────────────────────────────────────────────────────
function PrepareButton({ v, phone = false }: { v: V; phone?: boolean }) {
  const again = !!v.d.prepared || v.d.prep.state === "failed";
  const label = again ? STUDIO_COPY.prepareAgain : STUDIO_COPY.prepare;
  const price = STUDIO_COPY.prepPrice[v.m.key];
  return (
    <button
      type="button"
      className={phone ? "sv-pprep" : "sv-prep"}
      aria-disabled={!v.canPrepare}
      title={v.m.key === "wan" ? STUDIO_COPY.prepTipWan : STUDIO_COPY.prepTip(price)}
      onClick={() => v.canPrepare && St.prepare()}
      data-prepare
    >
      {!phone && <SparkLines />}
      {label}
      <span className="p">{price}</span>
    </button>
  );
}

/** ST4: Simple prompt (Wan only) — the script's text from the slots, no model, no price (free is never displayed) */
function SimpleButton({ v, phone = false }: { v: V; phone?: boolean }) {
  if (v.m.key !== "wan") return null;
  return (
    <button
      type="button"
      className={phone ? "sv-pprep simple" : "sv-prep simple"}
      aria-disabled={!v.canSimple}
      aria-label={STUDIO_COPY.simple}
      title={STUDIO_COPY.simpleTip}
      onClick={() => v.canSimple && St.simplePrompt()}
      data-simple
    >
      {/* the phone's action bar: the short word (the bar holds Prepare and Run beside it) */}
      {phone ? STUDIO_COPY.simplePhone : STUDIO_COPY.simple}
    </button>
  );
}

/** round 11 (CHANGES §3.7; RULE-actions 4): the brief's only two doors to the machinery — links inside the status sentence,
 *  so they stay underlined: `Open the run` (the run in History) and `Open the workflow` (the mode's built-in) */
function WorkflowLink({ v }: { v: V }) {
  return (
    <Link href={workflowHref(v.m)} className="ul" title={STUDIO_COPY.workflowTip(WORKFLOW_NAMES[v.m.key])} data-open-workflow>
      {STUDIO_COPY.openWorkflow}
    </Link>
  );
}
function DoorsLine({ v, run }: { v: V; run: string | null | undefined }) {
  return (
    <div className="lk" data-doors>
      {run && (
        <Link href={run} className="ul" title={STUDIO_COPY.openRunTip} data-open-run>
          {STUDIO_COPY.openRun}
        </Link>
      )}
      <WorkflowLink v={v} />
    </div>
  );
}

function StatusBlock({ v, phone = false }: { v: V; phone?: boolean }) {
  const st = v.status;
  return (
    <div className={`sv-status${phone ? " phone" : ""}`} data-status={v.s.opening ? "opening" : v.s.openError ? "notOpened" : st.kind}>
      {st.kind === "before" && v.s.opening && <span>{OPEN_COPY.opening(runShortId(v.s.opening))}</span>}
      {st.kind === "before" && !v.s.opening && v.s.openError && (
        <div className="sv-red">
          <span className="w">
            <b>{OPEN_COPY.notOpened}</b>
            {` — ${v.s.openError}`}
          </span>
        </div>
      )}
      {st.kind === "before" && !v.s.opening && !v.s.openError && (
        <div className="l1">
          {/* SR6: with a clip, no `Prepare writes it from the clip, or type your own.` — Open the workflow alone */}
          <span className="sp">{v.d.clip ? null : st.text}</span>
          <WorkflowLink v={v} />
        </div>
      )}
      {st.kind === "typed" && (
        <>
          <span>{st.text}</span>
          <DoorsLine v={v} run={null} />
        </>
      )}
      {st.kind === "opened" && <OpenedStatus line={st.line} />}
      {st.kind === "preparing" && (
        <>
          <div className="l1">
            <Spin />
            <span className="ink w5">{st.text}</span>
          </div>
          <div className="steps">
            {st.steps.map((x) => (
              <span key={x.text} className={x.state}>
                {x.text}
              </span>
            ))}
          </div>
        </>
      )}
      {st.kind === "failed" && (
        <div className="sv-red">
          <span className="w">
            <b>{st.head}</b>
            {st.words}
          </span>
          {st.href && (
            <Link href={st.href} className="ul">
              {STUDIO_COPY.openRun}
            </Link>
          )}
        </div>
      )}
      {st.kind === "runFailed" && (
        <div className="sv-red">
          <span className="w">
            <b>{st.head}</b>
            {st.words}
          </span>
          <Link href={st.href} className="ul">
            {STUDIO_COPY.openRun}
          </Link>
        </div>
      )}
      {st.kind === "running" && (
        <>
          <div className="l1">
            <Spin />
            <span>{st.text}</span>
          </div>
          <DoorsLine v={v} run={st.href} />
        </>
      )}
    </div>
  );
}

/** the prepared line: "Prepared with Wan 3.0 · run 5e35 · $0.0051" — the run id in mono, Edited · Revert on the right (the
 *  phone: on their own line); the notes; round 11: the second line `Open the run · Open the workflow` */
function PreparedLine({ v, phone = false }: { v: V; phone?: boolean }) {
  const st = v.status;
  if (st.kind !== "prepared") return null;
  const m = /^(.*run )(\w{4})(.*)$/.exec(st.text);
  return (
    <div className={`sv-status${phone ? " phone" : ""}`} data-status="prepared">
      <div className="l1">
        {!phone && <Tick />}
        <span className="pl">
          {m ? (
            <>
              {m[1]}
              <span className="mono">{m[2]}</span>
              {m[3]}
            </>
          ) : (
            st.text
          )}
        </span>
        {!phone && <span className="sp" />}
        {!phone && st.edited && <EditedRevert />}
      </div>
      {phone && st.edited && (
        <div className="l2">
          <EditedRevert />
        </div>
      )}
      {st.notes.map((n) => (
        <span key={n.text} className={`nt${n.ink ? " ink" : ""}`} {...(n.text === STUDIO_COPY.picsChanged ? { "data-pics-changed": true } : {})}>
          {n.text}
        </span>
      ))}
      <DoorsLine v={v} run={st.href} />
    </div>
  );
}
/** Edited (the --m-mark chip) · Revert — round 11 (CHANGES §8, RULE-actions 3): a quiet button, never underlined */
function EditedRevert() {
  return (
    <>
      <span className="sv-edited" data-edited>
        {STUDIO_COPY.edited}
      </span>
      <button type="button" className="sv-ol q sv-rv" onClick={St.revert} data-revert>
        {STUDIO_COPY.revert}
      </button>
    </>
  );
}

const SKEL = ["30%", "96%", "92%", "88%", "60%", "26%", "94%", "90%", "72%", "34%", "95%", "81%"];
function PromptBody({ v, phone }: { v: V; phone: boolean }) {
  const thumbs = useMemo(() => slotThumbsOf(v), [v]);
  // Wan: the chips by token text (a background and props shift the numbers after the outfit — the job's @ order)
  const { d, outfit, m } = v;
  // ST4: both models by token text — an emptied slot moves the tokens after it up; a token with nothing behind it is red.
  // Round 11: Wan's chips follow the grid's numbering ("No picture in this place now" when none is behind a token); kept
  // by value (the numbering is read fresh each render)
  const chipsKey = JSON.stringify(
    v.n
      ? wanGridTokenThumbsOf(v.n, { outfitUrl: outfit.url, background: d.background, props: d.props, thumb: (u) => thumbUrl(u, 64) })
      : videoTokenThumbsOf(m, { picks: d.picks, outfitUrl: outfit.url, background: null, props: [], herExtras: d.herExtras, c: v.c, thumb: (u) => thumbUrl(u, 64) }),
  );
  const byTok = useMemo(() => JSON.parse(chipsKey) as TokenThumbs, [chipsKey]);
  if (v.preparing && !v.d.prompt)
    return (
      <div className="sv-skel" aria-hidden>
        {SKEL.map((w, i) => (
          <span key={i} style={{ width: w }} />
        ))}
      </div>
    );
  if (v.preparing)
    return (
      <div className="sv-skel" aria-hidden>
        {SKEL.map((w, i) => (
          <span key={i} style={{ width: w }} />
        ))}
      </div>
    );
  const placeholder = !v.d.clip ? STUDIO_COPY.placeholderNoClip : phone ? STUDIO_COPY.placeholderPhone : STUDIO_COPY.placeholder[v.m.key];
  return (
    <PromptEditor
      value={v.d.prompt}
      prepared={v.d.prepared?.text ?? null}
      slots={thumbs}
      byTok={byTok}
      tokenMode={m.key}
      placeholder={placeholder}
      emptyTitle={m.key === "wan" ? STUDIO_COPY.emptyPlace : STUDIO_COPY.emptySlot}
      disabled={v.running}
      phone={phone}
      onChange={St.setPrompt}
    />
  );
}

function SettingControl({ row, v, phone }: { row: SettingRow; v: V; phone: boolean }) {
  const onSel = (val: string) => {
    if (row.key === "duration") St.setSetting("duration", val === "auto" ? "auto" : Number(val));
    else if (row.key === "audio") St.setSetting("audio", val === "true");
    else if (row.key === "resolution" || row.key === "ratio") St.setSetting(row.key, val);
  };
  const st = v.st;
  const cur = row.key === "duration" ? String(st.duration) : row.key === "audio" ? String(st.audio) : row.key === "seed" ? st.seed : String(st[row.key]);
  if (phone) {
    return (
      <label className={`sv-prow${row.edited ? " mk" : ""}`} data-setting={row.key}>
        <span className="l">{row.label}</span>
        <span className="v">{row.value}</span>
        {row.menu && <Chev size={12} d="M9 6l6 6-6 6" />}
        {row.menu && row.key !== "seed" && (
          <select value={cur} onChange={(e) => onSel(e.target.value)} aria-label={row.label}>
            {row.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
        {row.key === "seed" && (
          <input inputMode="numeric" value={st.seed} placeholder={STUDIO_COPY.random} aria-label={row.label} onChange={(e) => St.setSetting("seed", e.target.value.replace(/\D/g, "").slice(0, 10))} />
        )}
      </label>
    );
  }
  return (
    <div className="sv-set" data-setting={row.key}>
      <span className="l">{row.label}</span>
      {!row.menu ? (
        <span className="v plain">{row.value}</span>
      ) : row.key === "seed" ? (
        <span className={`v box${row.edited ? " mk" : ""}`}>
          <input inputMode="numeric" value={st.seed} placeholder={STUDIO_COPY.random} aria-label={row.label} onChange={(e) => St.setSetting("seed", e.target.value.replace(/\D/g, "").slice(0, 10))} />
        </span>
      ) : (
        <span className={`v box${row.edited ? " mk" : ""}`}>
          <span className="t">{row.value}</span>
          <Chev />
          <select value={cur} onChange={(e) => onSel(e.target.value)} aria-label={row.label}>
            {row.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </span>
      )}
    </div>
  );
}

function RunButton({ v, phone = false, onRan }: { v: V; phone?: boolean; onRan?: () => void }) {
  const done = v.run?.status === "done" || v.run?.status === "failed";
  const label = v.running ? STUDIO_COPY.runningBtn : done ? STUDIO_COPY.runAgain : STUDIO_COPY.run;
  const go = () => {
    if (!v.canRun) return;
    void St.run({ seconds: v.price.seconds, usd: v.price.usd });
    onRan?.();
  };
  return (
    <button type="button" className={phone ? "sv-prun" : "sv-run"} aria-disabled={!v.canRun} title={STUDIO_COPY.runTip} onClick={go} data-run>
      {v.running ? <Spin on /> : <PlayGlyph size={phone ? 11 : 10} />}
      {label}
      {v.price.runPrice && <span className="p">{v.price.runPrice}</span>}
    </button>
  );
}

function PromptPane({ v }: { v: V }) {
  const rows = settingsRows(v.m, v.st, v.d.clip ? sentSecondsOf(v.m, v.d.clip.seconds, "auto") || null : null, v.d.prepared?.model === v.m.key ? v.d.prepared.settings : null);
  return (
    <>
      <div className="sv-phd">
        <span className="t">{STUDIO_COPY.prompt}</span>
        <span className="sp" />
        <SimpleButton v={v} />
        <PrepareButton v={v} />
      </div>
      {v.status.kind === "prepared" ? <PreparedLine v={v} /> : <StatusBlock v={v} />}
      <div className={`sv-pbody${v.running ? " dim" : ""}`}>
        <PromptBody v={v} phone={false} />
      </div>
      <div className="sv-settings">
        {rows.map((r) => (
          <SettingControl key={r.key} row={r} v={v} phone={false} />
        ))}
      </div>
      <div className="sv-foot">
        {v.refusal ? (
          <div className="sv-red foot" data-refused={v.refusal.kind}>
            <span className="w">{v.refusal.text}</span>
            <Link href={v.refusal.href} className="sv-ol sm">
              {v.refusal.action}
            </Link>
          </div>
        ) : (
          <span className="sv-price" title={v.priceTitle} data-quoted={v.price.quoted ? "" : undefined}>{v.priceLine}</span>
        )}
        <RunButton v={v} />
      </div>
    </>
  );
}

// ── the stage (§5) ────────────────────────────────────────────────────────────────────────────────────────────────
function StageBody({ v, phone, onPick, onOpen }: { v: V; phone: boolean; onPick: (anchor: HTMLElement | null) => void; onOpen: (key: "out" | "orig") => void }) {
  const { d, m, run } = v;
  St.useTicker(v.running);
  // VT2: the speaker shows the app's one volume (heard = not muted, level above 0)
  const heard = audibleOf(useAppVolume());
  const view = stageOf({ model: m, hasClip: !!d.clip, run, now: v.s.now });
  const two = stageHasTwo(view);
  const cap = studioModelOf(run?.model ?? m.key) ?? m;
  const over = d.clip ? d.clip.seconds > cap.cap + 0.05 : false;
  const origLen = d.clip ? (over ? STUDIO_COPY.uses(clock(d.clip.seconds), cap.cap) : clock(d.clip.seconds)) : "";
  const used = d.clip && over ? `${Math.round((cap.cap / d.clip.seconds) * 1000) / 10}%` : "100%";
  const origUrl = run?.clip?.url ?? d.clip?.url ?? null;
  const origPoster = run?.clip?.poster ?? d.clip?.poster ?? null;
  // SR7: what is drawn under the cards — the CSS keeps its height out of theirs (the cards fill the rest of the stage)
  const below = view.kind === "running" ? "line" : (view.kind === "done" || view.kind === "failed") && run ? "acts" : null;
  if (view.kind === "drop") {
    return (
      <div
        className="sv-drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) St.uploadClip(f);
        }}
        data-drop
      >
        <span className="t">{STUDIO_COPY.dropTitle}</span>
        <span className="l">{STUDIO_COPY.dropLineOf(m.label, m.cap)}</span>
        <div className="b">
          {STUDIO_COPY.sources.map((s) => (
            <button key={s} type="button" className="sv-ol" onClick={(e) => onPick(phone ? null : (e.currentTarget as HTMLElement))} data-source={s}>
              {s}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className={`sv-cards${two ? " two" : ""}`} data-below={below ?? undefined}>
      <div className="row">
        {origUrl && (
          <HoverClip url={origUrl} poster={origPoster} className="sv-card" onOpen={() => onOpen("orig")}>
            <span className="tl">{STUDIO_COPY.original}</span>
            <span className="bl">{origLen}</span>
            <Speaker on={heard} />
            <span className="bar">
              <span style={{ width: used }} />
            </span>
          </HoverClip>
        )}
        {view.kind === "running" && (
          <div className="sv-card run">
            {origPoster && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(origPoster, 400)} alt="" onError={thumbFallback} />
            )}
            <div className="mid">
              <span className="a">{view.card}</span>
              <span className="b">{view.time}</span>
              {/* PG1 (2026-10-19): no bar — Wan / Seedance send no progress; the time words only (never a bar that pretends) */}
            </div>
            <span className="tl">{run?.characterName}</span>
          </div>
        )}
        {view.kind === "done" && run?.video && (
          <HoverClip url={run.video} poster={posterUrlOf(run.video)} className="sv-card" onOpen={() => onOpen("out")}>
            <span className="tl">{run.characterName}</span>
            <span className="bl">{clock(run.seconds)}</span>
            <Speaker on={heard} />
          </HoverClip>
        )}
        {/* SR6: the phone's dashed card says nothing — its words are its title and aria-label */}
        {view.kind === "clip" && phone && <div className="sv-card wait" role="img" aria-label={STUDIO_COPY.phoneWait} title={STUDIO_COPY.phoneWait} />}
        {view.kind === "failed" && (
          <div className="sv-card fail">
            <span className="tl">{run?.characterName}</span>
            <span className="w">{view.words}</span>
          </div>
        )}
      </div>
      {below === "line" && <span className="sv-under">{phone ? STUDIO_COPY.phoneLeave : STUDIO_COPY.leaveLine}</span>}
      {below === "acts" && run && (
        <div className={`sv-acts${phone ? " phone" : ""}`}>
          <Link href={`/history/${run.runId}`} className="sv-ol" data-open-history>
            {phone ? STUDIO_COPY.phoneHistory : STUDIO_COPY.openHistory}
          </Link>
          <button type="button" className="sv-ol" title={STUDIO_COPY.reuseTip} onClick={() => void St.reuse(run.runId)} data-reuse>
            {STUDIO_COPY.reuse}
          </button>
          {run.video && (
            <button type="button" className="sv-ol" onClick={() => void downloadUrl(run.video!)} data-download>
              {!phone && <Down />}
              {STUDIO_COPY.download}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SessionStrip({ v, phone }: { v: V; phone: boolean }) {
  const ses = sessionOf(v.s.session, v.d.runId);
  // SR6: no `This session · 0 runs` / `Your runs from this visit line up here.` — the strip comes with the first run
  if (!ses.tiles.length) return null;
  return (
    <div className={`sv-session${phone ? " phone" : ""}`} data-session>
      <div className="hd">
        <span className="l">{ses.head}</span>
        <Link href="/history" className="a">
          {phone ? STUDIO_COPY.phoneHistory : STUDIO_COPY.allHistory}
        </Link>
      </div>
      <div className="tiles">
        {ses.tiles.map((t) => (
          <button key={t.runId} type="button" title={t.title} className={`t${t.current ? " on" : ""}${t.running ? " run" : ""}`} onClick={() => St.showRun(t.runId)} data-session-run={t.runId}>
            {t.thumb &&
              (/\.(mp4|mov|webm)(\?|$)/i.test(t.thumb) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(posterUrlOf(t.thumb) ?? t.thumb, 200)} alt="" onError={thumbFallback} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(t.thumb, 200)} alt="" onError={thumbFallback} />
              ))}
            {t.running && <Spin on />}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── the model rows: a run's video lands the moment its row does (Realtime) ───────────────────────────────────────
function useRowsLanding(v: V): void {
  const { runs } = useModelRuns();
  const ids = v.s.session.filter((r) => r.status === "running").map((r) => r.runId).join(",");
  useEffect(() => {
    if (!ids) return;
    const want = new Set(ids.split(","));
    for (const j of runs) {
      const w = workflowRunOf(j.params);
      if (!w || !want.has(w.id)) continue;
      if (j.status === "done") St.rowLanded(w.id, j.images?.[0] ?? null, null);
      else if (j.status === "error") St.rowLanded(w.id, null, j.error ?? "failed");
    }
  }, [runs, ids]);
}

// ── the mode ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** round 11 (the brief's SR1 §2 contract): `model` — the route's (/studio/wan → "wan", /studio/seedance → "seedance");
 *  there is no Model switch. Default Wan 3.0. */
export default function VideoMode({ phone, model = "wan", bulk = null }: { phone: boolean; model?: StudioKey; bulk?: VideoBulkProps | null }) {
  const v = useVideo(model);
  // the draft follows the mode (a fresh /studio/seedance draft starts as Wan's; a draft from before round 11 may hold the
  // other model) — after the page's begin() has read it, so its model is checked on every change
  const draftModel = v.d.model;
  useEffect(() => {
    if (draftModel !== model) St.lockModel(model);
  }, [draftModel, model]);
  useRowsLanding(v);
  useAmbient(v.d.clip ? (v.d.clip.poster ?? posterUrlOf(v.d.clip.url)) : null);
  const [picker, setPicker] = useState<{ anchor: DOMRect | null } | null>(null);
  const openPicker = useCallback((a: HTMLElement | null) => setPicker({ anchor: a?.getBoundingClientRect() ?? null }), []);
  const [pane, setPane] = useState<PhonePane>("inputs");
  // ⌘⏎ runs (the Run tooltip)
  const runRef = useRef<() => void>(() => {});
  const { canRun } = v;
  const { seconds: runSeconds, usd: runUsd } = v.price;
  useEffect(() => {
    runRef.current = () => {
      if (canRun) void St.run({ seconds: runSeconds, usd: runUsd });
    };
  }, [canRun, runSeconds, runUsd]);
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
  const pickerNode = picker && <ClipPicker phone={phone} anchor={picker.anchor} character={v.c} current={v.d.clip?.url ?? null} onClose={() => setPicker(null)} />;
  // ST4: a stage card clicked → the Panel lightbox (her version carries the clip as its source: Side by side there)
  const [lb, setLb] = useState<string | null>(null);
  const lbItems = useMemo(
    () => stageLightboxItemsOf({ run: v.run, clip: v.d.clip ? { url: v.d.clip.url, poster: v.d.clip.poster, seconds: v.d.clip.seconds } : null, name: v.run?.characterName ?? "" }) as unknown as LbItem[],
    [v.run, v.d.clip],
  );
  const lightbox = <Lightbox items={lbItems} openKey={lb && lbItems.some((x) => x.key === lb) ? lb : null} onOpen={setLb} />;

  if (phone) {
    const news = v.running || v.run?.status === "done";
    const tabs = phoneTabsOf(pane, !!news);
    return (
      <div className="sv-phone" data-studio="video">
        <div className="sv-ptabs">
          <div className="hl-segc s36 fill" role="tablist" aria-label={STUDIO_COPY.paneLabel}>
            {tabs.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={t.on} className={t.on ? "on" : undefined} onClick={() => setPane(t.key)} data-pane={t.key}>
                {t.label}
                {t.dot && <span className="dot" aria-hidden />}
              </button>
            ))}
          </div>
        </div>
        <div className="sv-pmain" data-pane-body={pane}>
          {pane === "inputs" && <InputsPane v={v} phone onPickClip={openPicker} bulk={bulk} />}
          {pane === "prompt" && (
            <>
              {v.status.kind === "prepared" ? <PreparedLine v={v} phone /> : <StatusBlock v={v} phone />}
              <div className={`sv-ppbody${v.running ? " dim" : ""}`}>
                <PromptBody v={v} phone />
              </div>
              <div className="sv-psettings">
                <span className="hd">{STUDIO_COPY.settings}</span>
                {settingsRows(v.m, v.st, v.d.clip ? sentSecondsOf(v.m, v.d.clip.seconds, "auto") || null : null, v.d.prepared?.model === v.m.key ? v.d.prepared.settings : null).map((r) => (
                  <SettingControl key={r.key} row={r} v={v} phone />
                ))}
                <span className="pr" title={v.priceTitle} data-quoted={v.price.quoted ? "" : undefined}>{v.priceLine}</span>
              </div>
            </>
          )}
          {pane === "stage" && (
            <div className="sv-pstage">
              <div className="hd">
                <span className="t">{stageOf({ model: v.m, hasClip: !!v.d.clip, run: v.run, now: v.s.now }).kind === "done" ? STUDIO_COPY.sideBySide : STUDIO_COPY.stage}</span>
              </div>
              <StageBody v={v} phone onPick={openPicker} onOpen={setLb} />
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
            <>
              <PrepareButton v={v} phone />
              <SimpleButton v={v} phone />
            </>
          )}
          <RunButton v={v} phone onRan={() => setPane("stage")} />
        </div>
        {pickerNode}
        {lightbox}
      </div>
    );
  }

  const stage = stageOf({ model: v.m, hasClip: !!v.d.clip, run: v.run, now: v.s.now });
  return (
    <div className={`sv-panes${stageHasTwo(stage) ? " two" : ""}`} data-studio="video" data-panes={stageHasTwo(stage) ? "two" : "one"}>
      <aside className="sv-in" aria-label="Inputs">
        <InputsPane v={v} phone={false} onPickClip={openPicker} bulk={bulk} />
      </aside>
      <main className="sv-mid" aria-label={STUDIO_COPY.prompt}>
        <PromptPane v={v} />
      </main>
      <section className="sv-stage" aria-label={STUDIO_COPY.stage}>
        <div className="sv-shd">
          {stage.kind !== "drop" && (
            <>
              <span className="t">{stage.title}</span>
              {/* SR6: `Stage` alone until a run (no `The clip, until you run`); a run's line stays */}
              {stage.kind !== "clip" && <span className="s">{stage.sub}</span>}
            </>
          )}
          {stage.kind === "drop" && <span className="t">{STUDIO_COPY.stage}</span>}
        </div>
        <div className="sv-sbody">
          <StageBody v={v} phone={false} onPick={openPicker} onOpen={setLb} />
        </div>
        <SessionStrip v={v} phone={false} />
      </section>
      {pickerNode}
      {lightbox}
    </div>
  );
}

export type { StudioKey, TokenSlot, StageRun };
