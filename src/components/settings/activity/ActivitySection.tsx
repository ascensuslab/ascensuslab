"use client";

// Settings › Activity (#activity — OWNERS only: the frame mounts it for the account's own owner or an owner seat; the
// server refuses anyone else). SR3, 2026-12-15 (docs/SETTINGS.md "Activity export"; Bartolic 12-01: "Activity is useless …
// export the logs and see the full activity of everything"): no list — an EXPORT. One panel, "Export activity":
//   Range        chips Today · Last 7 days (default) · This month · Custom (the on one black), then From – To: native date
//                fields showing the chosen days, editable on Custom (the viewer's own calendar days; the server gets
//                ISO instants with the viewer's offset — lib/activityExport.ts instantsOf)
//   People       Everyone + each person of the account (GET /api/account/export — readPeople's names; the shell's seed
//                until it answers); /settings?person=<id>#activity (Team's "Export their activity") picks that person
//   What goes in Events (who did what, and when) · Runs (each run with its cost, status, model and character) — at least
//                one stays ticked
//   the black "Export 2 files" / "Export events" / "Export runs" + "CSV files, they open in Numbers or Excel"
// While it builds: under "Your exports", the export's row with a 2 px bar and "Preparing · N events, M runs" (each file's
// row count comes first, in its X-Export-Rows header; the bar follows the lines as they stream in). Done → the browser
// downloads each file, and the list shows one row per file with a quiet Download (this visit only — the files live in the
// page's memory). A refusal or a cut-off stream → its words in --m-red on the export's row.
// useActivityExport() holds the state; ActivityExportView is pure on it (the activity-export golden renders it).

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { GroupLabel, SectionBody, SectionHead } from "@/components/settings/SectionHead";
import { useTeam } from "@/lib/useTeam";
import {
  EXPORT_COPY,
  EXPORT_KINDS,
  EXPORT_PEOPLE_ROUTE,
  EXPORT_ROWS_HEADER,
  RANGE_PRESETS,
  dayRangeError,
  exportButtonWords,
  exportFileName,
  exportTitleOf,
  exportUrlOf,
  fileNameOfDisposition,
  preparingWords,
  presetRange,
  rangeWords,
  readyWords,
  type DayRange,
  type ExportKind,
  type RangePreset,
} from "@/lib/activityExport";

const C = EXPORT_COPY;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ExportPerson = { id: string; name: string };
/** the export being built: its files' row counts (from each answer's header) and the lines received so far */
export type ExportJob = { key: number; kinds: ExportKind[]; title: string; totals: Partial<Record<ExportKind, number>>; got: Partial<Record<ExportKind, number>>; error: string | null };
/** a file made on this visit */
export type ExportFile = { key: string; kind: ExportKind; name: string; title: string; rows: number; url: string };

export type ExportState = {
  preset: RangePreset;
  range: DayRange;
  /** the range's refusal in words (Custom), null = fine */
  rangeError: string | null;
  people: ExportPerson[];
  /** the picked person's id (null = everyone) */
  person: string | null;
  ticks: Record<ExportKind, boolean>;
  job: ExportJob | null;
  files: ExportFile[];
  now: number;
};
export type ExportActions = {
  pick: (p: RangePreset) => void;
  setDay: (end: "from" | "to", day: string) => void;
  setPerson: (id: string | null) => void;
  tick: (k: ExportKind) => void;
  go: () => void;
  save: (f: ExportFile) => void;
};

/** the kinds ticked, in the files' order */
export const kindsOf = (t: Record<ExportKind, boolean>): ExportKind[] => EXPORT_KINDS.filter((k) => t[k]);
/** the bar's share: the lines received over the files' rows (each file has a header line), 0 until a count is known */
export function shareOf(job: Pick<ExportJob, "kinds" | "totals" | "got">): number {
  const total = job.kinds.reduce((s, k) => s + (typeof job.totals[k] === "number" ? job.totals[k]! + 1 : 0), 0);
  const got = job.kinds.reduce((s, k) => s + (job.got[k] ?? 0), 0);
  return total > 0 ? Math.max(0, Math.min(1, got / total)) : 0;
}

/** one file: the answer's row count first (onTotal), each line as it streams in (onLines), then the whole file */
async function fetchFile(kind: ExportKind, url: string, signal: AbortSignal, onTotal: (n: number) => void, onLines: (n: number) => void): Promise<{ blob: Blob; name: string | null; rows: number }> {
  const res = await fetch(url, { cache: "no-store", signal });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: unknown } | null;
    throw new Error(typeof data?.error === "string" ? data.error : `The ${kind} export failed (HTTP ${res.status}).`);
  }
  const rows = Number(res.headers.get(EXPORT_ROWS_HEADER));
  if (Number.isFinite(rows)) onTotal(rows);
  const name = fileNameOfDisposition(res.headers.get("content-disposition"));
  if (!res.body) return { blob: await res.blob(), name, rows: Number.isFinite(rows) ? rows : 0 };
  const reader = res.body.getReader();
  const parts: BlobPart[] = [];
  let lines = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      parts.push(value);
      for (let i = 0; i < value.length; i++) if (value[i] === 10) lines++;
      onLines(lines);
    }
  } catch (e) {
    if (signal.aborted) throw e;
    throw new Error(C.cutOff);
  }
  return { blob: new Blob(parts, { type: "text/csv;charset=utf-8" }), name, rows: Number.isFinite(rows) ? rows : Math.max(0, lines - 1) };
}

function saveFile(f: Pick<ExportFile, "url" | "name">) {
  const a = document.createElement("a");
  a.href = f.url;
  a.download = f.name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** the state: the range, the people (the seed, then the server's list), the ticks, the export and the files */
export function useActivityExport(): ExportState & ExportActions {
  const team = useTeam();
  const asked = useSearchParams().get("person");
  const [now, setNow] = useState(() => Date.now());
  const [preset, setPreset] = useState<RangePreset>("week");
  const [custom, setCustom] = useState<DayRange>(() => presetRange("week", now));
  const [person, setPerson] = useState<string | null>(() => (asked && UUID_RE.test(asked) ? asked.toLowerCase() : null));
  const [listed, setListed] = useState<ExportPerson[] | null>(null);
  const [ticks, setTicks] = useState<Record<ExportKind, boolean>>({ events: true, runs: true });
  const [job, setJob] = useState<ExportJob | null>(null);
  const [files, setFiles] = useState<ExportFile[]>([]);
  // this visit's files (their object URLs) and the export in flight — let go of when the section goes
  const live = useRef<{ urls: string[]; abort: AbortController | null }>({ urls: [], abort: null });
  const seq = useRef(0);

  useEffect(() => {
    let on = true;
    fetch(EXPORT_PEOPLE_ROUTE, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ people?: ExportPerson[] }>) : null))
      .then((a) => on && Array.isArray(a?.people) && setListed(a.people))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, []);
  // the files live for this visit: their memory goes with the page
  useEffect(() => {
    const own = live.current;
    return () => {
      own.abort?.abort();
      for (const u of own.urls) URL.revokeObjectURL(u);
    };
  }, []);

  const people: ExportPerson[] = listed ?? team.people.filter((p) => p.id && p.name);
  const picked = person && people.some((p) => p.id === person) ? person : null;
  const range = preset === "custom" ? custom : presetRange(preset, now);
  const rangeError = dayRangeError(range);

  const go = () => {
    if (job && !job.error) return;
    const kinds = kindsOf(ticks);
    const at = Date.now();
    const r = preset === "custom" ? custom : presetRange(preset, at);
    if (preset !== "custom") setNow(at);
    const err = dayRangeError(r);
    const name = picked ? (people.find((p) => p.id === picked)?.name ?? null) : null;
    const key = ++seq.current;
    const title = exportTitleOf(kinds, r, name, at);
    if (err) {
      setJob({ key, kinds, title, totals: {}, got: {}, error: err });
      return;
    }
    const abort = new AbortController();
    live.current.abort = abort;
    setJob({ key, kinds, title, totals: {}, got: {}, error: null });
    const mine = (f: (j: ExportJob) => ExportJob) => setJob((j) => (j && j.key === key ? f(j) : j));
    void (async () => {
      try {
        const made = await Promise.all(
          kinds.map(async (kind) => {
            const f = await fetchFile(
              kind,
              exportUrlOf(kind, r, picked),
              abort.signal,
              (n) => mine((j) => ({ ...j, totals: { ...j.totals, [kind]: n } })),
              (n) => mine((j) => ({ ...j, got: { ...j.got, [kind]: n } })),
            );
            const url = URL.createObjectURL(f.blob);
            live.current.urls.push(url);
            const file: ExportFile = { key: `${key}-${kind}`, kind, name: f.name ?? exportFileName(kind, r.from, r.to, name), title: exportTitleOf([kind], r, name, at), rows: f.rows, url };
            return file;
          }),
        );
        if (seq.current !== key) return;
        // the browser downloads each file (the second a moment after the first)
        made.forEach((f, i) => window.setTimeout(() => saveFile(f), i * 400));
        setFiles((fs) => [...made, ...fs]);
        setJob((j) => (j && j.key === key ? null : j));
      } catch (e) {
        abort.abort();
        if (seq.current !== key) return;
        mine((j) => ({ ...j, error: e instanceof Error ? e.message : String(e) }));
      }
    })();
  };

  return {
    preset,
    range,
    rangeError: preset === "custom" ? rangeError : null,
    people,
    person: picked,
    ticks,
    job,
    files,
    now,
    pick: (p) => {
      if (p === "custom") setCustom(range);
      else setNow(Date.now());
      setPreset(p);
    },
    setDay: (end, day) => {
      if (preset !== "custom") return;
      setCustom((c) => ({ ...c, [end]: day }));
    },
    setPerson: (id) => setPerson(id),
    // at least one stays ticked
    tick: (k) => setTicks((t) => (t[k] && kindsOf(t).length === 1 ? t : { ...t, [k]: !t[k] })),
    go,
    save: saveFile,
  };
}

// ── the view (pure on the state) ──
const svg = (d: ReactNode, size: number, stroke = 1.6) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);
const DOWNLOAD = (size: number, stroke = 1.6) => svg(<path d="M12 4v11M7 10l5 5 5-5M5 20h14" />, size, stroke);
const CALENDAR = svg(
  <>
    <rect x="3.5" y="5" width="17" height="15" rx="2" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
  </>,
  14,
);
const CHECK = svg(<path d="M5 12.5l4.5 4.5L19 7.5" />, 13, 2.6);
const CHEVRON = svg(<path d="M6 9l6 6 6-6" />, 13, 2);

function DateField({ label, value, editable, onChange }: { label: string; value: string; editable: boolean; onChange: (v: string) => void }) {
  return (
    <label className={`ax-date${editable ? " on" : ""}`}>
      {CALENDAR}
      <input
        type="date"
        aria-label={label}
        value={value}
        readOnly={!editable}
        tabIndex={editable ? undefined : -1}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => {
          if (!editable) return;
          try {
            e.currentTarget.showPicker?.();
          } catch {
            // the browser opens its own picker (or none) — the field still takes typing
          }
        }}
        data-export-day={label.toLowerCase()}
      />
    </label>
  );
}

function Tick({ kind, on, title, sub, onTick }: { kind: ExportKind; on: boolean; title: string; sub: string; onTick: () => void }) {
  return (
    <label className="ax-tick" data-export-tick={kind}>
      <input type="checkbox" checked={on} onChange={onTick} />
      <span className={`ax-box${on ? " on" : ""}`} aria-hidden>
        {on ? CHECK : null}
      </span>
      <span className="ax-tt">
        <span className="t">{title}</span>
        <span className="s">{sub}</span>
      </span>
    </label>
  );
}

export function ActivityExportView({ s }: { s: ExportState & ExportActions }) {
  const kinds = kindsOf(s.ticks);
  const custom = s.preset === "custom";
  const busy = !!s.job && !s.job.error;
  return (
    <section className="se-sec" aria-label={C.title} data-settings-activity>
      <SectionHead title={C.title} />
      <SectionBody>
        <section className="se-group" aria-label={C.group}>
          <GroupLabel title={C.group} />
          <div className="sx-panel ax-panel" data-activity-export>
            <div className="ax-field">
              <span className="ax-label">{C.range}</span>
              <div className="ax-range">
                <div className="ax-chips" role="group" aria-label={C.range}>
                  {RANGE_PRESETS.map((p) => (
                    <button key={p.id} type="button" className="se-btn ax-chip" aria-pressed={s.preset === p.id} onClick={() => s.pick(p.id)} data-export-range={p.id}>
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="ax-days" title={rangeWords(s.range, s.now)}>
                  <DateField label={C.from} value={s.range.from} editable={custom} onChange={(v) => s.setDay("from", v)} />
                  <span className="ax-to">{C.toWord}</span>
                  <DateField label={C.to} value={s.range.to} editable={custom} onChange={(v) => s.setDay("to", v)} />
                </div>
              </div>
              {s.rangeError ? (
                <p className="se-bad" data-export-range-error>
                  {s.rangeError}
                </p>
              ) : null}
            </div>
            <div className="ax-field">
              <label className="ax-label" htmlFor="ax-person">
                {C.people}
              </label>
              <span className="ax-select">
                <select id="ax-person" value={s.person ?? ""} onChange={(e) => s.setPerson(e.target.value || null)} data-export-person>
                  <option value="">{C.everyone}</option>
                  {s.people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <span className="ax-chev">{CHEVRON}</span>
              </span>
            </div>
            <div className="ax-field">
              <span className="ax-label">{C.what}</span>
              <div className="ax-ticks">
                <Tick kind="events" on={s.ticks.events} title={C.events} sub={C.eventsSub} onTick={() => s.tick("events")} />
                <Tick kind="runs" on={s.ticks.runs} title={C.runs} sub={C.runsSub} onTick={() => s.tick("runs")} />
              </div>
            </div>
            <div className="ax-go">
              <button type="button" className="se-btn pri ax-main" disabled={busy || !!s.rangeError} onClick={s.go} data-export-go>
                {DOWNLOAD(14, 2)}
                <span>{exportButtonWords(kinds)}</span>
              </button>
              <span className="ax-note">{C.note}</span>
            </div>
          </div>
        </section>
        {s.job || s.files.length ? (
          <section className="se-group" aria-label={C.yours}>
            <GroupLabel title={C.yours} />
            <div className="sx-panel ax-list" data-activity-exports>
              {s.job ? (
                <div className="ax-row" data-export-job={s.job.error ? "failed" : "preparing"}>
                  <span className="ax-ico">{DOWNLOAD(16)}</span>
                  <div className="ax-rtext">
                    <span className="ax-rtitle">{s.job.title}</span>
                    {s.job.error ? (
                      <span className="ax-bad" role="alert" data-export-error>
                        {s.job.error}
                      </span>
                    ) : (
                      <span className="ax-progress">
                        <span className="ax-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(shareOf(s.job) * 100)} aria-label={C.preparing}>
                          <i style={{ width: `${(shareOf(s.job) * 100).toFixed(1)}%` }} />
                        </span>
                        <span className="ax-sub" data-export-preparing>
                          {preparingWords(s.job.totals)}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              ) : null}
              {s.files.map((f) => (
                <div key={f.key} className="ax-row" data-export-file={f.kind}>
                  <span className="ax-ico">{DOWNLOAD(16)}</span>
                  <div className="ax-rtext">
                    <span className="ax-rtitle">{f.title}</span>
                    <span className="ax-sub">{readyWords(f.kind, f.rows)}</span>
                  </div>
                  <button type="button" className="se-btn" onClick={() => s.save(f)} data-export-download={f.kind}>
                    {DOWNLOAD(14)}
                    <span>{C.download}</span>
                  </button>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </SectionBody>
    </section>
  );
}

export function ActivitySection() {
  const s = useActivityExport();
  return <ActivityExportView s={s} />;
}
