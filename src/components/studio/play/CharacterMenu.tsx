"use client";

// SL1 (2026-11-29, layout A4 — Adam + Daniel): the Studio's character as one card beside the engine, in place of the row of
// chips. The card: her face, "Character", her name, a chevron; it opens a menu on the popup glass (AnchoredPop + Blueprints'
// .bp-menu / .bp-msearch / .bp-mrow, as the engine picker): a search, every character (face + name, a tick on the current
// one), then "Nobody". A pick sets her (the page then shows her pictures); "Nobody" clears. Look: `.st-char*` in play.css.
// CSW1 (2026-12-01): `ref` opens it from elsewhere (Character swap's empty places for her pictures ask for her).
// MK1 (2026-12-21): her market's flag after her name, on the card and in the rows.

import { useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { characterAvatar, type CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { Icon } from "@/components/blueprints/bits";
import Flag from "@/components/ui/Flag";
import { marketOf } from "@/lib/markets";

function Face({ url, size }: { url: string | null; size: number }) {
  return (
    <span className="st-charface" style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={thumbUrl(url, 64)} onError={thumbFallback} alt="" /> : null}
    </span>
  );
}

export type CharacterMenuHandle = { open: () => void };

export default function CharacterMenu({ characters, value, onPick, ref }: {
  /** null = still loading */
  characters: CharacterWithAssets[] | null;
  value: string | null;
  /** her id, or null for Nobody */
  onPick: (id: string | null) => void;
  ref?: Ref<CharacterMenuHandle>;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const cur = characters?.find((c) => c.id === value) ?? null;
  // MK1: her market's flag beside her name (Emma and Isa share a face; the flag tells them apart)
  const curMarket = cur ? marketOf(cur.settings) : null;
  const needle = q.trim().toLowerCase();
  const list = useMemo(() => (characters ?? []).filter((c) => !needle || c.name.toLowerCase().includes(needle)), [characters, needle]);

  const toggle = () => {
    setOpen((o) => !o);
    setQ("");
    if (!phone) requestAnimationFrame(() => search.current?.focus());
  };
  const close = () => {
    setOpen(false);
    setQ("");
  };
  useImperativeHandle(ref, () => ({ open: () => !open && toggle() }));
  const pick = (id: string | null) => {
    onPick(id);
    close();
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        className="bp-model st-chartrigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Character: ${cur?.name ?? "nobody"}. Change character`}
        onClick={toggle}
        disabled={characters === null}
      >
        {characters === null ? (
          <span className="st-charface skel" style={{ width: 30, height: 30 }}>
            <span className="rs-skel" />
          </span>
        ) : (
          <Face url={cur ? characterAvatar(cur) : null} size={30} />
        )}
        <span className="tx">
          <span className="k">Character</span>
          <span className={`n${cur ? "" : " none"}`}>
            <span className="v">{characters === null ? "Loading" : (cur?.name ?? "Nobody")}</span>
            {curMarket && <Flag market={curMarket} size={10} />}
          </span>
        </span>
        <span className="vp-tch">{Icon.chevron(12)}</span>
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={close} align="right" className="bp-menu st-charmenu" role="menu" label="Character">
        <label className="bp-msearch">
          <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16l4.5 4.5" />
          </svg>
          <input ref={search} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search characters" aria-label="Search characters" />
        </label>
        {list.map((c) => {
          const on = c.id === value;
          const market = marketOf(c.settings);
          return (
            <button key={c.id} type="button" role="menuitemradio" aria-checked={on} className={`bp-mrow st-charrow${on ? " on" : ""}`} onClick={() => pick(c.id)} data-character={c.id}>
              <Face url={characterAvatar(c)} size={28} />
              <span className="tx">
                <span className="n">
                  {c.name}
                  {market && <Flag market={market} size={10} />}
                </span>
              </span>
              <span className="ck">{on ? Icon.check(13) : null}</span>
            </button>
          );
        })}
        {needle && !list.length ? <div className="st-charnone">No character called “{q.trim()}”</div> : null}
        <button type="button" role="menuitemradio" aria-checked={!value} className={`bp-mrow st-charrow nobody${!value ? " on" : ""}`} onClick={() => pick(null)}>
          <span className="st-charface empty" style={{ width: 28, height: 28 }}>
            {Icon.x(10)}
          </span>
          <span className="tx">
            <span className="n">Nobody</span>
          </span>
          <span className="ck">{!value ? Icon.check(13) : null}</span>
        </button>
      </AnchoredPop>
    </>
  );
}
