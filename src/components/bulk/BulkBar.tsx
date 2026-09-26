"use client";

// The Bulk bar (redesign 2026-09 §5 R2; README "Screen: Bulk › Clips"; App Screens screen=bulk):
// the same floating .st-bar as Studio, gap 20 —
//   · the batch stack (250 px): the first four clips as 2×2 minis rotated −2°, "12 clips · 1:58
//     total", and the character card on top ("Replaces · every clip", name ▾ → the character
//     picker); no character → a dashed "Pick a character" card;
//   · Outfit (96 px slot; "★ Aria’s default"; click → the wardrobe finder as a picker; ✕ → none =
//     "Use each clip’s outfit"), Background (96 px; "Keep each clip’s" / the picked one with ✕),
//     Props (PropsGrid: batch-wide, tokens after the background), then the Gemini card, "Notes for
//     Gemini · every clip", "Extra instruction · every clip" and the per-clip hint;
//   · the run column (210 px): Resolution, Length "Each clip’s own", the cost on the user's Atlas
//     key + Gemini on the app, "Queue 12 clips ⌘⏎" — blocked = the verb + the first reason.
// R8: with clips selected in the grid, Outfit and Background edit THE SELECTION ("for 4 selected
// clips" / "for c-002"): a pick = their own, ✕ / the none card = none for them, "Batch’s" = back to
// the batch's; with nothing selected they edit the batch defaults ("every clip").
// State is the staging store (useBulk); this file only lays it out.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  useBulk,
  WAN_CHARACTER_BLOCKER,
  WAN_CLIPS_BLOCKER,
  WAN_KEY_BLOCKER,
} from "@/components/bulk/useBulkStaging";
import RunColumn, { fmtClock } from "@/components/bar/RunColumn";
import PropsGrid from "@/components/bar/PropsGrid";
import GeminiToggle from "@/components/bar/GeminiToggle";
import { peekX, type PeekProps } from "@/components/bar/Peek";
import { firstFrame } from "@/components/bulk/ClipGrid";
import { WardrobeFinder } from "@/components/ui/WardrobeFinder";
import { openAtlasKeyDialog } from "@/components/rail/AccountPopover";
import { characterAvatar, defaultAsset } from "@/lib/characters";
import { fmtUsdFlat } from "@/lib/pricing";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { WAN_RATIOS, WAN_RESOLUTIONS } from "@/lib/wan/settings";
import type { WanRatio, WanResolution } from "@/lib/wan/types";
import type { WardrobeItem } from "@/lib/wardrobe";
import type { WanClipLook } from "@/components/bulk/useBulkStaging";

/** The selection's state for one kind: all the batch's, all none, all the same own picture, or mixed. */
type SelLook = { mode: "batch" | "none" | "own" | "mixed"; item: WardrobeItem | null };
function selLook(kind: "outfit" | "background", looks: readonly (WanClipLook | undefined)[]): SelLook {
  const key = (l: WanClipLook | undefined) => {
    if (!l) return "batch";
    const own = kind === "outfit" ? l.outfitOwn : l.backgroundOwn;
    const item = kind === "outfit" ? l.outfit : l.background;
    return !own ? "batch" : item ? `own:${item.id}` : "none";
  };
  const k = key(looks[0]);
  if (looks.some((l) => key(l) !== k)) return { mode: "mixed", item: null };
  const first = looks[0];
  const item = first ? (kind === "outfit" ? first.outfit : first.background) : null;
  return { mode: k === "batch" ? "batch" : k === "none" ? "none" : "own", item };
}

type PeekFn = (p: PeekProps | null) => void;

const panelOf = (el: HTMLElement) => el.closest(".st-panel") as HTMLElement | null;
const peekOf = (el: HTMLElement, p: Omit<PeekProps, "x">): PeekProps => ({ ...p, x: peekX(el, panelOf(el), p.w) });

function CharacterPicker({ onClose }: { onClose: () => void }) {
  const s = useBulk();
  const w = s.wan;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (ref.current?.contains(t) || t.closest?.(".st-bchar")) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  return (
    <div ref={ref} className="st-pop st-charpick" role="listbox" aria-label="Characters">
      <span className="st-h">Every clip becomes a video of</span>
      <div className="list">
        {!w.charactersLoaded && <span className="empty">Loading your characters…</span>}
        {w.charactersLoaded && w.characters.length === 0 && (
          <span className="empty">No characters yet — create one in Characters.</span>
        )}
        {w.characters.map((c) => {
          const face = defaultAsset(c, "face");
          const avatar = characterAvatar(c); // display only (R12)
          const on = c.id === w.character?.id;
          return (
            <button
              key={c.id}
              type="button"
              role="option"
              aria-selected={on}
              className={`it${on ? " on" : ""}`}
              onClick={() => {
                w.pickCharacter(c.id);
                onClose();
              }}
            >
              {avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(avatar, 64)} onError={thumbFallback} alt="" />
              ) : (
                <span className="av">{c.name.charAt(0).toUpperCase()}</span>
              )}
              <span className="nm">{c.name}</span>
              <span className="mt">{face ? c.gender : "no face yet"}</span>
            </button>
          );
        })}
      </div>
      {/* a new tab: the staged clips live only in this page */}
      <Link className="st-link" href="/characters" target="_blank" rel="noopener">
        Manage characters…
      </Link>
    </div>
  );
}

function BatchStack({ pickerOpen, setPickerOpen }: { pickerOpen: boolean; setPickerOpen: (v: boolean) => void }) {
  const s = useBulk();
  const w = s.wan;
  const c = w.character;
  const avatar = c ? characterAvatar(c) : null; // display only (R12)
  const n = s.videos.length;
  const total = s.videos.reduce((a, v) => a + (v.duration > 0 ? v.duration : 0), 0);
  return (
    <div className="st-bstack">
      <div className="minis">
        {[0, 1, 2, 3].map((i) => {
          const v = s.videos[i];
          return v && v.width !== 0 ? (
            <div key={v.id} className="mini">
              <video src={firstFrame(v.url)} preload="metadata" muted playsInline />
            </div>
          ) : (
            <div key={`e${i}`} className="mini empty" />
          );
        })}
      </div>
      <span className="sum">
        <span className="num on">{n}</span> {n === 1 ? "clip" : "clips"} · <span className="num">{fmtClock(total)}</span> total
      </span>
      {c ? (
        <button
          type="button"
          className="st-bchar"
          aria-expanded={pickerOpen}
          title="Change the character"
          onClick={() => setPickerOpen(!pickerOpen)}
        >
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(avatar, 400)} onError={thumbFallback} alt="" />
          ) : (
            <span className="ph">{c.name.charAt(0).toUpperCase()}</span>
          )}
          <span className="grad" />
          <span className="role">Replaces · every clip</span>
          <span className="nm">{c.name} ▾</span>
        </button>
      ) : (
        <button
          type="button"
          className="st-bchar none st-dash"
          aria-expanded={pickerOpen}
          onClick={() => setPickerOpen(!pickerOpen)}
        >
          <b>Pick a character</b>
          <span>every clip becomes a video of them</span>
        </button>
      )}
      {pickerOpen && <CharacterPicker onClose={() => setPickerOpen(false)} />}
    </div>
  );
}

/** Outfit / Background: a 96 px slot — the picture (ring + ✕), or the dashed "keep" card. */
function PickSlot({
  title,
  item,
  badge,
  noneLabel,
  onOpen,
  onClear,
  onPeek,
  peekSub,
  note,
  scope,
  inherited,
  mixed,
  onBatch,
}: {
  /** R8: "3 clips use their own" under the slot (nothing selected) */
  note?: string;
  /** R8: what the slot edits — "every clip" / "for 4 selected clips" / "for c-002" */
  scope: string;
  /** R8: the selection shows the batch's picture (55 %, "batch’s") */
  inherited?: boolean;
  /** R8: the selection disagrees — the none card reads "Mixed" */
  mixed?: boolean;
  /** R8: given → a "Batch’s" link under the slot (back to the batch's for the selection) */
  onBatch?: () => void;
  title: string;
  item: WardrobeItem | null;
  badge?: string;
  noneLabel: string;
  onOpen: () => void;
  onClear: () => void;
  onPeek: PeekFn;
  peekSub: string;
}) {
  return (
    <div className={`st-bslot${scope === "every clip" ? "" : " sel"}`}>
      <span className="st-h">{title}</span>
      <span className="st-bslot-scope" title={scope}>
        {scope}
      </span>
      {item ? (
        <div
          className={`st-slot${inherited ? " inh" : " st-ring"}`}
          role="button"
          tabIndex={0}
          title={`${item.name ?? "picture"} — click to change`}
          onClick={onOpen}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onOpen();
            }
          }}
          onMouseEnter={(e) =>
            onPeek(peekOf(e.currentTarget, { title: item.name ?? "picture", sub: peekSub, src: item.url, w: 160, h: 284 }))
          }
          onMouseLeave={() => onPeek(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(item.url, 200)} onError={thumbFallback} alt="" />
          {badge && <span className="dflt">{badge}</span>}
          <button
            type="button"
            className="st-x sm"
            title="Remove"
            aria-label={`Remove the ${title.toLowerCase()}`}
            onClick={(e) => {
              e.stopPropagation();
              onPeek(null);
              onClear();
            }}
          >
            ✕
          </button>
        </div>
      ) : (
        <button type="button" className="st-dash" onClick={onOpen}>
          {mixed ? (
            <>
              Mixed
              <br />
              pick to set all
            </>
          ) : (
            noneLabel
          )}
        </button>
      )}
      {onBatch ? (
        <button type="button" className="st-link st-bslot-note" onClick={onBatch}>
          Batch’s
        </button>
      ) : (
        note && <span className="st-bslot-note">{note}</span>
      )}
    </div>
  );
}

export default function BulkBar({
  selection,
  onPeek,
  onAddProps,
  onPickClips,
  onQueue,
}: {
  /** R8: the clips selected in the grid (ids + "c-002" / "4 selected clips"); null = none */
  selection: { ids: string[]; label: string } | null;
  onPeek: PeekFn;
  /** files picked / dropped on the props grid — the parent asks each one's label */
  onAddProps: (files: File[]) => void;
  /** opens the clip file picker */
  onPickClips: () => void;
  onQueue: () => void;
}) {
  const s = useBulk();
  const w = s.wan;
  const f = w.form;
  const c = w.character;
  const [finder, setFinder] = useState<"outfit" | "background" | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  // the outfit every clip wears: the pick, else the character's default (w.outfit undefined)
  const outfit = w.outfit === undefined ? (c?.default_outfit ?? null) : w.outfit;
  const isDefault = !!outfit && !!c?.default_outfit && outfit.id === c.default_outfit.id;
  const n = s.videos.length;
  const res = f.settings.resolution;
  const seconds = s.videos.reduce((a, v) => a + (w.perClip[v.id]?.seconds ?? 0), 0);
  const first = w.blockers[0];
  const who = c?.name ?? "your character";
  // R8: how many clips wear / stand in their own (a selection's sheet sets them)
  const ownCount = (k: "outfitOwn" | "backgroundOwn") => s.videos.filter((v) => w.clipLooks[v.id]?.[k]).length;
  const ownNote = (n: number) => (n > 0 ? `${n} ${n === 1 ? "clip uses its" : "clips use their"} own` : undefined);
  // R8: the selection mode of the two slots
  const sel = selection && selection.ids.length > 0 ? selection : null;
  const scope = sel ? `for ${sel.label}` : "every clip";
  const one = sel?.ids.length === 1;
  const selLooks = sel ? sel.ids.map((id) => w.clipLooks[id]) : [];
  const so = sel ? selLook("outfit", selLooks) : null;
  const sb = sel ? selLook("background", selLooks) : null;
  const outfitShown = so ? so.item : outfit;
  const backgroundShown = sb ? sb.item : w.background;
  const pickLook = (kind: "outfit" | "background", item: WardrobeItem | null | undefined) => {
    if (sel) w.setClipLook(sel.ids, kind, item);
    else if (kind === "outfit") w.setOutfit(item === undefined ? undefined : item);
    else w.setBackground(item ?? null);
  };

  const onBlocked = () => {
    if (first === WAN_KEY_BLOCKER) openAtlasKeyDialog();
    else if (first === WAN_CHARACTER_BLOCKER) setPickerOpen(true);
    else if (first === WAN_CLIPS_BLOCKER) onPickClips();
  };

  return (
    <>
      <div className="st-bar st-bbar">
        <BatchStack pickerOpen={pickerOpen} setPickerOpen={setPickerOpen} />
        <div className="st-bbar-mid">
          <PickSlot
            title="Outfit"
            scope={scope}
            item={outfitShown}
            inherited={so?.mode === "batch"}
            mixed={so?.mode === "mixed"}
            badge={so ? (so.mode === "batch" && outfitShown ? "batch’s" : undefined) : isDefault && c ? `★ ${c.name}’s default` : undefined}
            noneLabel={one ? "Use the clip’s outfit" : "Use each clip’s outfit"}
            onOpen={() => setFinder("outfit")}
            onClear={() => pickLook("outfit", null)}
            onPeek={onPeek}
            peekSub={so ? `outfit · ${scope}` : isDefault ? "outfit · default" : "outfit"}
            note={sel ? undefined : ownNote(ownCount("outfitOwn"))}
            onBatch={so && so.mode !== "batch" ? () => pickLook("outfit", undefined) : undefined}
          />
          <PickSlot
            title="Background"
            scope={scope}
            item={backgroundShown}
            inherited={sb?.mode === "batch"}
            mixed={sb?.mode === "mixed"}
            badge={sb?.mode === "batch" && backgroundShown ? "batch’s" : undefined}
            noneLabel={one ? "Keep the clip’s" : "Keep each clip’s"}
            onOpen={() => setFinder("background")}
            onClear={() => pickLook("background", null)}
            onPeek={onPeek}
            peekSub={sb ? `background · ${scope}` : "background"}
            note={sel ? undefined : ownNote(ownCount("backgroundOwn"))}
            onBatch={sb && sb.mode !== "batch" ? () => pickLook("background", undefined) : undefined}
          />
          <PropsGrid
            props={f.props.map((p) => ({
              url: p.url || p.preview || "",
              label: p.label,
              token: w.propTokens[p.uid],
              uploading: !p.url,
            }))}
            onAdd={onAddProps}
            onRemove={(i) => {
              onPeek(null);
              const p = f.props[i];
              if (p) w.removeProp(p.uid);
            }}
            onHover={(i, el) => {
              const p = i === null ? null : f.props[i];
              if (!p || !el) return onPeek(null);
              const tok = w.propTokens[p.uid];
              onPeek(peekOf(el, { title: p.label, sub: tok ? `prop · ${tok}` : "prop", src: p.url || p.preview || "", w: 220, h: 220 }));
            }}
          />
          <div className="st-bbar-notes">
            <GeminiToggle
              variant="card"
              on={f.analyze}
              onChange={w.setAnalyze}
              sub={
                s.captionReady === false && f.analyze ? (
                  <>Prompt enhance isn’t set up on the server (OPENROUTER_API_KEY) — it will fail</>
                ) : (
                  <>
                    Matches {who} to the right person, uses your notes · <span className="num">≈ $0.01</span> a clip
                  </>
                )
              }
            />
            <label className="st-label" htmlFor="st-bb-notes">
              Notes · every clip
            </label>
            <textarea
              id="st-bb-notes"
              className="st-ta grow"
              value={f.notes}
              placeholder="e.g. She has no tattoos and wears no jewellery."
              onChange={(e) => w.setNotes(e.target.value)}
            />
            <label className="st-label" htmlFor="st-bb-extra">
              Extra instruction · every clip
            </label>
            <textarea
              id="st-bb-extra"
              className="st-ta one"
              rows={1}
              value={f.extra}
              placeholder="Word for word at the end of every prompt"
              onChange={(e) => w.setExtra(e.target.value)}
            />
            {s.error ? (
              <span className="st-hint bad" title={s.error}>
                {s.error}
              </span>
            ) : (
              <span className="st-hint">Per clip: click a clip to give it its own notes, extra instruction or length.</span>
            )}
          </div>
        </div>
        <div className="st-bar-sep" />
        <RunColumn
          wide
          resolution={res}
          resolutions={WAN_RESOLUTIONS}
          onResolution={(r) => w.setSettings({ resolution: r as WanResolution })}
          lengthLabel="Each clip’s own"
          ratio={{ value: f.settings.ratio, options: WAN_RATIOS, onChange: (r) => w.setSettings({ ratio: r as WanRatio }) }}
          sound={{ value: f.settings.audio !== false, onChange: (on) => w.setSettings({ audio: on }) }}
          cost={`≈ ${fmtUsdFlat(w.cost.atlasUsd)}`}
          costNote={
            <>
              <span className="num">{Math.round(seconds)} s</span> · {res} · on your Atlas key
              {f.analyze && (
                <>
                  <br />+ <span className="num">{fmtUsdFlat(w.cost.analysisUsd)}</span> prompt enhance (app)
                </>
              )}
            </>
          }
          primary={
            // the Queue run (instant feedback, 2026-09-26): the pill says what runs
            s.phase === "uploading" && s.uploadTotal > 0
              ? {
                  label: (
                    <span>
                      Uploading <span className="num">{Math.min(s.uploadTotal, s.uploadedCount + 1)}</span> of{" "}
                      <span className="num">{s.uploadTotal}</span>…
                    </span>
                  ),
                  onClick: onQueue,
                  busy: true,
                }
              : s.phase !== "idle"
                ? { label: "Creating the batch…", onClick: onQueue, busy: true }
                : {
                    label: n > 0 ? `Queue ${n} ${n === 1 ? "clip" : "clips"}` : "Queue clips",
                    shortcut: "⌘⏎",
                    onClick: onQueue,
                    blocked: first,
                    onBlockedClick: onBlocked,
                  }
          }
        />
      </div>
      <WardrobeFinder
        kind="outfit"
        open={finder === "outfit"}
        selectedUrl={outfitShown?.url ?? null}
        noneLabel="Use each clip’s outfit"
        onPick={(item) => pickLook("outfit", item)}
        onChange={() => void w.refreshWardrobe()}
        onClose={() => setFinder(null)}
      />
      <WardrobeFinder
        kind="background"
        open={finder === "background"}
        selectedUrl={backgroundShown?.url ?? null}
        noneLabel="Keep each clip’s"
        onPick={(item) => pickLook("background", item)}
        onChange={() => void w.refreshWardrobe()}
        onClose={() => setFinder(null)}
      />
    </>
  );
}
