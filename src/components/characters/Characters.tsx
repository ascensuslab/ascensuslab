"use client";

// /characters — All characters (Hairline U5, 2026-10-12 — Hairline README §6 "All characters"; Characters.dc.html
// start="all"; shot 30; the phone package CHANGES §6 "Layout: list view" / "Parts" (P-Characters.dc.html)).
//   Desktop: the 60 px title row ("Characters" 20/600 + "3 characters · 227 videos" 12.5 --m-mute, New character on
//   the right), the 5-column grid (gap 2, the page edge 2) of --m-glass cards (hover --m-glass-2): the 3:4 picture
//   (object-position 50% 25%), the name 14/600 + "196 videos" 12 --m-mute, the four reference chips (20 px, radius 3,
//   outlined, 11 px; a missing one --m-mute), "Last used today" 11.5 --m-mute; the last cell = the dashed
//   "New character".
//   Phone: the root strip's title "Characters" (the shell's); the meta line; 2 columns; the card's "196 videos" on its own
//   line; the dashed tile (min-height 220). VT2 (2026-10-25 — round 11 §4, open point 4): the strip's "+" went (the header
//   is the same on every tab root) — the grid's dashed New character tile is the way in. No floating control here (no
//   view tools, no video plays on this page).
// The data: fetchCharacters (the client cache) + useCharacterStats (the same "made with" match as the page's grid) +
// useAgencyVoices (VO1, 2026-11-01: ONE read of the agency's voices for every card — the voice chip "Voice" / "Voice · 2"
// when the agency has voices for her agency names; a failed read = "No voice", as before).
// New character (a name + Woman / Man → created and opened) keeps the old dialog's logic on the popup glass.

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAmbient } from "@/components/shell/Ambient";
import { CHARACTER_NAME_MAX, characterAvatar, createCharacter, fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";
import type { WanGender } from "@/lib/wan/types";
import type { AgencyVoice } from "@/lib/trending/agencyVoices";
import { CH_COPY, lastUsedLine, refChips } from "./characterModel";
import { errText, isMigrationError } from "./characterUi";
import { useAgencyVoices } from "./useAgencyVoices";
import { useCharacterStats } from "./useCharacterData";

export const PlusIcon = ({ size = 11, w = 2.6 }: { size?: number; w?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" aria-hidden="true">
    <path d="M12 5v14 M5 12h14" />
  </svg>
);

export default function Characters() {
  const router = useRouter();
  const phone = useIsPhone();
  const [list, setList] = useState<CharacterWithAssets[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let on = true;
    fetchCharacters()
      .then((cs) => on && setList(cs))
      .catch((e) => {
        if (!on) return;
        setLoadError(errText(e));
        setList([]);
      });
    return () => {
      on = false;
    };
  }, []);

  const ids = useMemo(() => (list ?? []).map((c) => c.id), [list]);
  const stats = useCharacterStats(ids);
  const { voices } = useAgencyVoices();
  const total = ids.reduce((s, id) => s + (stats[id]?.videos ?? 0), 0);
  const counted = ids.length > 0 && ids.every((id) => stats[id]);

  // the ambient: the first character's picture (Characters.dc.html: the face, blurred)
  const first = list?.[0] ? characterAvatar(list[0]) : null;
  useAmbient(first ? thumbUrl(first, 400) : null);

  const missing = !!loadError && isMigrationError(loadError);
  const meta = !list || loadError ? "" : counted ? CH_COPY.allMeta(list.length, total) : CH_COPY.allMeta(list.length, 0).split(" · ")[0];

  return (
    <div className="ch-scroll" data-flush="1" data-testid="characters">
      {phone ? (
        <div className="ch-pmeta tnum">{meta}</div>
      ) : (
        <div className="ch-titlerow">
          <span className="ch-title">{CH_COPY.title}</span>
          <span className="ch-meta tnum">{meta}</span>
          <span className="sp" />
          <button type="button" className="ch-primary" disabled={missing} onClick={() => setCreating(true)}>
            <PlusIcon />
            {CH_COPY.newCharacter}
          </button>
        </div>
      )}
      {loadError ? (
        <div className="ch-msg">
          <b>{missing ? "Characters needs its database tables" : "Your characters could not be loaded"}</b>
          <span>{missing ? `${loadError} in the Supabase SQL editor` : loadError}</span>
        </div>
      ) : (
        <div className="ch-grid">
          {(list ?? []).map((c) => (
            <Card key={c.id} c={c} videos={stats[c.id]?.videos} last={lastUsedLine(stats[c.id]?.last, now)} voices={voices} phone={phone} />
          ))}
          {list && (
            <button type="button" className="ch-newtile" onClick={() => setCreating(true)}>
              <PlusIcon size={phone ? 18 : 16} w={2} />
              {CH_COPY.newCharacter}
            </button>
          )}
        </div>
      )}
      {creating && <NewCharacterDialog onClose={() => setCreating(false)} onCreated={(c) => router.push(`/characters/${c.id}`)} />}
    </div>
  );
}

function Card({ c, videos, last, voices, phone }: { c: CharacterWithAssets; videos: number | undefined; last: string; voices: readonly AgencyVoice[]; phone: boolean }) {
  const pic = characterAvatar(c);
  const n = videos == null ? "" : CH_COPY.videos(videos);
  return (
    <Link href={`/characters/${c.id}`} className="ch-card" data-id={c.id} title={c.name}>
      <span className="pic">
        {pic && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(pic, 400)} alt="" loading="lazy" onError={thumbFallback} />
        )}
      </span>
      <span className="body">
        {phone ? (
          <>
            <span className="name">{c.name}</span>
            <span className="n tnum">{n}</span>
          </>
        ) : (
          <span className="nameline">
            <span className="name">{c.name}</span>
            <span className="n tnum">{n}</span>
          </span>
        )}
        <span className="chips">
          {refChips(c, voices).map((r) => (
            <span key={r.label} className={r.ok ? "chip" : "chip off"}>
              {r.label}
            </span>
          ))}
        </span>
        <span className="last">{last}</span>
      </span>
    </Link>
  );
}

/** New character: a name and Woman / Man → created, then its page (the old dialog's logic). Esc / the scrim cancel. */
export function NewCharacterDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (c: CharacterWithAssets) => void }) {
  const [name, setName] = useState("");
  const [gender, setGender] = useState<WanGender>("woman");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function create() {
    const n = name.trim();
    if (!n || busy) return;
    setBusy(true);
    setErr(null);
    try {
      onCreated(await createCharacter({ name: n, gender }));
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  }

  return (
    <div className="ch-dlg-ov" onClick={onClose}>
      <div className="ch-dlg hl-pop" role="dialog" aria-modal="true" aria-label={CH_COPY.newCharacter} onClick={(e) => e.stopPropagation()}>
        <span className="t">{CH_COPY.newCharacter}</span>
        <span className="s">A face is all it needs. Body and expressions are optional.</span>
        <input
          ref={input}
          className="ch-field"
          value={name}
          maxLength={CHARACTER_NAME_MAX}
          placeholder="Name, e.g. Anna"
          aria-label="name"
          disabled={busy}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void create();
          }}
        />
        <GenderSeg value={gender} onChange={setGender} disabled={busy} />
        {err && <span className="bad">{err}</span>}
        <div className="row">
          <button type="button" className="ch-btn" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="ch-primary" disabled={!name.trim() || busy} onClick={() => void create()}>
            {busy ? "Creating…" : "Create"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Woman / Man as the Hairline segmented control (track --m-sel, the active segment --m-glass-3). */
export function GenderSeg({ value, onChange, disabled }: { value: WanGender; onChange: (g: WanGender) => void; disabled?: boolean }) {
  return (
    <div className="ch-seg" role="radiogroup" aria-label="gender">
      {(
        [
          ["woman", "Woman"],
          ["man", "Man"],
        ] as const
      ).map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} className={v === value ? "on" : undefined} disabled={disabled} onClick={() => v !== value && onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}
