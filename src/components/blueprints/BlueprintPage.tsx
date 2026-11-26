"use client";

// Blueprints (test page, 2026-11-24): one reel at a time through a blueprint's steps. The tabs on top are the steps
// (Reel, then the blueprint's own); each step is a familiar generator: settings on the left with one Generate button,
// the tries on the right, each with "Use this"; the next button sits top right. The run (the picks and the tries'
// ids) is kept in this browser; every result is also in History and the Feed. docs/BLUEPRINTS.md.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BLUEPRINTS, blueprintById, type Blueprint } from "@/lib/blueprints";
import { REEL_TAB, newRun, nextOf, readRun, withCharacter, type RunState } from "@/lib/blueprints/model";
import { characterAvatar, fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useAmbient } from "@/components/shell/Ambient";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { Icon, Menu } from "./bits";
import ModelMenu from "./ModelMenu";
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

  // the app's blurred backdrop: the reel's poster (or the frame), as on every other screen
  useAmbient(run?.reel?.poster ? thumbUrl(run.reel.poster, 400) : run?.frame ? thumbUrl(run.frame, 400) : null);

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
        <span className="bp-glass" aria-hidden />
        <div className="bp-title">
          <span className="t">Blueprints</span>
          <span className="test" title="A test page: the Studio is unchanged">Test</span>
          <span className="sep" aria-hidden>/</span>
          <Menu label="Blueprint" value={bp.id} options={BLUEPRINTS.map((b) => ({ value: b.id, label: b.name }))} onPick={switchBlueprint} strong />
          <CharacterMenu characters={characters} value={character} handle={run.reel?.handle ?? null} onPick={(id) => setRun((r) => withCharacter(r, id))} />
        </div>
        <nav className="bp-tabs" aria-label="Steps">
          {tabs.map((t, i) => {
            const done = doneTab(t.key);
            const skipped = t.key !== REEL_TAB && run.steps[t.key]?.skipped && !chosenUrl(t.key);
            const sub = t.key === REEL_TAB ? (run.frame ? "Frame picked" : run.reel ? "Pick a frame" : "Pick a reel") : "Skipped";
            const st = bp.steps.find((x) => x.key === t.key);
            const goTab = () => setRun((r) => ({ ...r, tab: t.key }));
            return (
              <div key={t.key} className={`bp-tab${run.tab === t.key ? " on" : ""}${done ? " done" : ""}`}>
                <button type="button" className="hit" onClick={goTab} aria-current={run.tab === t.key ? "step" : undefined} aria-label={t.label} />
                <span className="n">{done ? Icon.check(11) : i + 1}</span>
                <span className="tx">
                  <span className="l">{t.label}</span>
                  {st && !skipped ? (
                    <ModelMenu
                      tab
                      kind={st.kind}
                      value={run.steps[t.key]?.model ?? st.model}
                      blueprint={st.model}
                      onPick={(v) => setRun((r) => ({ ...r, tab: t.key, steps: { ...r.steps, [t.key]: { ...r.steps[t.key], model: v } } }))}
                    />
                  ) : (
                    <span className="s">{sub}</span>
                  )}
                </span>
              </div>
            );
          })}
        </nav>
        <div className="bp-next">
          {!next.enabled && next.why ? <span className="why">{next.why}</span> : null}
          <button type="button" className={`bp-go${next.skip ? " ghost" : ""}`} disabled={!next.enabled} onClick={goNext}>
            {next.label}
            {Icon.arrow(14)}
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

/** the character in the bar: her picture and name; a click opens the list to switch */
function CharacterMenu({ characters, value, handle, onPick }: {
  characters: CharacterWithAssets[] | null;
  value: CharacterWithAssets | null;
  handle: string | null;
  onPick: (id: string) => void;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  if (!characters?.length) return null;
  const av = (c: CharacterWithAssets) => {
    const a = characterAvatar(c);
    return <span className="av">{a ? <img src={thumbUrl(a, 64)} onError={thumbFallback} alt="" /> : null}</span>;
  };
  const h = handle?.replace(/^@/, "");
  return (
    <>
      <button
        ref={btn}
        type="button"
        className="who"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={value ? `Character: ${value.name}. Switch character` : "Choose a character"}
        title={value ? (h ? `${value.name} · @${h} · switch character` : "Switch character") : "Choose a character"}
        onClick={() => setOpen((o) => !o)}
      >
        {value ? av(value) : null}
        <span className="nm">{value?.name ?? "Character"}</span>
        {Icon.chevron(11)}
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} className="bp-menu bp-chars" role="listbox" label="Character">
        {characters.map((c) => (
          <button
            key={c.id}
            type="button"
            role="option"
            aria-selected={c.id === value?.id}
            className={c.id === value?.id ? "on" : undefined}
            onClick={() => {
              onPick(c.id);
              setOpen(false);
            }}
          >
            {av(c)}
            <span className="v">{c.name}</span>
            <span className="ck">{c.id === value?.id ? Icon.check(12) : null}</span>
          </button>
        ))}
      </AnchoredPop>
    </>
  );
}
