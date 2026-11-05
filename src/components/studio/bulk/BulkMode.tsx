"use client";

// Wan 3.0 bulk (round 11, slice SR4, 2026-10-31; round 12, slice SR5, 2026-11-05 — design/2026-10-31-saturday-studio-brief/
// handoff/wan-bulk-round-12 CHANGES §1–§3, Bulk2.dc.html / Bulk2-Prepared / Bulk2-Running / Bulk2-Done / Bulk2-Reel are the
// values; round 11's CHANGES §5.3, §5.5, §5.7, §5.8, §7, §8 and RULE-actions stand where round 12 is silent;
// opus5-changes/2026-11-05-wan-bulk-round-12/BRIEF.md F1–F11). Daniel (2026-11-01): "we're basically never going to be using
// same outfit, same background, same prop for all of them"; "I should be able to actually see what's happening in the reel";
// "I should be able to add references from this big right side".
//   Left, 360: FOR ALL THE REELS — only what goes to every reel: the band `For all 7 reels`, her pictures
//   (inputs/HerPictures), the Note (`For every reel. Optional`), the Settings (2 × 2). No Outfit, Background or Props (F1:
//   each reel's own).
//   Right: THE REELS — the header (☐ select all · `Reels` · `6 in · 1 left out` · Simple prompts · Prepare all ≈ $0.07), the
//   status line + `Open the workflow`, one tall row per reel (16 · 168 · 168 · 1fr · auto: ☐ · the original 168 × 299 that
//   plays on hover · her version's slot · line 1 (# · @handle · `0:11 · ≈ $0.67` · its status), References (`Her pictures ·
//   for all` ∣ `This reel · only here` with its outfit, its other pictures, `+ Outfit`, `+ Picture`, ×), the yellow chips ·
//   ▶ `Open ›` × / `Put back`), the list scrolls (about two and a half rows at 1440 × 900 — SR7); the footer (round 11's).
//   A REEL OPENED (`?open=3`): the single Wan screen (VideoMode) for that reel — no band (F5: the way back and ‹ › are in
//   the mode row, StudioPage); `Only this reel` on her pictures and the note it has of its own; its Outfit / Background /
//   Props rows ARE its own pictures (F6).
//   The phone (round 11 decision 11; F9 — not drawn): tabs `Inputs ∣ Reels`; a row = the clip · the handle and the price ·
//   the status (her version's still) · Open ›; `+ Outfit` / `+ Picture` are on the reel's own screen; the 72 px action bar.
// The words and the states are studioView's bulkViewOf (pure, golden-pinned); the calls are useStudio's bulk actions. Never
// a "$0", never "free" on the page (Simple prompts' tooltip is the designer's).
// SR6 (2026-11-05 — opus5-changes/2026-11-05-wan-bulk-round-12/BRIEF-SR6-less-text.md; Daniel: "it should be intuitive what
// goes where"): the band `For all 4 reels` alone; no `Her page`, no line under her grid, no length line under the settings
// (the Settings header's title); set up, the status line says nothing (Open the workflow stays); the rows' groups read `For
// all` ∣ `This reel` (the old words their titles), no name under a reference tile (its title), `+ Outfit` / `+ Picture` with
// no word under them; the footer `4 reels · 43 s · on your key`. The phone: the same cuts.
// SR7 (2026-11-05 — opus5-changes/2026-11-05-wan-bulk-round-12/BRIEF-SR7-bigger-media.md; Daniel: "ok we can make media
// bigger on the reels panel now"): the original and her version 168 × 299 (was 112 × 199; the row 16 · 168 · 168 · 1fr ·
// auto, about two and a half rows at 1440 × 900), the reference and add tiles 76 × 101 (was 60 × 80) — studio.css's .bk-
// block; the markup and the model unchanged. The phone: unchanged.

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { characterAvatar } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { posterUrlOf } from "@/lib/poster";
import { audibleOf, useAppVolume } from "@/lib/ui/volume";
import { useAmbient } from "@/components/shell/Ambient";
import Sheet from "@/components/shell/Sheet";
import { useDownloadSet } from "@/components/feed/useDownloadSet";
import {
  BULK_COPY, FALLBACK_RATE, STUDIO_COPY, STUDIO_MODELS, WORKFLOW_NAMES, bulkNumberingOf, bulkOwnFlagsOf, bulkOpenHref, bulkViewOf, settingsRows, workflowHref,
  type BulkDraft, type BulkRowView, type BulkTile, type BulkView, type SettingRow,
} from "@/components/studio/studioView";
import HerPictures from "@/components/studio/inputs/HerPictures";
import VideoMode, { HoverClip, Popover, useAnchor, useRate } from "@/components/studio/VideoMode";
import * as St from "@/components/studio/useStudio";

const WAN = STUDIO_MODELS[0];

// ── glyphs ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const Chev = ({ size = 9, d = "M6 9l6 6 6-6", w = 2.6 }: { size?: number; d?: string; w?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
const Tick = ({ size = 11, w = 3 }: { size?: number; w?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
const Dash = () => (
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" aria-hidden>
    <path d="M6 12h12" />
  </svg>
);
const Play = ({ size = 10 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M7 4.5v15l12-7.5z" />
  </svg>
);
const X = ({ size = 12, w = 2.2 }: { size?: number; w?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" aria-hidden>
    <path d="M6 6l12 12 M18 6L6 18" />
  </svg>
);
const Plus = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M12 5v14 M5 12h14" />
  </svg>
);
const Down = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 4v11 M7 10l5 5 5-5 M5 20h14" />
  </svg>
);
const SparkLines = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 6h10 M4 12h16 M4 18h12 M18 3.5l.8 1.7 1.7.8-1.7.8-.8 1.7-.8-1.7-1.7-.8 1.7-.8z" />
  </svg>
);
const Spin = ({ on = false }: { on?: boolean }) => <span className={`sv-spin${on ? " on" : ""}`} aria-hidden />;

// ── the view model the screen shares ─────────────────────────────────────────────────────────────────────────────────
function useBulkView(bulk: BulkDraft) {
  const s = St.useStudioStore();
  const c = St.characterOf(bulk.shared.characterId);
  const res = bulk.shared.settings.resolution;
  // the Studio prices by the run route's dry run (nothing run — QP1), FALLBACK_RATE until it answers (round 11 §7)
  const { rate } = useRate(WAN, res, c?.id ?? null);
  const rateOf = useCallback((r: string) => (r === res && rate !== null ? rate : (FALLBACK_RATE.wan[r] ?? 0)), [res, rate]);
  const view = bulkViewOf(bulk, { c, rate: rateOf, now: s.now });
  return { s, c, view };
}

// ── the left pane (§2.1): only what goes to every reel ────────────────────────────────────────────────────────────────
function CharacterMenu({ onDone }: { onDone: () => void }) {
  const s = St.useStudioStore();
  const list = s.characters ?? [];
  if (!list.length) return <span className="sv-mute sv-pad">{s.charError ?? STUDIO_COPY.noCharacters}</span>;
  return (
    <div className="sv-menu" role="menu">
      {list.map((c) => {
        const av = characterAvatar(c);
        const on = c.id === s.draft.characterId;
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
/** the character button (the single screen's): her for every reel — switching her ticks the new one's ★ defaults */
function CharacterButton({ phone }: { phone: boolean }) {
  const s = St.useStudioStore();
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const isOpen = open || s.askCharacter;
  const at = useAnchor(isOpen && !phone, btn, (r) => ({ left: Math.max(8, r.right - 260), top: r.bottom + 4, width: 260 }));
  const close = useCallback(() => {
    setOpen(false);
    St.closeAskCharacter();
  }, []);
  const c = St.characterOf(s.draft.characterId);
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
        <span className="n">{c?.name ?? STUDIO_COPY.pickCharacter}</span>
        <Chev size={phone ? 12 : 9} />
      </button>
      {isOpen &&
        (phone ? (
          <Sheet title={STUDIO_COPY.character} onClose={close}>
            <CharacterMenu onDone={close} />
          </Sheet>
        ) : (
          <Popover at={at} label={STUDIO_COPY.character} onClose={close} className="sv-charpop">
            <CharacterMenu onDone={close} />
          </Popover>
        ))}
    </>
  );
}
/** Settings: a 2-column grid (label 66): Resolution · Sound · Ratio · Seed — the length is each reel's own */
function BulkSetting({ row, phone }: { row: SettingRow; phone: boolean }) {
  const st = St.useStudioStore().draft.settings.wan;
  const onSel = (val: string) => {
    if (row.key === "audio") St.setSetting("audio", val === "true");
    else if (row.key === "resolution" || row.key === "ratio") St.setSetting(row.key, val);
  };
  const cur = row.key === "audio" ? String(st.audio) : row.key === "seed" ? st.seed : String(st[row.key]);
  return (
    <div className={`sv-set bk-set${phone ? " phone" : ""}`} data-setting={row.key}>
      <span className="l">{row.label}</span>
      {row.key === "seed" ? (
        <span className="v box">
          <input inputMode="numeric" value={st.seed} placeholder={STUDIO_COPY.random} aria-label={row.label} onChange={(e) => St.setSetting("seed", e.target.value.replace(/\D/g, "").slice(0, 10))} />
        </span>
      ) : (
        <span className="v box">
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
const SETTING_ORDER = ["resolution", "audio", "ratio", "seed"] as const;
function ForAllPane({ bulk, view, phone }: { bulk: BulkDraft; view: BulkView; phone: boolean }) {
  const s = St.useStudioStore();
  const d = s.draft;
  const c = St.characterOf(d.characterId);
  const n = bulkNumberingOf(bulk, null, c);
  const herPicks = St.herPicksOf(d);
  const rows = settingsRows(WAN, d.settings.wan, null, null);
  const settings = SETTING_ORDER.map((k) => rows.find((r) => r.key === k)!).filter(Boolean);
  return (
    <>
      <section className="bk-forall" data-for-all={view.inCount}>
        <span className="t">{view.forAll}</span>
      </section>
      <section className="sv-sec" data-section="character">
        {phone ? (
          <CharacterButton phone />
        ) : (
          <div className="sv-hd row">
            <span className="l">{STUDIO_COPY.character}</span>
            <CharacterButton phone={false} />
          </div>
        )}
        <HerPictures
          character={c}
          ticked={herPicks.ticked}
          added={herPicks.added}
          tokens={n.tokens}
          onToggle={St.toggleHerPicture}
          addLibrary={St.herPictureFromLibrary}
          upload={St.herPictureUpload}
          noFaceLine={BULK_COPY.herNoFace}
          addTip={BULK_COPY.addHerTip}
        />
      </section>
      <section className="sv-sec" data-section="note">
        <label htmlFor={`bk-note${phone ? "-p" : ""}`} className="sv-hd l">
          {STUDIO_COPY.note}
        </label>
        <input id={`bk-note${phone ? "-p" : ""}`} className="sv-input" type="text" value={d.note} maxLength={1000} placeholder={BULK_COPY.notePlaceholder} onChange={(e) => St.setNote(e.target.value)} data-note />
      </section>
      <section className="sv-sec last bk-settings" data-section="settings">
        <span className="sv-hd" title={BULK_COPY.settingsLine}>
          {STUDIO_COPY.settings}
        </span>
        <div className="grid">
          {settings.map((r) => (
            <BulkSetting key={r.key} row={r} phone={phone} />
          ))}
        </div>
      </section>
    </>
  );
}

// ── the right pane (§2.2–§2.5) ───────────────────────────────────────────────────────────────────────────────────────
function Checkbox({ checked, label, disabled, onClick, data }: { checked: "true" | "false" | "mixed"; label: string; disabled: boolean; onClick: () => void; data?: Record<string, string | number> }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} title={label} aria-disabled={disabled} className={`bk-cb${checked !== "false" ? " on" : ""}`} onClick={() => !disabled && onClick()} {...data}>
      {checked === "true" && <Tick size={10} w={3.6} />}
      {checked === "mixed" && <Dash />}
    </button>
  );
}
/** the phone's status cell (round 11's): the status over its sub line, her version's still once finished */
function StatusCell({ r }: { r: BulkRowView }) {
  return (
    <span className={`bk-st ${r.tone}${r.strong ? " b" : ""}`} title={r.title ?? undefined} data-state={r.state}>
      {r.spin && <Spin />}
      {r.check && <Tick />}
      {r.her &&
        (r.her.thumb ? (
          <span className="her" title={BULK_COPY.herVersion}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(r.her.thumb, 200)} alt={BULK_COPY.herVersion} onError={thumbFallback} />
          </span>
        ) : (
          <span className="her stub" title={BULK_COPY.herVersion}>
            <Play size={10} />
          </span>
        ))}
      <span className="tx">
        <span className="w">{r.status}</span>
        {r.sub && <span className="s">{r.sub}</span>}
      </span>
    </span>
  );
}
/** line 1's status (§2.3): a 1 × 12 divider, then `Not prepared` · `Preparing…` · ✓ `Prepared run 5e41` · ✓ `Written Simple
 *  prompt` · `Running 1:12` · `Finished run 7a14` (600) · `Left out` — and, not drawn, `Pictures changed` (F4) */
function StatusInline({ r }: { r: BulkRowView }) {
  return (
    <span className={`bk-sti ${r.tone}${r.strong ? " b" : ""}`} title={r.title ?? undefined} data-state={r.state}>
      {r.spin && <Spin />}
      {r.check && <Tick />}
      <span className="w">{r.status}</span>
      {r.sub && <span className="s">{r.sub}</span>}
    </span>
  );
}
/** the phone's 36 × 64 clip (round 11's) */
function ClipTile({ r, className }: { r: BulkRowView; className: string }) {
  if (!r.clip) return <span className={`${className} wait`} aria-hidden />;
  return <HoverClip url={r.clip.url} poster={r.clip.poster ?? posterUrlOf(r.clip.url)} className={className} />;
}
/** the chrome on a 168 × 299 video (§2.3; SR7): the chip top left, the 51 high gradient with ▶ and the length, the 3 px used bar */
function Chrome({ chip, len, used = null }: { chip: string; len: string; used?: number | null }) {
  return (
    <>
      <span className="chip">{chip}</span>
      {len && (
        <span className="grad">
          <Play size={9} />
          {len}
        </span>
      )}
      {used !== null && (
        <span className="bar" aria-hidden>
          <span style={{ width: `${used}%` }} />
        </span>
      )}
    </>
  );
}
/** the original (§2.3 item 2): 168 × 299 (SR7), plays on hover with sound */
function Original({ r, sound }: { r: BulkRowView; sound: boolean }) {
  if (!r.clip) return <span className="bk-vid wait" aria-hidden />;
  return (
    <HoverClip url={r.clip.url} poster={r.clip.poster ?? posterUrlOf(r.clip.url)} className="bk-vid" title={BULK_COPY.originalTip(sound)}>
      <Chrome chip={BULK_COPY.original} len={r.clipLen} used={r.trim ? r.usedPct : null} />
    </HoverClip>
  );
}
/** her version's slot (§2.3 item 3, F7): the dashed slot's two lines (a spinner while it prepares or runs), her video in the
 *  original's chrome once it is read, the stub until then */
function HerSlot({ r, sound }: { r: BulkRowView; sound: boolean }) {
  const s = r.slot;
  if (s.kind === "video" && s.video)
    return (
      <HoverClip url={s.video} poster={s.poster} className="bk-vid her" title={BULK_COPY.herVersionTip(sound)}>
        <Chrome chip={BULK_COPY.herVersion} len={r.used} />
      </HoverClip>
    );
  if (s.kind === "stub")
    return (
      <span className="bk-slot stub" title={BULK_COPY.herVersion} data-slot="stub">
        <Play size={16} />
        <span className="t1">{s.t1}</span>
        <span className="t2">{r.used}</span>
      </span>
    );
  return (
    <span className="bk-slot" data-slot={r.state}>
      {s.spin && <Spin />}
      <span className="t1">{s.t1}</span>
      {s.t2 && <span className="t2">{s.t2}</span>}
    </span>
  );
}
/** a 76 × 101 tile (§2.3 References; SR7): her picture (cover, 50 % 20 %) or this reel's (white, contain) — the token chip, its
 *  × (this reel's, while it can change); SR6: no name under it (its title and alt) */
function RefTile({ t, mine, onRemove }: { t: BulkTile; mine: boolean; onRemove: ((key: string) => void) | null }) {
  return (
    <span className={`bk-ref${mine ? " mine" : ""}`} title={t.title} data-ref={t.key}>
      <span className="pic">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbUrl(t.url, 200)} alt={t.title} onError={thumbFallback} draggable={false} />
        <span className="tok">{t.tok}</span>
        {onRemove && t.remove && (
          <button type="button" className="x" aria-label={t.remove.label} title={t.remove.label} onClick={() => onRemove(t.remove!.key)} data-remove={t.remove.key}>
            <X size={8} w={3.2} />
          </button>
        )}
      </span>
    </span>
  );
}
/** `+ Outfit` / `+ Picture` (§2.3): a 76 × 101 dashed tile (SR7) and its word (SR6: no line under it — the title says the rest) */
function AddTile({ word, tip, onClick, data }: { word: string; tip: string; onClick: () => void; data: Record<string, string | number> }) {
  return (
    <button type="button" className="bk-add" title={tip} onClick={onClick} {...data}>
      <span className="tile">
        <Plus />
        {word}
      </span>
    </button>
  );
}
function Row({ r, openHref, sound, onOpen }: { r: BulkRowView; openHref: string; sound: boolean; onOpen: () => void }) {
  return (
    <div role="listitem" className={`bk-row${r.ticked ? " on" : ""}${r.out ? " out" : ""}`} data-reel={r.n} data-state={r.state}>
      <Checkbox checked={r.ticked ? "true" : "false"} label={BULK_COPY.selectOne(r.n)} disabled={!r.canTick} onClick={() => St.bulkTick(r.i)} data={{ "data-tick": r.n }} />
      <span className="fade">
        <Original r={r} sound={sound} />
      </span>
      <span className="fade">
        <HerSlot r={r} sound={sound} />
      </span>
      <span className="bk-det">
        <span className="l1 fade">
          <span className="n">{r.n}</span>
          <span className="h">{r.handle || BULK_COPY.status.loading}</span>
          {r.len && <span className="m">{r.len}</span>}
          {r.trim && <span className="tr">{BULK_COPY.trimmed}</span>}
          <span className="dv" aria-hidden />
          <StatusInline r={r} />
        </span>
        {r.out ? (
          <span className="outl">{BULK_COPY.outLine}</span>
        ) : (
          <span className="refs">
            <span className="grp" data-group="hers">
              <span className="gl" title={`${BULK_COPY.hers} ${BULK_COPY.forAllMark}`}>
                {BULK_COPY.forAllGroup}
              </span>
              <span className="tiles">
                {r.hers.map((t) => (
                  <RefTile key={t.key} t={t} mine={false} onRemove={null} />
                ))}
              </span>
            </span>
            <span className="gdv" aria-hidden />
            <span className="grp" data-group="mine">
              <span className="gl" title={`${BULK_COPY.mine} ${BULK_COPY.onlyHere}`}>
                {BULK_COPY.mine}
              </span>
              <span className="tiles">
                {/* the outfit's place comes first (§2.3: `+ Outfit` while it has none), then its other pictures — Fable glue, 2026-11-05 */}
                {r.askOutfit && <AddTile word={BULK_COPY.addOutfit} tip={BULK_COPY.addOutfitTip} onClick={() => St.bulkOutfitFromLibrary(r.i)} data={{ "data-add-outfit": r.n }} />}
                {r.mine.map((t) => (
                  <RefTile key={t.key} t={t} mine onRemove={r.editable ? (key) => St.bulkRemovePicture(r.i, key) : null} />
                ))}
                {r.askPicture && <AddTile word={BULK_COPY.addPicture} tip={BULK_COPY.addPictureTip} onClick={() => St.bulkPictureFromLibrary(r.i)} data={{ "data-add-picture": r.n }} />}
              </span>
            </span>
          </span>
        )}
        {r.tags.length > 0 && (
          <span className="own">
            {r.tags.map((t) => (
              <span key={t} className="tag" title={t}>
                <span>{t}</span>
              </span>
            ))}
          </span>
        )}
      </span>
      <span className="acts">
        {r.canRun && (
          <button type="button" className="bk-play" aria-label={r.runTitle} title={r.runTitle} onClick={() => void St.bulkRunOne(r.i)} data-run-one={r.n}>
            <Play size={10} />
          </button>
        )}
        {!r.out && (
          <Link href={openHref} className="bk-open" title={BULK_COPY.openTip} onClick={onOpen} data-open-reel={r.n}>
            {BULK_COPY.open}
            <Chev size={12} d="M9 6l6 6-6 6" w={2.2} />
          </Link>
        )}
        {r.canLeave && (
          <button type="button" className="bk-x" aria-label={BULK_COPY.leave} title={BULK_COPY.leave} onClick={() => St.bulkSetOut(r.i, true)} data-leave={r.n}>
            <X />
          </button>
        )}
        {r.out && (
          <button type="button" className="bk-back" onClick={() => St.bulkSetOut(r.i, false)} data-put-back={r.n}>
            {BULK_COPY.putBack}
          </button>
        )}
      </span>
    </div>
  );
}
/** the phone's row (round 11 decision 11; F9): the clip · the handle and the price · the status · Open › (the references,
 *  `+ Outfit` and `+ Picture` are on the reel's own screen) */
function PhoneRow({ r, openHref, onOpen }: { r: BulkRowView; openHref: string; onOpen: () => void }) {
  return (
    <div role="listitem" className={`bk-prow${r.out ? " out" : ""}`} data-reel={r.n} data-state={r.state}>
      <ClipTile r={r} className="bk-clip" />
      <span className="reel">
        <span className="h">{r.handle || BULK_COPY.status.loading}</span>
        {r.len && <span className="m">{r.len}</span>}
      </span>
      <StatusCell r={r} />
      {r.out ? (
        <button type="button" className="sv-ol q" onClick={() => St.bulkSetOut(r.i, false)} data-put-back={r.n}>
          {BULK_COPY.putBack}
        </button>
      ) : (
        <Link href={openHref} className="bk-open" title={BULK_COPY.openTip} onClick={onOpen} data-open-reel={r.n}>
          {BULK_COPY.open}
          <Chev size={14} d="M9 6l6 6-6 6" w={2.2} />
        </Link>
      )}
    </div>
  );
}
function PrepareAll({ view, phone = false }: { view: BulkView; phone?: boolean }) {
  return (
    <button type="button" className={phone ? "sv-pprep" : "sv-prep"} aria-disabled={view.prep.disabled} title={BULK_COPY.prepTip} onClick={() => !view.prep.disabled && St.bulkPrepareAll()} data-prepare-all>
      {!phone && <SparkLines />}
      {view.prep.label}
      <span className="p">{view.prep.price}</span>
    </button>
  );
}
function SimplePrompts({ view, phone = false }: { view: BulkView; phone?: boolean }) {
  return (
    <button type="button" className={phone ? "sv-pprep simple" : "sv-prep simple"} aria-disabled={view.simpleDisabled} aria-label={BULK_COPY.simple} title={BULK_COPY.simpleTip} onClick={() => !view.simpleDisabled && St.bulkSimplePrompts()} data-simple-prompts>
      {phone ? STUDIO_COPY.simplePhone : BULK_COPY.simple}
    </button>
  );
}
/** the footer's black button: Run all n / Run the other n (one batch) · Running · Download n (her versions' originals) */
function MainButton({ view, phone = false, downloading, onDownload }: { view: BulkView; phone?: boolean; downloading: boolean; onDownload: () => void }) {
  const m = view.footer.main;
  const disabled = m.disabled || (m.kind === "download" && downloading);
  const go = () => {
    if (disabled) return;
    if (m.kind === "run") void St.bulkRunBatch(m.idx, false);
    else if (m.kind === "download") onDownload();
  };
  return (
    <button type="button" className={phone ? "sv-prun" : "sv-run"} aria-disabled={disabled} title={m.title} onClick={go} data-bulk-main={m.kind}>
      {m.kind === "running" ? <Spin on /> : m.kind === "download" ? <Down /> : <Play size={phone ? 11 : 10} />}
      {m.label}
      {m.price && <span className="p">{m.price}</span>}
    </button>
  );
}
function useDownload() {
  const dl = useDownloadSet("rows");
  const onDownload = useCallback(() => {
    void St.bulkDownloadIds().then((ids) => dl.download(ids));
  }, [dl]);
  return { busy: dl.busy, onDownload };
}

/** F5: the list's scroll, kept while a reel is open (module state — the same bulk, the same layout) and put back when the
 *  table mounts again */
let LIST_AT: { key: string; top: number } | null = null;
function useKeptScroll(key: string) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && LIST_AT?.key === key) el.scrollTop = LIST_AT.top;
  }, [key]);
  const keep = useCallback(() => {
    if (ref.current) LIST_AT = { key, top: ref.current.scrollTop };
  }, [key]);
  return { ref, keep };
}

/** the table screen (§2) */
function BulkTable({ bulk, phone, path, search }: { bulk: BulkDraft; phone: boolean; path: string; search: string }) {
  const { view } = useBulkView(bulk);
  St.useTicker(view.rows.some((r) => r.state === "running"));
  const first = bulk.reels.find((r) => r.clip)?.clip ?? null;
  useAmbient(first ? (first.poster ?? posterUrlOf(first.url)) : null);
  const dl = useDownload();
  const sound = audibleOf(useAppVolume());
  const { ref: listRef, keep: keepScroll } = useKeptScroll(`${bulk.handoff}#${phone ? "phone" : "desk"}`);
  // the phone opens on the reels — on the inputs while her character is still to pick (the picker is there)
  const [pane, setPane] = useState<"inputs" | "reels">(() => (bulk.shared.characterId ? "reels" : "inputs"));
  // ⌘⏎ runs them all (Run all's tooltip)
  const runRef = useRef<() => void>(() => {});
  const m = view.footer.main;
  useEffect(() => {
    runRef.current = () => {
      if (m.kind === "run" && !m.disabled) void St.bulkRunBatch(m.idx, false);
    };
  }, [m]);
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
  const openHref = (i: number) => bulkOpenHref(path, search, i);
  const tickable = view.rows.filter((r) => r.canTick).map((r) => r.i);
  const status = (
    <div className={`bk-status${phone ? " phone" : ""}`} data-bulk-status={view.status.kind}>
      {view.status.spin && <Spin />}
      {view.status.check && <Tick />}
      {/* SR6: set up, nothing to say yet — the line keeps Open the workflow */}
      <span className="w">{view.status.kind === "setup" ? null : view.status.text}</span>
      <Link href={workflowHref(WAN)} className="ul" title={STUDIO_COPY.workflowTip(WORKFLOW_NAMES.wan)} data-open-workflow>
        {STUDIO_COPY.openWorkflow}
      </Link>
    </div>
  );
  if (phone) {
    return (
      <div className="sv-phone bk-phone" data-studio="bulk">
        <div className="sv-ptabs">
          <div className="hl-segc s36 fill" role="tablist" aria-label={BULK_COPY.tabsLabel}>
            {(["inputs", "reels"] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={pane === k} className={pane === k ? "on" : undefined} onClick={() => setPane(k)} data-pane={k}>
                {BULK_COPY.tabs[k]}
              </button>
            ))}
          </div>
        </div>
        <div className="sv-pmain" data-pane-body={pane} ref={pane === "reels" ? listRef : undefined} onScroll={pane === "reels" ? keepScroll : undefined}>
          {pane === "inputs" ? (
            <ForAllPane bulk={bulk} view={view} phone />
          ) : (
            <>
              <div className="bk-hd phone">
                <span className="t">{BULK_COPY.reels}</span>
                <span className="c">{view.count}</span>
              </div>
              {status}
              <div role="list" className="bk-prows">
                {view.rows.map((r) => (
                  <PhoneRow key={r.id} r={r} openHref={openHref(r.i)} onOpen={keepScroll} />
                ))}
              </div>
              <span className="bk-pprice">{view.footer.price}</span>
            </>
          )}
        </div>
        <div className="sv-pbar" data-action-bar>
          <span className="hl-glass up" aria-hidden />
          {m.kind === "run" && (
            <>
              <PrepareAll view={view} phone />
              <SimplePrompts view={view} phone />
            </>
          )}
          <MainButton view={view} phone downloading={dl.busy} onDownload={dl.onDownload} />
        </div>
      </div>
    );
  }
  return (
    <div className="bk" data-studio="bulk">
      <aside className="sv-in" aria-label="For all the reels">
        <ForAllPane bulk={bulk} view={view} phone={false} />
      </aside>
      <main className="bk-main" aria-label="The reels">
        <div className="bk-hd">
          {/* §2.2: the select-all checkbox, left of `Reels` (the column header row is gone) */}
          <Checkbox checked={view.all.checked} label={BULK_COPY.selectAll} disabled={view.all.disabled} onClick={() => St.bulkTickAll(view.all.checked === "true" ? [] : tickable)} data={{ "data-tick-all": 1 }} />
          <span className="t">{BULK_COPY.reels}</span>
          <span className="c">{view.count}</span>
          <span className="sp" />
          <SimplePrompts view={view} />
          <PrepareAll view={view} />
        </div>
        {status}
        <div role="list" className="bk-rows" ref={listRef} onScroll={keepScroll}>
          {view.rows.map((r) => (
            <Row key={r.id} r={r} openHref={openHref(r.i)} sound={sound} onOpen={keepScroll} />
          ))}
        </div>
        <div className="bk-foot">
          <span className="pr">{view.footer.price}</span>
          {view.footer.ticked && (
            <button type="button" className="bk-ticked" aria-disabled={view.footer.ticked.disabled} title={BULK_COPY.runTickedTip} onClick={() => !view.footer.ticked!.disabled && void St.bulkRunBatch(view.footer.ticked!.idx, true)} data-run-ticked>
              <Play size={10} />
              {view.footer.ticked.label}
              {view.footer.ticked.price && <span className="p">{view.footer.ticked.price}</span>}
            </button>
          )}
          <MainButton view={view} downloading={dl.busy} onDownload={dl.onDownload} />
        </div>
      </main>
    </div>
  );
}

/** the bulk on the Wan screen: the table, or the reel opened (`?open=`) on the single screen (its way back and ‹ › are in
 *  the mode row — StudioPage) */
export default function BulkMode({ phone, path, search }: { phone: boolean; path: string; search: string }) {
  const s = St.useStudioStore();
  const bulk = s.bulk;
  if (!bulk) return null;
  if (s.view !== null && bulk.reels[s.view]) {
    return <VideoMode key="bulk-reel" phone={phone} model="wan" bulk={{ own: bulkOwnFlagsOf(bulk, s.view), tag: BULK_COPY.onlyThisReel }} />;
  }
  return <BulkTable bulk={bulk} phone={phone} path={path} search={search} />;
}
