"use client";

// Blueprints (test page, 2026-11-24): reels through a blueprint's steps — one reel at a time, or a batch (reels sent
// from Trending's Select, or added here). The strip under the bar is the batch: open any reel to work on it by hand.
// The tabs on top are the steps (Reel, then the blueprint's own); each step is a familiar generator: settings on the
// left with Generate (this reel) and Generate all (every reel that is ready: its frame taken, the earlier step's result
// chosen), the tries on the right, each with "Use this", or All reels to review the batch. Nothing is spent until a
// Generate is pressed. The batch (the picks and the tries' ids) is kept in this browser; every result is also in
// History and the Feed. docs/BLUEPRINTS.md.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BLUEPRINTS, blueprintById, type Blueprint } from "@/lib/blueprints";
import {
  REEL_TAB, addPending, blueprintNoteOf, newBatch, newRun, nextOf, openedRun, readBatch, readStamp, standOf, withCharacter,
  type Batch, type Next, type OpenedTry, type RunState,
} from "@/lib/blueprints/model";
import { getRun } from "@/lib/workflows/client";
import { characterAvatar, fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useAmbient } from "@/components/shell/Ambient";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { toast } from "@/components/ui/feedback";
import { Icon, Menu } from "./bits";
import ModelMenu from "./ModelMenu";
import ReelPanel from "./ReelPanel";
import ReelStrip from "./ReelStrip";
import StepPanel from "./StepPanel";
import { useTries } from "./useTries";

const STORE_KEY = (id: string) => `bp-batch:${id}`;
const OLD_KEY = (id: string) => `bp-run:${id}`;
const LAST_BP = "bp-last";
/** clips brought at once from a hand-off */
const BRING_AT_ONCE = 3;

function load(bp: Blueprint): Batch {
  try {
    const raw = window.localStorage.getItem(STORE_KEY(bp.id)) ?? window.localStorage.getItem(OLD_KEY(bp.id));
    return (raw && readBatch(JSON.parse(raw), bp)) || newBatch(bp);
  } catch {
    return newBatch(bp);
  }
}
function save(b: Batch) {
  try {
    window.localStorage.setItem(STORE_KEY(b.blueprint), JSON.stringify(b));
  } catch {
    // private window or full storage: the batch lives for this visit only
  }
}

/** `/blueprints?reels=<ids>&for=<character>` (Trending's Select) → the ids and the character, once */
function readHandOff(): { ids: string[]; forId: string | null } | null {
  try {
    const q = new URLSearchParams(window.location.search);
    const ids = (q.get("reels") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    if (!ids.length) return null;
    return { ids, forId: q.get("for") || null };
  } catch {
    return null;
  }
}

/** `/blueprints?open=<run id>&model=<model>` (the Lightbox's / History's Open in Blueprints), once */
function readOpen(): { id: string; model: string | null } | null {
  try {
    const q = new URLSearchParams(window.location.search);
    const id = (q.get("open") ?? "").trim();
    return /^[0-9a-f-]{36}$/i.test(id) ? { id: id.toLowerCase(), model: q.get("model") || null } : null;
  } catch {
    return null;
  }
}

/** a try's run read back, with the runs of the tries that were in use before it → the blueprint and the run to show */
async function openTry(o: { id: string; model: string | null }): Promise<{ bp: Blueprint; run: RunState } | null> {
  const read = async (id: string, model: string | null): Promise<OpenedTry | null> => {
    try {
      const v = await getRun(id);
      return {
        id,
        at: Date.parse(v.createdAt) || Date.now(),
        stamp: readStamp(v.blueprint),
        note: v.note,
        inputs: v.inputs ?? {},
        model: readStamp(v.blueprint)?.model ?? model,
      };
    } catch {
      return null;
    }
  };
  const target = await read(o.id, o.model);
  if (!target) return null;
  const named = blueprintNoteOf(target.note)?.name;
  const bp = blueprintById(target.stamp?.bp) ?? BLUEPRINTS.find((b) => b.name === named) ?? BLUEPRINTS[0];
  const earlier = (await Promise.all(Object.values(target.stamp?.before ?? {}).map((id) => read(id, null)))).filter((x): x is OpenedTry => !!x);
  return { bp, run: openedRun(bp, target, earlier) };
}

type Clip = { reel_id: string; url: string; seconds: number; poster: string | null; handle: string };

export default function BlueprintPage() {
  const [bpId, setBpId] = useState<string>(BLUEPRINTS[0].id);
  const bp = blueprintById(bpId) ?? BLUEPRINTS[0];
  const [batch, setBatchState] = useState<Batch | null>(null);
  const [characters, setCharacters] = useState<CharacterWithAssets[] | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const bringing = useRef(new Set<string>());

  // the stored batch, once mounted (the server render has no storage); a hand-off adds its reels to it
  useEffect(() => {
    queueMicrotask(() => {
      let last: string | null = null;
      try {
        last = window.localStorage.getItem(LAST_BP);
      } catch {
        last = null;
      }
      const hand = readHandOff();
      // reels sent from Trending go to the default blueprint (General): it fits any character
      const b = (hand ? null : blueprintById(last)) ?? BLUEPRINTS[0];
      setBpId(b.id);
      let next = load(b);
      if (hand) {
        try {
          window.localStorage.setItem(LAST_BP, b.id);
        } catch {
          // fine
        }
        next = addPending(next, b, hand.ids, hand.forId);
        save(next);
        window.history.replaceState(null, "", "/blueprints");
      }
      const opening = readOpen();
      if (!opening) {
        setBatchState(next);
        return;
      }
      // a result opened again (Lightbox / History → Open in Blueprints): its reel with every step as it was set
      window.history.replaceState(null, "", "/blueprints");
      void openTry(opening).then((got) => {
        if (!got) {
          setBatchState(next);
          toast({ kind: "err", title: "Not opened", detail: "That result's run could not be read." });
          return;
        }
        const ob = blueprintById(got.bp.id) ?? got.bp;
        try {
          window.localStorage.setItem(LAST_BP, ob.id);
        } catch {
          // fine
        }
        const into = ob.id === b.id ? next : load(ob);
        // already in the batch (its try is there): that reel goes on screen; else the opened reel is added
        const have = into.runs.find((r) => Object.values(r.steps).some((s) => s.tries.some((x) => x.id === opening.id)));
        const merged: Batch = have
          ? { ...into, active: have.rid, runs: into.runs.map((r) => (r.rid === have.rid ? { ...r, tab: got.run.tab } : r)) }
          : { ...into, runs: [...into.runs.filter((r) => r.reel || r.pending || Object.values(r.steps).some((s) => s.tries.length)), got.run], active: got.run.rid };
        save(merged);
        setBpId(ob.id);
        setBatchState(merged);
      });
    });
    fetchCharacters()
      .then(setCharacters)
      .catch(() => setCharacters([]));
  }, []);

  const setBatch = useCallback((f: (b: Batch) => Batch) => {
    setBatchState((b) => {
      if (!b) return b;
      const next = f(b);
      save(next);
      return next;
    });
  }, []);
  const setRunById = useCallback((rid: string, f: (r: RunState) => RunState) => setBatch((b) => ({ ...b, runs: b.runs.map((r) => (r.rid === rid ? f(r) : r)) })), [setBatch]);
  const setAllRuns = useCallback((f: (r: RunState) => RunState) => setBatch((b) => ({ ...b, runs: b.runs.map(f) })), [setBatch]);
  const activeRid = batch?.active ?? "";
  const setRun = useCallback((f: (r: RunState) => RunState) => setRunById(activeRid, f), [setRunById, activeRid]);
  const setErr = useCallback((id: string, msg: string) => setErrs((m) => ({ ...m, [id]: msg })), []);

  const switchBlueprint = (id: string) => {
    const b = blueprintById(id);
    if (!b) return;
    try {
      window.localStorage.setItem(LAST_BP, b.id);
    } catch {
      // fine: the default comes back next time
    }
    setBpId(b.id);
    setBatchState(load(b));
  };

  // the reels handed over: each one's clip brought into our storage (nothing is spent), a few at a time
  const pending = batch?.runs.filter((r) => r.pending && !r.reel).map((r) => ({ rid: r.rid, id: r.pending! })) ?? [];
  const pendingKey = pending.map((p) => p.rid).join(",");
  useEffect(() => {
    const free = BRING_AT_ONCE - bringing.current.size;
    for (const p of pending.filter((x) => !bringing.current.has(x.rid)).slice(0, Math.max(0, free))) {
      bringing.current.add(p.rid);
      void (async () => {
        try {
          const res = await fetch("/api/studio/clip", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reel_id: p.id }) });
          const b = (await res.json().catch(() => null)) as (Clip & { error?: string }) | null;
          if (!res.ok || !b?.url) throw new Error(b?.error ?? `HTTP ${res.status}`);
          setRunById(p.rid, (r) => ({ ...r, pending: undefined, reel: { id: b.reel_id, url: b.url, seconds: b.seconds, poster: b.poster, handle: b.handle, folder: null } }));
        } catch (e) {
          setRunById(p.rid, (r) => ({ ...r, pending: undefined }));
          toast({ kind: "err", title: "A reel could not be brought over", detail: e instanceof Error ? e.message : String(e) });
        } finally {
          bringing.current.delete(p.rid);
          setBatchState((b) => (b ? { ...b } : b));
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey, batch]);

  const run = batch ? (batch.runs.find((r) => r.rid === batch.active) ?? batch.runs[0]) : null;

  // the app's blurred backdrop: the reel's poster (or the frame), as on every other screen
  useAmbient(run?.reel?.poster ? thumbUrl(run.reel.poster, 400) : run?.frame ? thumbUrl(run.frame, 400) : null);

  const allTries = useMemo(() => (batch ? batch.runs.flatMap((r) => Object.values(r.steps).flatMap((s) => s.tries.map((t) => t.id))) : []), [batch]);
  const tries = useTries(allTries);
  const chosenFor = useCallback(
    (r: RunState, key: string): string | null => {
      const id = r.steps[key]?.chosen;
      const t = id ? tries.byId[id] : undefined;
      return t?.status === "done" ? t.url : null;
    },
    [tries.byId],
  );
  const chosenUrl = useCallback((key: string): string | null => (run ? chosenFor(run, key) : null), [run, chosenFor]);

  if (!batch || !run) return <div className="bp" />;
  const runs = batch.runs;
  const character = characters?.find((c) => c.id === run.characterId) ?? null;
  const tabs = [{ key: REEL_TAB, label: "Reel" }, ...bp.steps.map((s) => ({ key: s.key, label: s.label }))];
  const doneTab = (key: string) => (key === REEL_TAB ? !!run.frame : !!chosenUrl(key) || run.steps[key]?.skipped);

  // a reel on screen keeps the step the page is on
  const openReel = (rid: string) => setBatch((b) => ({ ...b, active: rid, runs: b.runs.map((r) => (r.rid === rid ? { ...r, tab: run.tab } : r)) }));
  const addReel = () =>
    setBatch((b) => {
      const r = { ...newRun(bp, run.characterId), tab: REEL_TAB };
      return { ...b, runs: [...b.runs, r], active: r.rid };
    });
  const removeReel = (rid: string) =>
    setBatch((b) => {
      const left = b.runs.filter((r) => r.rid !== rid);
      if (!left.length) return newBatch(bp, run.characterId);
      const i = b.runs.findIndex((r) => r.rid === rid);
      return { ...b, runs: left, active: b.active === rid ? left[Math.min(i, left.length - 1)].rid : b.active };
    });

  // the button at the top right; in a batch: on the Reel tab the next reel still without a frame, on a step the
  // next step once any reel has a result in use, after the last step another reel
  const next: Next & { reel?: string; add?: boolean } = (() => {
    const one = nextOf(bp, run, chosenUrl);
    if (runs.length < 2) return one;
    const i = runs.findIndex((r) => r.rid === run.rid);
    const after = [...runs.slice(i + 1), ...runs.slice(0, i)];
    if (run.tab === REEL_TAB) {
      const lack = after.find((r) => !r.frame && (r.reel || r.pending));
      if (run.frame && lack) return { label: "Next reel", to: REEL_TAB, enabled: true, reel: lack.rid };
      return one;
    }
    const step = bp.steps.find((s) => s.key === run.tab);
    if (!step) return one;
    const any = runs.some((r) => !!chosenFor(r, step.key));
    if (one.to === REEL_TAB) return { label: "Add a reel", to: REEL_TAB, enabled: true, add: true };
    if (!one.enabled && any && !one.skip) return { ...one, enabled: true, why: undefined };
    return one;
  })();

  const goNext = () => {
    if (!next.enabled || !next.to) return;
    if (next.reel) return openReel(next.reel);
    if (next.add) return addReel();
    if (next.to === REEL_TAB && run.tab !== REEL_TAB) {
      // the last step's "New reel": a fresh run, same character
      setBatch((b) => ({ ...b, runs: b.runs.map((r) => (r.rid === run.rid ? { ...newRun(bp, r.characterId), rid: r.rid } : r)) }));
      return;
    }
    const from = run.tab;
    // a skip passes over the step for every reel without a result there
    setAllRuns((r) => ({
      ...r,
      tab: next.to!,
      ...(next.skip && !chosenFor(r, from) ? { steps: { ...r.steps, [from]: { ...r.steps[from], skipped: true } } } : {}),
    }));
  };

  // the strip's marks: where each reel stands on the tab on screen
  const marks = runs.map((r) => {
    if (run.tab === REEL_TAB) return r.frame ? ("chosen" as const) : r.pending ? ("working" as const) : ("blocked" as const);
    return standOf({ bp, run: r, stepKey: run.tab, character, tries: tries.byId, errs }).kind;
  });

  return (
    <div className="bp">
      <header className="bp-bar">
        <span className="bp-glass" aria-hidden />
        <div className="bp-title">
          <span className="t">Blueprints</span>
          <span className="test" title="A test page: the Studio is unchanged">Test</span>
          <span className="sep" aria-hidden>/</span>
          <Menu label="Blueprint" value={bp.id} options={BLUEPRINTS.map((b) => ({ value: b.id, label: b.name }))} onPick={switchBlueprint} strong />
          <CharacterMenu characters={characters} value={character} handle={run.reel?.handle ?? null} onPick={(id) => setAllRuns((r) => withCharacter(r, id))} />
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
                      onPick={(v) =>
                        setAllRuns((r) => ({ ...r, ...(r.rid === run.rid ? { tab: t.key } : {}), steps: { ...r.steps, [t.key]: { ...r.steps[t.key], model: v } } }))
                      }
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
            {next.add ? Icon.plus(14) : Icon.arrow(14)}
          </button>
        </div>
      </header>
      <ReelStrip runs={runs} active={run.rid} marks={marks} onOpen={openReel} onAdd={addReel} onRemove={removeReel} />
      {run.tab === REEL_TAB ? (
        <ReelPanel key={run.rid} run={run} setRun={setRun} characters={characters} onCharacter={(id) => setAllRuns((r) => withCharacter(r, id))} />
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
          runs={runs}
          setRunById={setRunById}
          setAllRuns={setAllRuns}
          chosenFor={chosenFor}
          errs={errs}
          setErr={setErr}
          onOpenReel={openReel}
          characters={characters}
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
