"use client";

// The run view `/history/<run>/<item>` (the old run address redirects here). One item per page: the item bar (Back,
// "History" › the id, "5 of 28", prev / next; the status, Copy id, Open workflow), the facts row (the character, the
// workflow + version, the date · start · length, Spent), the Steps sidebar (the one sidebar) and the main: the step's
// header and its two columns Went in | Came out (the typed blocks of run/runViewModel.ts). The page never scrolls; the
// sidebar and each column scroll inside. No retry button — the actions are Copy id and Open workflow. `/history/<run>`
// alone: a single-output run's one item, or a batch's run-level page (its outputs, each opening its item). The data is
// runs/useRunData (the rows under RLS, the API's nudge while it runs, Realtime) + each step's resolved fields
// (useStepInputs) + the model names.
// The output tiles and the Studio buttons are `prefetch={false}` (OP11, 2026-12-08): a batch of 100 items prefetched 180
// item pages on open. The crumbs and Back to /history stay prefetched (one page, often used).
// Phone: a pushed screen (usePushedStrip: back to History · the id mono · "5 of 28" · "Failed" red), the facts in three
// lines, Copy id + Open workflow as two 44 px buttons, then the steps as ONE accordion (one open at a time, the failed one
// first; tap the open one to close it), its parts stacked — Went in, Came out, and a paid step's Prompt after the error;
// the text boxes in full (no inner scroll).

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Lightbox, { type LbItem } from "@/components/lightbox/Lightbox";
import { usePushedStrip } from "@/components/shell/phoneSlots";
import { useIsPhone } from "@/lib/useIsPhone";
import VideoStill from "@/components/ui/VideoStill";
import { BlockView } from "@/components/history/run/Blocks";
import { StepLive } from "@/components/history/run/StepLive";
import { useSwapProgress } from "@/lib/useSwapProgress";
import { useAmbient } from "@/components/shell/Ambient";
import { lookUpName, useRunData, useStepInputs } from "@/components/runs/useRunData";
import { characterIdOf, jobCharacterName, jobOf } from "@/components/runs/runModel";
import { characterAvatar, fetchCharacters } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { runShortId } from "@/lib/displayIds";
import { OPEN_COPY, madeInTargetOf, studioTargetOfRun } from "@/components/studio/fromRow";
/** the sliders glyph (Do manually's) */
const STUDIO_ICON = "M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 4.5v5 M9 14.5v5";
import { arCss, ratioWord, shortDate, stillOf, tileFlex } from "@/components/history/historyModel";
import { listLeftAt, markReturn } from "@/lib/scrollPlace";
import {
  RV_COPY,
  RV_PHONE_COPY,
  defaultStep,
  groupKind,
  phoneParts,
  factsOf,
  itemFiles,
  itemOf,
  itemWord,
  modelIdsOf,
  runOutputs,
  stepColumns,
  stepRows,
  type Block,
} from "@/components/history/run/runViewModel";

const COPY_ICON = "M9 9h10v10H9z M5 15V5h10";
const TICK = "M5 12.5l4.5 4.5L19 7.5";
function Svg({ d, size, stroke = 2.2 }: { d: string; size: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** the ambient's still: what the step made, else the run's first output, else the item's first file (the clip) */
function ambientOf(cameOut: readonly Block[], outs: readonly { url: string | null }[], files: ReadonlyMap<string, unknown>): string | null {
  const still = (u: string) => thumbUrl(stillOf(u) ?? u, 400);
  for (const b of cameOut) if (b.type === "media" && b.files[0]) return still(b.files[0].url);
  const o = outs.find((x) => x.url);
  if (o?.url) return still(o.url);
  const f = [...files.keys()][0];
  return f ? still(f) : null;
}

/** the model names the page shows, looked up once (the routes' node shapes, cached) */
function useNames(ids: string[], base: Readonly<Record<string, string>>): Readonly<Record<string, string>> {
  const [, setTick] = useState(0);
  const want = ids.filter((id) => !base[id]).join(",");
  useEffect(() => {
    if (!want) return;
    let on = true;
    void Promise.all(want.split(",").map(lookUpName)).then(() => on && setTick((n) => n + 1));
    return () => {
      on = false;
    };
  }, [want]);
  return base;
}

/** the character (name + avatar) by id, from the shared list */
function useCharacter(id: string | null): { name: string; avatar: string | null } | null {
  const [got, setGot] = useState<{ id: string; v: { name: string; avatar: string | null } | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let on = true;
    fetchCharacters()
      .then((list) => {
        const c = list.find((x) => x.id === id);
        if (on) setGot({ id, v: c ? { name: c.name, avatar: characterAvatar(c) } : null });
      })
      .catch(() => on && setGot({ id, v: null }));
    return () => {
      on = false;
    };
  }, [id]);
  return id && got?.id === id ? got.v : null;
}

export default function RunView({ runId, item }: { runId: string; item: string | null }) {
  const router = useRouter();
  const d = useRunData(runId);
  const m = d.model;
  // the running steps' clock (useRunData ticks it each second while the run is live)
  const now = d.now;
  const names = useNames(useMemo(() => (m ? modelIdsOf(m) : []), [m]), d.names);
  const ref = m ? itemOf(m, item) : null;
  const it = ref?.it ?? null;
  // the running gpu steps' rows → the worker's live progress (GET /api/swap/status every 3 s while any runs)
  const gpuIds = useMemo(() => (it ? it.steps.filter((s) => s.kind === "gpu" && s.status === "running" && !!s.generationId).map((s) => s.generationId as string) : []), [it]);
  const swap = useSwapProgress(gpuIds);
  const steps = useMemo(() => (m && it ? stepRows(m, it, names, now, swap) : { rows: [], groups: [] }), [m, it, names, now, swap]);
  const keys = steps.groups.filter((g) => g.lead.mapIndex === null || g.lead.mapIndex === undefined).map((g) => g.key);
  const stamp = it ? it.steps.map((s) => s.status).join("") : "";
  const stepInputs = useStepInputs(it?.runId ?? null, keys, stamp);
  const files = useMemo(() => (it ? itemFiles(it) : new Map()), [it]);
  const job = useMemo(() => (it ? jobOf(it.steps) : null), [it]);
  const charId = m ? characterIdOf(it?.values ?? m.inputs, m.params) : null;
  const ch = useCharacter(charId);
  const charName = ch?.name ?? jobCharacterName(job);

  // the step shown: the failed one by default
  const [pick, setPick] = useState<{ seg: string | null; i: number } | null>(null);
  const sel = pick && pick.seg === (ref?.seg ?? null) ? pick.i : defaultStep(steps.rows);
  const g = steps.groups[sel] ?? null;
  const col = g && m ? stepColumns(g, { def: m.def, names, providers: d.providers, inputs: stepInputs[g.key] ?? null, files, now, groups: steps.groups }) : null;

  // Copy id → "Copied" for 1.4 s
  const [copied, setCopied] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (t.current) clearTimeout(t.current);
  }, []);
  const idText = ref?.id ?? runShortId(runId);
  const copy = () => {
    void navigator.clipboard?.writeText(idText).catch(() => {});
    setCopied(true);
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => setCopied(false), 1400);
  };

  // the media a finished step made → the lightbox
  const [lb, setLb] = useState<string | null>(null);
  const media: LbItem[] = useMemo(() => {
    const out: LbItem[] = [];
    if (!m) return out;
    for (const b of col?.cameOut ?? [])
      if (b.type === "media")
        for (const f of b.files) {
          const ar = f.video ? 9 / 16 : 3 / 4; // the shape is not stored on the step; the stage keeps the file's own
          out.push({
            key: f.url,
            url: f.url,
            video: f.video,
            ar,
            ratio: ratioWord(ar),
            id: idText,
            name: m.name,
            seconds: 0,
            sources: [],
            info: [
              { label: "Run", value: runShortId(m.id) },
              { label: "Date", value: shortDate(it?.startedAt ?? m.createdAt) },
              { label: "File", value: f.cap },
            ],
            file: { type: (f.url.split("?")[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toUpperCase() || (f.video ? "MP4" : "PNG"), bytes: null },
            link: null,
            facts: `${shortDate(it?.startedAt ?? m.createdAt)} · ${m.name}`,
            thumb: f.url,
          });
        }
    return out;
  }, [col, m, it, idText]);

  // Esc goes back to History (the Back button's tooltip), not while the lightbox is open or from a field
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || lb) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      router.push("/history");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, lb]);

  const outs = useMemo(() => (m && m.batch && !ref ? runOutputs(m) : []), [m, ref]);

  // ── the phone: a pushed screen (back · the id · "5 of 28" · "Failed"), the facts, Copy id / Open workflow, the steps
  //    as an accordion (one open at a time; the failed one open first) ──
  const phone = useIsPhone();
  const word0 = m ? itemWord(it ?? (m.status === "failed" ? { status: "failed" } : null)) : null;
  const posText = ref?.n !== null && ref?.n !== undefined ? RV_COPY.position(ref.n, ref.total) : undefined;
  const wWord = word0?.word ?? null;
  const wRed = !!word0?.red;
  const pushed = useMemo(
    () => (phone ? { title: idText, mono: true, back: "/history", meta: posText, ...(wWord ? { state: { word: wWord, tone: wRed ? ("red" as const) : ("mute" as const) } } : {}) } : null),
    [phone, idText, posText, wWord, wRed],
  );
  usePushedStrip(pushed);
  const [openStep, setOpenStep] = useState<{ seg: string | null; i: number | null } | null>(null);
  const openI = openStep && openStep.seg === (ref?.seg ?? null) ? openStep.i : defaultStep(steps.rows);
  const amb = ambientOf(col?.cameOut ?? [], outs, files);
  const [ambFixed, setAmbFixed] = useState<string | null>(null);
  if (amb && !ambFixed) setAmbFixed(amb);
  useAmbient(ambFixed);

  if (d.notFound || (m && !ref && !m.batch)) {
    return (
      <div className="rv-page">
        <div className="rv-empty">
          <b>{RV_COPY.notFound}</b>
          <Link href="/history">{RV_COPY.crumb}</Link>
        </div>
      </div>
    );
  }
  if (!m) {
    return (
      <div className="rv-page">
        <div className="rv-empty">
          <b>{d.error ?? RV_COPY.loading}</b>
        </div>
      </div>
    );
  }

  const facts = factsOf(m, it, now);
  const word = itemWord(it ?? (m.status === "failed" ? { status: "failed" } : null));
  // Open in the Studio — a finished item of the Image / Video / Carousel built-in, by its run (a batch's child: its own)
  // BP9 / ST1: a Blueprints try opens in Blueprints (every step as it was set), a Studio try in the Studio
  const bpOpen = it && it.status === "done"
    ? madeInTargetOf({ id: it.runId, model: typeof m.params.model === "string" ? m.params.model : null, params: { note: m.params.note ?? null, workflow: { runId: it.runId } } })
    : null;
  const studio = bpOpen ?? (it && it.status === "done" ? studioTargetOfRun({ id: it.runId, slug: m.ref, batch: false }) : null);
  const go = (seg: string | null) => seg && router.push(`/history/${m.id}/${seg}`);
  const lightbox = <Lightbox items={media} openKey={lb} onOpen={setLb} back="run" />;
  // KS1: Back and the crumb return to History where it was left — BK1: with the filters it had
  const backToList = (e: React.MouseEvent) => {
    const to = listLeftAt("/history");
    markReturn(to);
    // a click for a new tab or window, or the bare list: the link's own
    if (to === "/history" || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    router.push(to);
  };

  if (phone) {
    return (
      <div className="rvp-page" data-run-view={idText} data-phone>
        <div className="rvp-facts">
          <div className="l1">
            {ch?.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(ch.avatar, 64)} onError={thumbFallback} alt="" />
            ) : charName ? (
              <span className="av" aria-hidden />
            ) : null}
            <span className="n">{charName ?? ""}</span>
            {facts.spent && (
              <>
                <span className="k">{RV_PHONE_COPY.spent}</span>
                <span className="v num">{facts.spent}</span>
              </>
            )}
          </div>
          <div className="l2">
            {facts.workflow}
            {facts.version && <span className="v">{facts.version}</span>}
          </div>
          {facts.date && <div className="l3 num">{facts.date}</div>}
        </div>
        <div className="rvp-acts">
          <button type="button" className="rvp-ab" onClick={copy} data-rv="copy">
            <Svg d={copied ? TICK : COPY_ICON} size={16} stroke={1.8} />
            {copied ? RV_PHONE_COPY.copied : RV_PHONE_COPY.copyId}
          </button>
          <span />
        </div>
        {studio && (
          <div className="rvp-acts one">
            <Link prefetch={false} href={studio.href} className="rvp-ab" title={studio.hint} data-rv="studio">
              <Svg d={STUDIO_ICON} size={16} stroke={1.8} />
              {studio.label ?? OPEN_COPY.row}
            </Link>
          </div>
        )}
        {ref ? (
          <section aria-label={RV_COPY.steps} className="rvp-steps">
            <span className="lbl">{RV_PHONE_COPY.steps}</span>
            {steps.rows.map((r, i) => {
              const open = openI === i;
              const g2 = open ? steps.groups[i] : null;
              const c2 = g2 ? stepColumns(g2, { def: m.def, names, providers: d.providers, inputs: stepInputs[g2.key] ?? null, files, now, groups: steps.groups }) : null;
              return (
                <div key={r.key} className="rvp-stepw">
                  <button
                    type="button"
                    className={`rvp-step${open ? " on" : ""}${r.failed ? " failed" : ""}${r.dim ? " dim" : ""}`}
                    aria-expanded={open}
                    onClick={() => setOpenStep({ seg: ref.seg, i: open ? null : i })}
                    data-step={r.key}
                  >
                    <span className="n num">{r.n}</span>
                    <span className="tk">
                      <span className="t">{r.title}</span>
                      <span className="k">{r.kind}</span>
                    </span>
                    <StepLive live={r.live} />
                    <span className="tm num">{r.time}</span>
                    <span className="chev" aria-hidden>
                      <Svg d="M9 6l6 6-6 6" size={12} />
                    </span>
                  </button>
                  {c2 && (
                    <div className="rvp-panel">
                      {phoneParts(c2, groupKind(steps.groups, r.key)).map((part) => (
                        <div key={part.label} className="rvp-part">
                          <span className="pl">{part.label}</span>
                          {part.blocks.map((b, k) => (
                            <BlockView key={k} b={b} onMedia={setLb} phone />
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        ) : (
          <div className="rv-outs">
            {outs.map((o) => {
              const ar = o.video ? 9 / 16 : 3 / 4;
              return (
                <Link key={o.seg} prefetch={false} href={`/history/${m.id}/${o.seg}`} className={`rv-out ${o.state}`} style={{ flex: tileFlex(ar, 116), aspectRatio: arCss(ar) }} title={o.id} data-tile={o.id}>
                  {o.url &&
                    (o.video ? (
                      <VideoStill src={o.url} thumbWidth={200} hoverPlay={false} />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbUrl(o.url, 200)} onError={thumbFallback} alt="" loading="lazy" />
                    ))}
                  {o.state === "fail" && <span className="hh-failed">{RV_COPY.failed}</span>}
                </Link>
              );
            })}
            <div className="hh-fill" />
          </div>
        )}
        {lightbox}
      </div>
    );
  }

  return (
    <div className="rv-page" data-run-view={idText}>
      <div className="rv-bar">
        {/* KS1: Back and the crumb return to History where it was left */}
        <Link href="/history" className="rv-ib b30" title={RV_COPY.back} aria-label={RV_COPY.backLabel} data-rv="back" onClick={backToList}>
          <Svg d="M15 6l-6 6 6 6" size={14} />
        </Link>
        <span className="dv" aria-hidden />
        <Link href="/history" className="rv-crumb" onClick={backToList}>
          {RV_COPY.crumb}
        </Link>
        <span className="chev" aria-hidden>
          <Svg d="M9 6l6 6-6 6" size={10} />
        </span>
        <span className="id">{idText}</span>
        {ref?.n !== null && ref?.n !== undefined && <span className="pos">{RV_COPY.position(ref.n, ref.total)}</span>}
        {ref?.n !== null && ref?.n !== undefined && (
          <>
            <button type="button" className="rv-ib b28" aria-label={RV_COPY.prev} disabled={!ref.prevSeg} onClick={() => go(ref.prevSeg)} data-rv="prev">
              <Svg d="M15 6l-6 6 6 6" size={13} />
            </button>
            <button type="button" className="rv-ib b28" aria-label={RV_COPY.next} disabled={!ref.nextSeg} onClick={() => go(ref.nextSeg)} data-rv="next">
              <Svg d="M9 6l6 6-6 6" size={13} />
            </button>
          </>
        )}
        <span className="sp" />
        {word && <span className={`st${word.red ? " red" : ""}`}>{word.word}</span>}
        <button type="button" className="rv-tb" onClick={copy} data-rv="copy">
          <Svg d={copied ? TICK : COPY_ICON} size={13} stroke={1.8} />
          {copied ? RV_COPY.copied : RV_COPY.copyId}
        </button>
        {studio && (
          <Link prefetch={false} href={studio.href} className="rv-tb" title={studio.hint} data-rv="studio">
            <Svg d={STUDIO_ICON} size={14} stroke={1.8} />
            {studio.label ?? OPEN_COPY.row}
          </Link>
        )}
      </div>

      <div className="rv-facts">
        {charName && (
          <div className="c ch">
            {ch?.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(ch.avatar, 64)} onError={thumbFallback} alt="" />
            ) : (
              <span className="av" aria-hidden />
            )}
            <span>{charName}</span>
          </div>
        )}
        <div className="c wf">
          {facts.workflow}
          {facts.version && <span className="v">{facts.version}</span>}
        </div>
        {facts.date && <div className="c dt">{facts.date}</div>}
        <span className="sp" />
        {facts.spent && (
          <div className="c spent">
            <span className="k">{RV_COPY.spent}</span>
            <span className="v">{facts.spent}</span>
          </div>
        )}
      </div>

      {ref ? (
        <>
          <aside className="rv-steps" aria-label={RV_COPY.steps}>
            <span className="lbl">{RV_COPY.steps}</span>
            {steps.rows.map((r, i) => (
              <button
                key={r.key}
                type="button"
                className={`rv-step${i === sel ? " on" : ""}${r.failed ? " failed" : ""}${r.dim ? " dim" : ""}`}
                onClick={() => setPick({ seg: ref.seg, i })}
                data-step={r.key}
              >
                <span className="n">{r.n}</span>
                <span className="tk">
                  <span className="t">{r.title}</span>
                  <span className="k">{r.kind}</span>
                </span>
                <StepLive live={r.live} />
                <span className="tm">{r.time}</span>
              </button>
            ))}
          </aside>
          <main className="rv-main">
            {col && (
              <>
                <div className="rv-sh">
                  <span className="t">{col.title}</span>
                  <span className="k">{col.kind}</span>
                  <span className="sp" />
                  <span className="m">{col.meta}</span>
                </div>
                <div className="rv-cols">
                  <section aria-label={RV_COPY.wentIn} className="rv-col in">
                    <span className="lbl">{RV_COPY.wentIn}</span>
                    {col.wentIn.map((b, i) => (
                      <BlockView key={i} b={b} />
                    ))}
                  </section>
                  <section aria-label={RV_COPY.cameOut} className="rv-col out">
                    <span className="lbl">{RV_COPY.cameOut}</span>
                    {col.cameOut.map((b, i) => (
                      <BlockView key={i} b={b} onMedia={setLb} />
                    ))}
                  </section>
                </div>
              </>
            )}
          </main>
        </>
      ) : (
        <main className="rv-main wide">
          <div className="rv-sh">
            <span className="t">{RV_COPY.outputs}</span>
            <span className="k num">{outs.length}</span>
          </div>
          <div className="rv-outs">
            {outs.map((o) => {
              const ar = o.video ? 9 / 16 : 3 / 4;
              return (
                <Link key={o.seg} prefetch={false} href={`/history/${m.id}/${o.seg}`} className={`rv-out ${o.state}`} style={{ flex: tileFlex(ar), aspectRatio: arCss(ar) }} title={o.id} data-tile={o.id}>
                  {o.url &&
                    (o.video ? (
                      <VideoStill src={o.url} thumbWidth={200} hoverPlay={false} />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbUrl(o.url, 200)} onError={thumbFallback} alt="" loading="lazy" />
                    ))}
                  {o.state === "fail" && <span className="hh-failed">{RV_COPY.failed}</span>}
                </Link>
              );
            })}
            <div className="hh-fill" />
          </div>
        </main>
      )}
      {lightbox}
    </div>
  );
}
