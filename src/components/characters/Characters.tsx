"use client";

// /characters — All characters.
//   Desktop: the 60 px title row ("Characters" 20/600 + "3 characters · 227 videos" 12.5 --m-mute, New character on
//   the right), the 5-column grid (gap 2, the page edge 2) of --m-glass cards (hover --m-glass-2): the 3:4 picture
//   (CharacterPic), the name 14/600 + her market's flag (MK1) + "196 videos" 12 --m-mute, the chips (slotsModel.setChips: "Set · {n} of 18" / "No
//   set", "Turn" when she has one, then Voice; 20 px, radius 3, outlined, 11 px; a missing one --m-mute), "Last used
//   today" 11.5 --m-mute; the last cell = the dashed "New character".
//   Phone: the root strip's title "Characters" (the shell's); the meta line; 2 columns; the card's "196 videos" on its own
//   line; the dashed tile (min-height 220) is the way to a new character. No floating control here (no view tools, no
//   video plays on this page).
// The data: fetchCharacters (the client cache) + useCharacterStats (the same "made with" match as the page's grid) +
// useAgencyVoices (ONE read of the agency's voices for every card; a failed read = "No voice").
// CH4 (2026-12-14): the numbers are asked on arrival (useCharacterStats' `early` form, `?all=1`), beside the list read,
// not once the list is in; a document load of /characters starts both with the document (lib/early/charactersEarly.ts).
// New character (a name + Woman / Man → created and opened) on the popup glass.

import { useEffect, useMemo, useRef, useState, type SyntheticEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useScrollPlace } from "@/lib/ui/useScrollPlace";
import { useAmbient } from "@/components/shell/Ambient";
import { CHARACTER_NAME_MAX, characterAvatar, createCharacter, fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl, type ThumbWidth } from "@/lib/thumb";
import { CARD_COVER_BG, cardCoverOf } from "@/lib/characterCover";
import { useIsPhone } from "@/lib/useIsPhone";
import type { WanGender } from "@/lib/wan/types";
import type { AgencyVoice } from "@/lib/trending/agencyVoices";
import { FACE_SLOT } from "@/lib/characterSlots";
import { marketOf } from "@/lib/markets";
import Flag from "@/components/ui/Flag";
import { CH_COPY, lastUsedLine } from "./characterModel";
import { ambientPicture, setChips, slotFigure } from "./slotsModel";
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
  // KS1: back on Characters lands where it was left
  const placeRef = useScrollPlace("characters");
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
  const stats = useCharacterStats(ids, { early: true });
  const { voices } = useAgencyVoices();
  const total = ids.reduce((s, id) => s + (stats[id]?.videos ?? 0), 0);
  const counted = ids.length > 0 && ids.every((id) => stats[id]);

  // the ambient: the first character's avatar, else her first picture (off only for a character with no pictures)
  const first = list?.[0] ? ambientPicture(list[0]) : null;
  useAmbient(first ? thumbUrl(first, 400) : null);

  const missing = !!loadError && isMigrationError(loadError);
  const meta = !list || loadError ? "" : counted ? CH_COPY.allMeta(list.length, total) : CH_COPY.allMeta(list.length, 0).split(" · ")[0];

  return (
    <div className="ch-scroll" data-flush="1" data-testid="characters" ref={placeRef}>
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

/** one card of the grid (desktop and phone). Exported for scripts/slots-cards-golden.mts. */
export function Card({ c, videos, last, voices, phone }: { c: CharacterWithAssets; videos: number | undefined; last: string; voices: readonly AgencyVoice[]; phone: boolean }) {
  const n = videos == null ? "" : CH_COPY.videos(videos);
  // her card cover (characterCover.ts — the same framing and background for every card), else today's picture
  const cover = cardCoverOf(c.settings);
  // MK1: her market's flag beside her name
  const market = marketOf(c.settings);
  return (
    <Link href={`/characters/${c.id}`} className="ch-card" data-id={c.id} title={c.name}>
      <span className="pic" style={cover ? { background: CARD_COVER_BG } : undefined}>
        <CharacterPic src={cover ?? characterAvatar(c)} gender={c.gender} px={400} sizes={CARD_SIZES} cover={!!cover} lazy />
      </span>
      <span className="body">
        {phone ? (
          <>
            <span className="pname">
              <span className="name">{c.name}</span>
              {market && <Flag market={market} size={12} />}
            </span>
            <span className="n tnum">{n}</span>
          </>
        ) : (
          <span className="nameline">
            <span className="name">{c.name}</span>
            {market && <Flag market={market} size={11} />}
            <span className="n tnum">{n}</span>
          </span>
        )}
        <span className="chips">
          {setChips(c, voices).map((r) => (
            <span key={r.label} className={r.ok ? "chip" : "chip off"} title={r.title}>
              {r.label}
            </span>
          ))}
        </span>
        <span className="last">{last}</span>
      </span>
    </Link>
  );
}

/** a failed variant (the srcset's or the src's) → the original, once: the srcset goes too, or the browser keeps it */
function picFallback(e: SyntheticEvent<HTMLImageElement>) {
  if (e.currentTarget.srcset) e.currentTarget.removeAttribute("srcset");
  thumbFallback(e);
}

/** the grid card's width: half the screen on a phone (2 columns), a fifth on a computer (5 columns, full width) */
const CARD_SIZES = "(max-width: 700px) 50vw, 20vw";

/** a character's picture where her own pages draw it — the Characters card (400, crop 50% 25%), her header (200) and the
 *  switcher's rows (64; crop 50% 30%) — `src` = characterAvatar(c) (slot 01's original, else her thumbnail), or on a card
 *  her card cover (`cover`: already framed 3:4, so centred, no crop of ours). `sizes` (the card): the 1200 variant joins
 *  as a srcset, so a 2× screen gets a sharp picture instead of the 400 one enlarged. With none, the 01 figure fills the
 *  box (`.ch-avf`, on the box's --m-tile; top 10 % on a card, 14 % on an avatar); a man has no figure: the tile alone. */
export function CharacterPic({ src, gender, px, lazy, sizes, cover }: { src: string | null; gender: WanGender; px: ThumbWidth; lazy?: boolean; sizes?: string; cover?: boolean }) {
  if (src) {
    const big = sizes ? thumbUrl(src, 1200) : null;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={thumbUrl(src, px)}
        srcSet={big && big !== src ? `${thumbUrl(src, px)} ${px}w, ${big} 1200w` : undefined}
        sizes={big && big !== src ? sizes : undefined}
        alt=""
        loading={lazy ? "lazy" : undefined}
        style={cover ? { objectPosition: "50% 50%" } : undefined}
        onError={picFallback}
      />
    );
  }
  const fig = slotFigure(FACE_SLOT, gender);
  return fig ? (
    <span className="ch-avf" aria-hidden="true">
      <span className={fig}>
        <i />
        <b />
      </span>
    </span>
  ) : null;
}

/** New character: a name and Woman / Man → created, then its page. Esc / the scrim cancel. */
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
