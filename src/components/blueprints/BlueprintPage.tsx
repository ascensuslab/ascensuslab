"use client";

// Blueprints (test page, 2026-11-24): one reel at a time through a blueprint's steps. The tabs on top are the steps
// (Reel, then the blueprint's own); each step is a familiar generator: settings on the left with one Generate button,
// the tries on the right, each with "Use this"; the next button sits top right. The run (the picks and the tries'
// ids) is kept in this browser; every result is also in History and the Feed. docs/BLUEPRINTS.md.

import { useCallback, useEffect, useMemo, useState } from "react";
import { BLUEPRINTS, blueprintById, type Blueprint } from "@/lib/blueprints";
import { REEL_TAB, newRun, nextOf, readRun, type RunState } from "@/lib/blueprints/model";
import { fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import ReelPanel from "./ReelPanel";
import StepPanel from "./StepPanel";
import { useTries } from "./useTries";

const STORE_KEY = (id: string) => `bp-run:${id}`;
const LAST_BP = "bp-last";

function load(bp: Blueprint): RunState {
  try {
    const raw = window.localStorage.getItem(STORE_KEY(bp.id));
    return (raw && readRun(JSON.parse(raw), bp)) || newRun(bp);
  } catch {
    return newRun(bp);
  }
}
function save(run: RunState) {
  try {
    window.localStorage.setItem(STORE_KEY(run.blueprint), JSON.stringify(run));
  } catch {
    // private window or full storage: the run lives for this visit only
  }
}

export default function BlueprintPage() {
  const [bpId, setBpId] = useState<string>(BLUEPRINTS[0].id);
  const bp = blueprintById(bpId) ?? BLUEPRINTS[0];
  const [run, setRunState] = useState<RunState | null>(null);
  const [characters, setCharacters] = useState<CharacterWithAssets[] | null>(null);

  // the stored run, once mounted (the server render has no storage)
  useEffect(() => {
    queueMicrotask(() => {
      let last: string | null = null;
      try {
        last = window.localStorage.getItem(LAST_BP);
      } catch {
        last = null;
      }
      const b = blueprintById(last) ?? BLUEPRINTS[0];
      setBpId(b.id);
      setRunState(load(b));
    });
    fetchCharacters()
      .then(setCharacters)
      .catch(() => setCharacters([]));
  }, []);

  const setRun = useCallback((f: (r: RunState) => RunState) => {
    setRunState((r) => {
      if (!r) return r;
      const next = f(r);
      save(next);
      return next;
    });
  }, []);

  const switchBlueprint = (id: string) => {
    const b = blueprintById(id);
    if (!b) return;
    try {
      window.localStorage.setItem(LAST_BP, b.id);
    } catch {
      // fine: the default comes back next time
    }
    setBpId(b.id);
    setRunState(load(b));
  };

  const allTries = useMemo(() => (run ? Object.values(run.steps).flatMap((s) => s.tries.map((t) => t.id)) : []), [run]);
  const tries = useTries(allTries);
  const chosenUrl = useCallback(
    (key: string): string | null => {
      const id = run?.steps[key]?.chosen;
      const t = id ? tries.byId[id] : undefined;
      return t?.status === "done" ? t.url : null;
    },
    [run, tries.byId],
  );

  if (!run) return <div className="bp" />;
  const character = characters?.find((c) => c.id === run.characterId) ?? null;
  const next = nextOf(bp, run, chosenUrl);
  const tabs = [{ key: REEL_TAB, label: "Reel" }, ...bp.steps.map((s) => ({ key: s.key, label: s.label }))];
  const doneTab = (key: string) => (key === REEL_TAB ? !!run.frame : !!chosenUrl(key) || run.steps[key]?.skipped);

  const goNext = () => {
    if (!next.enabled || !next.to) return;
    if (next.to === REEL_TAB && run.tab !== REEL_TAB) {
      // the last step's "New reel": a fresh run, same character
      setRun((r) => ({ ...newRun(bp, r.characterId) }));
      return;
    }
    setRun((r) => ({
      ...r,
      tab: next.to!,
      ...(next.skip ? { steps: { ...r.steps, [r.tab]: { ...r.steps[r.tab], skipped: true } } } : {}),
    }));
  };

  return (
    <div className="bp">
      <header className="bp-bar">
        <div className="bp-title">
          <span className="t">Blueprints</span>
          <span className="test">Test</span>
          <select className="bp-sel" aria-label="Blueprint" value={bp.id} onChange={(e) => switchBlueprint(e.target.value)}>
            {BLUEPRINTS.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          {character && run.reel && (
            <span className="who">
              {character.name} · @{run.reel.handle.replace(/^@/, "")}
            </span>
          )}
        </div>
        <nav className="bp-tabs" aria-label="Steps">
          {tabs.map((t, i) => (
            <button
              key={t.key}
              type="button"
              className={`bp-tab${run.tab === t.key ? " on" : ""}${doneTab(t.key) ? " done" : ""}`}
              onClick={() => setRun((r) => ({ ...r, tab: t.key }))}
              aria-current={run.tab === t.key ? "step" : undefined}
            >
              <span className="n">{doneTab(t.key) ? "✓" : i + 1}</span>
              {t.label}
              {t.key !== REEL_TAB && run.steps[t.key]?.skipped && !chosenUrl(t.key) ? <span className="sk">skipped</span> : null}
            </button>
          ))}
        </nav>
        <div className="bp-next">
          {!next.enabled && next.why ? <span className="why">{next.why}</span> : null}
          <button type="button" className={`bp-go${next.skip ? " ghost" : ""}`} disabled={!next.enabled} onClick={goNext}>
            {next.label} <span aria-hidden>→</span>
          </button>
        </div>
      </header>
      {run.tab === REEL_TAB ? (
        <ReelPanel run={run} setRun={setRun} characters={characters} />
      ) : (
        <StepPanel
          key={run.tab}
          bp={bp}
          step={bp.steps.find((s) => s.key === run.tab)!}
          run={run}
          setRun={setRun}
          character={character}
          tries={tries.byId}
          refreshTries={tries.refresh}
          chosenUrl={chosenUrl}
        />
      )}
    </div>
  );
}
