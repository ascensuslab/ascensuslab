"use client";

// The Studio · Image (slice ST3, 2026-10-17 — opus5-changes/2026-10-17-studio/st3/BRIEF.md; no designer round: the
// Studio's skeleton and Video's panes, CHANGES §2–§5 and §9, carry the Image built-in's inputs). Three flush panes under
// the mode row: inputs 360 (the photo — Carousel's picker, shared —, the character + Head · Body · Expressions, Clothing
// Pick… ∣ None, Extras ≤ 5, Notes, How it's made) ∣ the prompt 540 (Prepare ≈ $0.01, the status block, the prompt —
// plain text, no @tokens —, the settings: Steps, Batch, Seed, Advanced LUT · Size; the price and Run, billed by the app)
// ∣ the stage (the photo as "The original", her version(s) beside it, the session strip). Phone: Inputs ∣ Prompt ∣ Stage,
// the action bar Prepare + Run above the tab bar. The state and the calls: useImage.ts; the words and the rules:
// imageView.ts. Only Prepare (cents, the app's) and Run (the swap, the app's GPU) spend — both pressed.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { characterAvatar, type CharacterRole } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { downloadUrl } from "@/lib/download";
import { runWorkflow } from "@/lib/workflows/client";
import Sheet from "@/components/shell/Sheet";
import { useAmbient } from "@/components/shell/Ambient";
import { ROLES, type StudioModel } from "@/components/studio/prepareView";
import { STUDIO_COPY, slotMenuOf, slotRowOf, THUMB_W_PHONE, type PhonePane } from "@/components/studio/studioView";
import { photoLinesOf } from "@/components/studio/carouselView";
import {
  BATCH_OPTIONS, CLOTHING_MODES, IMAGE_COPY, IMAGE_DEFAULTS, IMAGE_MODEL, IMAGE_TAGS, LUT_RANGE, SIZE_RANGE, STEP_RANGE, advancedEdited, clothingLineOf, clothingOf, imageTokenThumbs,
  extraTilesOf, imagePriceOf, imageRateFromEstimate, imageSessionOf, imageStageOf, imageStatusOf, imageTabsOf, lutText, mpText,
} from "@/components/studio/imageView";
import PromptEditor from "@/components/studio/PromptEditor";
import { MonoNums, ProgressBar } from "@/components/ui/ProgressBar";
import PhotoPicker from "@/components/studio/PhotoPicker";
import { Popover, useAnchor } from "@/components/studio/VideoMode";
import * as St from "@/components/studio/useStudio";
import * as Im from "@/components/studio/useImage";
import OpenedStatus from "@/components/studio/OpenedStatus";
import { OPEN_COPY, openedLineOf, openedSigImage } from "@/components/studio/fromRow";
import { runShortId } from "@/lib/displayIds";

// ── glyphs ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const Chev = ({ size = 9 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M6 9l6 6 6-6" />
  </svg>
);
const Tick = ({ size = 11 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
const PlayGlyph = ({ size = 10 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M7 4.5v15l12-7.5z" />
  </svg>
);
const SparkLines = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 6h10 M4 12h16 M4 18h12 M18 3.5l.8 1.7 1.7.8-1.7.8-.8 1.7-.8-1.7-1.7-.8 1.7-.8z" />
  </svg>
);
const Plus = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M12 5v14 M5 12h14" />
  </svg>
);
const Down = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 4v11 M7 10l5 5 5-5 M5 20h14" />
  </svg>
);
const Spin = ({ on = false }: { on?: boolean }) => <span className={`sv-spin${on ? " on" : ""}`} aria-hidden />;

/** the thumb rows' tokens: the tag each picture is read as (the writer and Qwen number them the same) */
const TAG_MODEL = { tokens: { face: IMAGE_TAGS.face, body: IMAGE_TAGS.body, expressions: IMAGE_TAGS.expressions } } as unknown as StudioModel;

// ── the view model ──────────────────────────────────────────────────────────────────────────────────────────────────
/** the dry run's price per image (the run route — nothing run, nothing spent), cached per steps + batch + character;
 *  until it answers, pricing.ts (imageView.imagePriceOf) */
function useSwapRate(photo: string | null, characterId: string | null, steps: number, batch: number, rates: Record<string, number | null>): number | null {
  const key = photo && characterId ? `${steps}|${batch}|${characterId}` : "";
  const known = key ? rates[key] : undefined;
  useEffect(() => {
    if (!key || known !== undefined) return;
    const t = setTimeout(() => {
      Im.setRate(key, null);
      runWorkflow("builtin:image", { inputs: { photo, characterId, steps, batch }, characterId, dryRun: true })
        .then((a) => Im.setRate(key, "estimate" in a ? imageRateFromEstimate(a.estimate as never, batch) : null))
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [key, known, photo, characterId, steps, batch]);
  return known ?? null;
}

function useImage() {
  const s = Im.useImageStore();
  const vs = St.useStudioStore();
  const d = s.draft;
  const c = St.characterOf(d.characterId);
  const def = Im.defaultOutfitOf(d.characterId);
  const cloth = clothingOf(d.clothing, def);
  const rate = useSwapRate(d.photo?.url ?? null, c?.id ?? null, d.settings.steps, d.settings.batch, s.rates);
  const hasPrompt = !!d.prompt.trim();
  const price = imagePriceOf({ hasPhoto: !!d.photo, hasPrompt, settings: d.settings, rate });
  const run = d.runId ? (s.session.find((r) => r.runId === d.runId) ?? null) : null;
  const running = run?.status === "running";
  const edited = !!d.prepared && d.prompt !== d.prepared.text;
  const status = imageStatusOf({
    hasPhoto: !!d.photo,
    prep: d.prep,
    prepared: d.prepared,
    edited,
    sig: Im.sigOf(d),
    running: running && run ? { runId: run.runId, cancelledPrepared: !!d.prepared?.cancelled } : null,
    runFailed: run?.status === "failed" ? { runId: run.runId, words: run.error ?? "" } : null,
    opened: d.opened ? openedLineOf(d.opened, { prompt: d.prompt, sig: openedSigImage(d) }) : null,
  });
  const preparing = d.prep.state === "preparing";
  const canPrepare = !!d.photo && !!c && !preparing && !running && !s.photoBusy;
  const canRun = hasPrompt && !!d.photo && !!c && !running && !preparing && !s.photoBusy;
  const stage = imageStageOf({ hasPhoto: !!d.photo, run, batch: d.settings.batch, now: s.now });
  return { s, vs, d, c, def, cloth, price, run, running, edited, status, preparing, canPrepare, canRun, stage };
}
type V = ReturnType<typeof useImage>;

// ── the inputs ──────────────────────────────────────────────────────────────────────────────────────────────────────
function PhotoSection({ v, phone, onPick }: { v: V; phone: boolean; onPick: (a: HTMLElement | null) => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const p = v.d.photo;
  const lines = p ? photoLinesOf(p) : null;
  const who = p?.source === "history" ? (St.characterOf(p.characterId ?? null)?.name ?? null) : null;
  return (
    <section className="sv-sec" data-section="photo" data-photo={p?.id ?? undefined}>
      {!phone && (
        <div className="sv-hd">
          <span className="l">
            {IMAGE_COPY.photo} <span className="tok">{IMAGE_TAGS.photo}</span>
          </span>
          <button ref={btn} type="button" className="sv-link" onClick={() => onPick(btn.current)} data-change-photo>
            {p ? STUDIO_COPY.change : STUDIO_COPY.pickClip}
            <Chev />
          </button>
        </div>
      )}
      {p && lines ? (
        <div className="sc-photo">
          <div className="sc-phototile">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(p.url, 200)} alt="" onError={thumbFallback} />
          </div>
          <div className="meta">
            <span className="h">{who ?? lines.title}</span>
            <span className="m">{lines.meta}</span>
            <span className="r">{phone ? IMAGE_COPY.photoLinePhone : IMAGE_COPY.photoLine}</span>
            {phone && (
              <button type="button" className="sv-ol sv-change" onClick={() => onPick(null)} data-change-photo>
                {STUDIO_COPY.change}
              </button>
            )}
          </div>
        </div>
      ) : (
        <button type="button" className="sv-noclip" onClick={() => onPick(btn.current)} data-pick-photo>
          <span className="tile wide">
            <Plus />
          </span>
          <span className="tx">
            <b>{v.s.photoBusy ? "Bringing the photo in…" : "No photo yet"}</b>
            <span>Upload · Library · History · a Trending post</span>
          </span>
        </button>
      )}
      {v.s.photoError && <span className="sv-err">{`The photo could not be brought in: ${v.s.photoError.replace(/[.\s]+$/, "")}.`}</span>}
    </section>
  );
}

function CharacterList({ v, onDone }: { v: V; onDone: () => void }) {
  const list = v.vs.characters ?? [];
  if (!list.length) return <span className="sv-mute sv-pad">{v.vs.charError ?? STUDIO_COPY.noCharacters}</span>;
  return (
    <div className="sv-menu" role="menu">
      {list.map((c) => {
        const av = characterAvatar(c);
        const on = c.id === v.d.characterId;
        return (
          <button
            key={c.id}
            type="button"
            role="menuitemradio"
            aria-checked={on}
            className={on ? "on" : undefined}
            onClick={() => {
              Im.chooseCharacter(c.id);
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
function CharacterButton({ v, phone }: { v: V; phone: boolean }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const isOpen = open || v.s.askCharacter;
  const at = useAnchor(isOpen && !phone, btn, (r) => ({ left: Math.max(8, r.right - 260), top: r.bottom + 4, width: 260 }));
  const close = useCallback(() => {
    setOpen(false);
    Im.closeAskCharacter();
  }, [setOpen]);
  const av = v.c ? characterAvatar(v.c) : null;
  return (
    <>
      <button ref={btn} type="button" className={`sv-charbtn${phone ? " phone" : ""}`} aria-haspopup="menu" aria-expanded={isOpen} onClick={() => setOpen((x) => !x)} data-character-btn>
        {av ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(av, 64)} alt="" onError={thumbFallback} />
        ) : (
          <span className="av" />
        )}
        <span className="n">{v.c?.name ?? (v.d.opened?.characterName || STUDIO_COPY.pickCharacter)}</span>
        <Chev size={phone ? 12 : 9} />
      </button>
      {isOpen &&
        (phone ? (
          <Sheet title={STUDIO_COPY.character} onClose={close}>
            <CharacterList v={v} onDone={close} />
          </Sheet>
        ) : (
          <Popover at={at} label={STUDIO_COPY.character} onClose={close} className="sv-charpop">
            <CharacterList v={v} onDone={close} />
          </Popover>
        ))}
    </>
  );
}

function SlotMenuBody({ v, role, phone, onDone }: { v: V; role: CharacterRole; phone: boolean; onDone: () => void }) {
  const menu = slotMenuOf(TAG_MODEL, v.c, role, v.d.picks[role] ?? null);
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className={`sv-slotmenu${phone ? " phone" : ""}`}>
      {!phone && (
        <div className="hd">
          <span className="t">
            {IMAGE_COPY.roles[role]} <span className="tok">{menu.token}</span>
          </span>
          <span className="c">{menu.count}</span>
        </div>
      )}
      {menu.rows.map((r) => (
        <button
          key={r.key}
          type="button"
          role="menuitemradio"
          aria-checked={r.on}
          className={`row${r.on ? " on" : ""}`}
          onClick={() => {
            Im.pickAssetFor(role, r.assetId);
            onDone();
          }}
          data-slot-row={r.assetId}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(r.url, 200)} alt="" onError={thumbFallback} />
          <span className="tx">
            <span className="n">{r.name}</span>
            <span className="m">{r.meta}</span>
          </span>
          {r.on && <Tick size={12} />}
        </button>
      ))}
      <span className="sep" />
      <button
        type="button"
        className="act"
        onClick={() => {
          onDone();
          Im.pictureFromLibrary(role);
        }}
        data-slot-library
      >
        {STUDIO_COPY.library}
      </button>
      <button type="button" className="act" onClick={() => file.current?.click()} data-slot-upload>
        {STUDIO_COPY.upload}
      </button>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) {
            Im.pictureUpload(role, f);
            onDone();
          }
        }}
      />
    </div>
  );
}
function SlotRowView({ v, role, phone }: { v: V; role: CharacterRole; phone: boolean }) {
  const row = slotRowOf(TAG_MODEL, v.c, role, v.d.picks[role] ?? null);
  const label = IMAGE_COPY.roles[role];
  const more = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const at = useAnchor(open && !phone, more, (r) => ({ left: Math.min(r.right + 8, window.innerWidth - 348), top: Math.max(56, Math.min(r.top - 40, window.innerHeight - 440)), width: 340 }));
  const close = useCallback(() => setOpen(false), [setOpen]);
  return (
    <div className="sv-slot" role="radiogroup" aria-label={label} data-slot={role}>
      <span className="lab">
        {label}
        <span className="tok">{row.token}</span>
      </span>
      {row.thumbs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="radio"
          aria-checked={t.on}
          title={t.title}
          className={`sv-th${t.on ? " on" : ""}`}
          style={{ width: phone ? THUMB_W_PHONE[role] : t.width }}
          onClick={() => (t.assetId ? Im.pickAssetFor(role, t.assetId) : undefined)}
          data-thumb={t.assetId ?? "picked"}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(t.url, 200)} alt="" onError={thumbFallback} draggable={false} />
          {t.star && (
            <span className="star" aria-label={STUDIO_COPY.starBadge}>
              ★
            </span>
          )}
          {t.fromRun && <span className="run">{STUDIO_COPY.fromRun}</span>}
        </button>
      ))}
      <button ref={more} type="button" className={`sv-more${open ? " on" : ""}`} aria-label={row.moreLabel} title={row.moreLabel} onClick={() => setOpen((x) => !x)} data-more={role}>
        {row.more}
      </button>
      {open &&
        (phone ? (
          <Sheet title={`${label} ${row.token}`} onClose={close}>
            <SlotMenuBody v={v} role={role} phone onDone={close} />
          </Sheet>
        ) : (
          <Popover at={at} label={`${label} pictures`} onClose={close} className="sv-slotpop">
            <SlotMenuBody v={v} role={role} phone={false} onDone={close} />
          </Popover>
        ))}
    </div>
  );
}

function ClothingSection({ v }: { v: V }) {
  const mode = v.d.clothing.mode;
  const l = clothingLineOf(v.d.clothing, v.def);
  const tag = v.cloth.sent ? "<image5>" : "";
  return (
    <section className="sv-sec" data-section="clothing">
      <div className="sv-hd">
        <span className="l">{IMAGE_COPY.clothing}</span>
        {tag && <span className="tok">{tag}</span>}
      </div>
      <div className="sv-seg two" role="radiogroup" aria-label={IMAGE_COPY.clothing}>
        {CLOTHING_MODES.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={mode === k} className={mode === k ? "on" : undefined} onClick={() => Im.setClothingMode(k)} data-clothing={k}>
            {IMAGE_COPY.clothingModes[k]}
          </button>
        ))}
      </div>
      {l.picture || l.head ? (
        <div className="sv-auto" data-clothing-line={mode}>
          <div className={`sv-ofit${l.picture ? " on" : ""}`}>
            {l.picture && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(l.picture.url, 200)} alt={l.picture.name} onError={thumbFallback} />
            )}
          </div>
          <div className="tx">
            {l.head && <span className="h">{l.head}</span>}
            <span className="r mute">{l.line}</span>
            {mode === "pick" && (
              <div className="again">
                <button type="button" className="sv-ol sm" onClick={Im.openOutfits} data-open-library>
                  {IMAGE_COPY.openLibrary}
                </button>
              </div>
            )}
          </div>
        </div>
      ) : mode === "pick" ? (
        <div className="sv-pickline">
          <span className="sv-line">{l.line}</span>
          <button type="button" className="sv-ol sm" onClick={Im.openOutfits} data-open-library>
            {IMAGE_COPY.openLibrary}
          </button>
        </div>
      ) : (
        <span className="sv-line" data-clothing-line={mode}>
          {l.line}
        </span>
      )}
    </section>
  );
}

function ExtrasSection({ v, phone }: { v: V; phone: boolean }) {
  const x = extraTilesOf(v.d.extras, !!v.cloth.sent);
  const file = useRef<HTMLInputElement>(null);
  return (
    <section className="sv-sec" data-section="extras">
      <div className="sv-hd">
        <span className="l">{IMAGE_COPY.extras}</span>
        <span className="tok">{x.count}</span>
      </div>
      <div className="si-extras" data-extras={x.tiles.length}>
        {x.tiles.map((t, i) => (
          <div key={t.key} className="si-extra" title={t.name} data-extra={t.tag}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(t.url, 200)} alt="" onError={thumbFallback} draggable={false} />
            <span className="tg">{t.tag}</span>
            <button type="button" className="x" aria-label={IMAGE_COPY.remove(t.tag)} onClick={() => Im.removeExtra(i)} data-remove-extra={i}>
              ×
            </button>
          </div>
        ))}
        {x.canAdd && (
          <div className={`si-addx${phone ? " phone" : ""}`}>
            <button type="button" className="sv-ol sm" onClick={Im.extraFromLibrary} data-extra-library title={IMAGE_COPY.extrasAdd}>
              {STUDIO_COPY.library}
            </button>
            <button type="button" className="sv-ol sm" onClick={() => file.current?.click()} data-extra-upload>
              {STUDIO_COPY.upload}
            </button>
            <input
              ref={file}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) Im.extraUpload(f);
              }}
            />
          </div>
        )}
      </div>
      <span className="sv-line">{x.canAdd ? IMAGE_COPY.extrasLine : IMAGE_COPY.extrasFull}</span>
    </section>
  );
}

function InputsPane({ v, phone, onPick }: { v: V; phone: boolean; onPick: (a: HTMLElement | null) => void }) {
  return (
    <>
      <PhotoSection v={v} phone={phone} onPick={onPick} />
      <section className="sv-sec" data-section="character">
        {phone ? (
          <CharacterButton v={v} phone />
        ) : (
          <div className="sv-hd row">
            <span className="l">{STUDIO_COPY.character}</span>
            <CharacterButton v={v} phone={false} />
          </div>
        )}
        {ROLES.map((r) => (
          <SlotRowView key={r} v={v} role={r} phone={phone} />
        ))}
      </section>
      <ClothingSection v={v} />
      <ExtrasSection v={v} phone={phone} />
      <section className="sv-sec" data-section="notes">
        <label htmlFor={`si-task${phone ? "-p" : ""}`} className="sv-hd l">
          {IMAGE_COPY.notes}
        </label>
        <textarea
          id={`si-task${phone ? "-p" : ""}`}
          className="sv-input si-task"
          rows={3}
          value={v.d.task}
          maxLength={2000}
          placeholder={IMAGE_COPY.notesPlaceholder}
          onChange={(e) => Im.setTask(e.target.value)}
          data-task
        />
      </section>
      <section className="sv-sec last sc-how" data-section="how">
        <span className="sv-hd l">{IMAGE_COPY.how}</span>
        <span className="t">{IMAGE_COPY.how1}</span>
        <span className="m" data-size-line>
          {IMAGE_COPY.size(v.d.settings.megapixels)}
        </span>
      </section>
    </>
  );
}

// ── the prompt pane ─────────────────────────────────────────────────────────────────────────────────────────────────
function PrepareButton({ v, phone = false }: { v: V; phone?: boolean }) {
  const again = !!v.d.prepared || v.d.prep.state === "failed";
  return (
    <button type="button" className={phone ? "sv-pprep" : "sv-prep"} aria-disabled={!v.canPrepare} title={IMAGE_COPY.prepTip} onClick={() => v.canPrepare && Im.prepare()} data-prepare>
      {!phone && <SparkLines />}
      {again ? STUDIO_COPY.prepareAgain : STUDIO_COPY.prepare}
      <span className="p">{IMAGE_COPY.prepPrice}</span>
    </button>
  );
}
function EditedRevert() {
  return (
    <>
      <span className="sv-edited" data-edited>
        {STUDIO_COPY.edited}
      </span>
      <button type="button" className="sv-revert" onClick={Im.revert} data-revert>
        {STUDIO_COPY.revert}
      </button>
    </>
  );
}
function StatusBlock({ v, phone = false }: { v: V; phone?: boolean }) {
  const st = v.status;
  if (st.kind === "prepared") {
    const m = /^(.*run )(\w{4})(.*)$/.exec(st.text);
    return (
      <div className={`sv-status${phone ? " phone" : ""}`} data-status="prepared">
        <div className="l1">
          {!phone && <Tick />}
          <span className="pl">
            {m ? (
              <>
                {m[1]}
                <span className="mono">{m[2]}</span>
                {m[3]}
              </>
            ) : (
              st.text
            )}
            <Link href={st.href} className="ul ink" data-open-run>
              {STUDIO_COPY.openRun}
            </Link>
          </span>
          {!phone && <span className="sp" />}
          {!phone && st.edited && <EditedRevert />}
        </div>
        {phone && st.edited && (
          <div className="l2">
            <EditedRevert />
          </div>
        )}
        {st.notes.map((n) => (
          <span key={n.text} className={`nt${n.ink ? " ink" : ""}`}>
            {n.text}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className={`sv-status${phone ? " phone" : ""}`} data-status={v.s.opening ? "opening" : v.s.openError ? "notOpened" : st.kind}>
      {st.kind === "before" && v.s.opening && <span>{OPEN_COPY.opening(runShortId(v.s.opening))}</span>}
      {st.kind === "before" && !v.s.opening && v.s.openError && (
        <div className="sv-red">
          <span className="w">
            <b>{OPEN_COPY.notOpened}</b>
            {` — ${v.s.openError}`}
          </span>
        </div>
      )}
      {st.kind === "before" && !v.s.opening && !v.s.openError && <span>{st.text}</span>}
      {st.kind === "opened" && <OpenedStatus line={st.line} />}
      {st.kind === "preparing" && (
        <>
          <div className="l1">
            <Spin />
            <span className="ink w5">{st.text}</span>
          </div>
          <div className="steps">
            {st.steps.map((x) => (
              <span key={x.text} className={x.state}>
                {x.text}
              </span>
            ))}
          </div>
        </>
      )}
      {(st.kind === "failed" || st.kind === "runFailed") && (
        <div className="sv-red">
          <span className="w">
            <b>{st.head}</b>
            {st.words}
          </span>
          {st.href && (
            <Link href={st.href} className="ul">
              {STUDIO_COPY.openRun}
            </Link>
          )}
        </div>
      )}
      {st.kind === "running" && (
        <div className="l1">
          <Spin />
          <span>{st.text}</span>
        </div>
      )}
    </div>
  );
}
const SKEL = ["30%", "96%", "92%", "88%", "60%", "26%", "94%", "90%", "72%", "34%", "95%", "81%"];
const NO_SLOTS = {};
function PromptBody({ v, phone }: { v: V; phone: boolean }) {
  if (v.preparing)
    return (
      <div className="sv-skel" aria-hidden>
        {SKEL.map((w, i) => (
          <span key={i} style={{ width: w }} />
        ))}
      </div>
    );
  const placeholder = !v.d.photo ? IMAGE_COPY.placeholderNoPhoto : phone ? IMAGE_COPY.placeholderPhone : IMAGE_COPY.placeholder;
  return (
    <PromptEditor
      value={v.d.prompt}
      prepared={v.d.prepared?.text ?? null}
      slots={NO_SLOTS}
      tokenMode="image"
      byTok={imageTokenThumbs({ photo: v.d.photo, picks: v.d.picks, clothSent: clothingOf(v.d.clothing, Im.defaultOutfitOf(v.d.characterId)).sent, extras: v.d.extras })}
      placeholder={placeholder}
      emptyTitle={STUDIO_COPY.emptySlot}
      disabled={v.running}
      phone={phone}
      onChange={Im.setPrompt}
    />
  );
}

function Cells({ label, options, value, onPick, data, fmt = String }: { label: string; options: readonly number[]; value: number; onPick: (n: number) => void; data: string; fmt?: (n: number) => string }) {
  return (
    <div className="sv-seg si-cells" role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length},minmax(0,1fr))` }} data-cells={data}>
      {options.map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} className={value === n ? "on" : undefined} onClick={() => onPick(n)} data-value={n}>
          {fmt(n)}
        </button>
      ))}
    </div>
  );
}
function Settings({ v, phone }: { v: V; phone: boolean }) {
  const st = v.d.settings;
  const [adv, setAdv] = useState(advancedEdited(st));
  const row = (label: string, child: ReactNode, key: string) => (
    <div className={phone ? "si-prow" : "sv-set si-set"} data-setting={key}>
      <span className="l">{label}</span>
      {child}
    </div>
  );
  return (
    <div className={phone ? "sv-psettings si-psettings" : "sv-settings si-settings"}>
      {phone && <span className="hd">{IMAGE_COPY.settings}</span>}
      {row(
        IMAGE_COPY.steps,
        <span className={`si-range${st.steps !== IMAGE_DEFAULTS.steps ? " mk" : ""}`}>
          <input type="range" min={STEP_RANGE.min} max={STEP_RANGE.max} step={STEP_RANGE.step} value={st.steps} aria-label={IMAGE_COPY.steps} onChange={(e) => Im.setSetting("steps", Number(e.target.value))} data-steps />
          <span className="n">{st.steps}</span>
        </span>,
        "steps",
      )}
      {row(IMAGE_COPY.batch, <Cells label={IMAGE_COPY.batch} options={BATCH_OPTIONS} value={st.batch} onPick={(n) => Im.setSetting("batch", n)} data="batch" />, "batch")}
      {row(
        IMAGE_COPY.seed,
        <span className="v box">
          <input inputMode="numeric" value={st.seed} placeholder={IMAGE_COPY.random} aria-label={IMAGE_COPY.seed} onChange={(e) => Im.setSetting("seed", e.target.value.replace(/\D/g, "").slice(0, 10))} data-seed />
        </span>,
        "seed",
      )}
      <button type="button" className="si-adv" aria-expanded={adv} onClick={() => setAdv((x) => !x)} data-advanced>
        <Chev size={phone ? 11 : 9} />
        {IMAGE_COPY.advanced}
        {!adv && advancedEdited(st) && <span className="si-advset">{`${IMAGE_COPY.lut} ${lutText(st.lut)} · ${st.megapixels === null ? IMAGE_COPY.sizeTemplate : mpText(st.megapixels)}`}</span>}
      </button>
      {adv && (
        <>
          {row(
            IMAGE_COPY.lut,
            <span className={`si-range${st.lut !== IMAGE_DEFAULTS.lut ? " mk" : ""}`}>
              <input type="range" min={LUT_RANGE.min} max={LUT_RANGE.max} step={LUT_RANGE.step} value={st.lut} aria-label={IMAGE_COPY.lut} onChange={(e) => Im.setSetting("lut", Number(e.target.value))} data-lut />
              <span className="n">{lutText(st.lut)}</span>
            </span>,
            "lut",
          )}
          {row(
            IMAGE_COPY.sizeLabel,
            <span className={`si-range${st.megapixels !== null ? " mk" : ""}`}>
              <input
                type="range"
                min={SIZE_RANGE.min}
                max={SIZE_RANGE.max}
                step={SIZE_RANGE.step}
                value={st.megapixels ?? IMAGE_DEFAULTS.megapixels}
                aria-label={IMAGE_COPY.sizeLabel}
                onChange={(e) => Im.setSetting("megapixels", Number(e.target.value))}
                data-size
              />
              <span className="n">{st.megapixels === null ? IMAGE_COPY.sizeTemplate : mpText(st.megapixels)}</span>
              {st.megapixels !== null && (
                <button type="button" className="sv-link mute" onClick={() => Im.setSetting("megapixels", null)} data-size-reset>
                  {IMAGE_COPY.sizeReset}
                </button>
              )}
            </span>,
            "size",
          )}
        </>
      )}
      {phone && <span className="pr">{v.price.breakdown}</span>}
    </div>
  );
}

function RunButton({ v, phone = false, onRan }: { v: V; phone?: boolean; onRan?: () => void }) {
  const done = v.run?.status === "done" || v.run?.status === "failed";
  const label = v.running ? STUDIO_COPY.runningBtn : done ? STUDIO_COPY.runAgain : STUDIO_COPY.run;
  const go = () => {
    if (!v.canRun) return;
    void Im.run({ usd: v.price.usd });
    onRan?.();
  };
  return (
    <button type="button" className={phone ? "sv-prun" : "sv-run"} aria-disabled={!v.canRun} title={IMAGE_COPY.runTip} onClick={go} data-run>
      {v.running ? <Spin on /> : <PlayGlyph size={phone ? 11 : 10} />}
      {label}
      {v.price.runPrice && <span className="p">{v.price.runPrice}</span>}
    </button>
  );
}

function PromptPane({ v }: { v: V }) {
  return (
    <>
      <div className="sv-phd">
        <span className="t">{IMAGE_COPY.prompt}</span>
        {v.d.prompt && <span className="c">{STUDIO_COPY.chars(v.d.prompt.length)}</span>}
        <span className="sp" />
        <PrepareButton v={v} />
      </div>
      <StatusBlock v={v} />
      <div className={`sv-pbody${v.running ? " dim" : ""}`}>
        <PromptBody v={v} phone={false} />
      </div>
      <Settings v={v} phone={false} />
      <div className="sv-foot">
        <span className="sv-price" data-price>
          {v.price.breakdown}
        </span>
        <RunButton v={v} />
      </div>
    </>
  );
}

// ── the stage ───────────────────────────────────────────────────────────────────────────────────────────────────────
function StageBody({ v, phone, onPick }: { v: V; phone: boolean; onPick: (a: HTMLElement | null) => void }) {
  const st = v.stage;
  useEffect(() => {
    if (!v.running) return;
    const t = setInterval(Im.tick, 1000);
    return () => clearInterval(t);
  }, [v.running]);
  if (st.kind === "drop") {
    return (
      <div
        className="sv-drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) Im.uploadPhoto(f);
        }}
        data-drop
      >
        <span className="t">{IMAGE_COPY.dropTitle}</span>
        <span className="l">{IMAGE_COPY.dropLine}</span>
        <div className="b">
          {IMAGE_COPY.sources.map((s) => (
            <button key={s} type="button" className="sv-ol" onClick={(e) => onPick(phone ? null : (e.currentTarget as HTMLElement))} data-source={s}>
              {s}
            </button>
          ))}
        </div>
      </div>
    );
  }
  const photo = v.run?.photo ?? v.d.photo?.url ?? null;
  const n = st.kind === "done" ? st.images.length : st.kind === "running" ? st.n : 1;
  const cards = st.kind === "photo" ? 1 : 1 + Math.max(1, n);
  return (
    <div className={`si-stage n${Math.min(cards, 4)}`} data-stage={st.kind}>
      <div className="row">
        {photo && (
          <div className="si-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(photo, 400)} alt="" onError={thumbFallback} />
            <span className="tl">{STUDIO_COPY.original}</span>
          </div>
        )}
        {st.kind === "running" &&
          Array.from({ length: Math.max(1, st.n) }, (_, i) => (
            <div key={i} className="si-card run">
              {photo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(photo, 400)} alt="" onError={thumbFallback} />
              )}
              <div className="mid">
                {i === 0 && (
                  <span className="a" data-live-line>
                    <CardLine line={st.card} />
                  </span>
                )}
                {i === 0 && <span className="b">{st.time}</span>}
                <ProgressBar pct={st.pct} sweep={st.sweep} media label={st.card} />
              </div>
              <span className="tl">{IMAGE_COPY.versionOf(i + 1, st.n)}</span>
            </div>
          ))}
        {st.kind === "done" &&
          st.images.map((u, i) => (
            <a key={u} className="si-card" href={u} target="_blank" rel="noreferrer" data-output={i + 1}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(u, 400)} alt="" onError={thumbFallback} />
              <span className="tl">{i === 0 && st.images.length === 1 ? (v.run?.characterName ?? "") : IMAGE_COPY.versionOf(i + 1, st.images.length)}</span>
            </a>
          ))}
        {st.kind === "failed" && (
          <div className="si-card fail">
            <span className="tl">{v.run?.characterName}</span>
            <span className="w">{st.words}</span>
          </div>
        )}
      </div>
      {st.kind === "photo" && <span className="sv-under">{st.wait}</span>}
      {st.kind === "running" && <span className="sv-under">{phone ? STUDIO_COPY.phoneLeave : STUDIO_COPY.leaveLine}</span>}
      {(st.kind === "done" || st.kind === "failed") && v.run && (
        <div className={`sv-acts${phone ? " phone" : ""}`}>
          <Link href={`/history/${v.run.runId}`} className="sv-ol" data-open-history>
            {phone ? STUDIO_COPY.phoneHistory : STUDIO_COPY.openHistory}
          </Link>
          <button type="button" className="sv-ol" title={STUDIO_COPY.reuseTip} onClick={() => void Im.reuse(v.run!.runId)} data-reuse>
            {STUDIO_COPY.reuse}
          </button>
          {st.kind === "done" && st.images.length > 0 && (
            <button type="button" className="sv-ol" onClick={() => st.images.forEach((u) => void downloadUrl(u))} data-download>
              {!phone && <Down />}
              {STUDIO_COPY.download}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
/** the running card's line: the model as it reads, the worker's numbers mono (PG1) */
function CardLine({ line }: { line: string }) {
  const head = `${IMAGE_MODEL} · `;
  return line.startsWith(head) ? (
    <>
      {head}
      <MonoNums text={line.slice(head.length)} />
    </>
  ) : (
    <>{line}</>
  );
}
function SessionStrip({ v, phone }: { v: V; phone: boolean }) {
  const ses = imageSessionOf(v.s.session, v.d.runId);
  return (
    <div className={`sv-session${phone ? " phone" : ""}`} data-session>
      <div className="hd">
        <span className="l">{ses.head}</span>
        <Link href="/history" className="a">
          {phone ? STUDIO_COPY.phoneHistory : STUDIO_COPY.allHistory}
        </Link>
      </div>
      <div className="tiles si-tiles">
        {ses.tiles.map((t) => (
          <button key={t.runId} type="button" title={t.title} className={`t${t.current ? " on" : ""}${t.running ? " run" : ""}`} onClick={() => Im.showRun(t.runId)} data-session-run={t.runId}>
            {t.thumb && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(t.thumb, 200)} alt="" onError={thumbFallback} />
            )}
            {t.running && <Spin on />}
            {t.running && <ProgressBar pct={t.pct} sweep={t.sweep} media />}
          </button>
        ))}
        {!ses.tiles.length && <span className="e">{STUDIO_COPY.sessionEmpty}</span>}
      </div>
    </div>
  );
}

// ── the mode ────────────────────────────────────────────────────────────────────────────────────────────────────────
export default function ImageMode({ phone, pane0 = "inputs" }: { phone: boolean; /** the phone tab it opens on (the golden renders each) */ pane0?: PhonePane }) {
  const v = useImage();
  useAmbient(v.d.photo?.url ?? null);
  const chars = v.vs.characters;
  useEffect(() => {
    if (chars) Im.charactersLanded();
  }, [chars]);
  const [picker, setPicker] = useState<{ anchor: DOMRect | null } | null>(null);
  const openPicker = useCallback((a: HTMLElement | null) => setPicker({ anchor: a?.getBoundingClientRect() ?? null }), []);
  const [pane, setPane] = useState<PhonePane>(pane0);
  const runRef = useRef<() => void>(() => {});
  const { canRun } = v;
  const usd = v.price.usd;
  useEffect(() => {
    runRef.current = () => {
      if (canRun) void Im.run({ usd });
    };
  }, [canRun, usd]);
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
  const pickerNode = picker && <PhotoPicker phone={phone} anchor={picker.anchor} current={v.d.photo?.url ?? null} onClose={() => setPicker(null)} target="image" />;
  const st = v.stage;

  if (phone) {
    const tabs = imageTabsOf(pane, v.running || st.kind === "done");
    return (
      <div className="sv-phone" data-studio="image">
        <div className="sv-ptabs">
          <div className="hl-segc s36 fill" role="tablist" aria-label={STUDIO_COPY.paneLabel}>
            {tabs.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={t.on} className={t.on ? "on" : undefined} onClick={() => setPane(t.key)} data-pane={t.key}>
                {t.label}
                {t.dot && <span className="dot" aria-hidden />}
              </button>
            ))}
          </div>
        </div>
        <div className="sv-pmain" data-pane-body={pane}>
          {pane === "inputs" && <InputsPane v={v} phone onPick={openPicker} />}
          {pane === "prompt" && (
            <>
              <StatusBlock v={v} phone />
              <div className={`sv-ppbody${v.running ? " dim" : ""}`}>
                <PromptBody v={v} phone />
              </div>
              <Settings v={v} phone />
            </>
          )}
          {pane === "stage" && (
            <div className="sv-pstage">
              <div className="hd">
                <span className="t">{st.kind === "drop" ? STUDIO_COPY.stage : st.title}</span>
              </div>
              <StageBody v={v} phone onPick={openPicker} />
              <SessionStrip v={v} phone />
            </div>
          )}
        </div>
        <div className="sv-pbar" data-action-bar>
          <span className="hl-glass up" aria-hidden />
          <PrepareButton v={v} phone />
          <RunButton v={v} phone onRan={() => setPane("stage")} />
        </div>
        {pickerNode}
      </div>
    );
  }

  return (
    <div className="sv-panes" data-studio="image">
      <aside className="sv-in" aria-label="Inputs">
        <InputsPane v={v} phone={false} onPick={openPicker} />
      </aside>
      <main className="sv-mid" aria-label={IMAGE_COPY.prompt}>
        <PromptPane v={v} />
      </main>
      <section className="sv-stage" aria-label={STUDIO_COPY.stage}>
        <div className="sv-shd">
          <span className="t">{st.kind === "drop" ? STUDIO_COPY.stage : st.title}</span>
          {st.kind !== "drop" && <span className="s">{st.sub}</span>}
        </div>
        <div className="sv-sbody">
          <StageBody v={v} phone={false} onPick={openPicker} />
        </div>
        <SessionStrip v={v} phone={false} />
      </section>
      {pickerNode}
    </div>
  );
}
