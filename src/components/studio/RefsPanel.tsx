"use client";

// A person's references for THIS video (docs/REDESIGN_2026-09.md §5 R1 · Studio Photo Stack):
// the panel above the bar (left 40 / bottom 306) that a person card opens — on hover a peek
// ("click the card to edit"), on click pinned with ✕. Face · Body · Expressions, each 210 px tall
// (contain on white, width from the picture's own shape) with its @ImageN token. A picture
// dropped on a slot ("Drop to replace") — or picked with a click while pinned — replaces it for
// this video only: "this video only · Make default · Undo". Make default saves it back to the
// character (useWanVideo.makeDefault → /api/characters/assets); Undo puts the character's
// default back. The character's own default shows "★ default".
// Versions (refpick 2026-09-30): under each picture, every saved version of the role (RefVersions —
// the same strip as Studio › Image's peek): the one the slot shows ringed (matched by URL), ★ = the
// character's default; a click uses that version for this video (useWanVideo.pickVersion — the same
// "this video only · Make default · Undo" state as a drop; remembered per character in the draft), a
// click while peeking pins the panel; "Use her ★ default" = Undo. Phone: a tap, in the person sheet.

import { useRef, useState, type DragEvent } from "react";
import { defaultAsset, type CharacterRole } from "@/lib/characters";
import type { WanVideoState } from "@/components/studio/useWanVideo";
import RefVersions from "@/components/bar/RefVersions";
import TokenChip from "@/components/bar/TokenChip";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";

const ROLES: { role: CharacterRole; label: string; name: string }[] = [
  { role: "face", label: "Face · required", name: "Face" },
  { role: "body", label: "Body", name: "Body" },
  { role: "expressions", label: "Expressions", name: "Expressions" },
];
const H = 210;
const clampW = (w: number) => Math.max(100, Math.min(300, Math.round(w)));

const firstImage = (e: DragEvent): File | null =>
  Array.from(e.dataTransfer?.files ?? []).find((f) => f.type.startsWith("image/")) ?? null;

function RefSlot({ v, i, role, label, name, pinned, phone, onPinned }: {
  v: WanVideoState;
  i: number;
  role: CharacterRole;
  label: string;
  /** the role's name on the version thumbs ("Face 2 · ★ default") */
  name: string;
  pinned: boolean;
  phone: boolean;
  onPinned: () => void;
}) {
  const [hot, setHot] = useState(false);
  const [w, setW] = useState<Record<string, number>>({});
  const input = useRef<HTMLInputElement>(null);
  const slot = v.job.characters[i]?.[role] ?? null;
  const src = slot ? slot.preview || (slot.url ? thumbUrl(slot.url, 400) : "") : "";
  const token = v.order.find((u) => u.char === i && u.role === role)?.token;
  const c = v.characterOf(i);
  const hasCharacter = !!c;
  const isDefault = hasCharacter && v.isDefaultRef(i, role);
  const custom = hasCharacter && !!slot && !isDefault;
  const width = src ? (w[src] ?? 150) : 128;

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setHot(false);
    const f = firstImage(e);
    if (f) {
      v.replaceRef(i, role, f);
      onPinned();
      return;
    }
    const url = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
    if (url) {
      v.setPicUrl(i, role, url);
      onPinned();
    }
  };

  return (
    <div className="st-refcol">
      <div
        className={`st-refpic${slot ? "" : " empty"}${hot ? " hot" : ""}`}
        style={{ width, height: H }}
        role={pinned ? "button" : undefined}
        tabIndex={pinned ? 0 : undefined}
        title={pinned ? `Drop or click to replace the ${label.toLowerCase().replace(" · required", "")} for this video` : undefined}
        data-role={role}
        onClick={pinned ? () => input.current?.click() : undefined}
        onDragOver={(e) => {
          e.preventDefault();
          if (!hot) setHot(true);
        }}
        onDragLeave={() => setHot(false)}
        onDrop={drop}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt=""
            draggable={false}
            onError={thumbFallback}
            onLoad={(e) => {
              const im = e.currentTarget;
              if (im.naturalWidth && im.naturalHeight) {
                const nw = clampW((H * im.naturalWidth) / im.naturalHeight);
                setW((m) => (m[src] === nw ? m : { ...m, [src]: nw }));
              }
            }}
          />
        ) : (
          <span className="none">{role === "face" ? "Drop a face picture" : "Drop a picture"}</span>
        )}
        {slot?.uploading && <span className="st-shimmer" />}
        {token && <TokenChip token={token} media className="at" />}
        {hot && (
          <div className="drop">
            Drop to replace
            <span>{label}</span>
          </div>
        )}
      </div>
      <div className="st-reflbl">
        <b>{label}</b>
        {isDefault && <span className="d">★ default</span>}
        {custom && (
          <>
            <span className="o">this video only</span>
            {v.canMakeDefault(i, role) && (
              <button type="button" className="st-link" onClick={() => void v.makeDefault(i, role)}>
                Make default
              </button>
            )}
            <button type="button" className="st-link u" onClick={() => v.revertRef(i, role)}>
              Undo
            </button>
          </>
        )}
      </div>
      {c && (
        <RefVersions
          versions={c.assets?.[role] ?? []}
          inUse={v.refInUse(i, role)?.id ?? null}
          defaultId={defaultAsset(c, role)?.id ?? null}
          label={name}
          target="this video"
          her={c.gender === "man" ? "his" : "her"}
          onPick={(a) => v.pickVersion(i, role, a?.id ?? null)}
          onPinned={onPinned}
          style={phone ? undefined : { maxWidth: Math.max(width, 92) }}
        />
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) v.replaceRef(i, role, f);
          e.target.value = "";
        }}
      />
    </div>
  );
}

export default function RefsPanel({ v, i, pinned, onClose, onKeep, onLeave, onPinned }: {
  v: WanVideoState;
  i: number;
  pinned: boolean;
  onClose: () => void;
  onKeep: () => void;
  onLeave: () => void;
  onPinned: () => void;
}) {
  // phone (2026-09-27): no drag and drop — a tap on a picture opens the file picker
  const phone = useIsPhone();
  const person = v.job.characters[i];
  if (!person) return null;
  const c = v.characterOf(i);
  const name = c?.name || person.name?.trim() || `Person ${i + 1}`;
  const avatar = person.face ? person.face.preview || person.face.url : "";
  return (
    <div className="st-pop above-bar st-refs st-vrefs" role="dialog" aria-label={`${name} · references`} onMouseEnter={onKeep} onMouseLeave={onLeave}>
      <div className="hd">
        {avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={person.face?.preview || thumbUrl(avatar, 64)} alt="" onError={thumbFallback} />
        ) : (
          <i />
        )}
        <b>{name}</b>
        <span className="s">{person.gender} · references for this video</span>
        <span className="st-spacer" />
        {pinned ? (
          <button type="button" className="st-x plain" title="Close" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        ) : (
          <span className="peek">click the card to edit</span>
        )}
      </div>
      <div className="roles">
        {ROLES.map((r) => (
          <RefSlot key={r.role} v={v} i={i} role={r.role} label={r.label} name={r.name} pinned={pinned} phone={phone} onPinned={onPinned} />
        ))}
      </div>
      {pinned && (
        <span className="ft">
          {c
            ? phone
              ? "Tap a version, or a picture to replace it, for this video."
              : "Pick a version, or drag a picture onto a slot, for this video."
            : phone
              ? "Tap a picture to replace it for this video."
              : "Drag a picture onto a slot to replace it for this video."}
          {c ? ` Make default saves it to ${c.name}.` : ""}
        </span>
      )}
    </div>
  );
}
