"use client";
// VE8 (2026-12-14, docs/changes/2026-12-14-dub-resume-ve8.md): a Dubbing + Lip-sync try whose lip-sync failed goes on from
// its dub. The failed tries of the open session are read once each (their run and step rows, the person's own: RLS
// select-own, as steps/useRunSteps.ts); the press names the failed try and the model, the server does the rest. A
// resume is a new try of the session. One launch at a time, for one try or for all of them.
// VE9 (docs/changes/2026-12-14-lip-sync-again-ve9.md): the finished try on show is read the same way (useVoiceRelip).

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { TryView } from "@/components/blueprints/triesView";
import { VOICE_ENGINE, isVoiceEngine, launchLock } from "@/lib/studio/voiceEngine";
import { openSession } from "@/lib/studio/session";
import { relipOf, resumableOf, resumeLipOf, resumeCredits, resumeCreditsWords, resumeUsd, resumedBy, voiceResumeBodies, type Relipable, type Resumable, type ResumeRow, type ResumeRun } from "@/lib/studio/voiceResume";
import { VOICE_STEP, type LipModel } from "@/lib/voiceEngine/model";
import type { NewTry, StudioTry } from "../useStudioRuns";
import { useMediaSize } from "../useMediaSize";
import { sendVoiceRuns } from "./useVoiceEngine";

/** a read that failed, or a run not written as ended yet (its lip-sync's row says so first), is read again: 2 min at most */
const AGAIN_MS = 5_000;
const AGAIN_MAX = 24;
/** failed tries read already (an ended run never changes); null = nothing to resume in it */
const read = new Map<string, Resumable | null>();
/** VE9: finished tries read already */
const finished = new Map<string, Relipable>();
/** VX1: finished tries whose video a model no longer offered made (VEED's): read, nothing to offer */
const offNow = new Set<string>();
const known = (id: string) => read.has(id) || finished.has(id) || offNow.has(id);

async function readEnded(ids: readonly string[]): Promise<void> {
  const db = createClient();
  const list = ids as string[];
  const [runs, steps] = await Promise.all([
    db.from("workflow_runs").select("id, status, error, given:inputs->>audio, reel:inputs->>video").in("id", list),
    db.from("workflow_steps").select("run_id, key, status, error, audio:outputs->>audio").in("run_id", list),
  ]);
  if (runs.error || steps.error) throw new Error((runs.error ?? steps.error)!.message);
  const rows = (steps.data ?? []) as unknown as ResumeRow[];
  for (const run of (runs.data ?? []) as unknown as (ResumeRun & { status: string })[]) {
    if (run.status === "failed" || run.status === "cancelled") read.set(run.id, resumableOf(run, rows));
    else if (run.status === "done") {
      // the two reads are not one moment: a run ended between them has no finished lip-sync in its rows yet, so it is read again
      const r = relipOf(run, rows);
      if (r) finished.set(run.id, r);
      else if (rows.some((x) => x.run_id === run.id && x.key !== VOICE_STEP.voice && x.status === "done")) offNow.add(run.id);
    }
  }
}

/** reads the ended tries named (ids joined by a comma), once each; draws again when they are in */
function useEnded(key: string): void {
  const [, bump] = useState(0);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const go = (left: number) => {
      const want = key.split(",").filter((id) => id && !known(id));
      if (!want.length) return;
      void readEnded(want)
        .catch(() => undefined)
        .then(() => {
          if (!live) return;
          bump((n) => n + 1);
          if (left && want.some((id) => !known(id))) timer = setTimeout(() => go(left - 1), AGAIN_MS);
        });
    };
    go(AGAIN_MAX);
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [key]);
}

export function useVoiceResume(o: {
  allowed: boolean;
  tries: readonly StudioTry[];
  views: Readonly<Record<string, TryView>>;
  /** the tries whose press failed, with its words */
  errs: Readonly<Record<string, string>>;
  add: (t: NewTry) => void;
  select: (id: string) => void;
  drop: (id: string) => void;
  failed: (id: string, why: string) => void;
}) {
  const { allowed, tries, views, errs, add, select, drop, failed } = o;
  const failedIds = useMemo(() => (allowed ? tries.filter((t) => isVoiceEngine(t.model) && views[t.id]?.status === "failed").map((t) => t.id) : []), [allowed, tries, views]);
  const key = failedIds.join(",");
  useEnded(key);

  const by = resumedBy(tries, (id) => !!errs[id] && !views[id]);
  /** every failed try of the session that can be resumed and has not been, the oldest first (the new tries keep their order) */
  const open = failedIds.flatMap((id) => (by.has(id) ? [] : [read.get(id)])).filter((r): r is Resumable => !!r).reverse();
  const sizes = useMediaSize(open.flatMap((r) => (r.reel ? [{ url: r.reel, kind: "video" as const }] : [])));
  const secondsOf = (r: Resumable) => (r.reel ? (sizes.get(r.reel)?.seconds ?? null) : null);

  /** the model picked per try; none = the one offered */
  const [picks, setPicks] = useState<Record<string, LipModel>>({});
  const [launch] = useState(launchLock);
  const [sending, setSending] = useState(false);
  const resume = useCallback(
    (ids: readonly string[], lip: LipModel) =>
      launch(async () => {
        setSending(true);
        try {
          const bodies = voiceResumeBodies(ids, lip, openSession(), () => crypto.randomUUID());
          const at = Date.now();
          bodies.forEach((b, i) => {
            const from = tries.find((t) => t.id === b.resume);
            add({ id: b.id, at: at + i, model: VOICE_ENGINE, template: null, original: null, prompt: from?.prompt ?? "", characterId: from?.characterId ?? null, resumeOf: b.resume });
          });
          const last = bodies[bodies.length - 1];
          select(last.id);
          const gone = await sendVoiceRuns(bodies, { drop, failed });
          // the one on show was refused: back to the try it came from
          if (gone.includes(last.id)) select(last.resume);
        } finally {
          setSending(false);
        }
      }),
    [launch, tries, add, select, drop, failed],
  );

  /** the failed try on show: what it offers, or the try that resumed it; null = the usual failure */
  const of = (id: string) => {
    const r = allowed && views[id]?.status === "failed" ? read.get(id) : null;
    if (!r) return null;
    const lip = picks[id] ?? resumeLipOf(r);
    return { ...r, lip, resumedBy: by.get(id) ?? null, usd: resumeUsd(lip, [secondsOf(r)]), credits: resumeCredits(lip, [secondsOf(r)]), uses: resumeCreditsWords(lip, secondsOf(r)), all: open.length > 1 ? { ids: open.map((x) => x.id), usd: resumeUsd(lip, open.map(secondsOf)), credits: resumeCredits(lip, open.map(secondsOf)) } : null };
  };
  const pick = (id: string, lip: LipModel) => setPicks((m) => ({ ...m, [id]: lip }));
  return { of, pick, resume, sending };
}
export type VoiceResumeApi = ReturnType<typeof useVoiceResume>;
export type VoiceResumeView = NonNullable<ReturnType<VoiceResumeApi["of"]>>;

/** VE9 · the finished try on show: the model that made it and what it would be lip-synced again with (the same one until
 *  he picks another), at the lip-sync's price; null = not read yet, or not his to read */
export function useVoiceRelip(id: string) {
  useEnded(id);
  const r = finished.get(id) ?? null;
  const sizes = useMediaSize(r?.again && r.reel ? [{ url: r.reel, kind: "video" as const }] : []);
  const [picked, pick] = useState<LipModel | null>(null);
  if (!r) return null;
  const lip = picked ?? r.made;
  const seconds = r.reel ? (sizes.get(r.reel)?.seconds ?? null) : null;
  return { ...r, lip, pick, usd: resumeUsd(lip, [seconds]), credits: resumeCredits(lip, [seconds]), uses: resumeCreditsWords(lip, seconds) };
}
