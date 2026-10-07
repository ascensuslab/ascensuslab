"use client";

// The run view's rail (slice U3, 2026-10-07 — CHANGES.md "Run view › Rail"; the batch monitor's rail generalised):
// the workflow's name + its chip line ("Gemini 3.8 Flash × 2 → Wan 3.0" — the free steps not shown, FR); the four counts;
// **Shared inputs** — the character (avatar, name, "face · body · expressions ★ default"), Outfit · Background · the
// notes · Settings ("480p · auto · 9:16 · sound on · Analyze the clip with Gemini on"); the fold "3 items have their
// own"; **Cost** (runModel.costRows: "so far · your key" · "Gemini 3.8 Flash · app" · "when done ≈ $x"; done "your key" · "2 failed ·
// nothing charged"); then Download n · zip · Retry n failed · **Run again** (primary → the Run sheet with the run's
// inputs and items) · Save as preset · Cancel run (live only; a confirm in the engine's words). Phone: the shared-
// inputs card after the rows, Download | Retry pinned (`.st-mpin`).

import { useState, type ReactNode } from "react";
import SidePanel from "@/components/ui/SidePanel";
import {
  chipLine,
  costRows,
  itemId,
  ownOf,
  rolesOf,
  sharedRows,
  type Counts,
  type RunItem,
  type RunModel,
} from "@/components/runs/runModel";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

export type RailActions = {
  zipping: boolean;
  onDownload: () => void;
  onRetryFailed: () => void;
  onRunAgain: () => void;
  onSavePreset: () => void;
  onCancel: (() => void) | null;
  onContinue: (() => void) | null;
};

export type RailInfo = {
  m: RunModel;
  names: Readonly<Record<string, string>>;
  counts: Counts;
  noun: string;
  srcKey: string | null;
  character: { name: string | null; avatar: string | null; loaded: boolean };
  /** the character job the run resolved (the first item that has one) */
  job: Record<string, unknown> | null;
  ownOutfit: (it: RunItem) => string | null;
  doneFiles: number;
};

function Avatar({ url, name, loaded }: { url: string | null; name: string | null; loaded: boolean }) {
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="av" src={thumbUrl(url, 64)} onError={thumbFallback} alt="" />;
  }
  return <span className="av">{loaded ? (name || "?").charAt(0).toUpperCase() : ""}</span>;
}

/** Shared inputs: the character row, the facts grid, the own fold (desktop rail and the phone card share it) */
export function SharedInputs({ r, compact }: { r: RailInfo; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const { m } = r;
  const rows = sharedRows(m.def, m.inputs, r.job, r.srcKey);
  const roles = rolesOf(r.job, m.inputs);
  const own = m.batch ? m.items.map((it) => ({ it, bits: ownOf(m.def, it, m.inputs, r.srcKey) })).filter((x) => x.bits.length) : [];
  const settings = rows.find((x) => x.label === "Settings");
  if (compact) {
    return (
      <>
        <span className="st-h">Shared inputs</span>
        <span className="dim">{[r.character.name, settings?.text].filter(Boolean).join(" · ") || "—"}</span>
        {own.length > 0 && (
          <span className="dim">
            <span className="num">{own.length}</span> {own.length === 1 ? "item has its own" : "items have their own"} ›
          </span>
        )}
      </>
    );
  }
  return (
    <div className="st-rv-shared">
      <span className="st-h">Shared inputs</span>
      {(r.character.name || r.character.avatar) && (
        <div className="who">
          <Avatar url={r.character.avatar} name={r.character.name} loaded={r.character.loaded} />
          <div>
            <b>{r.character.name ?? "Character"}</b>
            <span>
              {roles.roles}
              {roles.isDefault ? " ★ default" : ""}
            </span>
          </div>
        </div>
      )}
      {rows.length > 0 && (
        <div className="facts">
          {rows.map((x) => (
            <Fact key={x.label} k={x.label}>
              {x.pic ? (
                <span className="pic">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl(x.pic.url, 64)} onError={thumbFallback} alt="" />
                  <span className="fn num" title={x.pic.name}>
                    {x.pic.name}
                  </span>
                </span>
              ) : x.pics ? (
                <span className="pics">
                  {x.pics.slice(0, 6).map((u) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={u} src={thumbUrl(u, 64)} onError={thumbFallback} alt="" />
                  ))}
                </span>
              ) : (
                <span className={x.label === "Notes" ? "txt" : undefined}>{x.text}</span>
              )}
            </Fact>
          ))}
        </div>
      )}
      {own.length > 0 && (
        <>
          <button type="button" className="fold" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <span className="num">{own.length}</span> {own.length === 1 ? "item has its own" : "items have their own"}
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" style={{ transform: `rotate(${open ? 90 : 0}deg)` }} aria-hidden>
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
          {open && (
            <div className="own">
              {own.flatMap(({ it, bits }) =>
                bits.map((b) => {
                  const pic = b.outfit ? r.ownOutfit(it) : null;
                  return (
                    <div key={`${it.index}-${b.key}`} className="r">
                      <span className="id num">{itemId(it.index, r.noun)}</span>
                      <span className="k">{b.label}</span>
                      {pic ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumbUrl(pic, 64)} onError={thumbFallback} alt="" />
                      ) : (
                        <span className="v">{b.text ?? "its own"}</span>
                      )}
                    </div>
                  );
                }),
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Fact({ k, children }: { k: string; children: ReactNode }) {
  return (
    <>
      <span className="k">{k}</span>
      <span className="v">{children}</span>
    </>
  );
}

/** the Cost block — none for a workflow of free steps only (FR: costRows has no rows for it) */
export function CostBlock({ m, names }: { m: RunModel; names?: Readonly<Record<string, string>> }) {
  const rows = costRows(m, names);
  if (!rows.length) return null;
  return (
    <div className="st-rv-cost">
      <span className="st-h">Cost</span>
      {rows.map((c) => (
        <div key={c.k} className="r">
          <span>{c.k}</span>
          <span className={`num${c.dim ? " dim" : ""}`}>{c.v}</span>
        </div>
      ))}
    </div>
  );
}

export default function RunRail({ r, a, live, phone }: { r: RailInfo; a: RailActions; live: boolean; phone: boolean }) {
  const { m, counts } = r;
  const line = chipLine(m.def, r.names);
  const dl = (
    <button type="button" className="st-mbtn" disabled={a.zipping || r.doneFiles === 0} onClick={a.onDownload}>
      {a.zipping ? "zipping…" : r.doneFiles ? (phone ? `Download ${r.doneFiles}` : `Download ${r.doneFiles} · zip`) : phone ? "Download" : "Download · zip"}
    </button>
  );
  const retry = (
    <button type="button" className="st-mbtn" disabled={counts.failed === 0} onClick={a.onRetryFailed}>
      {counts.failed ? `Retry ${counts.failed} failed` : "Retry failed"}
    </button>
  );
  if (phone) {
    return (
      <>
        <div className="st-rv-pshared">
          <SharedInputs r={r} compact />
          <CostBlock m={m} names={r.names} />
        </div>
        <div className="st-mpin">
          <div className="btns">
            {dl}
            {retry}
          </div>
        </div>
      </>
    );
  }
  return (
    <SidePanel bare className="st-mrail st-rv-rail">
      <div className="st-rv-railbody">
        <div className="nm">
          <b>{m.name}</b>
          <span>{line.chips.join(" → ")}</span>
        </div>
        <div className="cards">
          {[
            { n: counts.done, k: "done" },
            { n: counts.running, k: "running" },
            { n: counts.queued + counts.paused, k: counts.paused ? "paused" : "queued" },
            { n: counts.failed, k: "failed" },
          ].map((c) => (
            <div key={c.k} className={`card${c.k === "failed" && c.n ? " bad" : ""}`}>
              <span className="num">{c.n}</span>
              <span>{c.k}</span>
            </div>
          ))}
        </div>
        <SharedInputs r={r} />
        <CostBlock m={m} names={r.names} />
      </div>
      <div className="st-rv-railfoot">
        <div className="btns">
          {dl}
          {retry}
        </div>
        {a.onContinue && (
          <button type="button" className="st-mbtn" onClick={a.onContinue}>
            Continue
          </button>
        )}
        <button type="button" className="st-mbtn primary" onClick={a.onRunAgain}>
          Run again
        </button>
        <div className="links">
          <button type="button" className="st-link" onClick={a.onSavePreset}>
            Save as preset
          </button>
          {live && a.onCancel && (
            <button type="button" className="st-link" onClick={a.onCancel}>
              Cancel run
            </button>
          )}
        </div>
      </div>
    </SidePanel>
  );
}
