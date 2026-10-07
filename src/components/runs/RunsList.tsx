"use client";

// The Runs list `/runs` (slice U3, 2026-10-07 — CHANGES.md "Shell": the dock's Runs; the run view's "Runs ▾"): the
// latest runs, the agent's and yours, newest first — each row the run view's header line: the workflow's name · who
// ("Elena · 12 clips") · "run 7af6 · done · 21:13" · the counts · the cost · Open. A row opens `/runs/<id>`.
// The rows are the API's summaries (`listRuns`) + one select of the definition bits (the noun, the step chips) and
// the character pick; the character's name from the shared characters list. Refreshes every 10 s while a run is live.
// Also exported: useLatestRuns (the popover, History › Runs) and RunsPopover ("Runs ▾" — was BatchesPopover).

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import SpendChip from "@/components/costs/SpendChip";
import { Popover, PopoverFooter, PopoverHeader, PopoverItem } from "@/components/ui/Popover";
import { StepChipRow } from "@/components/runs/StepCell";
import { fetchRunExtras, knownNames, latestRuns, lookUpName, type RunExtras } from "@/components/runs/useRunData";
import {
  characterIdOf,
  chipLine,
  chipModelIds,
  nounOf,
  shortRunId,
  hhmm,
  summaryCost,
  summaryCounts,
  whoLine,
  type Obj,
  type RunSummary,
} from "@/components/runs/runModel";
import { fetchCharacters } from "@/lib/characters";
import type { WorkflowDefinition } from "@/lib/workflows/types";

export type ListedRun = RunSummary & { who: string; chips: { chips: string[]; free: number }; noun: string };

const defOf = (x: RunExtras | undefined, name: string): WorkflowDefinition | null =>
  x ? ({ name, version: 1, inputs: x.defInputs, steps: x.defSteps, outputs: [] } as unknown as WorkflowDefinition) : null;

/** the latest runs with their who-line and step chips; null while loading */
export function useLatestRuns(limit: number, active = true): { runs: ListedRun[] | null; error: string | null; reload: () => void } {
  const [runs, setRuns] = useState<ListedRun[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    let on = true;
    (async () => {
      try {
        const list = await latestRuns({ limit });
        const [extras, chars] = await Promise.all([fetchRunExtras(list.map((r) => r.id)), fetchCharacters().catch(() => [])]);
        const nameOf = new Map(chars.map((c) => [c.id, c.name]));
        // the LLM steps' model names (their titles do not carry them: "Who is who") — looked up once, cached
        const known = knownNames();
        const want = [...new Set(list.flatMap((r) => chipModelIds(defOf(extras[r.id], r.workflow.name))))].filter((id) => !known[id]);
        if (want.length) await Promise.all(want.map(lookUpName));
        const names = knownNames();
        const out = list.map((r): ListedRun => {
          const x = extras[r.id];
          const def = defOf(x, r.workflow.name);
          const cid = r.characterId ?? characterIdOf({ characters: x?.characters, characterId: x?.characterId ?? undefined } as Obj);
          const noun = nounOf(def);
          const count = r.itemCount ?? 1;
          return { ...r, noun, who: whoLine(cid ? nameOf.get(cid) ?? null : null, count, noun), chips: chipLine(def, names) };
        });
        if (on) {
          setRuns(out);
          setError(null);
        }
      } catch (e) {
        if (on) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      on = false;
    };
  }, [limit, active, tick]);
  // a live run moves: re-read every 10 s while one is listed
  const live = (runs ?? []).some((r) => r.status === "running" || r.status === "queued");
  useEffect(() => {
    if (!active || !live) return;
    const t = setInterval(() => setTick((n) => n + 1), 10_000);
    return () => clearInterval(t);
  }, [active, live]);
  return { runs, error, reload: () => setTick((n) => n + 1) };
}

/** "Runs ▾" in the run view's header: the latest runs, the current one marked; "All runs" at the foot */
export function RunsPopover({ currentId }: { currentId?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { runs } = useLatestRuns(20, open);
  return (
    <span style={{ position: "relative" }}>
      <button type="button" className={`st-pill${open ? " on" : ""}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Runs ▾
      </button>
      <Popover open={open} onClose={() => setOpen(false)} style={{ width: 340 }}>
        <PopoverHeader>
          <span className="rs-sectionhead">Latest runs</span>
          <span className="rs-mono" style={{ marginLeft: "auto", fontSize: "var(--rs-t-tag)", color: "var(--rs-text-faint)" }}>
            {runs?.length ?? "…"}
          </span>
        </PopoverHeader>
        {runs?.length === 0 && <div className="st-rv-popempty">No runs yet — run a workflow from Workflows.</div>}
        {(runs ?? []).map((r) => (
          <PopoverItem
            key={r.id}
            on={r.id === currentId}
            name={r.workflow.name || `run ${shortRunId(r.id)}`}
            meta={`${(r.itemCount ?? 1) === 1 ? `1 ${r.noun}` : `${r.itemCount} ${r.noun}s`} · ${r.status} · ${hhmm(r.startedAt ?? r.createdAt)}`}
            onClick={() => {
              setOpen(false);
              router.push(`/runs/${r.id}`);
            }}
          />
        ))}
        <PopoverFooter>
          <Link href="/runs" className="st-link" onClick={() => setOpen(false)}>
            All runs
          </Link>
        </PopoverFooter>
      </Popover>
    </span>
  );
}

const STATE_TONE: Record<string, string> = { done: "ok", running: "run", queued: "wait", paused: "wait", failed: "bad", cancelled: "wait" };

function Row({ r }: { r: ListedRun }) {
  const router = useRouter();
  const c = summaryCounts(r);
  const open = () => router.push(`/runs/${r.id}`);
  return (
    <div
      className="st-rv-lrow"
      role="link"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === "Enter") open();
      }}
    >
      <span className="nm">
        <b>{r.workflow.name || "Run"}</b>
        <span>{r.who}</span>
      </span>
      <span className="stl">
        run <span className="num">{shortRunId(r.id)}</span> · <span className={`w ${STATE_TONE[r.status] ?? ""}`}>{r.status}</span> ·{" "}
        <span className="num">{hhmm(r.startedAt ?? r.createdAt)}</span>
        <StepChipRow chips={r.chips.chips} />
      </span>
      <span className="cnt">
        <span className="bar" aria-hidden>
          <i className="ok" style={{ width: `${(c.done / Math.max(1, c.total)) * 100}%` }} />
          <i className="run" style={{ width: `${(c.running / Math.max(1, c.total)) * 100}%` }} />
          <i className="bad" style={{ width: `${(c.failed / Math.max(1, c.total)) * 100}%` }} />
        </span>
        <span className="num">{c.line}</span>
      </span>
      <span className="cost num">{summaryCost(r)}</span>
      <Link href={`/runs/${r.id}`} className="st-link op" onClick={(e) => e.stopPropagation()}>
        Open
      </Link>
    </div>
  );
}

export default function RunsList() {
  const { runs, error } = useLatestRuns(50);
  const running = useMemo(() => (runs ?? []).filter((r) => r.status === "running" || r.status === "queued").length, [runs]);
  return (
    <>
      <div className="st-head">
        <span className="st-title">Runs</span>
        <span className="st-sub">
          {runs ? (
            <>
              <span className="num">{runs.length}</span> latest · <span className="num">{running}</span> running
            </>
          ) : (
            "the latest runs"
          )}
        </span>
        <span className="st-spacer" />
        <SpendChip />
      </div>
      <div className="st-body st-rv-lbody">
        {error && <div className="st-rv-err">{error}</div>}
        {!runs && !error && <div className="st-mempty">Loading the runs…</div>}
        {runs?.length === 0 && (
          <div className="st-hempty">
            <b>No runs yet</b>
            <span>Runs from the agent and yours land here.</span>
          </div>
        )}
        <div className="st-rv-lrows">
          {(runs ?? []).map((r) => (
            <Row key={r.id} r={r} />
          ))}
        </div>
      </div>
    </>
  );
}
