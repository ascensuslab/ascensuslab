"use client";

// The run view `/runs/<id>` (slice U3, 2026-10-07 — the designer's handoff design/handoff-workflows-2026-10-07/
// CHANGES.md "Run view `/runs/<id>`" + `Run View.dc.html` 2c / 2d): ONE view for every workflow — it takes over the
// batch monitor's role (WanMonitor / SwapMonitor / UpscaleMonitor / CarouselMonitor fold into it once Daniel retires
// them). The four states: running · done · one run (one row; the rail opens on the item) · failed before anything
// ran (the --bad-soft banner "Nothing ran · nothing charged" + the reason verbatim, "Costs › Keys" when the reason is
// about a key, "Retry all n"). Desktop: the header, the aggregate `.st-magg`, the rows scroll in their own box (the
// page does not), the rail on the right (the run, or a clicked item — the same row / Esc / "← Run" goes back).
// Phone: the rows as cards, the shared-inputs card, Download | Retry pinned; an item opens as a sheet.
// Every manual run goes through the Run sheet (useRunSheet — "the ONLY manual runner"): Run again, Retry n failed,
// an item's Run again / Retry / Reuse open it prefilled; nothing here starts a paid job by itself. Cancel run =
// cancelRun after a confirm that says what the engine will do; Continue (a run paused by "stop after") =
// continueRun. The data: useRunData (the rows under RLS + the API's nudge + Realtime).

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import SpendChip from "@/components/costs/SpendChip";
import MediaLightbox, { type LightboxItem } from "@/components/ui/MediaLightbox";
import { toast } from "@/components/ui/feedback";
import { confirm } from "@/components/ui/Dialog";
import Button from "@/components/ui/Button";
import RunHeader from "@/components/runs/RunHeader";
import RunRows, { type RowCtx } from "@/components/runs/RunRows";
import RunRail, { type RailInfo } from "@/components/runs/RunRail";
import ItemDetail from "@/components/runs/ItemDetail";
import { useRunData } from "@/components/runs/useRunData";
import {
  characterIdOf,
  countWords,
  countsOf,
  etaSec,
  itemId,
  jobCharacterName,
  jobOf,
  jobOutfit,
  leftWords,
  nothingRan,
  nounOf,
  outputOf,
  outputsOf,
  perItemKey,
  presetValuesOf,
  runIsLive,
  runReason,
  sheetValuesFor,
  shortRunId,
  whoLine,
  type RunItem,
  type RunModel,
} from "@/components/runs/runModel";
import { batchAvatarUrl, useBatchCharacter } from "@/components/bulk/useBatchCharacter";
import { useRunSheet } from "@/components/run/useRunSheet";
import { cancelRun, continueRun, savePreset } from "@/lib/workflows/client";
import { zipFiles } from "@/lib/zip";
import { useIsPhone } from "@/lib/useIsPhone";

const extOf = (url: string) => (url.split("?")[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? "bin").toLowerCase();

function SavePresetDialog({ m, characterId, onClose }: { m: RunModel; characterId: string | null; onClose: () => void }) {
  const p = presetValuesOf(m);
  const [name, setName] = useState(`${m.name} · ${shortRunId(m.id)}`);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const save = async () => {
    if (!m.ref || !name.trim()) return;
    setBusy(true);
    try {
      await savePreset({ workflow: m.ref, name: name.trim(), values: p.values, characterId });
      toast({ kind: "ok", title: "Preset saved", detail: `${name.trim()} · ${p.saved} of ${p.of} saved` });
      onClose();
    } catch (e) {
      toast({ kind: "err", title: "Could not save the preset", detail: e instanceof Error ? e.message : String(e) });
      setBusy(false);
    }
  };
  return (
    <div className="rs-modal-ov" onClick={onClose}>
      <div className="rs-dialog st-rv-preset" onClick={(e) => e.stopPropagation()}>
        <h3>Save as preset</h3>
        <label className="st-rv-field">
          <span>Name</span>
          <input autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void save()} />
        </label>
        <p>
          values saved: <span className="num">{p.saved}</span> of <span className="num">{p.of}</span>
          {p.empty.length ? ` · ${p.empty.join(", ")} stay empty` : ""}
        </p>
        <p className="dim">
          Shows under Presets in Workflows and in Run…, as “{p.saved} of {p.of} saved”.
        </p>
        <div className="row">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={busy || !name.trim() || !m.ref}>
            {busy ? "…" : "Save"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function RunView({ id }: { id: string }) {
  const router = useRouter();
  const phone = useIsPhone();
  const d = useRunData(id);
  const sheet = useRunSheet();
  const m = d.model;
  const [selected, setSelected] = useState<number | null>(null);
  /** a step cell clicked: the item's detail opens on that step's folds */
  const [focus, setFocus] = useState<{ index: number; key: string; at: number } | null>(null);
  const [lbId, setLbId] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);
  const [presetOpen, setPresetOpen] = useState(false);

  const characterId = m ? characterIdOf(m.inputs, m.params) : null;
  const bc = useBatchCharacter(characterId);
  const job = useMemo(() => {
    for (const it of m?.items ?? []) {
      const j = jobOf(it.steps);
      if (j) return j;
    }
    return null;
  }, [m]);
  const live = m ? runIsLive(m) : false;
  const single = !!m && !m.batch;
  // one run: the rail opens on its only item (desktop; the phone keeps the card + the shared card)
  const sel = single && !phone ? 0 : selected;
  const item = m && sel !== null ? m.items.find((i) => i.index === sel) ?? null : null;

  // Escape closes an item's detail (not while the lightbox or a dialog is up, nor from a field)
  useEffect(() => {
    if (selected === null || single) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || ev.defaultPrevented || lbId || presetOpen) return;
      if (document.querySelector(".rs-dialog")) return;
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, single, lbId, presetOpen]);

  if (d.notFound) {
    return (
      <>
        <div className="st-head">
          <span className="st-title">Run</span>
          <span className="st-spacer" />
          <SpendChip />
        </div>
        <div className="st-body">
          <div className="st-hempty">
            <b>No run with that id.</b>
            <span>
              <Link href="/runs" className="st-link">
                All runs
              </Link>
            </span>
          </div>
        </div>
      </>
    );
  }
  if (!m) {
    return (
      <>
        <div className="st-head">
          <span className="st-title">Run</span>
          <span className="st-sub">
            run <span className="num">{shortRunId(id)}</span>
          </span>
          <span className="st-spacer" />
          <SpendChip />
        </div>
        <div className="st-body">{d.error ? <div className="st-rv-err">{d.error}</div> : <div className="st-mempty">Loading the run…</div>}</div>
      </>
    );
  }

  const noun = nounOf(m.def);
  const srcKey = perItemKey(m.def, m.items.map((i) => i.own));
  const counts = countsOf(m.items);
  const charName = bc.character?.name ?? jobCharacterName(job);
  const who = whoLine(charName, m.items.length, noun);
  const before = nothingRan(m);
  const reason = before ? runReason(m) : null;
  const doneItems = m.items.filter((i) => i.status === "done");
  const files = doneItems.flatMap((it) => outputsOf(m.def, it).map((url, k, all) => ({ url, name: `${itemId(it.index, noun)}${all.length > 1 ? `-${k + 1}` : ""}.${extOf(url)}` })));
  const ownOutfit = (it: RunItem) => jobOutfit(jobOf(it.steps))?.url ?? null;

  // ── the Run sheet (the only manual runner) ──
  const open = (values: Record<string, unknown>, items?: Record<string, unknown>[]) => {
    if (!m.ref) return toast({ kind: "err", title: "This run’s workflow is gone — nothing to run again" });
    sheet.open({ workflow: m.ref, values, ...(items && items.length ? { items } : {}), source: "run" });
  };
  const runAgain = () => {
    const v = sheetValuesFor(m, "all");
    open(v.values, v.items);
  };
  const retryFailed = () => {
    const v = sheetValuesFor(m, "failed");
    open(v.values, v.items);
  };
  const itemSheet = (it: RunItem) => open({ ...it.values });

  const download = async () => {
    if (!files.length || zipping) return;
    setZipping(true);
    try {
      const r = await zipFiles(files, `${m.name.replace(/[^\w.-]+/g, "-").replace(/^-|-$/g, "") || "run"}-${shortRunId(m.id)}.zip`);
      toast({ kind: "ok", title: `Zipped ${files.length - r.skipped} of ${files.length}`, detail: r.skipped ? `${r.skipped} could not be fetched` : undefined });
    } catch (e) {
      toast({ kind: "err", title: "Could not zip the run", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setZipping(false);
    }
  };

  // Cancel: what the engine does, said before it does it (cancel.ts; WORKFLOW_WORDS.cancelled after)
  const inFlight = m.items.reduce((s, it) => s + it.steps.filter((x) => x.status === "running" && (x.kind === "model" || x.kind === "gpu" || x.kind.startsWith("core."))).length, 0);
  const cancel = async () => {
    const ok = await confirm({
      title: "Cancel this run?",
      body:
        inFlight === 0
          ? "What never started never runs — nothing was sent."
          : `What never started never runs. ${inFlight} ${inFlight === 1 ? "job" : "jobs"} already sent will finish and ${inFlight === 1 ? "is" : "are"} billed; the outputs stay in History.`,
      confirmLabel: "Cancel run",
      cancelLabel: "Keep it running",
      danger: true,
    });
    if (!ok) return;
    try {
      const r = await cancelRun(m.id);
      toast({ kind: "ok", title: typeof r.message === "string" ? r.message : "Cancelled." });
      d.reload();
    } catch (e) {
      toast({ kind: "err", title: "Could not cancel the run", detail: e instanceof Error ? e.message : String(e) });
    }
  };
  const cont = async () => {
    try {
      await continueRun(m.id);
      d.reload();
    } catch (e) {
      toast({ kind: "err", title: "Could not continue the run", detail: e instanceof Error ? e.message : String(e) });
    }
  };

  const rowCtx: RowCtx = {
    m,
    names: d.names,
    now: d.now,
    noun,
    srcKey,
    ownOutfit,
    selected: sel,
    onSelect: (i) => setSelected((cur) => (cur === i ? null : i)),
    onOpen: (i) => setLbId(m.items.find((x) => x.index === i)?.runId ?? null),
    onReuse: itemSheet,
    onRetry: itemSheet,
    onStep: (i, key) => {
      setSelected(i);
      // `at` counts the clicks: the same cell clicked again unfolds it again
      setFocus((f) => (key ? { index: i, key, at: (f?.at ?? 0) + 1 } : null));
    },
  };
  const rail: RailInfo = {
    m,
    names: d.names,
    counts,
    noun,
    srcKey,
    character: { name: charName, avatar: batchAvatarUrl(bc, null), loaded: bc.loaded },
    job,
    ownOutfit,
    doneFiles: files.length,
  };
  const lbItems: LightboxItem[] = doneItems
    .map((it) => {
      const o = outputOf(m.def, it);
      return o ? { id: it.runId, url: o.url, video: o.video, poster: o.poster } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  const eta = live ? etaSec(m.items, m.concurrency) : null;
  const total = Math.max(1, counts.total);
  const pct = (k: number) => `${(k / total) * 100}%`;

  return (
    <>
      <RunHeader m={m} who={who} live={live} phone={phone} />
      <div className="st-magg st-rv-agg">
        <div className="bar" role="img" aria-label={`${counts.done} of ${counts.total} done`}>
          {counts.done > 0 && <i className="ok" style={{ width: pct(counts.done) }} />}
          {counts.running > 0 && <i className="run" style={{ width: pct(counts.running) }} />}
          {counts.failed > 0 && <i className="bad" style={{ width: pct(counts.failed) }} />}
        </div>
        <div className="cnt">
          {countWords(counts).map((w) => (
            <span key={w.label} className={w.tone}>
              <span className="num">{w.n}</span> {w.label}
            </span>
          ))}
          <span className="st-spacer" />
          {live && (
            <span title={leftWords(eta)}>
              {eta === null ? (
                "about — left"
              ) : (
                <>
                  about <span className="num">{Math.max(1, Math.ceil(eta / 60))} min</span> left
                </>
              )}
            </span>
          )}
        </div>
      </div>
      {before && (
        <div className="st-rv-banner">
          <div className="t">
            <b>Nothing ran · nothing charged</b>
            {reason && <span>{reason}</span>}
          </div>
          {reason && /\bkey\b/i.test(reason) && (
            <button type="button" className="st-rv-bbtn" onClick={() => router.push("/credits")}>
              Costs › Keys
            </button>
          )}
          <button type="button" className="st-rv-bbtn primary" onClick={runAgain}>
            {m.batch ? `Retry all ${m.items.length}` : "Retry"}
          </button>
        </div>
      )}
      <RunRows x={rowCtx} phone={phone} />
      {item ? (
        <ItemDetail
          key={item.runId}
          m={m}
          it={item}
          noun={noun}
          names={d.names}
          now={d.now}
          phone={phone}
          focusStep={focus && focus.index === item.index ? focus : null}
          a={{
            onBack: single ? null : () => setSelected(null),
            onOpen: rowCtx.onOpen,
            onRunAgain: itemSheet,
            onReuse: itemSheet,
            ...(single
              ? { onSavePreset: () => setPresetOpen(true), onCancel: live ? () => void cancel() : null, onContinue: m.status === "paused" ? () => void cont() : null }
              : {}),
          }}
        />
      ) : null}
      {(!item || phone) && (
        <RunRail
          r={rail}
          live={live}
          phone={phone}
          a={{
            zipping,
            onDownload: () => void download(),
            onRetryFailed: retryFailed,
            onRunAgain: runAgain,
            onSavePreset: () => setPresetOpen(true),
            onCancel: live ? () => void cancel() : null,
            onContinue: m.status === "paused" ? () => void cont() : null,
          }}
        />
      )}
      <MediaLightbox
        items={lbItems}
        openId={lbId}
        onOpen={setLbId}
        railDefaultOpen={false}
        kindLabel={() => m.name}
        topContext={`run ${shortRunId(m.id)}`}
        topLeft={(x) => {
          const it = m.items.find((i) => i.runId === x.id);
          return it ? itemId(it.index, noun) : null;
        }}
      />
      {presetOpen && <SavePresetDialog m={m} characterId={characterId} onClose={() => setPresetOpen(false)} />}
    </>
  );
}
