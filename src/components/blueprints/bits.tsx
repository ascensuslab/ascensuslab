"use client";

// The blueprint page's small parts, in the Playground's look: the icons (inline, 1.8 stroke), a menu on a 28 px
// outlined button (the list on the popup glass, portalled so no scroll box clips it) and a segmented switch.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { menuKeyTo, menuTypeTo } from "@/components/blueprints/menuKeys";
import { tipAttrs, type HoverTip } from "@/components/ui/HoverTips";
import { downloadUrl } from "@/lib/download";

const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const svg = (size: number, d: ReactNode) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...P} aria-hidden>
    {d}
  </svg>
);
export const Icon = {
  chevron: (s = 12) => svg(s, <path d="M6 9l6 6 6-6" />),
  arrow: (s = 14) => svg(s, <path d="M5 12h14M13 6l6 6-6 6" />),
  check: (s = 12) => svg(s, <path d="M5 12.5l4.5 4.5L19 7.5" />),
  info: (s = 14) => svg(s, <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5v.01" /></>),
  plus: (s = 16) => svg(s, <path d="M12 5v14M5 12h14" />),
  x: (s = 10) => svg(s, <path d="M6 6l12 12M18 6L6 18" />),
  spark: (s = 14) => svg(s, <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z" />),
  camera: (s = 14) => svg(s, <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>),
  open: (s = 13) => svg(s, <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />),
  download: (s = 13) => svg(s, <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />),
  undo: (s = 12) => svg(s, <path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3" />),
  image: (s = 22) => svg(s, <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-9 9" /></>),
  film: (s = 22) => svg(s, <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></>),
  play: (s = 14) => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M7 4.5v15l12.5-7.5z" /></svg>,
  pause: (s = 14) => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M6 4.5h4v15H6zM14 4.5h4v15h-4z" /></svg>,
  prev: (s = 14) => svg(s, <path d="M15 6l-6 6 6 6M6 5v14" />),
  next: (s = 14) => svg(s, <path d="M9 6l6 6-6 6M18 5v14" />),
  grid: (s = 14) => svg(s, <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>),
  reel: (s = 22) => svg(s, <><rect x="6" y="3" width="12" height="18" rx="2" /><path d="M10.5 9.5v5l4-2.5z" /></>),
};

export type MenuOption = { value: string; label: string; note?: string; indent?: number; /** the hover tip (Seg) */ title?: string; /** the site's hover tip (Menu; TPR1c) */ tip?: HoverTip;
  /** Menu only (VP1): a control before the option, beside its button (e.g. a voice's orb that plays her sample) */ lead?: ReactNode;
  /** Menu only (HFD5): a short looping clip of what the option does — the open list shows the hovered option's (else the
   *  picked one's) at its top; CS2 (Character swap's Control): or a still picture */ preview?: MenuPreview };
/** a Menu option's preview: a looping clip (its poster while it loads) or a still picture */
export type MenuPreview = { src: string; poster: string } | { image: string };

/** CTM1: the Menu as a form's field, in a dialog too (the place of a native <select>): named by its visible label, the list
 *  over the dialog and as wide as the button, the focus in the open list (↑ ↓ Home End, typing finds, Enter / Space pick,
 *  Tab moves on) and back on the button when it closes */
export type MenuField = { id: string; labelledBy: string; /** the button's data-* hooks */ data?: Record<`data-${string}`, string> };
/** as tall as .bp-menu lets the list be */
const FIELD_TALLEST = 340;
/** over .rs-modal-ov (90) */
const FIELD_Z = 95;

/** a choice on a 28 px outlined button; the list opens on the popup glass under it */
export function Menu({ value, options, onPick, label, placeholder = "Choose…", wide, strong, field }: {
  value: string | null;
  options: MenuOption[];
  onPick: (v: string) => void;
  label: string;
  placeholder?: string;
  wide?: boolean;
  strong?: boolean;
  field?: MenuField;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.value === value);
  // HFD5: the preview at the list's top — the hovered or focused option's, else the picked one's, else the first
  const [over, setOver] = useState<string | null>(null);
  const withPreview = options.filter((o) => o.preview);
  const shown = (withPreview.find((o) => o.value === over) ?? withPreview.find((o) => o.value === value) ?? withPreview[0])?.preview ?? null;
  // MJ1 (the owner 12-16, "a lot of stuttering here"): the options' pictures are fetched as the list opens, so a hover
  // shows its own at once; the list keeps one <img> and changes its src, the last picture staying until the next is in
  const pictures = withPreview.flatMap((o) => (o.preview && "image" in o.preview ? [o.preview.image] : [])).join("\n");
  useEffect(() => {
    if (!open || !pictures) return;
    for (const src of pictures.split("\n")) new Image().src = src;
  }, [open, pictures]);
  const close = () => {
    setOpen(false);
    setOver(null);
    if (field) btn.current?.focus({ preventScroll: true });
  };
  // CTM1 (field): the open list takes the focus, on the picked option
  const rows = useRef<(HTMLButtonElement | null)[]>([]);
  const typed = useRef({ text: "", at: 0 });
  const isField = !!field;
  useLayoutEffect(() => {
    if (!open || !isField) return;
    typed.current = { text: "", at: 0 };
    const row = rows.current.find((r) => r?.getAttribute("aria-selected") === "true") ?? rows.current.find(Boolean);
    const list = row?.closest<HTMLElement>('[role="listbox"]');
    if (!row || !list) return;
    row.focus({ preventScroll: true });
    list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
  }, [open, isField]);
  const onOptionKey = (e: KeyboardEvent, at: number) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    // the focus goes back to the button first: the browser's own Tab moves on from there
    if (e.key === "Tab") return close();
    let to = menuKeyTo(e.key, at, options.length);
    if (to === null && e.key.length === 1) {
      const t = typed.current;
      const going = e.timeStamp - t.at < 700 ? t.text : "";
      // a space picks, unless it is part of a name being typed
      if (e.key === " " && !going) return;
      t.text = going + e.key;
      t.at = e.timeStamp;
      to = menuTypeTo(options.map((o) => o.label), t.text, at);
    }
    if (to === null) return;
    e.preventDefault();
    e.stopPropagation();
    rows.current[to]?.focus();
  };
  const onButtonKey = (e: KeyboardEvent) => {
    if (open || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
    e.preventDefault();
    e.stopPropagation();
    setOpen(true);
  };
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`bp-mbtn${wide ? " wide" : ""}${strong ? " strong" : ""}${cur ? "" : " empty"}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={field ? undefined : label}
        {...(field ? { id: field.id, "aria-labelledby": `${field.labelledBy} ${field.id}`, onKeyDown: onButtonKey, ...field.data } : {})}
        onClick={() => (field && open ? close() : setOpen((o) => !o))}
      >
        <span className="v">{cur?.label ?? placeholder}</span>
        {cur?.note ? <span className="nt">{cur.note}</span> : null}
        {Icon.chevron(11)}
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={close} align={wide ? "left" : "right"} className={`bp-menu${shown ? " bp-hasprev" : ""}${field ? " bp-field" : ""}`} role="listbox" label={label} {...(field ? { fit: FIELD_TALLEST, z: FIELD_Z } : {})}>
        {shown ? (
          <div className="bp-mprev" aria-hidden>
            {"image" in shown ? (
              // eslint-disable-next-line @next/next/no-img-element -- a small fixed preview from public/
              <img src={shown.image} alt="" />
            ) : (
              <video key={shown.src} src={shown.src} poster={shown.poster} autoPlay muted loop playsInline preload="auto" />
            )}
          </div>
        ) : null}
        {options.map((o, i) => {
          const pick = (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              className={o.value === value ? "on" : undefined}
              style={o.indent ? { paddingLeft: 10 + o.indent * 14 } : undefined}
              {...tipAttrs(o.tip)}
              onMouseEnter={o.preview ? () => setOver(o.value) : undefined}
              onFocus={o.preview ? () => setOver(o.value) : undefined}
              {...(field
                ? {
                    ref: (el: HTMLButtonElement | null) => {
                      rows.current[i] = el;
                    },
                    tabIndex: -1,
                    onKeyDown: (e: KeyboardEvent) => onOptionKey(e, i),
                    // one lit row: the pointer takes it along
                    onMouseMove: (e: { currentTarget: HTMLElement }) => {
                      if (document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true });
                    },
                  }
                : {})}
              onClick={() => {
                onPick(o.value);
                close();
              }}
            >
              <span className="v">{o.label}</span>
              {o.note ? <span className="nt">{o.note}</span> : null}
              <span className="ck">{o.value === value ? Icon.check(12) : null}</span>
            </button>
          );
          return o.lead ? (
            <div key={o.value} className="bp-lrow" role="presentation">
              {o.lead}
              {pick}
            </div>
          ) : (
            pick
          );
        })}
      </AnchoredPop>
    </>
  );
}

/** a short choice (≤ 4 options) as a segmented switch */
export function Seg({ value, options, onPick, label }: { value: string; options: MenuOption[]; onPick: (v: string) => void; label: string }) {
  return (
    <div className="bp-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className={o.value === value ? "on" : undefined} title={o.title} onClick={() => onPick(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** "2 min ago" for a try's start time */
/** DL1 (2026-11-27, Bartolic: "there should be a download button in image studio obviously"): saves a result's
 *  original file (lib/download: the full file, never a preview) */
export function DownloadButton({ url, label = "Download" }: { url: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="bp-hbtn"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void downloadUrl(url).finally(() => setBusy(false));
      }}
    >
      {Icon.download(12)} {busy ? "Saving…" : label}
    </button>
  );
}

export function ago(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

/** "0:42" */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
