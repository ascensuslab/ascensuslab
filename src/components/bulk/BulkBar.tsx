"use client";

// The Bulk bar (redesign 2026-09 §5 R2; round 2 "4b", 2026-09-26: matched to Studio's 236 px bar,
// Daniel): the same floating .st-bar —
//   · the batch stack (262 px): the first four clips as 2×2 minis (118×206 like Studio's clip card,
//     rotated −2°), "12 clips · 1:58 total" beside them, and the character card on top (120×166
//     at {104, 40, 3°}, "Replaces · every clip", name ▾ → the character picker); no character → a
//     dashed "Pick a character" card;
//   · Outfit and Background — Studio's slot-only WardrobeRow (102 px; heading + the folder button →
//     the wardrobe finder as a picker; the slot = the pick with ✕ / "★ Aria’s default", or the
//     dashed "Use each clip’s outfit" / "Keep each clip’s background" card) with Bulk's scope line
//     under the heading; Props (PropsGrid 94 px: batch-wide, tokens after the background); 1 px
//     line; then the Prompt-enhance card, "Notes · every clip", "Extra instruction · every clip"
//     and the per-clip hint, taking the freed width;
//   · the run column (210 px): Resolution, Length "Each clip’s own", Ratio | Sound, the cost on the
//     user's Atlas key + prompt enhance on the app, "Queue 12 clips ⌘⏎" — blocked = the verb, the
//     first reason in the cost note's place.
// R8: with clips selected in the grid, Outfit and Background edit THE SELECTION ("for 4 selected
// clips" / "for c-002"): a pick = their own, ✕ / the none card = none for them, "Batch’s" = back to
// the batch's (inherited pictures at 55 % with a "batch’s" badge; a disagreeing selection reads
// "Mixed · pick to set all"); with nothing selected they edit the batch defaults ("every clip").
// The character card (refpick 2026-09-30, like Studio's and Bulk › Photos'): hover = the references
// peek (BulkRefsPanel — Face / Body / Expressions with their Wan tokens, every saved version of each
// under it via RefVersions: a click uses that version for the batch — useBulk().wan.pickRef — and
// pins the panel; "Use her ★ default" goes back), click = pinned (✕ / Esc), the name ▾ = the
// character picker. No drop-to-replace here: versions only. Misc (2026-09-30): PropsGrid runs the
// wardrobe-Misc flow itself (finder / upload → label) and hands the result to wan.addPropUrl.
// The bar brings its own .st-bar-wrap with the Clips | Photos tabs (as BulkPhotoBar does), so the
// panels above it sit where Studio's do (left 40 / bottom 306 of the page panel).
// State is the staging store (useBulk); this file only lays it out.
// INSTANT (2026-10-06, docs/INSTANT.md): the four clip minis are poster stills — VideoStill, never the mp4 at rest.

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
import RefVersions from "@/components/bar/RefVersions";
import TokenChip from "@/components/bar/TokenChip";
import BulkTabs from "@/components/bulk/BulkTabs";
import GeminiToggle from "@/components/bar/GeminiToggle";
import WardrobeRow from "@/components/bar/WardrobeRow";
import { peekX, type PeekProps } from "@/components/bar/Peek";
import VideoStill from "@/components/ui/VideoStill";
import { WardrobeFinder } from "@/components/ui/WardrobeFinder";
import { openAtlasKeyDialog } from "@/components/rail/AccountPopover";
import { characterAvatar, defaultAsset, type CharacterRole } from "@/lib/characters";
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

function BatchStack({ pickerOpen, setPickerOpen, refsOpen, onCard, onHoverIn, onHoverOut }: {
  pickerOpen: boolean;
  setPickerOpen: (v: boolean) => void;
  /** the references panel is shown (hovered or pinned): the card stays lifted */
  refsOpen: boolean;
  /** a click on the card: pin / unpin the references */
  onCard: () => void;
  onHoverIn: () => void;
  onHoverOut: () => void;
}) {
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
              <VideoStill src={v.url} thumbWidth={200} hoverPlay={false} className="flow" />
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
        // hover = the references peek, click = pinned; the name ▾ = the character picker
        <div
          className="st-bchar"
          role="button"
          tabIndex={0}
          aria-expanded={pickerOpen || refsOpen}
          title={`${c.name}’s references for every clip`}
          onClick={onCard}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            onCard();
          }}
          onMouseEnter={onHoverIn}
          onMouseLeave={onHoverOut}
        >
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(avatar, 400)} onError={thumbFallback} alt="" />
          ) : (
            <span className="ph">{c.name.charAt(0).toUpperCase()}</span>
          )}
          <span className="grad" />
          <span className="role">Replaces · every clip</span>
          <span
            className="nm"
            role="button"
            title="Change the character"
            onClick={(e) => {
              e.stopPropagation();
              setPickerOpen(!pickerOpen);
            }}
          >
            {c.name} ▾
          </span>
        </div>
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

/** The character's pictures as Wan numbers them in every clip's job (the panel's labels). */
const REF_ROLES: { role: CharacterRole; label: string; miss: string }[] = [
  { role: "face", label: "Face", miss: "No face picture" },
  { role: "body", label: "Body", miss: "No body picture" },
  { role: "expressions", label: "Expressions", miss: "No expression sheet" },
];
const HIDE_MS = 180; // the peek waits this long after the pointer leaves (room to reach it)

/** The references peek above the bar (refpick 2026-09-30): Studio › Image's peek shape (140×196
 *  pictures, contain on white) for Wan — the batch's face / body / expressions with their tokens,
 *  every saved version under each (RefVersions). Built here rather than from ImageRefsPanel: that
 *  one is the swap's (its @Image2–4 tokens, "Head", and "needs all three pictures"), while Wan
 *  numbers from @Image1 by what the character has and needs only a face. */
function BulkRefsPanel({ pinned, onClose, onKeep, onLeave, onPinned }: {
  pinned: boolean;
  onClose: () => void;
  onKeep: () => void;
  onLeave: () => void;
  onPinned: () => void;
}) {
  const w = useBulk().wan;
  const c = w.character;
  if (!c) return null;
  const her = c.gender === "man" ? "his" : "her";
  const avatar = characterAvatar(c);
  const noFace = !defaultAsset(c, "face");
  const anyPicked = REF_ROLES.some((r) => {
    const a = w.refPick(r.role);
    return !!a && a.id !== defaultAsset(c, r.role)?.id;
  });
  return (
    <div className="st-pop above-bar st-refs st-irefpop st-bwrefs" role="dialog" aria-label={`${c.name} · references`} onMouseEnter={onKeep} onMouseLeave={onLeave}>
      <div className="hd">
        {avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(avatar, 64)} alt="" onError={thumbFallback} />
        ) : (
          <i />
        )}
        <b>{c.name}</b>
        <span className="s">references for every clip</span>
        {/* a new tab: the staged clips live only in this page */}
        <a className="st-link" href={`/characters/${c.id}`} target="_blank" rel="noopener">
          Edit on {her} page
        </a>
        {pinned && (
          <button type="button" className="st-x plain" title="Close" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        )}
      </div>
      <div className="roles">
        {REF_ROLES.map((r) => {
          const a = w.refPick(r.role);
          const def = defaultAsset(c, r.role);
          const picked = !!a && a.id !== def?.id;
          const token = w.refTokens[r.role];
          return (
            <div key={r.role} className="st-refcol" data-role={r.role}>
              <div className={`st-refpic${a ? "" : " empty"}`} style={{ width: 140, height: 196 }}>
                {a ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={a.id} src={thumbUrl(a.url, 400)} alt="" draggable={false} onError={thumbFallback} />
                ) : (
                  <span className="none">{r.miss}</span>
                )}
                {token && <TokenChip token={token} media className="at" />}
              </div>
              <div className="st-reflbl">
                <b>{r.label}</b>
                {a && (picked ? <span className="o">picked</span> : <span className="d">★ default</span>)}
              </div>
              <RefVersions
                versions={c.assets?.[r.role] ?? []}
                inUse={a?.id ?? null}
                defaultId={def?.id ?? null}
                label={r.label}
                target="this batch"
                her={her}
                onPick={(v) => w.pickRef(r.role, v?.id ?? null)}
                onPinned={onPinned}
              />
            </div>
          );
        })}
      </div>
      {(pinned || noFace || anyPicked) && (
        <span className="ft">
          {noFace
            ? `${c.name} needs a face picture before a batch can run — add one on ${her} page.`
            : anyPicked
              ? `This batch uses this pick · ${her} ★ default stays as it is`
              : `${c.name}’s default pictures — change them on ${her} page.`}
        </span>
      )}
    </div>
  );
}

/** Outfit / Background: Studio's slot-only WardrobeRow + Bulk's scope line and foot (R8). */
function PickSlot({
  kind,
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
  kind: "outfit" | "background";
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
  item: WardrobeItem | null;
  badge?: string;
  noneLabel: string;
  onOpen: () => void;
  onClear: () => void;
  onPeek: PeekFn;
  peekSub: string;
}) {
  const title = kind === "outfit" ? "Outfit" : "Background";
  return (
    <WardrobeRow
      kind={kind}
      slot={item}
      badge={badge}
      inherited={inherited}
      noneLabel={mixed ? "Mixed" : noneLabel}
      noneSub={mixed ? "pick to set all" : undefined}
      scope={scope}
      scopeSel={scope !== "every clip"}
      onOpen={onOpen}
      onClear={onClear}
      onHover={(on, el) =>
        onPeek(on && el && item ? peekOf(el, { title, sub: `${item.name ? item.name.replace(/\.(jpe?g|png|webp|avif|heic|gif)$/i, "") : "picture"} · ${peekSub}`, src: item.url, w: 200, h: 356 }) : null)
      }
      foot={
        onBatch ? (
          <button type="button" className="st-link st-bslot-note" onClick={onBatch}>
            Batch’s
          </button>
        ) : (
          note && <span className="st-bslot-note">{note}</span>
        )
      }
    />
  );
}

export default function BulkBar({
  selection,
  onPeek,
  onPickClips,
  onQueue,
}: {
  /** R8: the clips selected in the grid (ids + "c-002" / "4 selected clips"); null = none */
  selection: { ids: string[]; label: string } | null;
  onPeek: PeekFn;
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
  // ── the references peek: hover the character card (or the panel), click = pinned ──
  const [pin, setPin] = useState(false);
  const [hover, setHoverState] = useState(false);
  const hideT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverIn = () => {
    if (hideT.current) clearTimeout(hideT.current);
    hideT.current = null;
    setHoverState(true);
  };
  const hoverOut = () => {
    if (hideT.current) clearTimeout(hideT.current);
    hideT.current = setTimeout(() => setHoverState(false), HIDE_MS);
  };
  useEffect(() => () => {
    if (hideT.current) clearTimeout(hideT.current);
  }, []);
  const refsOpen = !!c && !pickerOpen && (pin || hover);
  const unpin = () => {
    setPin(false);
    setHoverState(false);
  };
  // Esc unpins the references (the page's own Esc — the selection — waits while they are pinned)
  useEffect(() => {
    if (!pin) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector(".rs-modal-ov, .st-wf-ov")) return;
      setPin(false);
      setHoverState(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pin]);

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
    else if (first?.includes(" needs a face picture")) setPin(true); // the references show what is missing
    else if (first === WAN_CLIPS_BLOCKER) onPickClips();
  };

  return (
    <>
      {refsOpen && <BulkRefsPanel pinned={pin} onClose={unpin} onKeep={hoverIn} onLeave={hoverOut} onPinned={() => setPin(true)} />}
      <div className="st-bar-wrap">
        {/* the Clips | Photos tabs above the bar (2026-09-29) */}
        <BulkTabs />
        <div className="st-bar st-bbar">
          <BatchStack
            pickerOpen={pickerOpen}
            setPickerOpen={(o) => {
              setPickerOpen(o);
              if (o) unpin();
            }}
            refsOpen={refsOpen}
            onCard={() => {
              setPickerOpen(false);
              setPin((p) => !p);
            }}
            onHoverIn={hoverIn}
            onHoverOut={hoverOut}
          />
          <div className="st-bbar-mid">
            <PickSlot
              kind="outfit"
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
              kind="background"
              scope={scope}
              item={backgroundShown}
              inherited={sb?.mode === "batch"}
              mixed={sb?.mode === "mixed"}
              badge={sb?.mode === "batch" && backgroundShown ? "batch’s" : undefined}
              noneLabel={one ? "Keep the clip’s background" : "Keep each clip’s background"}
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
              onAddUrl={(url, label, name) => w.addPropUrl(url, label, name)}
              onRemove={(i) => {
                onPeek(null);
                const p = f.props[i];
                if (p) w.removeProp(p.uid);
              }}
              onHover={(i, el) => {
                const p = i === null ? null : f.props[i];
                if (!p || !el) return onPeek(null);
                const tok = w.propTokens[p.uid];
                onPeek(peekOf(el, { title: "Misc", sub: p.label, src: p.url || p.preview || "", w: 240, h: 240, token: tok }));
              }}
            />
            <div className="st-bar-sep" />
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
        noneLabel="Keep each clip’s background"
        onPick={(item) => pickLook("background", item)}
        onChange={() => void w.refreshWardrobe()}
        onClose={() => setFinder(null)}
      />
    </>
  );
}
