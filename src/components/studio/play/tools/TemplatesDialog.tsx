"use client";

// The helper's Templates (Create · Studio slice 2 — handoff section 5, board CB-B5): a dialog (1080×680, over a scrim)
// from the Template chip. Header: Templates · search · All | Pictures | Reels · New · ×. Left, the list: an example input,
// the name, one line, what it reads. Right, the chosen one: its name, "Reads … · writes …", Edit; What it needs (numbered
// inputs, the same numbers as the helper's tiles and the text's @1…); Examples of use (one chip each: its inputs, the
// note it was given, what the model wrote; Try this example loads it into the helper); the text with its slots; Use this
// template. New and Edit open the form in place. "Template" everywhere, never "meta prompt".
// A built-in is edited into the account's copy (it replaces the built-in in the list); "Back to the original" drops the
// copy. Delete (beside Edit, and in the form) works on every template (Bartolic, 2026-12-01: "i cant delete the default
// templates"): one of the account's own goes to the Trash; a built-in (or its copy) is hidden for the account, and
// "Deleted defaults" at the end of the list brings it back.
// CB5b (2026-12-02): a fourth filter, Carousels — the Carousel engine's positions as templates (each one's "What Gemini
// is asked" and picture prompt, with their slots; edit, new, delete, back to the original: carousel/CarouselTemplates.tsx).
// The Carousel bar's Positions header opens the dialog on it (`start="carousel"`).

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/blueprints/bits";
import { fmtClock } from "@/components/feed/feedItems";
import { thumbUrl } from "@/lib/thumb";
import { posterUrlOf } from "@/lib/poster";
import { HELPER_LIMITS, HELPER_TOKEN_RE, readsLine, templateReads, type HelperExample, type HelperNeed, type HelperTemplate } from "@/lib/studio/helper";
import { PlayMark } from "../composer/PicsPanel";
import type { HelperApi } from "./useHelper";
import CarouselTemplates from "../carousel/CarouselTemplates";

export type TemplatesFilter = "all" | "image" | "video" | "carousel";
type Filter = TemplatesFilter;
const FILTERS: { key: Filter; label: string; icon: ReactNode }[] = [
  { key: "all", label: "All", icon: null },
  { key: "image", label: "Pictures", icon: Icon.image(13) },
  { key: "video", label: "Reels", icon: Icon.film(13) },
  { key: "carousel", label: "Carousels", icon: <CarouselMark /> },
];
/** the Carousels filter's mark: three slides side by side */
export function CarouselMark({ s = 13 }: { s?: number }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="7" y="4" width="10" height="16" rx="1.5" />
      <path d="M3 6v12M21 6v12" />
    </svg>
  );
}
const KINDS: { key: HelperNeed["kind"]; label: string }[] = [
  { key: "image", label: "Picture" },
  { key: "video", label: "Reel" },
  { key: "any", label: "Either" },
];

/** a tile of an example: the picture (or the reel's poster), its number, a reel's ▶ */
function Tile({ p, n, seconds }: { p: { url: string; kind: "image" | "video" }; n?: number; seconds?: number | null }) {
  const src = p.kind === "video" ? posterUrlOf(p.url) : thumbUrl(p.url, 200);
  return (
    <span className="hb-tile">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" />
      ) : p.kind === "video" ? (
        <video src={`${p.url}#t=0.1`} muted playsInline preload="metadata" />
      ) : null}
      {n !== undefined || p.kind === "video" ? (
        <span className="at">
          {n !== undefined ? n : null}
          {p.kind === "video" ? (
            <span className="len">
              <PlayMark />
              {seconds ? fmtClock(seconds) : null}
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

/** the template's text, read-only, its slots as chips */
export function SlotText({ text, look, note }: { text: string; look: string; note?: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(HELPER_TOKEN_RE)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    out.push(
      m[1] ? (
        <span key={m.index} className="cp-chip num">
          <span className="t">{Number(m[1])}</span>
        </span>
      ) : m[2] === "look" ? (
        <span key={m.index} className="cp-chip look">
          <span className="t">{look}</span>
        </span>
      ) : (
        <span key={m.index} className={`cp-chip note${note ? "" : " empty"}`}>
          <span className="t">{note || "+ your note"}</span>
        </span>
      ),
    );
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <div className="hb-slots">{out}</div>;
}

type Form = { id: string | null; builtin: string | null; name: string; line: string; writes: string; needs: HelperNeed[]; text: string; examples: HelperExample[] };
const formOf = (t: HelperTemplate | null): Form =>
  t ? { id: t.id, builtin: t.builtin, name: t.name, line: t.line, writes: t.writes, needs: t.needs.map((n) => ({ ...n })), text: t.text, examples: t.examples } : { id: null, builtin: null, name: "", line: "", writes: "one paragraph", needs: [{ label: "The picture", optional: false, kind: "image" }], text: "", examples: [] };

export default function TemplatesDialog({ h, onClose, lookName, start = "all", carouselSel = null }: {
  h: HelperApi;
  onClose: () => void;
  lookName: string;
  /** CB5b: the filter it opens on (the Carousel bar: "carousel") */
  start?: Filter;
  /** CB5b: the carousel template to show first (its key) */
  carouselSel?: string | null;
}) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>(start);
  /** CB5b: the carousel pane's form is open (Escape closes it first) */
  const [cform, setCform] = useState(false);
  const [sel, setSel] = useState<string | null>(h.template?.id ?? h.templates[0]?.id ?? null);
  const [ex, setEx] = useState(0);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        // the carousel pane closes its own form (its Escape runs after this one)
        if (filter === "carousel" && cform) return;
        if (form) setForm(null);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [form, onClose, filter, cform]);

  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return h.templates.filter((t) => {
      const r = templateReads(t);
      if (filter !== "all" && r !== filter && r !== "any") return false;
      return !n || `${t.name} ${t.line}`.toLowerCase().includes(n);
    });
  }, [h.templates, q, filter]);
  const cur = h.templates.find((t) => t.id === sel) ?? list[0] ?? null;
  const example = cur?.examples[Math.min(ex, Math.max(0, (cur?.examples.length ?? 1) - 1))] ?? null;
  const look = `${lookName}'s look`;

  const save = async () => {
    if (!form) return;
    setBusy(true);
    const got = await h.saveTemplate({ ...(form.id ? { id: form.id } : {}), ...(form.builtin ? { builtin: form.builtin } : {}), name: form.name, line: form.line, writes: form.writes, needs: form.needs, text: form.text, examples: form.examples });
    setBusy(false);
    if (!got) return;
    setSel(got.id);
    setForm(null);
  };
  /** Delete: the account's own to the Trash; a built-in or its copy hidden (back from the list's end) */
  const deleteCur = async (t: HelperTemplate) => {
    setBusy(true);
    const gone = t.builtin ? await h.hideBuiltin(t) : await h.deleteTemplate(t);
    setBusy(false);
    if (!gone) return;
    setSel(null);
    setForm(null);
    setEx(0);
  };
  const remove = async () => {
    if (!form?.id || form.id.startsWith("builtin:")) return;
    setBusy(true);
    const gone = await h.deleteTemplate({ ...(cur as HelperTemplate), id: form.id });
    setBusy(false);
    if (!gone) return;
    setSel(form.builtin ? `builtin:${form.builtin}` : null);
    setForm(null);
  };
  const removeExample = async (i: number) => {
    if (!cur) return;
    const got = await h.saveTemplate({ ...cur, examples: cur.examples.filter((_, k) => k !== i) });
    if (got) {
      setSel(got.id);
      setEx(0);
    }
  };

  const body = (
    <div className="hb-dlg-ov" onMouseDown={onClose}>
      <div className="hb-dlg" role="dialog" aria-modal="true" aria-label="Templates" onMouseDown={(e) => e.stopPropagation()}>
        <header className="hb-dlg-hd">
          <h2>Templates</h2>
          <label className="hb-search">
            <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16 16l4.5 4.5" />
            </svg>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search templates" aria-label="Search templates" />
          </label>
          <div className="hb-seg" role="group" aria-label="What it reads">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" aria-pressed={filter === f.key} className={filter === f.key ? "on" : undefined} onClick={() => setFilter(f.key)}>
                {f.icon}
                {f.label}
              </button>
            ))}
          </div>
          <span className="sp" />
          {filter !== "carousel" ? (
            <button type="button" className="hb-ghost" onClick={() => setForm(formOf(null))}>
              {Icon.plus(13)} New
            </button>
          ) : null}
          <button type="button" className="hb-x" onClick={onClose} aria-label="Close">
            {Icon.x(12)}
          </button>
        </header>
        {filter === "carousel" ? (
          <CarouselTemplates q={q} first={carouselSel} onForm={setCform} />
        ) : (
        <div className="hb-dlg-body">
          <div className="hb-tlist" role="listbox" aria-label="Templates">
            {list.map((t) => {
              const first = t.examples[0]?.pictures[0] ?? null;
              const r = templateReads(t);
              return (
                <button
                  key={t.id}
                  type="button"
                  role="option"
                  aria-selected={cur?.id === t.id}
                  className={`hb-trow${cur?.id === t.id ? " on" : ""}`}
                  onClick={() => {
                    setSel(t.id);
                    setEx(0);
                    setForm(null);
                  }}
                >
                  {first ? <Tile p={first} /> : <span className="hb-tile ph">{r === "video" ? Icon.film(16) : Icon.image(16)}</span>}
                  <span className="tx">
                    <span className="nm">{t.name}</span>
                    {t.line ? <span className="ln">{t.line}</span> : null}
                    <span className="rd">
                      {r === "video" ? Icon.film(12) : Icon.image(12)}
                      {readsLine(t.needs)}
                    </span>
                  </span>
                </button>
              );
            })}
            {!list.length ? <div className="hb-empty">{h.templatesLoaded ? "No template has that name." : "Loading…"}</div> : null}
            {h.hidden.length ? (
              <div className="hb-gone">
                <div className="k">Deleted defaults</div>
                {h.hidden.map((t) => (
                  <div key={t.id} className="r">
                    <span className="nm">{t.name}</span>
                    <button type="button" className="hb-ghost sm" onClick={() => void h.bringBack(t.builtin!).then((ok) => ok && setSel(t.id))}>
                      {Icon.undo(11)} Bring back
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <div className="hb-tdetail">
            {form ? (
              <div className="hb-form">
                <label>
                  <span className="k">Name</span>
                  <input value={form.name} maxLength={HELPER_LIMITS.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
                </label>
                <label>
                  <span className="k">One line</span>
                  <input value={form.line} maxLength={HELPER_LIMITS.line} onChange={(e) => setForm({ ...form, line: e.target.value })} placeholder="What it is for" />
                </label>
                <label>
                  <span className="k">It writes</span>
                  <input value={form.writes} maxLength={80} onChange={(e) => setForm({ ...form, writes: e.target.value })} placeholder="one paragraph" />
                </label>
                <div className="hb-fneeds">
                  <span className="k">What it needs</span>
                  {form.needs.map((n, i) => (
                    <div key={i} className="hb-fneed">
                      <span className="no">{i + 1}</span>
                      <input value={n.label} onChange={(e) => setForm({ ...form, needs: form.needs.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)) })} aria-label={`Input ${i + 1}`} />
                      <div className="hb-seg sm">
                        {KINDS.map((k) => (
                          <button key={k.key} type="button" aria-pressed={n.kind === k.key} className={n.kind === k.key ? "on" : undefined} onClick={() => setForm({ ...form, needs: form.needs.map((x, j) => (j === i ? { ...x, kind: k.key } : x)) })}>
                            {k.label}
                          </button>
                        ))}
                      </div>
                      <label className="opt">
                        <input type="checkbox" checked={n.optional} onChange={(e) => setForm({ ...form, needs: form.needs.map((x, k) => (k === i ? { ...x, optional: e.target.checked } : x)) })} />
                        optional
                      </label>
                      <button type="button" className="hb-x" aria-label="Remove this input" onClick={() => setForm({ ...form, needs: form.needs.filter((_, k) => k !== i) })}>
                        {Icon.x(10)}
                      </button>
                    </div>
                  ))}
                  {form.needs.length < HELPER_LIMITS.pictures ? (
                    <button type="button" className="hb-ghost sm" onClick={() => setForm({ ...form, needs: [...form.needs, { label: "", optional: true, kind: "image" }] })}>
                      {Icon.plus(12)} Add an input
                    </button>
                  ) : null}
                </div>
                <label className="grow">
                  <span className="k">The text · @1 is input 1, {"{{look}}"} her look, {"{{note}}"} your note</span>
                  <textarea value={form.text} maxLength={HELPER_LIMITS.text} onChange={(e) => setForm({ ...form, text: e.target.value })} rows={9} />
                </label>
                <div className="hb-dlg-ft">
                  {form.id && cur ? (
                    <button type="button" className="hb-ghost danger" onClick={() => void deleteCur(cur)} disabled={busy}>
                      Delete
                    </button>
                  ) : null}
                  {form.id && form.builtin && !form.id.startsWith("builtin:") ? (
                    <button type="button" className="hb-ghost" onClick={() => void remove()} disabled={busy}>
                      Back to the original
                    </button>
                  ) : null}
                  <span className="sp" />
                  <button type="button" className="hb-ghost" onClick={() => setForm(null)} disabled={busy}>
                    Cancel
                  </button>
                  <button type="button" className="hb-btn on" onClick={() => void save()} disabled={busy}>
                    {busy ? "Saving…" : "Save"}
                  </button>
                </div>
              </div>
            ) : cur ? (
              <>
                <div className="hb-dhd">
                  <div>
                    <h3>{cur.name}</h3>
                    <div className="sub">
                      {readsLine(cur.needs)}
                      {cur.writes ? ` · writes ${cur.writes}` : ""}
                    </div>
                  </div>
                  <button type="button" className="hb-ghost" onClick={() => setForm(formOf(cur))}>
                    <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M4 20h4L19 9l-4-4L4 16z" />
                    </svg>
                    Edit
                  </button>
                  <button type="button" className="hb-ghost" onClick={() => void deleteCur(cur)} disabled={busy} title={cur.builtin ? "Delete this default template (Deleted defaults, at the end of the list, brings it back)" : "Delete this template (it goes to the Trash)"}>
                    <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                    </svg>
                    Delete
                  </button>
                </div>
                {cur.needs.length ? (
                  <div className="hb-needs">
                    {cur.needs.map((n, i) => (
                      <span key={i} className="hb-need">
                        <span className="no">{i + 1}</span>
                        {n.label}
                        {n.optional ? <span className="opt">optional</span> : null}
                      </span>
                    ))}
                  </div>
                ) : null}
                <div className="hb-sec">Examples of use</div>
                {cur.examples.length ? (
                  <>
                    <div className="hb-exs">
                      {cur.examples.map((e, i) => (
                        <button key={i} type="button" className={`hb-ex${example === e ? " on" : ""}`} onClick={() => setEx(i)}>
                          {e.name}
                        </button>
                      ))}
                    </div>
                    {example ? (
                      <div className="hb-excard">
                        <div className="io">
                          <div className="ins">
                            {example.pictures.map((p, i) => (
                              <Tile key={p.url} p={p} n={i + 1} />
                            ))}
                          </div>
                          <span className="arr">{Icon.arrow(14)}</span>
                          <div className="out">{example.answer}</div>
                        </div>
                        <div className="nt">
                          <span className="k">Note</span>
                          {example.note ? <span className="cp-chip note">{example.note}</span> : <span className="mute">none</span>}
                          <span className="sp" />
                          <button type="button" className="hb-ghost sm" onClick={() => void removeExample(cur.examples.indexOf(example))}>
                            Remove
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <div className="hb-none">None yet. After the helper writes with this template, Keep as an example adds it here.</div>
                )}
                <div className="hb-dtext">
                  <SlotText text={cur.text} look={look} />
                </div>
                <div className="hb-dlg-ft">
                  {example ? (
                    <button
                      type="button"
                      className="hb-ghost"
                      onClick={() => {
                        h.tryExample(cur, example);
                        onClose();
                      }}
                    >
                      Try this example
                    </button>
                  ) : null}
                  <span className="sp" />
                  <button
                    type="button"
                    className="hb-btn on"
                    onClick={() => {
                      h.pickTemplate(cur);
                      onClose();
                    }}
                  >
                    Use this template
                  </button>
                </div>
              </>
            ) : (
              <div className="hb-none">No template chosen.</div>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  );
  return typeof document === "undefined" ? null : createPortal(body, document.body);
}
