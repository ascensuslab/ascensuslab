"use client";

// Studio › Image's panels above the bar (2026-09-29 — design/…/handoff-image/IMAGE.md §1): the
// character's references and the character picker. The Image tab's twins of RefsPanel and
// CharacterPicker (both are coupled to the Video tab's job, so they are not reused), in their
// classes (.st-refs / .st-charpick, left 40 / bottom 306).
//   ImageRefsPanel — hover the character card: a peek; click it: pinned (✕ / Esc). Head · Body ·
//     Expressions at 140×196 (contain on white) with their tokens @Image2–4 — the picture each
//     role uses in Image runs: the character's ★ DEFAULT, unless another version was picked here.
//     Under each, every version of the role (44 px thumbs, the character page's order): the one
//     in use ringed, the ★ default starred; a click uses that version for Image runs (remembered
//     per character — image.pickRef; a click while peeking pins the panel, as a drop does in the
//     Video peek), "Use her ★ default" goes back. The ★ defaults themselves — Wan's — are only
//     changed on the character's page ("Edit on her page"). A missing picture is a dashed slot
//     that says so (Generate is blocked until it exists).
//   ImageCharacterPicker — the name ▾: the user's characters (face + name + gender, or what a
//     character still lacks), ✓ on the current one; "Manage characters". Picking one →
//     image.pickCharacter.

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import TokenChip from "@/components/bar/TokenChip";
import { characterAvatar, defaultAsset, type CharacterAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";

/** The swap's three character pictures, in <imageN> order (the canvas is <image1>). */
const ROLES: { role: CharacterRole; label: string; token: string; miss: string }[] = [
  { role: "face", label: "Head", token: "@Image2", miss: "No head picture" },
  { role: "body", label: "Body", token: "@Image3", miss: "No body picture" },
  { role: "expressions", label: "Expressions", token: "@Image4", miss: "No expressions picture" },
];

/** The picker's short form: "no body · expressions" — "" when it has all three. */
const lacksOf = (c: CharacterWithAssets): string => {
  const miss = ROLES.filter((r) => !defaultAsset(c, r.role)).map((r) => r.label.toLowerCase());
  return miss.length ? `no ${miss.join(" · ")}` : "";
};

/** "her" / "his" (the character's gender). */
const herOf = (c: Pick<CharacterWithAssets, "gender">) => (c.gender === "man" ? "his" : "her");
/** "her" / "his" page (the character's gender). */
export const pageOf = (c: Pick<CharacterWithAssets, "gender">) => `${herOf(c)} page`;

/** What a character still needs for a swap: "needs a body picture" · "needs body and expressions
 *  pictures" — "" when it has all three. */
export function missingOf(c: CharacterWithAssets): string {
  const miss = ROLES.filter((r) => !defaultAsset(c, r.role)).map((r) => r.label.toLowerCase());
  if (!miss.length) return "";
  if (miss.length === 1) return `needs ${miss[0] === "expressions" ? "an" : "a"} ${miss[0]} picture`;
  return `needs ${miss.slice(0, -1).join(", ")} and ${miss[miss.length - 1]} pictures`;
}

export function ImageRefsPanel({ c, pinned, pick, onPick, onClose, onKeep, onLeave, onPinned, sub, pickNote }: {
  c: CharacterWithAssets;
  /** the heading's sub line (default "references for this image"; Bulk › Photos: "… for every photo") */
  sub?: string;
  /** the foot while a version is picked (default "Image uses this pick · Video keeps her ★ default") */
  pickNote?: string;
  pinned: boolean;
  /** the version `role` uses in Image runs (picked, else the ★ default; null = none) */
  pick: (role: CharacterRole) => CharacterAsset | null;
  /** use this version of `role` for Image runs; null = back to the ★ default */
  onPick: (role: CharacterRole, assetId: string | null) => void;
  onClose: () => void;
  onKeep: () => void;
  onLeave: () => void;
  /** a pick made while peeking pins the panel */
  onPinned: () => void;
}) {
  const router = useRouter();
  const phone = useIsPhone();
  const avatar = characterAvatar(c);
  const edit = () => router.push(`/characters/${c.id}`);
  const her = herOf(c);
  const missing = missingOf(c);
  const anyPicked = ROLES.some((r) => {
    const a = pick(r.role);
    return !!a && a.id !== defaultAsset(c, r.role)?.id;
  });
  return (
    <div className="st-pop above-bar st-refs st-irefpop" role="dialog" aria-label={`${c.name} · references`} onMouseEnter={onKeep} onMouseLeave={onLeave}>
      <div className="hd">
        {avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(avatar, 64)} alt="" onError={thumbFallback} />
        ) : (
          <i />
        )}
        <b>{c.name}</b>
        <span className="s">{sub ?? "references for this image"}</span>
        <button type="button" className="st-link" onClick={edit}>
          Edit on {pageOf(c)}
        </button>
        {pinned && (
          <button type="button" className="st-x plain" title="Close" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        )}
      </div>
      <div className="roles">
        {ROLES.map((r) => {
          const a = pick(r.role);
          const def = defaultAsset(c, r.role);
          const picked = !!a && a.id !== def?.id;
          const versions = c.assets?.[r.role] ?? [];
          return (
            <div key={r.role} className="st-refcol" data-role={r.role}>
              <div className={`st-refpic${a ? "" : " empty"}`} style={phone ? undefined : { width: 140, height: 196 }}>
                {a ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={a.id} src={thumbUrl(a.url, 400)} alt="" draggable={false} onError={thumbFallback} />
                ) : (
                  <span className="none">{r.miss}</span>
                )}
                <TokenChip token={r.token} media className="at" />
              </div>
              <div className="st-reflbl">
                <b>{r.label}</b>
                {a && (picked ? <span className="o">picked</span> : <span className="d">★ default</span>)}
              </div>
              {versions.length > 0 && (
                <div className="st-irefvers" role="group" aria-label={`${r.label} versions`}>
                  {versions.map((v, i) => {
                    const on = v.id === a?.id;
                    const star = v.id === def?.id;
                    const what = `${r.label} ${i + 1}${star ? " · ★ default" : ""}`;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        className={`st-irefver${on ? " on" : ""}`}
                        aria-pressed={on}
                        title={on ? `${what} · in use for Image` : `${what} · use it for Image`}
                        aria-label={on ? `${what}, in use` : `use ${what} for Image`}
                        onClick={() => {
                          if (!on) onPick(r.role, v.id);
                          onPinned();
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumbUrl(v.url, 64)} alt="" draggable={false} loading="lazy" onError={thumbFallback} />
                        {star && <span className="st">★</span>}
                      </button>
                    );
                  })}
                </div>
              )}
              {picked && (
                <button type="button" className="st-link st-irefdef" onClick={() => onPick(r.role, null)}>
                  Use {her} ★ default
                </button>
              )}
            </div>
          );
        })}
      </div>
      {(pinned || missing || anyPicked) && (
        <span className="ft">
          {missing
            ? `${c.name} ${missing} before an image can be made — add ${missing.endsWith("pictures") ? "them" : "it"} on ${pageOf(c)}.`
            : anyPicked
              ? (pickNote ?? `Image uses this pick · Video keeps ${her} ★ default`)
              : `${c.name}’s default pictures — change them on ${pageOf(c)}.`}
        </span>
      )}
    </div>
  );
}

export function ImageCharacterPicker({ characters, current, onPick, onClose }: {
  characters: readonly CharacterWithAssets[];
  current: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    // the card's own click opened us: listen from the next event on
    const t = setTimeout(() => document.addEventListener("mousedown", onDown), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);
  const needle = q.trim().toLowerCase();
  const list = needle ? characters.filter((c) => c.name.toLowerCase().includes(needle)) : characters;
  return (
    <div ref={ref} className="st-pop above-bar st-charpick" role="dialog" aria-label="Character · the person put into the photo">
      <div className="hd">
        <b>Character</b>
        <span className="s">who goes into the photo</span>
        <span className="st-spacer" />
        <button type="button" className="st-x plain" title="Close" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      {characters.length > 6 && (
        <input className="st-search" autoFocus value={q} placeholder={`Search ${characters.length} characters`} aria-label="Search characters" onChange={(e) => setQ(e.target.value)} />
      )}
      <div className="list">
        {list.map((c) => {
          const avatar = characterAvatar(c); // display only (R12): the thumbnail, else the default face
          const miss = lacksOf(c);
          return (
            <button
              key={c.id}
              type="button"
              className={`st-charrow${c.id === current ? " on" : ""}`}
              onClick={() => {
                onPick(c.id);
                onClose();
              }}
            >
              {avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(avatar, 64)} alt="" onError={thumbFallback} />
              ) : (
                <i />
              )}
              <span className="nm">{c.name}</span>
              <span className="g" title={miss ? `${c.name} ${missingOf(c)}` : undefined}>
                {miss || c.gender}
              </span>
              {c.id === current && <span className="ok">✓</span>}
            </button>
          );
        })}
        {characters.length === 0 && <span className="empty">No characters yet.</span>}
        {characters.length > 0 && list.length === 0 && <span className="empty">No character matches “{q.trim()}”.</span>}
      </div>
      <div className="ft">
        <span className="st-spacer" />
        <button type="button" className="st-link" onClick={() => router.push("/characters")}>
          Manage characters
        </button>
      </div>
    </div>
  );
}
