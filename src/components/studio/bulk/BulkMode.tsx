"use client";

// Wan 3.0 bulk (round 11, slice SR4, 2026-10-31 — design/2026-10-31-saturday-studio-brief/handoff/studio-round-11 CHANGES
// §5, §6, §7, §8; Wan-Bulk.dc.html / Bulk-Prepared / Bulk-Running / Bulk-Done / Wan-Queue.dc.html are the values;
// opus5-changes/2026-10-31-studio-round-11/BRIEF.md decisions 4, 9–13). Daniel picked option A, the table.
//   Left, 360: FOR ALL THE REELS — the band `For all 7 reels`, then the single screen's own inputs (inputs/HerPictures,
//   inputs/OutfitRow, inputs/BackgroundPropsRows `Each clip’s own`), the Note (`For every reel. Optional`), the Settings
//   (2 × 2: Resolution · Sound · Ratio · Seed) and the length line. They are the bulk's shared inputs (useStudio: the
//   draft is the bulk's shared view; every change goes back into it — a reel's own values stay its own).
//   Right: THE REELS — the header (`Reels` · `6 in · 1 left out` · Simple prompts · Prepare all ≈ $0.07), the status line
//   (six variants + `Open the workflow`), the table (18 16 36 160 1fr 190 124 128: ☐ · # · the clip · @handle + `0:11 · ≈
//   $0.67` · References in @ order · Only this reel · Status · ▶ Open › ×), the footer (the price line · Run 2 ticked ·
//   Run all 6 / Run the other 4 / Running / Download 6).
//   A REEL OPENED (`?open=3`): the single Wan screen (VideoMode) for that reel with the band (BulkBand) and `Only this reel`
//   on the inputs it has of its own; its Prepare / Run are that reel's.
//   The phone (decision 11 — not drawn): tabs `Inputs ∣ Reels`; a row = the clip · the handle and the price · the status ·
//   Open ›; the 72 px action bar (Prepare all · Simple · Run all / Download).
// The words and the states are studioView's bulkViewOf (pure, golden-pinned); the calls are useStudio's bulk actions. Never
// a "$0", never "free" on the page (Simple prompts' tooltip is the designer's).

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { characterAvatar } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { posterUrlOf } from "@/lib/poster";
import { useAmbient } from "@/components/shell/Ambient";
import Sheet from "@/components/shell/Sheet";
import { useDownloadSet } from "@/components/feed/useDownloadSet";
import {
  BULK_COPY, FALLBACK_RATE, MAX_PROPS, STUDIO_COPY, STUDIO_MODELS, WORKFLOW_NAMES, bulkNumberingOf, bulkOwnFlagsOf, bulkOpenHref, bulkViewOf, settingsRows, workflowHref,
  type BulkDraft, type BulkRowView, type BulkView, type SettingRow,
} from "@/components/studio/studioView";
import HerPictures from "@/components/studio/inputs/HerPictures";
import OutfitRow from "@/components/studio/inputs/OutfitRow";
import BackgroundPropsRows from "@/components/studio/inputs/BackgroundPropsRows";
import VideoMode, { HoverClip, Popover, useAnchor, useRate } from "@/components/studio/VideoMode";
import BulkBand from "@/components/studio/bulk/BulkBand";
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
const X = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
    <path d="M6 6l12 12 M18 6L6 18" />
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
  const def = St.defaultOutfitOf(c);
  const res = bulk.shared.settings.resolution;
  // the Studio prices by the run route's dry run (nothing run — QP1), FALLBACK_RATE until it answers (CHANGES §7)
  const { rate } = useRate(WAN, res, c?.id ?? null);
  const rateOf = useCallback((r: string) => (r === res && rate !== null ? rate : (FALLBACK_RATE.wan[r] ?? 0)), [res, rate]);
  const view = bulkViewOf(bulk, { c, def, rate: rateOf, now: s.now });
  return { s, c, def, view };
}

// ── the left pane (§5.2) ─────────────────────────────────────────────────────────────────────────────────────────────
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
/** §5.2 Settings: a 2-column grid (label 66): Resolution · Sound · Ratio · Seed — the length is each reel's own */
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
  const n = bulkNumberingOf(bulk, null, c, St.defaultOutfitOf(c));
  const now = St.outfitNow(d);
  const herPicks = St.herPicksOf(d);
  const rows = settingsRows(WAN, d.settings.wan, null, null);
  const settings = SETTING_ORDER.map((k) => rows.find((r) => r.key === k)!).filter(Boolean);
  return (
    <>
      <section className="bk-forall" data-for-all={view.inCount}>
        <span className="t">{view.forAll}</span>
        <span className="l">{BULK_COPY.forAllLine}</span>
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
        <HerPictures character={c} ticked={herPicks.ticked} added={herPicks.added} tokens={n.tokens} onToggle={St.toggleHerPicture} addLibrary={St.herPictureFromLibrary} upload={St.herPictureUpload} />
      </section>
      <OutfitRow hasCharacter={!!c} outfit={now.outfit} isDefault={now.isDefault} token={n.outfit} onLibrary={St.openOutfits} onNone={St.outfitNone} />
      <BackgroundPropsRows
        background={d.background}
        backgroundToken={n.background}
        props={d.props}
        propTokens={n.props}
        room={MAX_PROPS - n.extras.length - d.props.length}
        onBackground={St.pickBackground}
        onProps={St.propFromLibrary}
        onPropLabel={St.setPropLabel}
        onPropRemove={St.removeProp}
        clipsLabel={BULK_COPY.bgEach}
      />
      <section className="sv-sec" data-section="note">
        <label htmlFor={`bk-note${phone ? "-p" : ""}`} className="sv-hd l">
          {STUDIO_COPY.note}
        </label>
        <input id={`bk-note${phone ? "-p" : ""}`} className="sv-input" type="text" value={d.note} maxLength={1000} placeholder={BULK_COPY.notePlaceholder} onChange={(e) => St.setNote(e.target.value)} data-note />
      </section>
      <section className="sv-sec last bk-settings" data-section="settings">
        <span className="sv-hd">{STUDIO_COPY.settings}</span>
        <div className="grid">
          {settings.map((r) => (
            <BulkSetting key={r.key} row={r} phone={phone} />
          ))}
        </div>
        <span className="sv-line">{BULK_COPY.settingsLine}</span>
      </section>
    </>
  );
}

// ── the right pane (§5.3–§5.5) ───────────────────────────────────────────────────────────────────────────────────────
function Checkbox({ checked, label, disabled, onClick, data }: { checked: "true" | "false" | "mixed"; label: string; disabled: boolean; onClick: () => void; data?: Record<string, string | number> }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} aria-disabled={disabled} className={`bk-cb${checked !== "false" ? " on" : ""}`} onClick={() => !disabled && onClick()} {...data}>
      {checked === "true" && <Tick size={10} w={3.6} />}
      {checked === "mixed" && <Dash />}
    </button>
  );
}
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
function ClipTile({ r, className }: { r: BulkRowView; className: string }) {
  if (!r.clip) return <span className={`${className} wait`} aria-hidden />;
  return <HoverClip url={r.clip.url} poster={r.clip.poster ?? posterUrlOf(r.clip.url)} className={className} />;
}
function Row({ r, openHref }: { r: BulkRowView; openHref: string }) {
  return (
    <div role="listitem" className={`bk-row${r.ticked ? " on" : ""}${r.out ? " out" : ""}`} data-reel={r.n} data-state={r.state}>
      <Checkbox checked={r.ticked ? "true" : "false"} label={BULK_COPY.selectOne(r.n)} disabled={!r.canTick} onClick={() => St.bulkTick(r.i)} data={{ "data-tick": r.n }} />
      <span className="n">{r.n}</span>
      <ClipTile r={r} className="bk-clip" />
      <span className="reel">
        <span className="h">{r.handle || BULK_COPY.status.loading}</span>
        {r.len && <span className="m">{r.len}</span>}
        {r.trim && <span className="tr">{BULK_COPY.trimmed}</span>}
      </span>
      <span className="refs">
        {r.refs.map((f) => (
          <span key={f.key} className={`ref${f.contain ? " fit" : ""}`} title={f.title}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(f.url, 200)} alt={f.title} onError={thumbFallback} draggable={false} />
          </span>
        ))}
        {r.noOutfitSlot && <span className="ref none" title={BULK_COPY.noOutfitSlot} />}
        {r.out && <span className="nib">{BULK_COPY.notInBulk}</span>}
      </span>
      <span className="own">
        {r.tags.map((t) => (
          <span key={t} className="tag" title={t}>
            <span>{t}</span>
          </span>
        ))}
        {!r.tags.length && !r.out && <span className="all">{BULK_COPY.asAll}</span>}
      </span>
      <StatusCell r={r} />
      <span className="acts">
        {r.canRun && (
          <button type="button" className="bk-play" aria-label={r.runTitle} title={r.runTitle} onClick={() => void St.bulkRunOne(r.i)} data-run-one={r.n}>
            <Play size={9} />
          </button>
        )}
        {!r.out && (
          <Link href={openHref} className="bk-open" title={BULK_COPY.openTip} data-open-reel={r.n}>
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
          <button type="button" className="sv-ol q" onClick={() => St.bulkSetOut(r.i, false)} data-put-back={r.n}>
            {BULK_COPY.putBack}
          </button>
        )}
      </span>
    </div>
  );
}
/** the phone's row (decision 11): the clip · the handle and the price · the status · Open › (the references and the reel's
 *  own changes are behind Open) */
function PhoneRow({ r, openHref }: { r: BulkRowView; openHref: string }) {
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
        <Link href={openHref} className="bk-open" title={BULK_COPY.openTip} data-open-reel={r.n}>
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

/** the table screen (§5) */
function BulkTable({ bulk, phone, path, search }: { bulk: BulkDraft; phone: boolean; path: string; search: string }) {
  const { view } = useBulkView(bulk);
  St.useTicker(view.rows.some((r) => r.state === "running"));
  const first = bulk.reels.find((r) => r.clip)?.clip ?? null;
  useAmbient(first ? (first.poster ?? posterUrlOf(first.url)) : null);
  const dl = useDownload();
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
      <span className="w">{view.status.text}</span>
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
        <div className="sv-pmain" data-pane-body={pane}>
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
                  <PhoneRow key={r.id} r={r} openHref={openHref(r.i)} />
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
          <span className="t">{BULK_COPY.reels}</span>
          <span className="c">{view.count}</span>
          <span className="sp" />
          <SimplePrompts view={view} />
          <PrepareAll view={view} />
        </div>
        {status}
        <div className="bk-cols">
          <Checkbox checked={view.all.checked} label={BULK_COPY.selectAll} disabled={view.all.disabled} onClick={() => St.bulkTickAll(view.all.checked === "true" ? [] : tickable)} data={{ "data-tick-all": 1 }} />
          <span />
          <span className="span2">{BULK_COPY.colReel}</span>
          <span>{BULK_COPY.colRefs}</span>
          <span>{BULK_COPY.colOwn}</span>
          <span>{BULK_COPY.colStatus}</span>
          <span />
        </div>
        <div role="list" className="bk-rows">
          {view.rows.map((r) => (
            <Row key={r.id} r={r} openHref={openHref(r.i)} />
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

/** the bulk on the Wan screen: the table, or the reel opened (`?open=`) on the single screen with the band */
export default function BulkMode({ phone, path, search }: { phone: boolean; path: string; search: string }) {
  const s = St.useStudioStore();
  const bulk = s.bulk;
  if (!bulk) return null;
  if (s.view !== null && bulk.reels[s.view]) {
    return (
      <VideoMode
        key="bulk-reel"
        phone={phone}
        model="wan"
        bulk={{ band: <BulkBand bulk={bulk} view={s.view} path={path} search={search} />, own: bulkOwnFlagsOf(bulk, s.view), tag: BULK_COPY.onlyThisReel }}
      />
    );
  }
  return <BulkTable bulk={bulk} phone={phone} path={path} search={search} />;
}
