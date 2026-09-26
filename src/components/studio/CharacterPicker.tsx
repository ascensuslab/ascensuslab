"use client";

// Who a person is (docs/REDESIGN_2026-09.md §5 R1): the name ▾ on a person card opens this list
// above the bar — the user's characters (face + name), "None" (the person keeps its pictures
// and forgets the character) and "Manage characters" (/characters). Picking one fills the
// person from it (useWanVideo.applyCharacter: default face / body / expression sheet and the
// default outfit). "This person" (R15): a linked person shows its character's name + gender
// (edited on the character page); a person without a character gets a name field and Woman | Man.

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { characterAvatar } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { WanVideoState } from "@/components/studio/useWanVideo";

export default function CharacterPicker({ v, i, onClose }: { v: WanVideoState; i: number; onClose: () => void }) {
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
  const person = v.job.characters[i];
  if (!person) return null;
  const current = v.characterIds[i];
  const linked = v.characterOf(i);
  const needle = q.trim().toLowerCase();
  const list = needle ? v.characters.filter((c) => c.name.toLowerCase().includes(needle)) : v.characters;
  return (
    <div ref={ref} className="st-pop above-bar st-charpick" role="dialog" aria-label={`Person ${i + 1} · character`}>
      <div className="hd">
        <b>{v.job.characters.length > 1 ? `Person ${i + 1}` : "Replaces"}</b>
        <span className="s">pick a character</span>
        <span className="st-spacer" />
        <button type="button" className="st-x plain" title="Close" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      {v.characters.length > 6 && (
        <input className="st-search" autoFocus value={q} placeholder={`Search ${v.characters.length} characters`} aria-label="Search characters" onChange={(e) => setQ(e.target.value)} />
      )}
      <div className="list">
        {list.map((c) => {
          const avatar = characterAvatar(c); // display only (R12): the thumbnail, else the default face
          return (
            <button
              key={c.id}
              type="button"
              className={`st-charrow${c.id === current ? " on" : ""}`}
              onClick={() => {
                if (v.applyCharacter(i, c)) onClose();
              }}
            >
              {avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(avatar, 64)} alt="" onError={thumbFallback} />
              ) : (
                <i />
              )}
              <span className="nm">{c.name}</span>
              <span className="g">{c.gender}</span>
              {c.id === current && <span className="ok">✓</span>}
            </button>
          );
        })}
        {v.characters.length === 0 && <span className="empty">No characters yet.</span>}
        {v.characters.length > 0 && list.length === 0 && <span className="empty">No character matches “{q.trim()}”.</span>}
      </div>
      <div className="ft">
        <button
          type="button"
          className={`st-charrow none${current ? "" : " on"}`}
          title="The person keeps its pictures and is no longer linked to a character"
          onClick={() => v.clearCharacter(i)}
        >
          None <span className="g">keep the pictures</span>
        </button>
        <span className="st-spacer" />
        <button type="button" className="st-link" onClick={() => router.push("/characters")}>
          Manage characters
        </button>
      </div>
      {/* R15: who this person is — the prompt is written around the name and the gender */}
      <div className="st-thisperson">
        <b>This person</b>
        {linked ? (
          <>
            <div className="row">
              <span className="ro">{linked.name}</span>
              <span className="st-seg" aria-label="Woman or man">
                <span className={linked.gender === "woman" ? "on" : undefined}>Woman</span>
                <span className={linked.gender === "man" ? "on" : undefined}>Man</span>
              </span>
            </div>
            <button type="button" className="st-link sm" onClick={() => router.push(`/characters/${linked.id}`)}>
              edit on the character page
            </button>
          </>
        ) : (
          <div className="row">
            <input
              className="st-search"
              value={person.name ?? ""}
              maxLength={80}
              placeholder="e.g. Anna"
              aria-label={`Person ${i + 1} name`}
              onChange={(e) => v.setPerson(i, { name: e.target.value })}
            />
            <span className="st-seg" role="radiogroup" aria-label="Woman or man">
              {(["woman", "man"] as const).map((g) => (
                <button key={g} type="button" role="radio" aria-checked={person.gender === g} className={person.gender === g ? "on" : undefined} onClick={() => v.setPerson(i, { gender: g })}>
                  {g === "woman" ? "Woman" : "Man"}
                </button>
              ))}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
