"use client";

// AM1 (2026-12-14): "Already made for Katzu with Krea 2 · 2 outputs, 1 saved · View" — one quiet line between the bar's
// pictures and its foot (StudioPlay mounts it once, so every engine's bar has it). What counts as a source and the words:
// lib/studio/alreadyMade.ts. It only informs: nothing here is read by Generate, and a read that fails shows nothing.
// The reads: a Trending original's runs come from the browser's own store (useOriginalUses, live); the other photos' are
// looked for once per set of photos (POST /api/studio/already-made). After that a run's start or end, heard on Realtime,
// asks again for the runs already known by their ids alone. A change of engine asks nothing: every engine's runs are here.
// AM2: with several photos in the bar, each one already made has its mark on its tile (marks.ts → MadeMark.tsx): the same
// runs, the same answer, nothing more is read; a mark opens that photo's own view, View opens them all.

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { useOriginalUses } from "@/components/originals/useOriginalUses";
import { NO_USES, runsFor, runsOf, type OriginalUses } from "@/lib/originals";
import { MADE_MAX_RUNS, fileKeyOf, madeNoticeOf, type MadeRun, type MadeSource } from "@/lib/studio/alreadyMade";
import { peopleNames, savedOnDate, saverName } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import { useUserRowsChannel } from "@/lib/useUserRowsChannel";
import { putMarks, type TileMark } from "./marks";
import "./made.css";

const MadeView = dynamic(() => import("./MadeView"), { ssr: false });

/** the bar changes in bursts (a bulk drop, a press of several): asked once it rests */
const PAUSE_MS = 400;

type Props = { engine: string; sources: readonly MadeSource[]; characterId: string | null; her: string | null; labelOf: (engine: string) => string };
type RunEvent = { id: string; status?: string; parent_run_id?: string | null; params?: { characterId?: unknown; studio?: { pictures?: unknown } | null } | null };

export default function AlreadyMade(p: Props) {
  if (!p.characterId || !p.her || !p.sources.length) return null;
  // the uses of Trending's originals are read only when one is in the bar
  return p.sources.some((s) => s.origin) ? <WithUses {...p} characterId={p.characterId} her={p.her} /> : <Line {...p} characterId={p.characterId} her={p.her} uses={NO_USES} />;
}

type LineProps = Omit<Props, "characterId" | "her"> & { characterId: string; her: string };
function WithUses(p: LineProps) {
  return <Line {...p} uses={useOriginalUses()} />;
}

/** the files a run's stamp names, as keys (a Realtime row: its shape is not trusted) */
const filesOfEvent = (r: RunEvent): string[] => {
  const pics = r.params?.studio?.pictures;
  return Array.isArray(pics) ? pics.flatMap((x: unknown) => (x && typeof x === "object" && typeof (x as { url?: unknown }).url === "string" ? (fileKeyOf((x as { url: string }).url) ?? []) : [])) : [];
};

function Line({ engine, sources, characterId, her, labelOf, uses }: LineProps & { uses: OriginalUses }) {
  const team = useTeam();
  const people = useMemo(() => peopleNames(team.people), [team.people]);
  const [view, setView] = useState<{ sources: readonly MadeSource[]; runs: readonly string[] } | null>(null);

  // the question: her + these photos. An answer is shown only for the question it was asked for
  const base = `${characterId}|${sources.map((s) => s.key).join("|")}`;
  const files = useMemo(() => sources.flatMap((s) => s.file ?? []), [sources]);
  const runsOfSource = useMemo(() => (s: MadeSource) => (s.origin ? runsFor(uses, runsOf(uses, s.origin.id, s.origin.n), characterId) : []), [uses, characterId]);
  const trending = useMemo(() => {
    const own = sources.filter((s) => s.origin);
    const each = Math.max(5, Math.floor(MADE_MAX_RUNS / Math.max(1, own.length)));
    return [...new Set(own.flatMap((s) => runsOfSource(s).slice(0, each)))].slice(0, MADE_MAX_RUNS);
  }, [sources, runsOfSource]);
  const [got, setGot] = useState<{ base: string; runs: MadeRun[] } | null>(null);
  const [tick, setTick] = useState(0);
  // what is known of this question: the files' runs (found once, then by id), the runs' last status heard
  const known = useRef<{ base: string; found: boolean; ids: Set<string>; status: Map<string, string> }>({ base: "", found: false, ids: new Set(), status: new Map() });
  const trendingKey = trending.join(",");
  useEffect(() => {
    if (known.current.base !== base) known.current = { base, found: false, ids: new Set(), status: new Map() };
    const k = known.current;
    const named = trendingKey ? trendingKey.split(",") : [];
    if (!named.length && !files.length) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      const find = files.length > 0 && !k.found;
      const runs = [...new Set([...k.ids, ...named])].slice(0, MADE_MAX_RUNS);
      if (!find && !runs.length) return;
      fetch("/api/studio/already-made", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ characterId, runs, files, find }), signal: stop.signal })
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const b = (await res.json()) as { runs: MadeRun[] };
          if (stop.signal.aborted) return;
          k.found ||= find;
          for (const r of b.runs) if (r.files.length) k.ids.add(r.id);
          setGot({ base, runs: b.runs });
        })
        .catch((e: unknown) => {
          if (stop.signal.aborted) return;
          console.warn("already made: could not be read", e instanceof Error ? e.message : e);
          setGot(null);
        });
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [base, characterId, files, trendingKey, tick]);

  // a run of these photos that starts or ends (anyone's of the team)
  useUserRowsChannel<RunEvent>(
    "workflow_runs",
    "already-made",
    (r) => {
      const k = known.current;
      if (r.parent_run_id || k.base !== base) return;
      if (!k.ids.has(r.id) && !trending.includes(r.id)) {
        if (!files.length || r.params?.characterId !== characterId || !filesOfEvent(r).some((f) => files.includes(f))) return;
        k.ids.add(r.id);
      }
      const status = r.status ?? "";
      if (k.status.get(r.id) === status) return;
      k.status.set(r.id, status);
      setTick((n) => n + 1);
    },
    () => {},
  );

  const notice = useMemo(
    () => (got?.base === base ? madeNoticeOf({ engine, sources, runs: got.runs, runsOfSource, her, labelOf, whoOf: (by) => saverName(team.mode, by, people), dayOf: savedOnDate }) : null),
    [got, base, engine, sources, runsOfSource, her, labelOf, team.mode, people],
  );
  const photos = notice?.photos;
  useEffect(() => {
    if (photos?.length) return putMarks(new Map(photos.map((x): [string, TileMark] => [x.source.key, { outputs: x.outputs, title: x.title, open: () => setView({ sources: [x.source], runs: x.runs }) }])));
  }, [photos]);
  if (!notice) return null;
  return (
    <div className="am-line" role="status" title={notice.title} data-already-made="">
      <span className="t">{notice.text}</span>
      {notice.runs.length ? (
        <button type="button" onClick={() => setView({ sources: notice.sources, runs: notice.runs })} title="Show what was made">
          View
        </button>
      ) : null}
      {view ? <MadeView {...view} onClose={() => setView(null)} /> : null}
    </div>
  );
}
