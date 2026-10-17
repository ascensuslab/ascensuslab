"use client";

// An opened review, full width (Hairline A1, 2026-10-12 — round 7 CHANGES §5 "Shared review frame" + the templates of §5
// / §6; the phone package CHANGES §3). /reviews/[id] (R2, 2026-10-17 — was /agent/reviews/[id], which redirects here):
//   the review bar (Back · "Reviews" › · the title · the state word — with the run id once queued / done), the settings
//   strip (for whom, the template's own cells, the one primary at the right end: count + price, never a zero), the
//   board by decision (or Custom's rows). Marks save as they are made (optimistic, src/lib/reviews/client.ts); the
//   primary locks: a Plan's Queue starts ONE run (D16: no confirm — the button carries the count and the price), the
//   others Send. Results' direct actions: Download (a zip of the picks, named in order) · Make carousels · Upscale · Redo
//   the rest — the paid three open the Run popover with the price (D15: useRunSheet's hand-off → the editor's popover).
// Phone: the pushed strip (Back · title · More settings on a Plan), the settings row that scrolls sideways, the state
// line, the decision segments (one column at a time), the ActionBar; the tab bar hidden.
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Lightbox, { type LbItem } from "@/components/lightbox/Lightbox";
import { openLibrary } from "@/components/library";
import ActionBar from "@/components/shell/ActionBar";
import Segmented from "@/components/shell/Segmented";
import { useHideTabBar, usePushedStrip } from "@/components/shell/phoneSlots";
import { toast } from "@/components/ui/feedback";
import { runSheet } from "@/components/run/useRunSheet";
import { Icon, isVideo } from "@/components/reviews/parts";
import { namesOf, REVIEWS_HREF, runOf } from "@/components/reviews/Cards";
import { CompareBoard, CustomList, PlanBoard, ResultsBoard, SourcesBoard, segmentsOf, type TemplateProps } from "@/components/reviews/templates";
import { useReview, EMPTY_NAMES } from "@/lib/reviews/client";
import { useIsPhone } from "@/lib/useIsPhone";
import { useAmbient } from "@/components/shell/Ambient";
import { zipFiles } from "@/lib/zip";
import { fetchWardrobe } from "@/lib/wardrobe";
import {
  capFit,
  clock,
  columnOf,
  countsOf,
  pressYesNo,
  sourcesCountLine,
  viewsWord,
  fieldsNow,
  firstName,
  isLocked,
  primaryOf,
  RANK_INSTRUCTION,
  RESULTS_ACTIONS,
  resultsMeta,
  REVIEW_COPY,
  shortRun,
  spent,
  splitLabel,
  stateWord,
  type DecisionColumnKey,
} from "@/lib/reviews/logic";
import type { CompareItem, CustomItem, ItemDecision, PlanItem, ResultsItem, ReviewRow, SourcesItem } from "@/lib/reviews/types";
import type { ReviewNamesMap } from "@/lib/reviews/store";
import { fmtUsdFlat } from "@/lib/pricing";

/** "auto" → "Auto" (the strip draws a value capitalised: "Length Auto") */
const capFirst = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const ext = (u: string) => (u.split("?")[0].split("#")[0].split(".").pop() ?? "").toLowerCase();

/** every media of a review the lightbox can open (the page's order), by the key the cards pass */
function lightboxItems(r: ReviewRow, name: string): LbItem[] {
  const out: LbItem[] = [];
  const add = (key: string, url: string | null | undefined, id: string, poster?: string, seconds?: number, more: Partial<LbItem> = {}) => {
    if (!url) return;
    const video = isVideo(url);
    out.push({ key, url, video, ar: 9 / 16, ratio: "9:16", id, name, seconds: seconds ?? 0, sources: [], info: [], file: { type: (ext(url) || (video ? "mp4" : "png")).toUpperCase() }, poster, thumb: poster ?? null, ...more });
  };
  if (r.kind === "plan") for (const it of r.items as PlanItem[]) add(`${it.key}:source`, it.source.url, splitLabel(it.label).id, it.source.poster, it.source.seconds);
  // U10: a Sources reel opens in the review variant — its handle as the name, its label as the panel's first row
  if (r.kind === "sources") {
    for (const it of r.items as SourcesItem[]) {
      const handle = it.source.handle ? (it.source.handle.startsWith("@") ? it.source.handle : `@${it.source.handle}`) : name;
      const info = [
        ...(it.source.platform ? [{ label: "Platform", value: capFirst(it.source.platform) }] : []),
        ...(it.source.views != null && it.source.views !== "" ? [{ label: "Views", value: viewsWord(it.source.views) }] : []),
        ...(clock(it.source.seconds) ? [{ label: "Length", value: clock(it.source.seconds)! }] : []),
      ];
      add(`${it.key}:source`, it.source.url, splitLabel(it.label).id, it.source.poster, it.source.seconds, { name: handle, sub: it.label, info });
    }
  }
  if (r.kind === "results") for (const it of r.items as ResultsItem[]) for (const o of it.outputs) if (o.status === "done") add(o.id, o.url, o.id, o.poster);
  if (r.kind === "custom") {
    for (const it of r.items as CustomItem[]) {
      // R1: a mark item's pair opens too, before its media (the card's order: the source, then the result)
      if (it.pair) add(`${it.key}:pair`, it.pair.url, splitLabel(it.label).id, it.pair.poster, undefined, { sub: it.pair.label ?? "Source" });
      if (it.media) add(`${it.key}:source`, it.media.url, splitLabel(it.label).id, it.media.poster, it.media.seconds, it.meta ? { sub: it.meta } : {});
    }
  }
  return out;
}

/** the frame's "for whom" cell + the template's own cells (desktop strip and phone row alike) */
function SettingsCells({ r, names, locked, setting, phone }: { r: ReviewRow; names: ReviewNamesMap; locked: boolean; setting: (k: string, v: string | number | boolean) => void; phone: boolean }) {
  const n = namesOf(r, names);
  const first = firstName(n.character) || n.character || "";
  const what = r.model ?? n.workflow ?? null;
  const avatar = n.avatar ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={n.avatar} alt="" />
  ) : (
    <span className="ph" />
  );
  const cells: React.ReactNode[] = [];
  if (r.kind === "sources") {
    const handle = (r.items as SourcesItem[]).find((it) => it.source.handle)?.source.handle;
    cells.push(<div key="who" className="rv-cell who">{avatar}<b>{first ? `For ${first}` : ""}</b></div>);
    cells.push(
      <div key="origin" className={`rv-cell${phone ? "" : " plain"}`}>
        <span role="img" aria-label="Instagram" style={{ display: "flex" }}>{Icon.insta(16, 1.8)}</span>
        {handle && <b style={{ fontSize: 13, fontWeight: 500 }}>{handle.startsWith("@") ? handle : `@${handle}`}</b>}
        <span className="l">{`${r.items.length} reels`}</span>
      </div>,
    );
    return <>{cells}</>;
  }
  if (r.kind === "results") {
    const m = resultsMeta(r);
    const tail = [what, `${m.finished} ${m.video ? "clips" : "pictures"}`, m.spent ? spent(m.spent) : null].filter(Boolean).join(" · ");
    cells.push(<div key="who" className="rv-cell who">{avatar}<b>{first}</b><span className="l ag-tnum">{`· ${tail}`}</span></div>);
    return <>{cells}</>;
  }
  cells.push(<div key="who" className="rv-cell who">{avatar}<b>{first}</b>{r.kind !== "custom" && what && <span className="l">{`· ${what}`}</span>}</div>);
  if (r.kind === "compare") {
    const it = (r.items as CompareItem[])[0];
    const b = it ? it.before.id.split("/")[0] : "";
    const a = it ? it.after.id.split("/")[0] : "";
    if (b || a) {
      cells.push(
        <div key="runs" className="rv-cell runs">
          <span className="l">Before</span><span className="ag-mono">{b}</span><span className="arr">→</span><span className="l">After</span><span className="ag-mono">{a}</span>
        </div>,
      );
    }
    return <>{cells}</>;
  }
  if (r.kind === "custom") {
    const inst = r.settings.fields?.find((f) => f.key === "instruction")?.value;
    const all = (r.items as CustomItem[]).every((x) => x.choice === "rank");
    const text = typeof inst === "string" && inst ? inst : all ? RANK_INSTRUCTION : "";
    if (text) cells.push(<div key="inst" className="rv-cell inst">{text}</div>);
    return <>{cells}</>;
  }
  // a plan: its fields (seg = a segmented control the user may change; value / text = plain)
  for (const f of fieldsNow(r.settings.fields, r.decisions)) {
    if (f.key === "spent_usd" || f.key === "instruction") continue;
    cells.push(
      <div key={f.key} className="rv-cell">
        <span className="l">{f.label}</span>
        {f.kind === "seg" && f.options ? (
          <span className="rv-seg" role="radiogroup" aria-label={f.label} style={phone ? { height: 32 } : undefined}>
            {f.options.map((o) => (
              <button key={String(o)} type="button" role="radio" aria-checked={o === f.value} style={phone ? { padding: "0 12px", fontSize: 13 } : undefined}
                onClick={() => !locked && o !== f.value && setting(f.key, o)}>
                {String(o)}
              </button>
            ))}
          </span>
        ) : (
          <span className="v">{typeof f.value === "boolean" ? (f.value ? "On" : "Off") : capFirst(String(f.value))}</span>
        )}
      </div>,
    );
  }
  if (!phone) cells.push(<div key="more" className="rv-cell more plain"><button type="button" className="rv-icon" title={REVIEW_COPY.more} aria-label={REVIEW_COPY.more}>{Icon.dots(16)}</button></div>);
  return <>{cells}</>;
}

export default function ReviewPage({ id }: { id: string }) {
  const phone = useIsPhone();
  const router = useRouter();
  // Back, "Reviews" and Esc go to the board (R2: /reviews — the Agent tab's Thread, and its ?from=thread, went)
  const backHref = REVIEWS_HREF;
  const onError = useCallback((words: string) => toast({ title: "Not saved", detail: words }), []);
  const h = useReview(id, onError);
  const r = h.data?.review ?? null;
  const names = h.data?.names ?? EMPTY_NAMES;
  const [col, setCol] = useState<DecisionColumnKey>("todo");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [acts, setActs] = useState(false);
  const [extraOutfits, setExtraOutfits] = useState<Record<string, { url: string; name: string }>>({});
  useHideTabBar(true);

  // the ambient: the review's first still (CHANGES §5 "Ambient": the template's own still)
  const amb = r ? firstStill(r) : null;
  useAmbient(amb);

  // Esc = Back ("Back (esc)"; the prototype has no handler — the app does), unless a layer is open
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || openKey || document.querySelector("[data-library-host] *")) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      router.push(backHref);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [router, backHref, openKey]);

  // a Library pick the agent did not offer: its picture, looked up once in the wardrobe
  const missing = useMemo(() => {
    if (!r || r.kind !== "plan") return [];
    const offered = new Set((r.items as PlanItem[]).flatMap((it) => [...(it.outfit ? [it.outfit.id] : []), ...(it.outfit_alternatives ?? []).map((o) => o.id)]));
    return Object.values(r.decisions.items ?? {}).map((d) => d.outfit).filter((x): x is string => !!x && !offered.has(x) && !extraOutfits[x]);
  }, [r, extraOutfits]);
  useEffect(() => {
    if (!missing.length) return;
    void fetchWardrobe("outfit").then((all) => {
      const found: Record<string, { url: string; name: string }> = {};
      for (const w of all) if (missing.includes(w.id)) found[w.id] = { url: w.url, name: w.name ?? w.id };
      if (Object.keys(found).length) setExtraOutfits((m) => ({ ...m, ...found }));
    }).catch(() => undefined);
  }, [missing]);

  const pushed = useMemo(
    () =>
      r
        ? {
            title: r.title,
            back: backHref,
            actions:
              r.kind === "plan" ? (
                <button type="button" className="hl-picon" title={REVIEW_COPY.more} aria-label={REVIEW_COPY.more} style={{ width: 44, height: 44, border: 0, background: "transparent", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--m-ink)" }}>
                  {Icon.dots(20, 3)}
                </button>
              ) : undefined,
          }
        : { title: "", back: backHref },
    [r, backHref],
  );
  usePushedStrip(phone ? pushed : null);

  if (h.notFound) {
    return <div className="rv-root"><div className="ag-empty" style={{ top: 0, bottom: 0 }}><div className="in"><p>No such review.</p><Link href={REVIEWS_HREF} className="ag-outline">{REVIEW_COPY.crumb}</Link></div></div></div>;
  }
  if (!r) return <div className="rv-root" data-review-loading />;

  const locked = isLocked(r);
  const prim = primaryOf(r);
  const n = namesOf(r, names);
  const run = runOf(r, names);
  const runId = r.run_ids[0] ? shortRun(r.run_ids[0]) : null;
  const word = stateWord(r);
  const progress = r.status === "queued" && run && run.items ? `${run.itemsDone} of ${run.items} finished` : null;
  const fit = r.kind === "plan" ? capFit(r.items as PlanItem[], r.decisions, r.settings.budget_cap_usd) : null;
  const overCap = !locked && fit?.over && r.settings.budget_cap_usd != null ? REVIEW_COPY.overCap(fmtUsdFlat(r.settings.budget_cap_usd)) : null;

  const onPrimary = () => {
    if (!prim.live || h.busy) return;
    void (r.kind === "plan" ? h.queue() : h.send());
  };
  const tp: TemplateProps = {
    r,
    locked,
    phone,
    col,
    setCol,
    mark: (items: Record<string, ItemDecision | null>) => !locked && h.mark(items),
    openBig: (key) => setOpenKey(key),
    pickOutfit: (it) => {
      const d = r.decisions.items?.[it.key] ?? {};
      const cur = d.keep_own_clothes ? null : (d.outfit ?? (it.keep_own_clothes ? null : (it.outfit?.id ?? null)));
      openLibrary({
        for: splitLabel(it.label).place || it.label,
        current: cur,
        onPick: (item) => {
          if (item) {
            setExtraOutfits((m) => ({ ...m, [item.id]: { url: item.url, name: item.name ?? item.id } }));
            h.mark({ [it.key]: { ...d, outfit: item.id, keep_own_clothes: false } });
          } else h.mark({ [it.key]: { ...d, outfit: null, keep_own_clothes: true } });
        },
      });
    },
    extraOutfits,
  };

  // ── Results' direct actions (CHANGES §6; D15: the paid ones open the Run popover with the price) ──
  const picks = r.kind === "results" ? (r.items as ResultsItem[]).flatMap((it) => it.outputs.filter((o) => o.status === "done" && columnOf("results", r.decisions.items?.[o.id]) === "yes").map((o) => ({ it, o }))) : [];
  const rest = r.kind === "results" ? (r.items as ResultsItem[]).filter((it) => !it.outputs.some((o) => o.status === "done" && columnOf("results", r.decisions.items?.[o.id]) === "yes")) : [];
  const none = () => toast({ title: "Nothing is picked yet", detail: "Pick the outputs first." });
  const action = (a: (typeof RESULTS_ACTIONS)[number]) => {
    setActs(false);
    if (a === "Download") {
      if (!picks.length) return none();
      void zipFiles(
        picks.map(({ o }, i) => ({ url: o.url!, name: `${String(i + 1).padStart(3, "0")}_${o.id.replace(/\//g, "_")}.${ext(o.url!) || "mp4"}` })),
        `${r.title.replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "picks"}`,
      ).catch((e: unknown) => toast({ title: "Could not download", detail: e instanceof Error ? e.message : String(e) }));
      return;
    }
    if (a === "Make carousels") {
      if (!picks.length) return none();
      runSheet.open({ workflow: "builtin:carousel", items: picks.map(({ o }) => ({ photo: o.url })), source: "run" });
      return;
    }
    if (a === "Upscale") {
      if (!picks.length) return none();
      runSheet.open({ workflow: "builtin:upscale", items: picks.map(({ o }) => ({ source: o.url })), source: "run" });
      return;
    }
    // Redo the rest: the sources with no pick, again through the review's own workflow
    if (!rest.length) return toast({ kind: "ok", title: "Nothing to redo", detail: "Every source has a pick." });
    runSheet.open({ workflow: r.workflow_id ?? "builtin:video", items: rest.map((it) => ({ clip: it.source.url, photo: it.source.url })), source: "run" });
  };

  const characterName = firstName(n.character) || n.character || "";
  const board =
    r.kind === "plan" ? <PlanBoard {...tp} /> :
    r.kind === "sources" ? <SourcesBoard {...tp} characterName={characterName} /> :
    r.kind === "results" ? <ResultsBoard {...tp} /> :
    r.kind === "compare" ? <CompareBoard {...tp} /> : <CustomList {...tp} />;
  const lbItems = lightboxItems(r, r.model ?? n.workflow ?? "");
  // U10: a Sources reel's lightbox picks it (Space, the top bar, the panel, the phone's action bar) through the same marks
  const keyOf = (lbKey: string) => lbKey.replace(/:source$/, "");
  const pick =
    r.kind === "sources"
      ? {
          picked: (k: string) => columnOf("sources", r.decisions.items?.[keyOf(k)]) === "yes",
          toggle: (k: string) => {
            if (locked) return;
            const key = keyOf(k);
            h.mark({ [key]: pressYesNo("sources", r.decisions.items?.[key], "yes") });
          },
          locked,
        }
      : undefined;
  const lightbox =
    openKey && lbItems.some((x) => x.key === openKey) ? (
      <Lightbox items={lbItems} openKey={openKey} onOpen={setOpenKey} variant={pick ? "review" : "feed"} pick={pick} />
    ) : null;
  const counts = countsOf(r);
  const pickLine = r.kind === "sources" ? sourcesCountLine(counts.yes, counts.total) : "";
  const stateNode = (
    <>
      {word}
      {runId && (r.status === "queued" || r.status === "done") && r.kind === "plan" && <> · run <span className="ag-mono">{runId}</span></>}
      {progress && <span style={{ fontWeight: 500, color: "var(--m-mute)" }}>{` · ${progress}`}</span>}
    </>
  );

  if (phone) {
    const segs = segmentsOf(r);
    return (
      <div className="rv-root" data-review-page={r.id} data-kind={r.kind} data-state={r.status}>
        <div className="rv-pset"><SettingsCells r={r} names={names} locked={locked} setting={h.setting} phone /></div>
        <div className="rv-pstate">{stateNode}{overCap && <span className="warn">{overCap}</span>}{pickLine && <span className="cnt ag-tnum" data-pick-count>{pickLine}</span>}</div>
        {segs.length > 0 && (
          <div className="rv-psegs">
            <Segmented label={REVIEW_COPY.decisionGroup} size={36} fill value={col} onChange={(k) => setCol(k as DecisionColumnKey)} items={segs.map((s) => ({ key: s.key, label: s.label, count: s.count || undefined }))} />
          </div>
        )}
        <div className={`rv-pcontent${r.kind === "custom" ? " custom" : ""}`} aria-label={segs.find((s) => s.key === col)?.label}>{board}</div>
        <ActionBar
          primary={{ verb: prim.label, disabled: !prim.live || h.busy, onClick: onPrimary }}
          secondary={r.kind === "results" ? { label: "More actions", icon: Icon.dots(20, 3), onClick: () => setActs((o) => !o) } : undefined}
        />
        {acts && r.kind === "results" &&
          createPortal(
            <>
              <button type="button" className="ag-scrim" aria-label="Close the menu" onClick={() => setActs(false)} />
              <section className="ag-menu hl-pop" aria-label="Actions" style={{ left: 16, bottom: 88, width: 300, padding: 12 }}>
                {RESULTS_ACTIONS.map((a) => (
                  <button key={a} type="button" style={{ height: 44, fontSize: 15 }} onClick={() => action(a)}>
                    <span style={{ flex: 1 }}>{a}</span>{a === "Download" && <span style={{ color: "var(--m-mute)", display: "flex" }}>{Icon.download(16)}</span>}
                  </button>
                ))}
              </section>
            </>,
            document.body,
          )}
        {lightbox}
      </div>
    );
  }

  return (
    <div className="rv-root" data-review-page={r.id} data-kind={r.kind} data-state={r.status}>
      <div className="rv-bar">
        <Link href={backHref} className="rv-back" title={REVIEW_COPY.backTitle} aria-label={REVIEW_COPY.back}>{Icon.chevL(14, 2.2)}</Link>
        <span className="ag-div" />
        <Link href={REVIEWS_HREF} className="rv-crumb">{REVIEW_COPY.crumb}</Link>
        <span className="chev">{Icon.chevR(10, 2.2)}</span>
        <span className="ttl">{r.title}</span>
        <span className="state" data-state-word>{stateNode}</span>
      </div>
      <div className="rv-set">
        <SettingsCells r={r} names={names} locked={locked} setting={h.setting} phone={false} />
        <span className="rv-spacer" />
        {overCap && <div className="rv-cell warn" data-over-cap>{overCap}</div>}
        {pickLine && <div className="rv-cell cnt plain ag-tnum" data-pick-count>{pickLine}</div>}
        {r.kind === "results" && (
          <div className="rv-cell acts">
            {RESULTS_ACTIONS.map((a) => (
              <button key={a} type="button" className="rv-act" onClick={() => action(a)} data-action={a}>
                {a === "Download" && Icon.download(13)}{a}
              </button>
            ))}
          </div>
        )}
        <div className={`rv-cell pri${r.kind === "results" ? " left" : ""}`}>
          <button type="button" className={`rv-primary${prim.live && !h.busy ? "" : " off"}`} onClick={onPrimary} data-primary aria-disabled={!prim.live}>
            {prim.label}
          </button>
        </div>
      </div>
      {board}
      {lightbox}
    </div>
  );
}

/** the first still of a review (the ambient) */
function firstStill(r: ReviewRow): string | null {
  const it = r.items[0] as unknown as Record<string, unknown> | undefined;
  if (!it) return null;
  const src = (it.source ?? it.media ?? it.before) as { poster?: string; url?: string } | undefined;
  const u = src?.poster ?? src?.url ?? null;
  return u && !isVideo(u) ? u : null;
}
