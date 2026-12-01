"use client";

// Character swap in the Video Studio (CSW4, 2026-12-01 — the handoff's section 5): the bar's state (the reel in the place,
// Quality, the tick "Stop at the swap to check" kept per person, Tries, Generate's price), its presses (Generate = one run
// per try; a changed step = a new try reusing what was paid; Make the video on a stopped try = its run continued; Keep),
// and its tries read back from their runs (every 4 s while one works; a run stopped at the swap rests until continued).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CharacterWithAssets } from "@/lib/characters";
import { herThree, type HerThree } from "@/lib/studio/characterSwap";
import { picUsed, readStudioStamp, type StudioDraft, type StudioPic } from "@/lib/studio/play";
import {
  CHARACTER_SWAP_VIDEO, NOT_A_REEL, SWAP_VIDEO_NAME, expressionsNote, expressionsOf, generateUsd, readVideoStamp, readVideoSwapSettings, reelOf, stopKey, swapVideoAccepts, videoBlocked, videoSwapBody,
  type VideoNext, type VideoQuality,
} from "@/lib/characterSwap/video";
import { getRun, continueRun, WorkflowsApiError } from "@/lib/workflows/client";
import { invalidate } from "@/lib/clientCache";
import { openProviderKeyDialog } from "@/components/shell/KeyMeta";
import { toast } from "@/components/ui/feedback";
import type { ProviderId } from "@/lib/providers";
import type { RunView } from "@/lib/workflows/types";
import type { StudioTry } from "../useStudioRuns";
import { useMediaSize } from "../useMediaSize";
import { toolRows } from "../engineCustom";
import { useTeam } from "@/lib/useTeam";

const POLL_MS = 4_000;
/** a run that will not move by itself: ended, or stopped at the swap */
const resting = (v: RunView | undefined) => v?.status === "done" || v?.status === "failed" || v?.status === "cancelled" || v?.status === "paused";

/** the runs of Character swap · video, read back */
export function useSwapVideoViews(ids: readonly string[]): { byId: Record<string, RunView>; refresh: (id?: string) => void; set: (v: RunView) => void } {
  const [byId, setById] = useState<Record<string, RunView>>({});
  const seen = useRef<Record<string, RunView>>({});
  const [tick, setTick] = useState(0);
  /** read again (a run continued: its old view is forgotten so it is polled) */
  const refresh = useCallback((id?: string) => {
    if (id) delete seen.current[id];
    setTick((t) => t + 1);
  }, []);
  const set = useCallback((v: RunView) => {
    seen.current = { ...seen.current, [v.id]: v };
    setById((m) => ({ ...m, [v.id]: v }));
  }, []);
  const key = ids.join(",");
  useEffect(() => {
    const list = key ? key.split(",") : [];
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const round = async () => {
      const want = list.filter((id) => !resting(seen.current[id]));
      if (!want.length) return;
      const got = await Promise.all(want.map((id) => getRun(id).catch(() => null)));
      if (!live) return;
      const next: Record<string, RunView> = {};
      got.forEach((v, i) => v && (next[want[i]] = v));
      seen.current = { ...seen.current, ...next };
      setById((m) => ({ ...m, ...next }));
      if (want.some((id) => !resting(seen.current[id]))) {
        invalidate("wf:run:");
        timer = setTimeout(() => void round(), POLL_MS);
      }
    };
    void round();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [key, tick]);
  return { byId, refresh, set };
}

/** POST /api/studio/swap/video → null when the run is on its way, else why not (a missing key opens its dialog); `made` false = the
 *  route refused it (a 4xx answer: every refusal comes before the run's row), so no run has that id */
export async function startVideoSwap(body: Record<string, unknown>): Promise<{ why: string; made: boolean } | null> {
  try {
    const res = await fetch("/api/studio/swap/video", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const b = (await res.json().catch(() => null)) as { error?: string; missing?: unknown; status?: string; steps?: { error?: string | null }[] } | null;
    if (!res.ok) {
      const missing = Array.isArray(b?.missing) ? (b.missing.filter((x) => typeof x === "string") as ProviderId[]) : [];
      if (res.status === 428 && missing[0]) openProviderKeyDialog(missing[0]);
      throw new WorkflowsApiError(res.status, b?.error ?? `HTTP ${res.status}`);
    }
    invalidate("wf:runs");
    if (b?.status === "failed" || b?.status === "cancelled") return { why: b.steps?.find((x) => x.error)?.error ?? "The run failed.", made: true };
    return null;
  } catch (e) {
    const refused = e instanceof WorkflowsApiError && e.status >= 400 && e.status < 500;
    return { why: e instanceof Error ? e.message : String(e), made: !refused };
  }
}

const readStop = (who: string): boolean => {
  try {
    return window.localStorage.getItem(stopKey(who)) !== "0";
  } catch {
    return true;
  }
};

export function useSwapVideo({ on, draft, setDraft, character, herSwap, add, drop, select, tries: runIds }: {
  on: boolean;
  draft: StudioDraft | null;
  setDraft: (f: (d: StudioDraft) => StudioDraft) => void;
  character: CharacterWithAssets | null;
  /** CSW2: her pictures replaced for this bar only (picked in Her photos), over the character's own */
  herSwap?: Partial<HerThree>;
  add: (t: StudioTry) => void;
  /** a refused press's try goes again (no run was made) */
  drop: (id: string) => void;
  select: (key: string) => void;
  /** the page's tries of this engine (their run ids) */
  tries: readonly string[];
}) {
  const views = useSwapVideoViews(runIds);
  // the tick is the person's
  const who = useTeam().actor.id;
  const [sending, setSending] = useState(false);
  // the tick: ticked by default, kept per person (read after mount: localStorage)
  const [stop, setStopState] = useState(true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a read of localStorage after mount (and per person)
    setStopState(readStop(who));
  }, [who]);
  const setStop = (v: boolean) => {
    setStopState(v);
    try {
      window.localStorage.setItem(stopKey(who), v ? "1" : "0");
    } catch {
      /* a private window: for this visit only */
    }
  };

  const settings = readVideoSwapSettings(draft?.settings[CHARACTER_SWAP_VIDEO]);
  const reel = draft ? reelOf(draft.pictures) : null;
  // the reel's length, read in the browser (undefined = still reading, null = not read)
  const reelMedia = useMemo(() => (on && reel ? [{ url: reel.url, kind: "video" as const }] : []), [on, reel]);
  const read = useMediaSize(reelMedia).get(reel?.url ?? "");
  const reelSeconds = !reel ? null : read === undefined ? undefined : (read?.seconds ?? null);
  // CSW2: her pictures picked in Her photos for this bar replace hers (the character keeps them)
  const her = useMemo(() => ({ ...herThree(character), ...herSwap }), [character, herSwap]);
  // her Expressions picture, else her Faces sheet, else her face (expressionsOf): Generate is no longer off without one
  const exp = useMemo(() => expressionsOf(character, her.face), [character, her.face]);
  const expressions = exp.url;
  const expNote = expressionsNote(exp.from, character?.name ?? null);
  const seconds = reel ? (reelSeconds ?? null) : null;
  const tries = draft?.tries ?? 1;
  const blocked = videoBlocked(reel, draft?.characterId ?? null, her, expressions, character?.name ?? null) ?? (reelSeconds === undefined ? "Reading the reel's length…" : null);
  const price = reel ? generateUsd({ stop, seconds, quality: settings.quality, tries }) : null;

  const send = async (body: ReturnType<typeof videoSwapBody>) => {
    add({ id: body.id, at: Date.now(), model: CHARACTER_SWAP_VIDEO, template: null, original: null });
    select(body.id);
    const no = await startVideoSwap(body as unknown as Record<string, unknown>);
    if (!no) return true;
    if (!no.made) drop(body.id);
    toast({ kind: "err", title: "Not sent", detail: no.why });
    // a refusal is the same for the next try: the press stops there
    return no.made;
  };

  const generate = async () => {
    if (!draft || sending) return;
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    setSending(true);
    try {
      for (let i = 0; i < tries; i++) {
        if (!(await send(videoSwapBody({ id: crypto.randomUUID(), reel: reel!, characterId: draft.characterId!, her, expressions: expressions!, quality: settings.quality, cutout: "bria", stop, seconds })))) break;
      }
    } finally {
      setSending(false);
    }
  };

  /** the black button of a try: its run continued (Make the video, nothing changed) or a new try reusing what was paid */
  const again = async (view: RunView, no: number, next: VideoNext) => {
    if (next.resume) {
      try {
        await continueRun(view.id);
        views.refresh(view.id);
      } catch (e) {
        if (e instanceof WorkflowsApiError && e.status === 428) openProviderKeyDialog("atlas");
        toast({ kind: "err", title: "Not continued", detail: e instanceof Error ? e.message : String(e) });
      }
      return;
    }
    const st = readStudioStamp(view.studio);
    const sv = readVideoStamp(view.studio);
    const i = view.inputs;
    const body = (Array.isArray(i.bodyRefs) ? i.bodyRefs : []) as string[];
    const cid = typeof i.characterId === "string" ? i.characterId : (st?.characterId ?? null);
    const reelUrl = typeof i.reel === "string" ? i.reel : null;
    if (!reelUrl || !cid || typeof i.face !== "string" || typeof i.expressions !== "string") return toast({ kind: "err", title: "Not sent", detail: "That try does not hold what was sent." });
    await send(
      videoSwapBody({
        id: crypto.randomUUID(),
        reel: st?.pictures[0] ?? { url: reelUrl, kind: "video", label: "", from: "" },
        characterId: cid,
        her: { face: i.face, bust: body[0] ?? null, body: body[1] ?? null },
        expressions: i.expressions,
        quality: next.quality,
        cutout: next.cutout,
        stop: next.stop,
        seconds: sv?.seconds ?? null,
        look: i.look && typeof i.look === "object" ? (i.look as Record<string, string>) : null,
        reuse: next.reuse,
        from: { runId: view.id, no },
      }),
    );
  };

  /** Keep: the try marked kept (its stamp); the view read again */
  const keep = async (runId: string, kept: boolean) => {
    try {
      const res = await fetch("/api/studio/swap/video/keep", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: runId, kept }) });
      const b = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(b?.error ?? `HTTP ${res.status}`);
      const v = await getRun(runId);
      views.set(v);
    } catch (e) {
      toast({ kind: "err", title: kept ? "Not kept" : "Not changed", detail: e instanceof Error ? e.message : String(e) });
    }
  };

  /** the place's drop contract (what it takes; an item put in — a reel first and sent, the page's other files kept; a
   *  picture is refused with the words) */
  const accepts = swapVideoAccepts;
  const receive = (item: StudioPic): boolean => {
    if (!accepts(item)) {
      toast({ kind: "err", title: NOT_A_REEL, detail: "Drop a reel from Trending, Saved or your tries." });
      return false;
    }
    setDraft((d) => ({ ...d, pictures: [picUsed(item, true), ...d.pictures.filter((p) => p.url !== item.url)] }));
    return true;
  };
  const removeReel = () => reel && setDraft((d) => ({ ...d, pictures: d.pictures.filter((p) => p.url !== reel.url) }));
  const setQuality = (q: VideoQuality) => setDraft((d) => ({ ...d, settings: { ...d.settings, [CHARACTER_SWAP_VIDEO]: { quality: q } } }));

  /** a tool opened with a picture in (Open in Cut-out; the Keyframe row): the tool's engine on this page, the picture first.
   *  The tools are picks of the Image Studio (CSW3): while the Video Studio's menu does not list one as ready, the press
   *  says where it is and changes nothing. */
  const openTool = (tool: "cutout" | "keyframe", url: string) => {
    const id = `tool:${tool}`;
    const row = toolRows("video").find((r) => r.id === id);
    if (!row?.ready) return toast({ kind: "ok", title: `${row?.name ?? "That tool"} is in the Image Studio`, detail: "Download the picture, or drag it from Your tries there." });
    const pic: StudioPic = { url, kind: tool === "keyframe" ? "video" : "image", label: tool === "keyframe" ? "The reel" : "The swap's cut-out", from: SWAP_VIDEO_NAME };
    setDraft((d) => ({ ...d, model: id, pictures: [picUsed(pic, true), ...d.pictures.filter((p) => p.url !== url)] }));
  };

  return { on, views, openTool, settings, setQuality, stop, setStop, reel, removeReel, her, expressions, expNote, seconds, blocked, price, sending, generate, again, keep, accepts, receive };
}
