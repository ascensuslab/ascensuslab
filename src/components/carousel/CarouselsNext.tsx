"use client";
// /carousels — the saved list + the create flow (drop-11 carousel2-list /
// carousel2-create). Create = generate: pick a photo, pick a shape, one
// confirm. The composer auto-starts the run on arrival; nothing is charged
// until the four slides actually start (Addendum-11 §6).
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import MediaPanel, { type PickedSource } from "./MediaPanel";
import { Chip } from "@/components/ui/chips";
import Button from "@/components/ui/Button";
import { Hint } from "@/components/ui/fields";
import SpendChip from "@/components/costs/SpendChip";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { BILLING_MODE, estCarouselUsd, fmtUsd } from "@/lib/pricing";
import {
  autoTitle, doneSlides, isRatio, RATIOS, RECIPES, type CarouselRow, type Ratio,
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
    });
  }, []);

  const sorted = useMemo(() => {
    const list = [...(rows ?? [])];
    if (sort === "Name") list.sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [rows, sort]);
  const sel = sorted.find((c) => c.id === selId) ?? null;
  const totalSlides = (rows ?? []).reduce((n, c) => n + doneSlides(c.slides).length, 0);
  const totalCredits = (rows ?? []).reduce(
    (n, c) => n + c.slides.reduce((m, s) => m + (s.status === "done" ? s.credit_cost : 0), 0), 0);

  const startCreate = () => { setDraft(null); setPicking(true); setSelId(null); setConfirmDel(false); };
  const picked = (src: PickedSource) => {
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

  const costLabel = slideCost != null
    ? `${slideCost * 4} cr`
    : BILLING_MODE === "usd" ? `≈ ${fmtUsd(estCarouselUsd(4))}` : "…";

  return (
    <>
      <main className="rs-main">
        <div className="rs-topbar">
          <span className="rs-crumb">Carousels</span>
          <span className="rs-spacer" />
          <span className="rs-cstat rs-mono">
            {(rows ?? []).length} carousels · {totalSlides} slides ·{" "}
            {BILLING_MODE === "credits" ? `${totalCredits} credits` : fmtUsd(estCarouselUsd(totalSlides))}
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
                      className={`rs-crow ${selId === c.id ? "on" : ""}`}
                      onClick={() => { setSelId(c.id); setConfirmDel(false); setDraft(null); }}
                      onDoubleClick={() => router.push(`/carousels/${c.id}`)}
                    >
                      <span className="cvs">
                        {[0, 1, 2, 3].map((i) => done[i]
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <span key={i}><img src={thumbUrl(done[i].image_url as string, 64)} alt="" onError={thumbFallback} /></span>
                          : <span key={i} className="gap" />)}
                      </span>
                      <span className="m">
                        <span className="nm">{c.name}</span>
                        <span className="sub rs-mono">
                          <span className="rt">{c.ratio}</span>
                          <span>{done.length === 4 ? "4 slides" : `${done.length} of 4 slides`}</span>
                        </span>
                      </span>
                      <span className="cost rs-mono">
                        {BILLING_MODE === "credits" ? `${cost} cr` : fmtUsd(estCarouselUsd(done.length))}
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
            <CreatePane
              draft={draft}
              onRatio={(ratio) => setDraft({ ...draft, ratio })}
              onName={(name) => setDraft({ ...draft, name })}
              onChangeSource={() => setPicking(true)}
            />
          ) : sel ? (
            <SelectedPane c={sel} confirmDel={confirmDel} busy={busy}
              onOpen={() => router.push(`/carousels/${sel.id}`)} />
          ) : (
            <div className="rs-grouphead"><h4>Carousels</h4></div>
          )}
          {!draft && !sel && (
            <Hint>One photo becomes a four-slide set: a second later, side profile, looking back, different pose. Pick a source to start.</Hint>
          )}
          {err && <div className="rs-hint bad">{err}</div>}
        </div>
        <div className="rs-insp-foot">
          {draft ? (
            <>
              <div className="rs-costline">
                <span className="n">4 slides{slideCost != null ? ` × ${slideCost} cr` : ""}</span>
                <span className="sp" />
                <span className="v">{costLabel}</span>
              </div>
              <Button block onClick={create} disabled={busy}>
                {busy ? "Starting…" : `Generate carousel · ${costLabel}`}
              </Button>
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
        <MediaPanel onPick={picked} onClose={() => setPicking(false)} />
      )}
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

function SelectedPane({ c, onOpen }: {
  c: CarouselRow; confirmDel: boolean; busy: boolean; onOpen: () => void;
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
        <div><div className="k">Cost</div><div className="v rs-mono">{BILLING_MODE === "credits" ? `${cost} cr` : fmtUsd(estCarouselUsd(done.length))}</div></div>
      </div>
      <div style={{ marginTop: 9 }}>
        <Button block onClick={onOpen}>Open</Button>
      </div>
      <div className="rs-grouphead"><h4>The set</h4><span className="ln" /></div>
      <div className={`rs-slides mini ${RATIOS[c.ratio].cls}`}>
        {[...c.slides].sort((a, b) => a.idx - b.idx).map((s) => (
          <div className="rs-slot" key={s.id}>
            <div className="rs-sl mini">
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
