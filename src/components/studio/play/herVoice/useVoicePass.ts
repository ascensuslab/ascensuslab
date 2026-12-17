"use client";

// RV1c Part B (2026-12-05, docs/VOICE.md "Her voice in the Studio"): the lip-sync pass. A Studio try made with her voice
// by the lip-sync method (its run's params.studio.herVoice, method "lipsync") that settles with a video gets ONE more run
// through the same runDefinition path: the chosen lip-sync model (Sync v3; VEED removed 2026-12-17) with that video and her line's public
// MP3, the same character, the note "Her voice · lip-sync", its own stamp { page: "voice", voiceOf: <the try> } — the
// strip reads only pages null / "helper", so the pass is never a try of its own: the try shows "Adding her voice…", then
// the voiced video (the silent original stays reachable).
// The chain is client-side (the preview): a try sent on THIS visit starts its pass by itself; any other try whose pass
// never started or failed (the page was closed) shows "Add her voice", which starts it from the stamp. Never twice for
// one try: a pass already linked (read from the database by its voiceOf) or started on this visit blocks another, unless
// every linked pass failed. RLS select-own reads only; nothing is read for anyone off the RV gate (`on`).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useTries, type TryView } from "@/components/blueprints/useTries";
import { WorkflowsApiError, runDefinition, type RunStartAnswer } from "@/lib/workflows/client";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { LIPSYNC_NOTE, lipSyncInputsOf, lipSyncModelOf, readHerVoiceStamp, voicePassStampOf, type HerVoiceStamp } from "@/lib/voice/herVoice";
import { readLipModels } from "./useHerVoice";

type Got = { stamps: Record<string, { hv: HerVoiceStamp | null; cid: string | null }>; passes: Record<string, string[]> };
type StampRow = { id: string; hv: unknown; cid: string | null };
type PassRow = { id: string; of: string | null; created_at: string };

/** what the try on show says about her voice */
export type VoicePassState =
  | { kind: "none" }
  | { kind: "adding" }
  | { kind: "done"; url: string }
  | { kind: "ready"; error: string | null };

async function readLinks(ids: readonly string[]): Promise<Got> {
  const db = createClient();
  const [s, p] = await Promise.all([
    db.from("workflow_runs").select("id, hv:params->studio->herVoice, cid:params->>characterId").in("id", ids as string[]),
    db.from("workflow_runs").select("id, of:params->studio->>voiceOf, created_at").in("params->studio->>voiceOf", ids as string[]).order("created_at", { ascending: false }),
  ]);
  if (s.error) throw new Error(s.error.message);
  if (p.error) throw new Error(p.error.message);
  const stamps: Got["stamps"] = {};
  for (const r of (s.data ?? []) as unknown as StampRow[]) stamps[r.id] = { hv: readHerVoiceStamp({ herVoice: r.hv }), cid: r.cid ?? null };
  const passes: Got["passes"] = {};
  for (const r of (p.data ?? []) as unknown as PassRow[]) if (r.of) (passes[r.of] ??= []).push(r.id);
  return { stamps, passes };
}

export function useVoicePass(opts: {
  on: boolean;
  /** the plain video tries (their run ids) */
  ids: readonly string[];
  /** their states (useTries) */
  views: Record<string, TryView>;
  /** the Atlas key is missing → the key dialog */
  onNoKey: () => void;
}) {
  const { on, views, onNoKey } = opts;
  const ids = useMemo(() => (on ? [...opts.ids] : []), [on, opts.ids]);
  const key = ids.join(",");
  const [got, setGot] = useState<Got>({ stamps: {}, passes: {} });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const list = key ? key.split(",") : [];
    if (!list.length) return;
    let live = true;
    readLinks(list)
      .then((g) => live && setGot(g))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [key, tick]);
  // the passes started on this visit (before their row is read), the errors of a pass that could not start, the tries
  // whose pass is being sent now (`starting`: the guard, read only in handlers; `sending`: what the page shows)
  const [mine, setMine] = useState<Record<string, string>>({});
  const [errs, setErrs] = useState<Record<string, string>>({});
  const starting = useRef<Set<string>>(new Set());
  const [sending, setSending] = useState<Record<string, true>>({});
  /** the tries sent on this visit with her voice — their stamp known here, their pass starts by itself (once) */
  const [fresh, setFresh] = useState<Got["stamps"]>({});
  const [autoDone, setAutoDone] = useState<Record<string, true>>({});
  const markFresh = useCallback((id: string, hv: HerVoiceStamp, cid: string | null) => setFresh((m) => ({ ...m, [id]: { hv, cid } })), []);
  const stamps = useMemo(() => ({ ...got.stamps, ...fresh }), [got.stamps, fresh]);

  const passOf = (id: string): string | null => mine[id] ?? got.passes[id]?.[0] ?? null;
  const passIds = useMemo(() => [...new Set([...Object.values(mine), ...Object.values(got.passes).map((x) => x[0])])], [mine, got.passes]);
  const passViews = useTries(passIds).byId;

  const start = useCallback(
    async (tryId: string) => {
      const v = views[tryId];
      const s = stamps[tryId];
      if (!v || v.status !== "done" || !v.url || !s?.hv || s.hv.method !== "lipsync") return;
      if (starting.current.has(tryId)) return;
      const linked = mine[tryId] ?? got.passes[tryId]?.[0];
      if (linked && passViews[linked]?.status !== "failed") return;
      starting.current.add(tryId);
      setSending((m) => ({ ...m, [tryId]: true }));
      setErrs((m) => {
        const n = { ...m };
        delete n[tryId];
        return n;
      });
      try {
        const lip = (await readLipModels())[s.hv.engine ?? "sync3"];
        if (!lip) throw new Error("The lip-sync model could not be read.");
        const b = lipSyncInputsOf(lip.fields, v.url, s.hv.audioUrl);
        if (!b.ok) throw new Error(b.error);
        const id = crypto.randomUUID();
        const out = (await runDefinition({
          definition: modelDefinition(lip, { advanced: true }),
          inputs: b.inputs,
          id,
          ...(s.cid ? { characterId: s.cid } : {}),
          note: LIPSYNC_NOTE,
          stamp: { model: lipSyncModelOf(s.hv.engine ?? "sync3"), provider: "atlas" },
          studio: voicePassStampOf(tryId, lip.id, s.hv),
        })) as RunStartAnswer;
        setMine((m) => ({ ...m, [tryId]: id }));
        if (out.status === "failed" || out.status === "cancelled") {
          const e = (out.steps as { error?: string | null }[]).find((x) => typeof x.error === "string" && x.error)?.error;
          setErrs((m) => ({ ...m, [tryId]: e ?? "The lip-sync run failed." }));
        }
      } catch (e) {
        if (e instanceof WorkflowsApiError && e.status === 428) onNoKey();
        setErrs((m) => ({ ...m, [tryId]: e instanceof Error ? e.message : String(e) }));
      } finally {
        starting.current.delete(tryId);
        setSending((m) => {
          const n = { ...m };
          delete n[tryId];
          return n;
        });
        setTick((t) => t + 1);
      }
    },
    [views, stamps, got.passes, mine, passViews, onNoKey],
  );

  // a try sent on this visit: its pass starts by itself once its video is there — once (autoDone)
  const due = Object.keys(fresh).filter((id) => !autoDone[id] && views[id]?.status === "done" && fresh[id].hv?.method === "lipsync" && !got.passes[id]?.length && !mine[id]);
  const dueKey = due.join(",");
  useEffect(() => {
    if (!dueKey) return;
    queueMicrotask(() => {
      for (const id of dueKey.split(",")) {
        setAutoDone((m) => ({ ...m, [id]: true }));
        void start(id);
      }
    });
  }, [dueKey, start]);

  const stateOf = (tryId: string): VoicePassState => {
    const s = stamps[tryId]?.hv;
    if (!s || s.method !== "lipsync" || views[tryId]?.status !== "done") return { kind: "none" };
    const p = passOf(tryId);
    const pv = p ? passViews[p] : undefined;
    if (pv?.status === "done" && pv.url) return { kind: "done", url: pv.url };
    if (errs[tryId]) return { kind: "ready", error: errs[tryId] };
    if (pv?.status === "failed") return { kind: "ready", error: pv.error };
    if (p || sending[tryId] || (fresh[tryId] && !autoDone[tryId])) return { kind: "adding" };
    return { kind: "ready", error: null };
  };
  return { stateOf, start, markFresh };
}
