"use client";

// The Run sheet's fields that are not the Models form (2026-10-07, slice U2; CHANGES.md "Run sheet (new)" → "Inputs in
// declared order, drawn by type", the look Feed.dc.html "Run sheet"). Each one draws ONE input of the workflow with the
// app's own pieces: the clip / photo drop card (104×184: the poster still — never the mp4 — "▶ 0:14", ✕, the file name +
// its size in mono, Trim · Replace · "+ more clips"), the people (the 120×166 person card in Stack's look, the Face /
// Body / Expressions versions as RefVersions' 44 px thumbs with the ★ default, the Outfit slot 102×136 = WardrobeRow,
// "+ person 1/3" → the character list), one character (the same card + its role versions), the Background slot
// (WardrobeRow — "Keep the clip’s background · + pick"), Misc (PropsGrid — "Mention it in your notes to use it"), the notes
// (a textarea with the count and "read by Gemini" in the corner), the LLM switch card (S4b: titled by its input's own
// label — "Analyze the clip with Gemini · Gemini 3.8 Flash"), a checkbox (.st-check),
// the length ("Auto · 0:14" | "Custom"), a carousel's slide plan (SlidePlan). Presentational: the value comes in,
// onChange goes out; RunSheet owns the uploads, the finder picks and the list scope.

import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import Link from "next/link";
import RefVersions from "@/components/bar/RefVersions";
import WardrobeRow from "@/components/bar/WardrobeRow";
import PropsGrid from "@/components/bar/PropsGrid";
import SlidePlan from "@/components/carousel/SlidePlan";
import VideoStill from "@/components/ui/VideoStill";
import VideoScrubber from "@/components/VideoScrubber";
import { Textarea } from "@/components/ui/fields";
import { counterText } from "@/components/models/FieldRow";
import { characterAvatar, defaultAsset, type CharacterAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { readPlan, DEFAULT_PLAN, type CarouselPlan } from "@/lib/carousel/types";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { WardrobeItem } from "@/lib/wardrobe";
import type { InputSpec } from "@/lib/workflows/types";
import { RS_WORDS, cleanLabel, fmtClock } from "@/components/run/runSheetView";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

// ── the head every field shares (the Models form's: label 13/600, "required", the right-hand count, the line) ────────
export function FieldHead({ label, required, aside, right, desc }: {
  label: ReactNode;
  required?: boolean;
  /** beside the label in 12 --text-3 ("optional", a list's scope line) */
  aside?: ReactNode;
  /** right-aligned mono (a count, "1 / 3") */
  right?: ReactNode;
  desc?: ReactNode;
}) {
  return (
    <div className="md-f-hd">
      <div className="md-f-lb">
        <span className="l">{label}</span>
        {required && <span className="r">{RS_WORDS.required}</span>}
        {aside && <span className="r">{aside}</span>}
        <span className="sp" />
        {right !== undefined && right !== null && <span className="c num">{right}</span>}
      </div>
      {desc && <span className="md-f-desc">{desc}</span>}
    </div>
  );
}

// ── the clip / photo drop card ─────────────────────────────────────────────────────────────────────────────────────
export type MediaMeta = { name: string; seconds: number; width: number; height: number };

export function MediaField({
  input,
  kind,
  url,
  preview,
  meta,
  busy,
  problem,
  desc,
  phone,
  onFiles,
  onClear,
  onTrim,
  onMore,
}: {
  input: InputSpec;
  kind: "video" | "image";
  /** the file on our storage (null = empty) */
  url: string | null;
  /** a dropped file's local preview while it uploads */
  preview?: string | null;
  meta?: MediaMeta | null;
  /** "uploading" · "trimming" */
  busy?: string | null;
  /** a word under the card (a clip over its length …) */
  problem?: string | null;
  desc?: ReactNode;
  phone?: boolean;
  onFiles: (files: File[]) => void;
  onClear: () => void;
  /** a video's Trim (re-cut from a start) */
  onTrim?: () => void;
  /** "+ more clips" (the desktop only) */
  onMore?: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const pick = () => fileRef.current?.click();
  const drop = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith(`${kind}/`));
      if (files.length) onFiles(files);
    },
  };
  const shown = url ?? preview ?? null;
  const len = kind === "video" && meta && meta.seconds > 0 ? fmtClock(meta.seconds) : null;
  return (
    <div className="md-f rsh-media" data-field={input.key}>
      <FieldHead label={cleanLabel(input)} required={input.required === true} desc={desc} />
      <div className="rsh-media-row">
        {shown ? (
          <div className={`rsh-mcard${over ? " over" : ""}`} {...drop}>
            {kind === "video" ? (
              <VideoStill src={shown} hoverPlay={!phone} thumbWidth={200} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(shown, 400)} alt="" onError={thumbFallback} draggable={false} />
            )}
            {len && <span className="rsh-len num">▶ {len}</span>}
            {busy && (
              <>
                <span className="st-shimmer" />
                <span className="rsh-busy">{busy}</span>
              </>
            )}
            {!phone && (
              <button type="button" className="st-x" title="Remove" aria-label={`Remove the ${cleanLabel(input).toLowerCase()}`} onClick={onClear}>
                ✕
              </button>
            )}
          </div>
        ) : (
          <button type="button" className={`st-dash rsh-mdrop${over ? " over" : ""}`} onClick={pick} {...drop} aria-label={`${kind === "video" ? RS_WORDS.dropClip : "Drop a picture"} — ${cleanLabel(input)}`}>
            <span className="plus">+</span>
            <span>{kind === "video" ? RS_WORDS.dropClip : "Drop a picture"}</span>
            <span className="or">{RS_WORDS.orClick}</span>
          </button>
        )}
        {shown && (
          <div className="rsh-mfacts">
            {!phone && meta?.name && (
              <span className="nm num" title={meta.name}>
                {meta.name}
              </span>
            )}
            {!phone && meta && meta.width > 0 && (
              <span className="sz num">
                {meta.width}×{meta.height}
                {len ? ` · ${len}` : ""}
              </span>
            )}
            <span className="acts">
              {kind === "video" && onTrim && (
                <button type="button" className="st-link" onClick={onTrim} disabled={!url || !!busy}>
                  {RS_WORDS.trim}
                </button>
              )}
              <button type="button" className="st-link" onClick={pick}>
                {RS_WORDS.replace}
              </button>
              {onMore && !phone && (
                <button type="button" className="st-link" onClick={onMore}>
                  {RS_WORDS.moreClips}
                </button>
              )}
            </span>
            {problem && <span className="md-hint">{problem}</span>}
          </div>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        hidden
        accept={`${kind}/*`}
        multiple={kind === "video" && !!onMore && !phone}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </div>
  );
}

/** Trim: pick where the clip's seconds start on the original file (the Studio's TrimPop, here for the sheet) */
export function TrimPop({ src, seconds, onCut, onClose }: { src: string; seconds: number; onCut: (start: number) => void; onClose: () => void }) {
  const [dur, setDur] = useState(0);
  const [at, setAt] = useState(0);
  const elRef = useRef<HTMLVideoElement | null>(null);
  const onEl = (el: HTMLVideoElement | null) => {
    if (!el || el === elRef.current) return;
    elRef.current = el;
    const read = () => setAt(el.currentTime);
    el.addEventListener("timeupdate", read);
    el.addEventListener("seeked", read);
    const meta = () => setDur(Number.isFinite(el.duration) ? el.duration : 0);
    if (el.readyState >= 1) meta();
    else el.addEventListener("loadedmetadata", meta, { once: true });
  };
  const end = dur ? Math.min(dur, at + seconds) : at + seconds;
  const tooLate = dur > 0 && at >= dur - 0.5;
  return (
    <div className="st-pop st-trim rsh-trim" role="dialog" aria-label="Trim the clip">
      <div className="hd">
        <b>Trim</b>
        <span className="s">pick where the {seconds} s start</span>
        <span className="st-spacer" />
        <button type="button" className="st-x plain" title="Close" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="player">
        <VideoScrubber src={src} duration={dur} onEl={onEl} />
      </div>
      <div className="ft">
        <span className="num">
          {fmtClock(at)} → {fmtClock(end)}
        </span>
        <span className="st-spacer" />
        <button type="button" className="st-btn" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="st-btn primary" disabled={tooLate} onClick={() => onCut(elRef.current ? elRef.current.currentTime : at)}>
          Cut from here
        </button>
      </div>
    </div>
  );
}

// ── the character list (a popover under the card) ──────────────────────────────────────────────────────────────────
export function CharacterList({ characters, current, title, onPick, onClose }: {
  characters: readonly CharacterWithAssets[];
  current: string | null;
  title: string;
  onPick: (c: CharacterWithAssets) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    const t = setTimeout(() => document.addEventListener("mousedown", onDown), 0);
    window.addEventListener("keydown", onKey, true);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [onClose]);
  const needle = q.trim().toLowerCase();
  const list = needle ? characters.filter((c) => c.name.toLowerCase().includes(needle)) : characters;
  return (
    <div ref={ref} className="st-pop st-charpick rsh-pick" role="dialog" aria-label={title}>
      <div className="hd">
        <b>{title}</b>
        <span className="s">pick a character</span>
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
          const avatar = characterAvatar(c);
          return (
            <button key={c.id} type="button" className={`st-charrow${c.id === current ? " on" : ""}`} onClick={() => onPick(c)}>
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
        {characters.length === 0 && <span className="empty">No characters yet.</span>}
        {characters.length > 0 && list.length === 0 && <span className="empty">No character matches “{q.trim()}”.</span>}
      </div>
      <div className="ft">
        <span className="st-spacer" />
        <Link className="st-link" href="/characters">
          Manage characters
        </Link>
      </div>
    </div>
  );
}

/** The person card (Stack's PersonCard look, 120×166 — that one is drawn for the bar's fan and is not exported) */
export function PersonCard({ c, role, selected, bare, onClick, onName, onRemove }: {
  c: CharacterWithAssets;
  role: string;
  selected?: boolean;
  /** the phone: the picture alone (the name sits beside it) */
  bare?: boolean;
  onClick?: () => void;
  onName?: () => void;
  onRemove?: () => void;
}) {
  const avatar = characterAvatar(c);
  return (
    <div
      className={`st-person rsh-person${avatar ? "" : " noface"}${selected ? " sel" : ""}${bare ? " bare" : ""}`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={bare ? `${c.name} · pick a character` : undefined}
      onClick={bare ? onName : onClick}
    >
      {avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumbUrl(avatar, 400)} alt="" onError={thumbFallback} draggable={false} />
      ) : (
        <span className="ph">{c.name.trim().charAt(0).toUpperCase() || "?"}</span>
      )}
      <div className="grad" />
      <span className="role">{role}</span>
      {onRemove && (
        <button
          type="button"
          className="st-x sm st-person-x"
          title={`Remove ${c.name}`}
          aria-label={`Remove ${c.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          ✕
        </button>
      )}
      <span
        className="nm"
        role={onName ? "button" : undefined}
        title={onName ? "Pick a character" : undefined}
        onClick={
          onName
            ? (e) => {
                e.stopPropagation();
                onName();
              }
            : undefined
        }
      >
        {c.name} <i>▼</i>
      </span>
    </div>
  );
}

const ROLE_WORD: Record<string, string> = { face: "Face", head: "Head", body: "Body", expressions: "Expressions" };
/** an input's role → the character asset role it picks ("head" is the face picture) */
const assetRole = (r: string): CharacterRole => (r === "head" ? "face" : (r as CharacterRole));
const herOf = (c: CharacterWithAssets) => (c.gender === "man" ? "his" : "her");

/** The role versions beside a person card: one row per role — its name (76 wide), RefVersions' 44 px thumbs (★ on the
 *  default, the one in use ringed), "★ default" while the default is in use */
export function RoleVersions({ c, roles, picks, onPick }: {
  c: CharacterWithAssets;
  roles: readonly string[];
  /** the picked asset id per asset role (absent = the ★ default) */
  picks: Partial<Record<CharacterRole, string>>;
  onPick: (role: CharacterRole, assetId: string | null) => void;
}) {
  return (
    <div className="rsh-roles">
      {roles.map((r) => {
        const role = assetRole(r);
        const versions: readonly CharacterAsset[] = c.assets?.[role] ?? [];
        const def = defaultAsset(c, role)?.id ?? null;
        const inUse = picks[role] && versions.some((v) => v.id === picks[role]) ? picks[role]! : def;
        return (
          <div key={r} className="rsh-role">
            <span className="k">{ROLE_WORD[r] ?? r}</span>
            {versions.length ? (
              <div className="v">
                <RefVersions
                  versions={versions}
                  inUse={inUse}
                  defaultId={def}
                  label={ROLE_WORD[r] ?? r}
                  target="this run"
                  her={herOf(c)}
                  onPick={(a) => onPick(role, a ? a.id : null)}
                />
              </div>
            ) : (
              <span className="none">no picture</span>
            )}
            {inUse !== null && inUse === def && <span className="d">★ default</span>}
          </div>
        );
      })}
    </div>
  );
}

// ── the people (a character list: 1–3, each with an outfit) ────────────────────────────────────────────────────────
export type PersonValue = { characterId: string; outfitId?: string | null; refAssets?: Partial<Record<CharacterRole, string>> };
export const readPeople = (v: unknown): PersonValue[] =>
  Array.isArray(v)
    ? v.flatMap((x) =>
        isObj(x) && typeof x.characterId === "string"
          ? [
              {
                characterId: x.characterId,
                ...(x.outfitId !== undefined ? { outfitId: (x.outfitId as string | null) ?? null } : {}),
                ...(isObj(x.refAssets) ? { refAssets: x.refAssets as PersonValue["refAssets"] } : {}),
              },
            ]
          : [],
      )
    : [];

/** what the Outfit slot shows for a person: the picked outfit, the character's default (undefined), none (null) */
export function outfitOf(p: PersonValue | undefined, c: CharacterWithAssets | undefined, outfits: readonly WardrobeItem[]): WardrobeItem | null {
  if (!p || p.outfitId === null) return null;
  if (p.outfitId === undefined) return c?.default_outfit ?? null;
  return outfits.find((o) => o.id === p.outfitId) ?? null;
}

export function PeopleField({
  input,
  people,
  characters,
  outfits,
  scope,
  outfitScope,
  outfitMixed,
  outfitShown,
  desc,
  phone,
  onChange,
  onOutfit,
}: {
  input: InputSpec;
  people: PersonValue[];
  characters: readonly CharacterWithAssets[];
  outfits: readonly WardrobeItem[];
  /** a list: the field's scope words beside the label ("every clip") */
  scope?: string | null;
  /** a list: the outfit's scope line ("for 3 selected clips") */
  outfitScope?: string | null;
  /** a list: the selected clips' outfits differ */
  outfitMixed?: boolean;
  /** a list: the outfit the selection shows (overrides the person's own) — undefined = the person's */
  outfitShown?: WardrobeItem | null;
  desc?: ReactNode;
  phone?: boolean;
  onChange: (next: PersonValue[]) => void;
  /** the Outfit slot: open the finder for person i */
  onOutfit: (i: number, action: "open" | "clear") => void;
}) {
  const max = input.maxItems ?? 3;
  const [sel, setSel] = useState(0);
  const [picker, setPicker] = useState<{ i: number } | null>(null);
  const byId = (id: string) => characters.find((c) => c.id === id);
  const i = Math.min(sel, Math.max(0, people.length - 1));
  const p = people[i];
  const c = p ? byId(p.characterId) : undefined;
  const put = (k: number, patch: Partial<PersonValue> | null) => {
    const next = people.slice();
    if (patch === null) next.splice(k, 1);
    else next[k] = { ...next[k], ...patch } as PersonValue;
    onChange(next);
  };
  const pickChar = (k: number, ch: CharacterWithAssets) => {
    const next = people.slice();
    // a new character: its own ★ defaults and its default outfit
    next[k] = { characterId: ch.id };
    onChange(next);
    setSel(k);
    setPicker(null);
  };
  const shownOutfit = outfitShown !== undefined ? outfitShown : outfitOf(p, c, outfits);
  const count = `${people.length} / ${max}`;
  return (
    <div className="md-f rsh-people" data-field={input.key}>
      <FieldHead label={cleanLabel(input)} required={input.required === true} aside={scope ?? undefined} right={count} desc={desc} />
      {people.length === 0 ? (
        <div className="rsh-prow">
          <button type="button" className="st-dash rsh-pempty" onClick={() => setPicker({ i: 0 })}>
            <b>{RS_WORDS.pickCharacter}</b>
            <span>
              + person <span className="num">1/{max}</span>
            </span>
          </button>
          {picker && <CharacterList characters={characters} current={null} title={people.length > 1 ? "Person 1" : "Replaces"} onPick={(ch) => pickChar(0, ch)} onClose={() => setPicker(null)} />}
        </div>
      ) : phone ? (
        <div className="rsh-prow">
          {c && <PersonCard c={c} role={people.length > 1 ? `Person ${i + 1}` : "Replaces"} bare onName={() => setPicker({ i })} />}
          <div className="rsh-psum">
            <b>{c?.name ?? "—"}</b>
            <span className="d">face · body · expressions ★</span>
            <span className="o">Outfit · {shownOutfit ? (shownOutfit.name ?? "picked") : p?.outfitId === null ? "none" : "own"}</span>
          </div>
          {picker && <CharacterList characters={characters} current={people[picker.i]?.characterId ?? null} title="Replaces" onPick={(ch) => pickChar(picker.i, ch)} onClose={() => setPicker(null)} />}
        </div>
      ) : (
        <div className="rsh-prow">
          <div className="rsh-pcards">
            {people.map((pp, k) => {
              const ch = byId(pp.characterId);
              return ch ? (
                <PersonCard
                  key={`${pp.characterId}-${k}`}
                  c={ch}
                  role={people.length > 1 ? `Person ${k + 1}` : "Replaces"}
                  selected={people.length > 1 && k === i}
                  onClick={() => setSel(k)}
                  onName={() => setPicker({ i: k })}
                  onRemove={people.length > 1 ? () => put(k, null) : undefined}
                />
              ) : (
                <div key={`gone-${k}`} className="st-person rsh-person noface">
                  <span className="ph">?</span>
                  <span className="role">not found</span>
                </div>
              );
            })}
          </div>
          {c && (
            <RoleVersions
              c={c}
              roles={input.roles ?? ["face", "body", "expressions"]}
              picks={p?.refAssets ?? {}}
              onPick={(role, id) => {
                const r = { ...(p?.refAssets ?? {}) };
                if (id === null || id === defaultAsset(c, role)?.id) delete r[role];
                else r[role] = id;
                put(i, { refAssets: Object.keys(r).length ? r : undefined });
              }}
            />
          )}
          <div className="rsh-wslot">
            <WardrobeRow
              kind="outfit"
              slot={outfitMixed ? null : shownOutfit}
              onOpen={() => onOutfit(i, "open")}
              onClear={() => onOutfit(i, "clear")}
              who={people.length > 1 && c ? { name: c.name, avatar: characterAvatar(c) } : undefined}
              onWho={() => setSel((i + 1) % people.length)}
              noneLabel={outfitMixed ? RS_WORDS.mixed : undefined}
              noneSub={outfitMixed ? RS_WORDS.pickToSetAll : undefined}
              badge={shownOutfit && p?.outfitId === undefined && !outfitScope ? "★ default" : undefined}
            />
            {outfitScope && <span className="rsh-scope">{outfitScope}</span>}
          </div>
          {people.length < max && (
            <button type="button" className="st-dash rsh-addp" title="Add person" onClick={() => setPicker({ i: people.length })}>
              + person
              <span className="num">
                {people.length}/{max}
              </span>
            </button>
          )}
          {picker && (
            <CharacterList
              characters={characters}
              current={people[picker.i]?.characterId ?? null}
              title={people.length > 1 || picker.i > 0 ? `Person ${picker.i + 1}` : "Replaces"}
              onPick={(ch) => pickChar(picker.i, ch)}
              onClose={() => setPicker(null)}
            />
          )}
        </div>
      )}
    </div>
  );
}

// ── one character (Image / Upscale / Carousel) with the versions of its roles ─────────────────────────────────────
export function CharacterField({ input, value, characters, roles, picks, desc, phone, onChange, onPick }: {
  input: InputSpec;
  value: string | null;
  characters: readonly CharacterWithAssets[];
  /** the roles a versions input lets the user pick (Image: head · body · expressions; Carousel: face); [] = none */
  roles: readonly string[];
  picks: Partial<Record<CharacterRole, string>>;
  desc?: ReactNode;
  phone?: boolean;
  onChange: (id: string | null) => void;
  onPick: (role: CharacterRole, assetId: string | null) => void;
}) {
  const [picker, setPicker] = useState(false);
  const c = value ? characters.find((x) => x.id === value) : undefined;
  return (
    <div className="md-f rsh-people" data-field={input.key}>
      <FieldHead label={cleanLabel(input)} required={input.required === true} aside={input.required ? undefined : RS_WORDS.optional} desc={desc} />
      <div className="rsh-prow">
        {c ? (
          <PersonCard c={c} role={cleanLabel(input)} bare={phone} onName={() => setPicker(true)} onRemove={input.required || phone ? undefined : () => onChange(null)} />
        ) : (
          <button type="button" className="st-dash rsh-pempty" onClick={() => setPicker(true)}>
            <b>{RS_WORDS.pickCharacter}</b>
          </button>
        )}
        {c && roles.length > 0 && !phone && <RoleVersions c={c} roles={roles} picks={picks} onPick={onPick} />}
        {picker && (
          <CharacterList
            characters={characters}
            current={value}
            title={cleanLabel(input)}
            onPick={(ch) => {
              onChange(ch.id);
              setPicker(false);
            }}
            onClose={() => setPicker(false)}
          />
        )}
      </div>
    </div>
  );
}

// ── an outfit / a background (the WardrobeRow slot) ────────────────────────────────────────────────────────────────
export function WardrobeField({ input, kind, item, mixed, scope, noneLabel, onOpen, onClear, onDropFile }: {
  input: InputSpec;
  kind: "outfit" | "background";
  item: WardrobeItem | null;
  mixed?: boolean;
  scope?: string | null;
  noneLabel?: string;
  onOpen: () => void;
  onClear: () => void;
  onDropFile?: (f: File) => void;
}) {
  return (
    <div className="md-f rsh-wfield" data-field={input.key}>
      <FieldHead label={cleanLabel(input)} desc={scope ?? (kind === "background" ? RS_WORDS.backgroundDesc : undefined)} />
      <div className="rsh-wslot">
        <WardrobeRow
          kind={kind}
          title={cleanLabel(input)}
          slot={mixed ? null : item}
          onOpen={onOpen}
          onClear={onClear}
          noneLabel={mixed ? RS_WORDS.mixed : noneLabel}
          noneSub={mixed ? RS_WORDS.pickToSetAll : undefined}
          onDropFile={onDropFile}
        />
      </div>
    </div>
  );
}

// ── Misc (labelled pictures) ───────────────────────────────────────────────────────────────────────────────────────
export type PropValue = { url: string; name?: string; label: string };
export const readProps = (v: unknown): PropValue[] =>
  Array.isArray(v)
    ? v.flatMap((x) =>
        isObj(x) && typeof x.url === "string" && typeof x.label === "string"
          ? [{ url: x.url, ...(typeof x.name === "string" && x.name ? { name: x.name } : {}), label: x.label }]
          : typeof x === "string"
            ? [{ url: x, label: "" }]
            : [],
      )
    : [];

export function MiscField({ input, value, scope, onChange }: { input: InputSpec; value: PropValue[]; scope?: string | null; onChange: (next: PropValue[]) => void }) {
  return (
    // PropsGrid draws its own head ("Misc" · "0/6"); the line sits under it (run-sheet.css orders the grid's parts)
    <div className="rsh-misc" data-field={input.key}>
      <span className="md-f-desc rsh-mdesc">{scope ?? RS_WORDS.miscHint}</span>
      <PropsGrid
        props={value.map((p) => ({ url: p.url, label: p.label }))}
        max={input.maxItems ?? 6}
        onAddUrl={(url, label, name) => onChange([...value, { url, label, ...(name ? { name } : {}) }])}
        onRemove={(k) => onChange(value.filter((_, j) => j !== k))}
      />
    </div>
  );
}

// ── the notes ──────────────────────────────────────────────────────────────────────────────────────────────────────
export function NotesField({ input, value, corner, scope, mixed, phone, onChange }: {
  input: InputSpec;
  value: string;
  corner: string | null;
  /** a list's scope words, else "optional" */
  scope?: string | null;
  mixed?: boolean;
  phone?: boolean;
  onChange: (v: string) => void;
}) {
  const max = input.maxLength ?? 2000;
  return (
    <div className="md-f rsh-notes" data-field={input.key}>
      <FieldHead
        label={cleanLabel(input)}
        required={input.required === true}
        aside={scope ?? (input.required ? undefined : RS_WORDS.optional)}
        right={phone ? undefined : counterText(value.length, max)}
      />
      <div className="rsh-nbox">
        <Textarea
          className="md-ta rsh-ta"
          rows={phone ? 4 : 3}
          value={value}
          maxLength={max}
          placeholder={mixed ? `${RS_WORDS.mixed} · ${RS_WORDS.pickToSetAll}` : (input.placeholder ?? "e.g. Replace the woman on the left. No makeup, no tattoos. She holds the bag.")}
          aria-label={cleanLabel(input)}
          onChange={(e) => onChange(e.target.value)}
        />
        {corner && !phone && <span className="rsh-corner">{corner}</span>}
      </div>
    </div>
  );
}

// ── the LLM switch card (a boolean input drawn with the `enhance` widget: the LLM steps it switches) ─────────────────
// RAW (2026-10-07 — the old switch's name is gone everywhere): the card carries its input's OWN label ("Analyze the clip
// with Gemini"), the switched step's model after a "·" ("Gemini 3.8 Flash", desktop), the note's words under it and its
// money in mono ("≈ $0.01 · app") — runSheetView.switchCard makes the words.
export function LlmSwitchCard({ input, on, words, phone, onChange }: {
  input: InputSpec;
  on: boolean;
  words: { title: string; model: string | null; cost: string | null; explainer: string };
  phone?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="rsh-enh" data-field={input.key}>
      <div className="t">
        <span className="h">
          {words.title}
          {words.model && !phone && <span className="m"> · {words.model}</span>}
        </span>
        {!phone && <span className="x">{words.explainer}</span>}
      </div>
      {words.cost && <span className="c num">{words.cost}</span>}
      <button type="button" role="switch" aria-checked={on} aria-label={words.title} className={`st-toggle${on ? " on" : ""}`} onClick={() => onChange(!on)} />
    </div>
  );
}

// ── a checkbox ─────────────────────────────────────────────────────────────────────────────────────────────────────
export function CheckField({ input, on, mixed, onChange }: { input: InputSpec; on: boolean; mixed?: boolean; onChange: (on: boolean) => void }) {
  return (
    <span
      className={`st-check rsh-check${on ? " on" : ""}${mixed ? " mixed" : ""}`}
      role="checkbox"
      aria-checked={mixed ? "mixed" : on}
      tabIndex={0}
      data-field={input.key}
      onClick={() => onChange(!on)}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          onChange(!on);
        }
      }}
    >
      <i />
      {cleanLabel(input)}
    </span>
  );
}

// ── the length ("Auto · 0:14" | "Custom" + the seconds) ────────────────────────────────────────────────────────────
export function LengthField({ input, value, auto, scope, onChange }: {
  input: InputSpec;
  value: unknown;
  /** what auto reads as: "0:14", "each" (a list), "" (no clip yet) */
  auto: string;
  scope?: string | null;
  onChange: (v: string | number) => void;
}) {
  const nums = (input.options ?? []).filter((o): o is number => typeof o === "number");
  const isAuto = value === "auto" || value === undefined || value === null;
  // Custom picks up the last seconds chosen here (the longest until then)
  const [last, setLast] = useState<number>(typeof value === "number" ? value : (nums[nums.length - 1] ?? 5));
  return (
    <div className="md-f rsh-length" data-field={input.key}>
      <FieldHead label={cleanLabel(input)} aside={scope ?? undefined} />
      <div className="rsh-lenrow">
        <div className="st-seg md-seg" role="radiogroup" aria-label={cleanLabel(input)}>
          <button type="button" role="radio" aria-checked={isAuto} className={isAuto ? "on" : undefined} onClick={() => onChange("auto")}>
            Auto{auto ? <span className="num rsh-auto"> · {auto}</span> : null}
          </button>
          <button type="button" role="radio" aria-checked={!isAuto} className={!isAuto ? "on" : undefined} onClick={() => onChange(last)}>
            Custom
          </button>
        </div>
        {!isAuto && nums.length > 0 && (
          <span className="md-sel">
            <select
              value={String(value)}
              aria-label={`${cleanLabel(input)} in seconds`}
              onChange={(e) => {
                const n = Number(e.target.value);
                setLast(n);
                onChange(n);
              }}
            >
              {nums.map((n) => (
                <option key={n} value={String(n)}>
                  {n} s
                </option>
              ))}
            </select>
            <svg className="md-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </span>
        )}
      </div>
    </div>
  );
}

// ── a carousel's slide plan ────────────────────────────────────────────────────────────────────────────────────────
export function PlanField({ input, value, phone, onChange }: { input: InputSpec; value: unknown; phone?: boolean; onChange: (p: CarouselPlan) => void }) {
  const plan = readPlan(value) ?? readPlan(input.default) ?? { ...DEFAULT_PLAN, styles: [...DEFAULT_PLAN.styles] };
  return (
    // SlidePlan heads itself ("Slide plan · styles · poses per style")
    <div className="md-f rsh-plan" data-field={input.key}>
      <SlidePlan plan={plan} onChange={onChange} variant={phone ? "phone" : "bar"} />
    </div>
  );
}

/** the Advanced fold's button: "Advanced 3 · Extra instruction · Seed · Prompt ›" */
export function AdvancedButton({ n, names, open, label, onToggle }: { n: number; names: readonly string[]; open: boolean; label?: string; onToggle: () => void }) {
  return (
    <button type="button" className={`md-fold rsh-fold${open ? " open" : ""}`} aria-expanded={open} onClick={onToggle}>
      {label ?? (
        <>
          {RS_WORDS.advanced} <span className="n num">{n}</span>
          {names.length > 0 && <span className="n">· {names.join(" · ")}</span>}
        </>
      )}
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  );
}
