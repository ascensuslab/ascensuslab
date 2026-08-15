"use client";
// /carousels — the saved list + the create flow (drop-11 carousel2-list /
// carousel2-create). Create = generate: pick a photo, pick a shape, one
// confirm. The composer auto-starts the run on arrival; nothing is charged
// until the four slides actually start (Addendum-11 §6).
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import MediaPanel, { type PickedSource } from "./MediaPanel";
import { useSettleSweep } from "./useSettleSweep";
import { Chip } from "@/components/ui/chips";
import Button, { BlockWhy } from "@/components/ui/Button";
import { Hint } from "@/components/ui/fields";
import { toast, ToastHost } from "@/components/ui/feedback";
import { Selbar } from "@/components/ui/unified";
import MediaLightbox, { type LightboxItem } from "@/components/ui/MediaLightbox";
import SpendChip from "@/components/costs/SpendChip";
import { useRangeSelect } from "@/lib/useRangeSelect";
import { exportCarouselsZip } from "@/components/carousel/exportZip";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { BILLING_MODE, CAROUSEL_SLIDE_USD, estCarouselUsd, fmtUsdFlat } from "@/lib/pricing";
import {
  autoTitle, doneSlides, isRatio, RATIOS, RECIPES, recipeLabel, type CarouselRow, type Ratio,
} from "@/lib/carousels";

type Sort = "Recent" | "Name";

function ago(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 172800) return "yesterday";
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export default function CarouselsNext() {
  const router = useRouter();
  const [rows, setRows] = useState<CarouselRow[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [sort, setSort] = useState<Sort>("Recent");
  const [selId, setSelId] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // create flow
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState<{ src: PickedSource; ratio: Ratio; name: string } | null>(null);
  const [slideCost, setSlideCost] = useState<number | null>(null);
  // BYOK: null = still loading (don't flash the key form on every visit)
  const [keyMeta, setKeyMeta] = useState<KeyMeta | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/carousels", { cache: "no-store" });
      const body = await res.json();
      if (body.missing) setMissing(true);
      setRows((body.carousels ?? []) as CarouselRow[]);
    } catch {
      setRows([]);
    }
  }, []);
  useEffect(() => { queueMicrotask(() => void load()); }, [load]);
  useEffect(() => {
    queueMicrotask(() => {
      void fetch("/api/carousels/analyze")
        .then((r) => r.json())
        .then((b) => { if (typeof b.cost === "number") setSlideCost(b.cost); })
        .catch(() => {});
      void fetch("/api/carousels/key")
        .then((r) => r.json())
        .then((b) => setKeyMeta({ set: !!b.set, last4: b.last4 ?? null }))
        .catch(() => setKeyMeta({ set: false, last4: null }));
    });
  }, []);

  // Webhooks settle slides server-side (prod, instant) — the sweep SETTLES
  // in-flight sets from the list itself (batched /api/carousels/settle +
  // refetch), so bulk-fired sets fill in without being opened. It's the only
  // path on local dev, and the rescue for webhook misses whose retries died.
  const anyInFlight = (rows ?? []).some((c) => c.slides.some((sl) => sl.status === "generating"));
  useSettleSweep(anyInFlight, load);

  const sorted = useMemo(() => {
    const list = [...(rows ?? [])];
    if (sort === "Name") list.sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [rows, sort]);
  const sel = sorted.find((c) => c.id === selId) ?? null;

  // drop-12 selection: shift/⌘-click picks, ⌘A all, esc clears, Selbar zips
  const { picked, pick, all, none } = useRangeSelect(sorted.map((c) => c.id));
  const [zipBusy, setZipBusy] = useState(false);
  const [zipLabel, setZipLabel] = useState("");
  // THE lightbox preview: source photo first, then the finished slides
  const [lbCarId, setLbCarId] = useState<string | null>(null);
  const [lbItemId, setLbItemId] = useState<string | null>(null);
  const lbCar = sorted.find((c) => c.id === lbCarId) ?? null;
  const lbItems: LightboxItem[] = lbCar
    ? [
        { id: `src-${lbCar.id}`, url: lbCar.source_url, statusWord: "source" },
        ...doneSlides(lbCar.slides).map((s) => ({
          id: s.id, url: s.image_url, statusWord: recipeLabel(s.recipe).toLowerCase(),
        })),
      ]
    : [];
  const openPreview = (c: CarouselRow, itemId?: string) => {
    const done = doneSlides(c.slides);
    if (!done.length) return; // nothing rendered yet — the rail still selects
    setSelId(c.id); setConfirmDel(false); setDraft(null);
    setLbCarId(c.id);
    setLbItemId(itemId ?? done[0].id);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (lbItemId) return; // an open lightbox owns the keyboard
      const t = e.target as HTMLElement | null;
      if (t && ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a" && sorted.length) {
        e.preventDefault();
        all();
      } else if (e.key === "Escape" && picked.size) {
        none();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lbItemId, sorted.length, picked.size, all, none]);

  const pickedSets = sorted.filter((c) => picked.has(c.id));
  const pickedSlideCount = pickedSets.reduce((n, c) => n + doneSlides(c.slides).length, 0);
  const zipSelected = async () => {
    setZipBusy(true);
    try {
      const res = await exportCarouselsZip({
        carousels: pickedSets,
        onProgress: (at, label) => setZipLabel(`${label} · ${at}%`),
      });
      const skipped = pickedSets.length - res.sets;
      toast({
        kind: "ok",
        title: `Exported ${res.sets} set${res.sets === 1 ? "" : "s"}`,
        detail: skipped > 0
          ? `${res.files} slides in one zip — ${skipped} set${skipped === 1 ? "" : "s"} with nothing finished skipped`
          : `${res.files} slides in one zip`,
      });
      none();
    } catch (e) {
      toast({ title: "Export failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setZipBusy(false);
      setZipLabel("");
    }
  };
  const totalSlides = (rows ?? []).reduce((n, c) => n + doneSlides(c.slides).length, 0);
  const totalCredits = (rows ?? []).reduce(
    (n, c) => n + c.slides.reduce((m, s) => m + (s.status === "done" ? s.credit_cost : 0), 0), 0);

  const startCreate = () => { setDraft(null); setPicking(true); setSelId(null); setConfirmDel(false); };
  const pickedSource = (src: PickedSource) => {
    setPicking(false);
    setDraft({ src, ratio: "4:5", name: autoTitle({ prompt: src.name, url: src.url }) });
  };
  const create = async () => {
    if (!draft || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/carousels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceUrl: draft.src.url, ratio: draft.ratio, name: draft.name }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `create failed (${res.status})`);
      router.push(`/carousels/${body.carousel.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!sel) return;
    setBusy(true);
    try {
      await fetch("/api/carousels", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: sel.id }),
      });
      setSelId(null);
      setConfirmDel(false);
      await load();
    } finally {
      setBusy(false);
    }
  };

  // "≈" is honest again: this is what Atlas bills THEIR key, not our charge
  const costLabel = BILLING_MODE === "usd"
    ? `≈ ${fmtUsdFlat(estCarouselUsd(4))}`
    : slideCost != null ? `${slideCost * 4} cr` : "…";

  return (
    <>
      <main className="rs-main">
        <div className="rs-topbar">
          <span className="rs-crumb">Carousels</span>
          <span className="rs-spacer" />
          <span className="rs-cstat rs-mono">
            {(rows ?? []).length} carousel{(rows ?? []).length === 1 ? "" : "s"} · {totalSlides} slides ·{" "}
            {BILLING_MODE === "credits" ? `${totalCredits} credits` : fmtUsdFlat(estCarouselUsd(totalSlides))}
          </span>
          <SpendChip />
        </div>
        <div className="rs-secthead">
          <h2 className="rs-sectionhead">All carousels</h2>
          <span className="n rs-mono">{totalSlides} slides</span>
          <span className="f">
            {(["Recent", "Name"] as Sort[]).map((s) => (
              <Chip key={s} on={sort === s} onClick={() => setSort(s)}>{s}</Chip>
            ))}
            <Button onClick={startCreate}>New carousel</Button>
          </span>
        </div>
        <div className="rs-cbody">
          {missing ? (
            <div className="rs-hempty">
              <div className="t">Carousels needs its database tables</div>
              <div className="d">run supabase/phase-z2-carousels.sql in the Supabase SQL editor</div>
            </div>
          ) : rows === null ? (
            <div className="rs-hempty"><div className="t">Loading…</div></div>
          ) : rows.length === 0 && !draft ? (
            <div className="rs-hempty">
              <div className="t">No carousels yet</div>
              <div className="d">one photo in, four slides out — same person, same place, same moment</div>
            </div>
          ) : (
            <>
              {picked.size > 0 && (
                <Selbar
                  count={picked.size}
                  breakdown={`${pickedSlideCount} slide${pickedSlideCount === 1 ? "" : "s"}`}
                  onDone={none}
                >
                  <Button size="sm" variant="ghost" disabled={zipBusy || pickedSlideCount === 0} onClick={zipSelected}>
                    {zipBusy ? zipLabel || "Zipping…" : "Download (zip)"}
                  </Button>
                </Selbar>
              )}
              <div className="rs-clh">
                <span className="cvs">Set</span>
                <span className="m">Name</span>
                <span className="cost">Cost</span>
                <span className="when">When</span>
              </div>
              <div className="rs-clist">
                {sorted.map((c) => {
                  const done = doneSlides(c.slides);
                  const cost = c.slides.reduce((n, s) => n + (s.status === "done" ? s.credit_cost : 0), 0);
                  return (
                    <div
                      key={c.id}
                      className={`rs-crow ${selId === c.id ? "on" : ""} ${picked.has(c.id) ? "pk" : ""}`}
                      onClick={(e) => {
                        if (e.shiftKey || e.metaKey) { pick(c.id, e.shiftKey); return; }
                        openPreview(c);
                        if (!doneSlides(c.slides).length) { setSelId(c.id); setConfirmDel(false); setDraft(null); }
                      }}
                    >
                      <span
                        className={`pick ${picked.has(c.id) ? "on" : ""}`}
                        onClick={(e) => { e.stopPropagation(); pick(c.id, e.shiftKey); }}
                        title="Select"
                      >
                        {picked.has(c.id) ? "✓" : ""}
                      </span>
                      <span className="cvs">
                        {/* one slot per slide, in idx order — live state, not
                            just the done ones packed left */}
                        {[...c.slides].sort((a, b) => a.idx - b.idx).slice(0, 4).map((s) =>
                          s.status === "done" && s.image_url
                            ? <span key={s.id} onClick={(e) => { e.stopPropagation(); openPreview(c, s.id); }}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={thumbUrl(s.image_url, 200)} alt="" onError={thumbFallback} />
                              </span>
                            : <span
                                key={s.id}
                                className={s.status === "failed" ? "gap bad" : s.status === "generating" ? "gap rend" : "gap"}
                                title={s.status === "failed" ? (s.error ?? "failed") : s.status === "generating" ? "rendering…" : "queued"}
                              />,
                        )}
                        {Array.from({ length: Math.max(0, 4 - c.slides.length) }).map((_, i) => (
                          <span key={`pad-${i}`} className="gap" />
                        ))}
                      </span>
                      <span className="m">
                        <span className="nm">{c.name}</span>
                        <span className="sub rs-mono">
                          <span className="rt">{c.ratio}</span>
                          {(() => {
                            const failed = c.slides.filter((s) => s.status === "failed").length;
                            const live = c.slides.some((s) => s.status === "generating" || s.status === "wait");
                            return (
                              <span>
                                {live
                                  ? `rendering ${done.length} of 4`
                                  : done.length === 4 ? "4 slides" : `${done.length} of 4 slides`}
                                {failed > 0 && !live ? ` · ${failed} failed` : ""}
                              </span>
                            );
                          })()}
                        </span>
                      </span>
                      <span className="cost rs-mono">
                        {BILLING_MODE === "credits" ? `${cost} cr` : fmtUsdFlat(estCarouselUsd(done.length))}
                      </span>
                      <span className="when rs-mono">{ago(c.created_at)}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </main>

      <aside className="rs-inspector">
        <div className="rs-insp-body">
          {draft ? (
            <>
              <CreatePane
                draft={draft}
                onRatio={(ratio) => setDraft({ ...draft, ratio })}
                onName={(name) => setDraft({ ...draft, name })}
                onChangeSource={() => setPicking(true)}
              />
              {keyMeta !== null && !keyMeta.set && (
                <AtlasKeyPanel meta={keyMeta} onChange={setKeyMeta} />
              )}
            </>
          ) : sel ? (
            <SelectedPane c={sel} confirmDel={confirmDel} busy={busy}
              onOpen={() => router.push(`/carousels/${sel.id}`)}
              onPreview={(sid) => openPreview(sel, sid)} />
          ) : (
            <div className="rs-grouphead"><h4>Carousels</h4></div>
          )}
          {!draft && !sel && (
            <>
              <Hint>One photo becomes a four-slide set: a second later, side profile, looking back, different pose. Pick a source to start.</Hint>
              <AtlasKeyPanel meta={keyMeta} onChange={setKeyMeta} />
            </>
          )}
          {err && <div className="rs-hint bad">{err}</div>}
        </div>
        <div className="rs-insp-foot">
          {draft ? (
            <>
              <div className="rs-costline">
                <span className="n">4 slides{BILLING_MODE === "usd"
                  ? ` × ${fmtUsdFlat(CAROUSEL_SLIDE_USD)} on your Atlas key`
                  : slideCost != null ? ` × ${slideCost} cr` : ""}</span>
                <span className="sp" />
                <span className="v">{costLabel}</span>
              </div>
              <Button block onClick={create} disabled={busy || keyMeta?.set !== true}>
                {busy ? "Starting…" : "Generate carousel"}
              </Button>
              {keyMeta !== null && !keyMeta.set && (
                <BlockWhy>save your Atlas key first (form above)</BlockWhy>
              )}
            </>
          ) : sel ? (
            confirmDel ? (
              <div className="rs-conf">
                <b>Delete {sel.name}?</b>
                <span>The four slides go; the source photo stays wherever it lives.</span>
                <div className="two">
                  <Button variant="ghost" onClick={() => setConfirmDel(false)}>Keep</Button>
                  <Button variant="danger" onClick={remove} disabled={busy}>
                    {busy ? "Deleting…" : "Delete carousel"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="two">
                <Button variant="ghost" onClick={() => router.push(`/carousels/${sel.id}?export=1`)}>Export</Button>
                <Button variant="ghost" onClick={() => setConfirmDel(true)}>Delete…</Button>
              </div>
            )
          ) : (
            <Button block onClick={startCreate}>New carousel</Button>
          )}
        </div>
      </aside>

      {picking && (
        <MediaPanel onPick={pickedSource} onClose={() => setPicking(false)} />
      )}

      <MediaLightbox
        items={lbItems}
        openId={lbItemId}
        onOpen={setLbItemId}
        topLeft={(it) => it.statusWord ?? ""}
        topContext={lbCar?.name}
        extraKeys={(e) => {
          if (e.key.toLowerCase() === "o" && lbCar) {
            router.push(`/carousels/${lbCar.id}`);
            return true;
          }
          return false;
        }}
        keysLine="← → esc · o open set · d download"
      />
      <ToastHost />
    </>
  );
}

function CreatePane({ draft, onRatio, onName, onChangeSource }: {
  draft: { src: PickedSource; ratio: Ratio; name: string };
  onRatio: (r: Ratio) => void;
  onName: (n: string) => void;
  onChangeSource: () => void;
}) {
  return (
    <>
      <div className="rs-mhead">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <span className="rs-cover c34"><img src={thumbUrl(draft.src.url, 200)} alt="" onError={thumbFallback} /></span>
        <span className="m">
          <span className="h">{draft.name || "untitled"}</span>
          <span className="p">{draft.src.provenance}</span>
        </span>
      </div>
      <div style={{ marginTop: 8 }}>
        <Button variant="ghost" onClick={onChangeSource}>Change source</Button>
      </div>
      <div className="rs-grouphead"><h4>Shape</h4><span className="ln" /></div>
      <div className="rs-rats">
        {(Object.keys(RATIOS) as Ratio[]).map((r) => (
          <button key={r} type="button" className={`rs-rat ${draft.ratio === r ? "on" : ""}`}
            onClick={() => onRatio(r)}>
            <span className="bx"><i style={{
              width: r === "9:16" ? 16 : r === "3:4" ? 21 : 22,
              height: r === "4:5" ? 27 : 28,
            }} /></span>
            <span className="lb">{r}</span>
            <span className="sb">{RATIOS[r].w} × {RATIOS[r].h}</span>
            <span className="tag">{RATIOS[r].tag}</span>
          </button>
        ))}
      </div>
      <Hint><b>Chosen once, applied to all four.</b> A carousel with mixed shapes crops badly in the feed, so the shape belongs to the set. Fixed once the run starts.</Hint>
      <div className="rs-grouphead"><h4>Name</h4><span className="ln" /></div>
      <input value={draft.name} spellCheck={false} maxLength={60}
        onChange={(e) => onName(e.target.value)} />
      <Hint>Taken from the photo — rename any time. The name becomes the export filename prefix.</Hint>
      <div className="rs-grouphead"><h4>What you&apos;ll get</h4><span className="ln" /><span className="rs-tag">always four</span></div>
      <div className="rs-recipe">
        {RECIPES.map((r, i) => (
          <div key={r.key}>
            <span className="o rs-mono">{i + 1}</span>
            <span className="n">{r.label}</span>
            <span className="d">{r.desc}</span>
          </div>
        ))}
      </div>
      <Hint>The system reads the photo for about 30 seconds and writes an edit instruction for each of the four, then generates them together. Nothing to fill in.</Hint>
    </>
  );
}

function SelectedPane({ c, onOpen, onPreview }: {
  c: CarouselRow; confirmDel: boolean; busy: boolean; onOpen: () => void;
  onPreview: (slideId?: string) => void;
}) {
  const done = doneSlides(c.slides);
  const cost = c.slides.reduce((n, s) => n + (s.status === "done" ? s.credit_cost : 0), 0);
  return (
    <>
      <div className="rs-mhead">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <span className="rs-cover c34">{done[0]?.image_url && <img src={thumbUrl(done[0].image_url, 200)} alt="" onError={thumbFallback} />}</span>
        <span className="m">
          <span className="h">{c.name}</span>
          <span className="p rs-mono">{done.length === 4 ? "4 slides" : `${done.length} of 4`} · {c.ratio} · {ago(c.created_at)}</span>
        </span>
      </div>
      <div className="rs-stats3">
        <div><div className="k">Slides</div><div className="v rs-mono">{done.length}</div></div>
        <div><div className="k">Shape</div><div className="v rs-mono">{c.ratio}</div></div>
        <div><div className="k">Cost</div><div className="v rs-mono">{BILLING_MODE === "credits" ? `${cost} cr` : fmtUsdFlat(estCarouselUsd(done.length))}</div></div>
      </div>
      <div style={{ marginTop: 9 }}>
        <Button block onClick={onOpen}>Open</Button>
      </div>
      <div className="rs-grouphead"><h4>The set</h4><span className="ln" /></div>
      <div className={`rs-slides mini ${RATIOS[c.ratio].cls}`}>
        {[...c.slides].sort((a, b) => a.idx - b.idx).map((s) => (
          <div className="rs-slot" key={s.id}>
            <div
              className="rs-sl mini"
              style={s.status === "done" ? { cursor: "zoom-in" } : undefined}
              title={s.status === "done" ? "Preview" : undefined}
              onClick={() => { if (s.status === "done") onPreview(s.id); }}
            >
              <span className="rs-ord mini rs-mono">{s.idx}</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {s.image_url && s.status === "done" && <img src={thumbUrl(s.image_url, 200)} alt="" onError={thumbFallback} />}
            </div>
          </div>
        ))}
      </div>
      <Hint>Always the same four: a second later, side profile, looking back, different pose.</Hint>
      <div className="rs-grouphead"><h4>Source</h4><span className="ln" /></div>
      <div className="rs-srcrow">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <span className="rs-cover c22"><img src={thumbUrl(c.source_url, 64)} alt="" onError={thumbFallback} /></span>
        <span className="nm">{c.name}</span>
      </div>
      <Hint>Deleting a carousel deletes the four slides, never the source photo — and never anything saved to a Model or the Library.</Hint>
    </>
  );
}

type KeyMeta = { set: boolean; last4: string | null };

/** BYOK (Phase Z3): the user's Atlas Cloud key. The full key is sent exactly
 *  once (validated server-side against Atlas, stored encrypted) and never
 *  displayed again — only its last four characters come back. */
function AtlasKeyPanel({ meta, onChange }: {
  meta: KeyMeta | null;
  onChange: (m: KeyMeta) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmRm, setConfirmRm] = useState(false);
  if (meta === null) return null; // still loading — don't flash the form

  const save = async () => {
    setSaving(true);
    setErr(null);
    try {
      const res = await fetch("/api/carousels/key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: val.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(String(body.error ?? `could not save the key (${res.status})`));
        return;
      }
      onChange({ set: true, last4: body.last4 ?? null });
      setEditing(false);
      setVal("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/carousels/key", { method: "DELETE" });
      if (res.ok) {
        onChange({ set: false, last4: null });
        setConfirmRm(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const showForm = !meta.set || editing;
  return (
    <>
      <div className="rs-grouphead"><h4>Atlas key</h4><span className="ln" /></div>
      {showForm ? (
        <>
          <label className="rs-label">{meta.set ? "New key" : "Your Atlas Cloud API key"}</label>
          <input className="rs-input" type="password" value={val} spellCheck={false}
            placeholder="paste it here"
            onChange={(e) => { setVal(e.target.value); setErr(null); }}
            onKeyDown={(e) => { if (e.key === "Enter" && val.trim().length >= 8 && !saving) void save(); }} />
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <Button size="sm" onClick={save} disabled={saving || val.trim().length < 8}>
              {saving ? "Checking…" : "Save key"}
            </Button>
            {meta.set && (
              <Button size="sm" variant="ghost"
                onClick={() => { setEditing(false); setVal(""); setErr(null); }}>
                Cancel
              </Button>
            )}
          </div>
          {err && <div className="rs-hint bad">{err}</div>}
          <Hint>Carousels run on your own Atlas Cloud account — the app charges nothing for them.
            The key is checked with Atlas, stored encrypted, and shown only as its last four
            characters from here on.</Hint>
        </>
      ) : confirmRm ? (
        <div className="rs-conf">
          <b>Remove your Atlas key?</b>
          <span>Carousels stop working until a key is saved again. Nothing else is affected.</span>
          <div className="two">
            <Button variant="ghost" onClick={() => setConfirmRm(false)}>Keep</Button>
            <Button variant="danger" onClick={remove} disabled={saving}>
              {saving ? "Removing…" : "Remove key"}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="rs-costline">
            <span className="n rs-mono">ends in …{meta.last4 ?? "????"}</span>
            <span className="sp" />
            <span className="v">active</span>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Replace</Button>
            <Button size="sm" variant="quiet" onClick={() => setConfirmRm(true)}>Remove…</Button>
          </div>
          <Hint>Slides are billed by Atlas to this key — the app adds nothing on top.</Hint>
        </>
      )}
    </>
  );
}
