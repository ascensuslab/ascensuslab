"use client";

// The run ledger: every session job as a mono table row — id · prompt · size ·
// model · sampler · steps/cfg/denoise · seed · time · cost · status · actions.
// Selection is bidirectional with the gallery (one selectedResultId).
// "All history" scope ships in R3.

import { useStudio } from "@/components/studio/useStudioState";
import StatusPill from "@/components/ui/StatusPill";
import { Chip } from "@/components/ui/chips";
import { isVideoJob, matchesFilter, type Job } from "@/lib/jobs";
import {
  BILLING_MODE,
  estImageUsd,
  estVideoUsd,
  fmtUsd,
  fmtUsdFlat,
  gpuUsd,
  rowGpuSeconds,
} from "@/lib/pricing";
import { isWanRow, wanAtlasUsd } from "@/lib/useSpend";
import { useDevMode } from "@/lib/useDevMode";

function p(j: Job, key: string): string {
  const v = j.params?.[key];
  if (v == null) return "—";
  return String(v);
}

export default function LedgerDrawer() {
  const s = useStudio();
  const history = s.ledgerScope === "history";
  const rows = (history ? s.historyRows : s.jobs).filter((j) => matchesFilter(j, s.filter));
  const selected = rows.find((j) => j.id === s.selectedId);
  // Image rows can't be reused without dev mode — no Reuse control on them.
  const { images } = useDevMode();
  const canReuse = (j: Job) => images || isVideoJob(j);

  return (
    <div className={`rs-drawer ${s.drawerCollapsed ? "collapsed" : ""}`}>
      <div className="rs-drawerbar">
        <h2 className="rs-sectionhead">Run ledger</h2>
        <span className="n">
          {selected?.dbId
            ? `selected ${selected.dbId.slice(0, 4)}`
            : `${rows.length}${history && !s.historyEnd ? "+" : ""} runs`}
        </span>
        <span className="f">
          <Chip outline on={!history} onClick={() => s.switchLedgerScope("session")}>
            Session
          </Chip>
          <Chip outline on={history} onClick={() => s.switchLedgerScope("history")}>
            All history
          </Chip>
          <Chip
            outline
            disabled={!selected?.dbId || !canReuse(selected)}
            onClick={() => selected?.dbId && canReuse(selected) && s.reuseById(selected.dbId)}
            title="restore every input of the selected run, incl. seed"
          >
            Reuse exact inputs
          </Chip>
          <button
            type="button"
            className="cl"
            onClick={() => s.setDrawerCollapsed(!s.drawerCollapsed)}
          >
            {s.drawerCollapsed ? "expand ▴" : "collapse ▾"}
          </button>
        </span>
      </div>
      {!s.drawerCollapsed && (
        <div className="rs-tablewrap">
          <table className="rs-table">
            <thead>
              <tr>
                <th>id</th>
                <th>prompt</th>
                <th>size</th>
                <th>model</th>
                <th>sampler</th>
                <th className="r">steps</th>
                <th className="r">cfg</th>
                <th className="r">denoise</th>
                <th className="r">seed</th>
                <th className="r">time</th>
                <th className="r">cost</th>
                <th>status</th>
                <th className="r">actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((j) => {
                const video = isVideoJob(j);
                // Wan 3.0 rows run on the user's own Atlas key (BYOK); old
                // SKY rows keep their stored model ("sky").
                const wan = isWanRow(j);
                const pw = j.params?.width;
                const ph = j.params?.height;
                const size = !wan
                  ? `${j.width}×${j.height}`
                  : typeof pw === "number" && typeof ph === "number"
                    ? `${pw}×${ph}`
                    : "—";
                const time =
                  j.completedAt && j.startedAt
                    ? `${((j.completedAt - j.startedAt) / 1000).toFixed(1)}s`
                    : "—";
                // Real measured GPU seconds once the webhook stored them —
                // the ≈-estimate only for queued/running/legacy rows.
                const realSec = rowGpuSeconds(j.params);
                const rowCost = wan
                  ? `≈ ${fmtUsdFlat(wanAtlasUsd(j))} on your Atlas key`
                  : BILLING_MODE === "usd"
                    ? realSec != null
                      ? fmtUsd(gpuUsd(realSec))
                      : `≈ ${fmtUsd(video ? estVideoUsd() : estImageUsd())}`
                    : `${video ? "—" : s.cost} cr`;
                return (
                  <tr
                    key={j.id}
                    className={s.selectedId === j.id ? "sel" : ""}
                    onClick={() => s.setSelectedId(s.selectedId === j.id ? null : j.id)}
                  >
                    <td className="k">{j.dbId ? j.dbId.slice(0, 4) : "…"}</td>
                    <td className="k pmt" title={j.prompt}>
                      {j.prompt || "—"}
                    </td>
                    <td>{size}</td>
                    <td>{wan ? "wan3 · Atlas" : (j.model ?? (video ? "video" : "raw"))}</td>
                    <td>{video ? "—" : p(j, "sampler")}</td>
                    <td className="r">{video ? "—" : p(j, "steps")}</td>
                    <td className="r">{video ? "—" : p(j, "cfg")}</td>
                    <td className="r">{video ? "—" : p(j, "denoise")}</td>
                    <td className="r">{j.seed || "—"}</td>
                    <td className="r">{time}</td>
                    <td className="r">{rowCost}</td>
                    <td>
                      {j.status === "done" && <StatusPill state="done" />}
                      {j.status === "generating" && <StatusPill state="running">running</StatusPill>}
                      {(j.status === "queued" || j.status === "submitting") && (
                        <StatusPill state="queued" />
                      )}
                      {j.status === "error" && (
                        <StatusPill state="failed">
                          <span title={j.error}>{wan ? "failed" : "failed · refunded"}</span>
                        </StatusPill>
                      )}
                    </td>
                    <td className="r">
                      <span className="rs-rowacts" onClick={(e) => e.stopPropagation()}>
                        {j.status !== "generating" && j.dbId && canReuse(j) && (
                          <span onClick={() => s.reuseById(j.dbId!)}>reuse</span>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {history && !s.historyEnd && (
                <tr>
                  <td colSpan={13} style={{ textAlign: "center", padding: 8 }}>
                    <Chip outline disabled={s.historyLoading} onClick={() => s.loadMoreHistory()}>
                      {s.historyLoading ? "loading…" : "load 100 more"}
                    </Chip>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
