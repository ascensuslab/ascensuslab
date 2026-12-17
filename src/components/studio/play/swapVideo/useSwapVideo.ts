"use client";

// Character swap in the Video Studio (CSW4, 2026-12-01 — the handoff's section 5): the bar's state (the reel in the place,
// Quality, the tick "Stop at the swap to check" kept per person, Tries, Generate's price), its presses (Generate = one run
// per try; a changed step = a new try reusing what was paid; Make the video on a stopped try = its run continued; Keep),
// and its tries read back from their runs (every 4 s while one works; a run stopped at the swap rests until continued).
// BK1 (2026-12-01, the owner: "remove blueprint entirely and just use that engine but in like bulk mode"): the place takes
// several reels (a drop ADDS; at most SWAP_BULK_MAX); Generate = one run per reel per try, the price summed (each reel its
// own length); a refusal stops the rest. (Continue all removed 12-02, the owner: "remove that button".)
// KP1 (2026-12-02, the owner: "by default it should prompt u to select keyframe when u run the videos"): Generate first
// asks for each reel's keyframe (KeyframeQueue: one reel after the other, Enter takes the frame), then sends the runs
// with those times; the tick "Neon picks the keyframe" (off by default, kept per person) sends them straight away. A try
// whose Neon pick was refused waits at its Keyframe step for a hand pick (one, or "Pick N keyframes" for all of them).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CharacterWithAssets } from "@/lib/characters";
import { DEFAULT_CUTOUT } from "@/lib/characterSwap/videoDefinition";
import { readVideoMatch, samPromptFor, type SwapMatch } from "@/lib/characterSwap/templates";
import { pressLook, readStoredLook } from "@/lib/characterSwap/look";
import { readKrea2Config } from "@/lib/krea2/loras";
import { SWAP_BULK_MAX, bulkFull, herThree, type HerThree } from "@/lib/studio/characterSwap";
import { picUsed, readStudioStamp, type StudioDraft, type StudioPic } from "@/lib/studio/play";
import {
  CHARACTER_SWAP_VIDEO, NOT_A_REEL, SWAP_VIDEO_NAME, autoKeyframeKey, bulkVideoUsd, expressionsNote, expressionsOf, pickNext, pickedAt, priceText, readVideoStamp, readVideoSwapSettings, reelsOf, stopKey, swapVideoAccepts, videoBlocked,
  videoPressBodies, videoSwapBody, videoTryOf, waitingPicksOf,
  type VideoNext, type VideoQuality, type VideoSwapSettings,
} from "@/lib/characterSwap/video";
import { continueRun, WorkflowsApiError } from "@/lib/workflows/client";
import { invalidate } from "@/lib/clientCache";
import { openProviderKeyDialog } from "@/components/shell/KeyMeta";
import { toast } from "@/components/ui/feedback";
import type { ProviderId } from "@/lib/providers";
import type { RunView } from "@/lib/workflows/types";
import type { StudioTry } from "../useStudioRuns";
import { useMediaSize } from "../useMediaSize";
import { toolRows } from "../engineCustom";
import { useTeam } from "@/lib/useTeam";
import { withSession } from "@/lib/studio/session";
import { finishedOf, forgetFinished, keepFinished } from "../swap/finishedViews";
import { readViews } from "../swap/useSwapViews";
import type { SavedSeed } from "@/lib/saved/rowsOfFiles";

const POLL_MS = 4_000;
const MAX_MISSING_TRIES = 2;
/** a run that will not move by itself: ended, or stopped at the swap */
const resting = (v: RunView | undefined) => v?.status === "done" || v?.status === "failed" || v?.status === "cancelled" || v?.status === "paused";

/** the runs of Character swap · video, read back */
export function useSwapVideoViews(ids: readonly string[]): { byId: Record<string, RunView>; refresh: (id?: string) => void; set: (v: RunView) => void; saved: SavedSeed | null } {
  // ST-3 (OP3): what this tab already read finished comes from finishedViews, never asked again
  const [byId, setById] = useState<Record<string, RunView>>(() => finishedOf(ids));
  const seen = useRef<Record<string, RunView>>(byId);
  const missing = useRef<Record<string, number>>({});
  // SV-seed (2026-12-14): the first read's Saved seed (useSwapViews' readViews — the hook's first read only)
  const [saved, setSaved] = useState<SavedSeed | null>(null);
  const firstAsked = useRef(false);
  const [tick, setTick] = useState(0);
  /** read again (a run continued: its old view is forgotten so it is polled) */
  const refresh = useCallback((id?: string) => {
    if (id) {
      forgetFinished(id);
      delete seen.current[id];
      delete missing.current[id];
    } else {
      missing.current = {};
    }
    setTick((t) => t + 1);
  }, []);
  const set = useCallback((v: RunView) => {
    forgetFinished(v.id);
    keepFinished({ [v.id]: v });
    seen.current = { ...seen.current, [v.id]: v };
    delete missing.current[v.id];
    setById((m) => ({ ...m, [v.id]: v }));
  }, []);
  const key = ids.join(",");
  useEffect(() => {
    const list = key ? key.split(",") : [];
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const known = finishedOf(list.filter((id) => !seen.current[id]));
    if (Object.keys(known).length) {
      seen.current = { ...seen.current, ...known };
      queueMicrotask(() => live && setById((m) => ({ ...m, ...known })));
    }
    const round = async () => {
      const want = list.filter((id) => !resting(seen.current[id]) && (missing.current[id] ?? 0) < MAX_MISSING_TRIES);
      if (!want.length) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const got = await readViews(want, firstAsked, setSaved);
      if (!live) return;
      if (got) {
        const next: Record<string, RunView> = {};
        for (const id of want) {
          const v = got[id];
          if (v) {
            next[id] = v;
            delete missing.current[id];
          } else {
            missing.current[id] = (missing.current[id] ?? 0) + 1;
          }
        }
        if (Object.keys(next).length) {
          keepFinished(next);
          seen.current = { ...seen.current, ...next };
          setById((m) => ({ ...m, ...next }));
        }
      }
      if (want.some((id) => !resting(seen.current[id]) && (missing.current[id] ?? 0) < MAX_MISSING_TRIES)) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => void round(), POLL_MS);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void round();
    };
    document.addEventListener("visibilitychange", onVisible);
    void round();
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onVisible);
      if (timer) clearTimeout(timer);
    };
  }, [key, tick]);
  return { byId, refresh, set, saved };
}

/** POST /api/studio/swap/video (or another system route of the Studio: `path`) → null when the run is on its way, else why not (a missing key opens its dialog); `made` false = the
 *  route refused it (a 4xx answer: every refusal comes before the run's row), so no run has that id */
export const startVideoSwap = (body: Record<string, unknown>, path = "/api/studio/swap/video"): Promise<RunRefusal | null> => postStudioRun(withSession(body), path);
export type RunRefusal = { why: string; made: boolean };
/** VE7: the same for a body whose session is in its stamp already (a press that sends many keeps the session it was
 *  pressed in, even when another is opened before the last one leaves) */
export async function postStudioRun(body: Record<string, unknown>, path: string): Promise<RunRefusal | null> {
  try {
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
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

/** a tick kept per person: its value, else the default (a private window: the default) */
const readTick = (key: string, dflt: boolean): boolean => {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? dflt : v === "1";
  } catch {
    return dflt;
  }
};
const writeTick = (key: string, v: boolean) => {
  try {
    window.localStorage.setItem(key, v ? "1" : "0");
  } catch {
    /* a private window: for this visit only */
  }
};

/** KP1: what the keyframe picker asks for — the reels in order, where each starts, and what its last button does */
export type KeyframeAsk = {
  items: { key: string; reel: StudioPic; seconds: number | null; at: number }[];
  /** the last button's words and price ("Generate 5 · ≈ $1.06") */
  go: { label: string; price: string | null };
  done: (times: number[]) => void;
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
  // the tick: ticked by default, kept per person (read after mount: localStorage)
  const [stop, setStopState] = useState(true);
  // KP1: "Neon picks the keyframe": off by default (a press asks for each reel's keyframe first)
  const [auto, setAutoState] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a read of localStorage after mount (and per person)
    setStopState(readTick(stopKey(who), true));
    setAutoState(readTick(autoKeyframeKey(who), false));
  }, [who]);
  const setStop = (v: boolean) => (setStopState(v), writeTick(stopKey(who), v));
  const setAuto = (v: boolean) => (setAutoState(v), writeTick(autoKeyframeKey(who), v));
  // KP1: the keyframe picker open (null = closed), and the times picked on this visit per reel (it opens on them again)
  const [asking, setAsking] = useState<KeyframeAsk | null>(null);
  const picked = useRef<Map<string, number>>(new Map());

  const settings = readVideoSwapSettings(draft?.settings[CHARACTER_SWAP_VIDEO]);
  // BK1: the reels in the place (every video in use, in order) — one run per reel per try
  const pics = draft?.pictures;
  const reels = useMemo(() => (pics ? reelsOf(pics) : []), [pics]);
  // each reel's length, read in the browser (undefined = still reading, null = not read)
  const reelMedia = useMemo(() => (on ? reels.map((r) => ({ url: r.url, kind: "video" as const })) : []), [on, reels]);
  const sizes = useMediaSize(reelMedia);
  const secondsOf = useCallback((url: string): number | null | undefined => {
    const read = sizes.get(url);
    return read === undefined ? undefined : (read?.seconds ?? null);
  }, [sizes]);
  const reading = reels.some((r) => secondsOf(r.url) === undefined);
  // CSW2: her pictures picked in Her photos for this bar replace hers (the character keeps them)
  const her = useMemo(() => ({ ...herThree(character), ...herSwap }), [character, herSwap]);
  // her Expressions picture, else her Faces sheet, else her face (expressionsOf): Generate is no longer off without one;
  // in bulk, the same one goes with every reel
  const exp = useMemo(() => expressionsOf(character, her.face), [character, her.face]);
  const expressions = exp.url;
  const expNote = expressionsNote(exp.from, character?.name ?? null);
  // TR1 (2026-12-17, Bartolic: "remove tries … if we wanna just click generate twice, we will click generate twice"): a
  // press makes one take per run — a second picture is a second press
  const blocked = videoBlocked(reels[0] ?? null, draft?.characterId ?? null, her, expressions, character?.name ?? null) ?? (reading ? "Reading the reels' length…" : null);
  const price = reels.length ? bulkVideoUsd({ stop, seconds: reels.map((r) => secondsOf(r.url) ?? null), quality: settings.quality, tries: 1, neonPicks: auto }) : null;
  /** the runs a press makes (one per reel) */
  const runsOf = reels.length;
  // the place's count, read by a drop before the page draws again (several land one after the other)
  const inPlace = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    inPlace.current = new Set(reels.map((r) => r.url));
  }, [reels]);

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
    if (!draft || asking) return;
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    if (auto) return press(null);
    // KP1: each reel's keyframe first, then the runs
    setAsking({
      items: reels.map((reel) => ({ key: reel.url, reel, seconds: secondsOf(reel.url) ?? null, at: picked.current.get(reel.url) ?? 0 })),
      go: { label: `Generate${runsOf > 1 ? ` ${runsOf}` : ""}`, price: price !== null ? priceText(price, true) : null },
      done: (times) => {
        reels.forEach((r, i) => picked.current.set(r.url, times[i]));
        void press(times);
      },
    });
  };
  /** the runs of a press: one per reel, each reel's keyframe picked by hand (`times`, in the reels' order) or by Neon (null) */
  const press = async (times: number[] | null) => {
    if (!draft) return;
    const bodies = videoPressBodies(
      reels.map((reel, i) => ({ reel, seconds: secondsOf(reel.url) ?? null, keyframeAt: times ? pickedAt(times[i], secondsOf(reel.url) ?? null) : null })),
      { characterId: draft.characterId!, her, expressions: expressions!, quality: settings.quality, match: settings.match, cutout: DEFAULT_CUTOUT, samPrompt: samPromptFor(character?.gender), stop, look: pressLook(readStoredLook(character?.settings?.look), "swap", readKrea2Config(character?.settings?.krea2)?.details) },
      1,
      () => crypto.randomUUID(),
    );
    // GN1: never a lock — each press sends in the background (its tries show at once); the next press can follow straight away
    for (const body of bodies) if (!(await send(body))) break;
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
        match: next.match,
        cutout: next.cutout,
        samPrompt: next.samPrompt,
        stop: next.stop,
        seconds: sv?.seconds ?? null,
        look: readStoredLook(i.look),
        reuse: next.reuse,
        from: { runId: view.id, no },
      }),
    );
  };


  /** KP1: a hand pick for tries — waiting at their Keyframe step (Use this frame: the try goes on from there) or a finished
   *  one's Pick another frame (Swap again); each a new try from it, Neon's read reused (pickNext) */
  const pickFor = (list: { view: RunView; no: number }[]) => {
    const tries = list.map((x) => ({ ...x, t: videoTryOf(x.view) })).filter((x) => x.t.reel);
    if (!tries.length) return;
    const sum = tries.reduce((a, x) => a + pickNext(x.t, 0).usd, 0);
    const one = pickNext(tries[0].t, 0);
    setAsking({
      items: tries.map((x) => ({ key: x.view.id, reel: { url: x.t.reel, kind: "video", label: `Try ${x.no}`, from: SWAP_VIDEO_NAME }, seconds: x.t.seconds, at: x.t.at ?? 0 })),
      go: { label: tries.length > 1 ? `Go on with ${tries.length}` : one.button, price: priceText(sum, true) },
      done: (times) => {
        void (async () => {
          for (const [i, x] of tries.entries()) await again(x.view, x.no, pickNext(x.t, times[i]));
        })();
      },
    });
  };
  /** KP1: the tries of this engine waiting for a keyframe picked by hand */
  const waiting = waitingPicksOf(runIds.map((id) => views.byId[id]));

  /** the place's drop contract (what it takes; an item put in — a reel first and sent, the page's other files kept; a
   *  picture is refused with the words) */
  const accepts = swapVideoAccepts;
  const receive = (item: StudioPic): boolean => {
    if (!accepts(item)) {
      toast({ kind: "err", title: NOT_A_REEL, detail: "Drop a reel from Trending, Saved or your tries." });
      return false;
    }
    // BK1: a reel ADDS to the place (after the others); one already there stays where it is; a full place says so
    const have = inPlace.current;
    if (!have.has(item.url) && have.size >= SWAP_BULK_MAX) {
      toast({ kind: "err", title: "Not put in the bar", detail: bulkFull("reels", SWAP_VIDEO_NAME) });
      return false;
    }
    have.add(item.url);
    setDraft((d) => (reelsOf(d.pictures).some((p) => p.url === item.url) ? d : { ...d, pictures: [...d.pictures.filter((p) => p.url !== item.url), picUsed(item, true)] }));
    return true;
  };
  /** BK1: how many more reels the place takes (Put N in the bar lands that many) */
  const room = () => ({ left: SWAP_BULK_MAX - inPlace.current.size, why: bulkFull("reels", SWAP_VIDEO_NAME) });
  const removeReel = (url: string) => setDraft((d) => ({ ...d, pictures: d.pictures.filter((p) => p.url !== url) }));
  const setVideoSettings = (x: VideoSwapSettings) => setDraft((d) => ({ ...d, settings: { ...d.settings, [CHARACTER_SWAP_VIDEO]: { quality: x.quality, match: x.match } } }));
  const setQuality = (q: VideoQuality) => setVideoSettings({ ...settings, quality: q });
  /** VM1: which map the swap uses (both are made; one video) */
  const setMatch = (m: SwapMatch) => setVideoSettings({ ...settings, match: readVideoMatch(m, settings.match) });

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

  return {
    on, views, openTool, settings, setQuality, setMatch, stop, setStop, auto, setAuto, asking, closeAsk: () => setAsking(null), pickFor, waiting, reels, secondsOf, runs: runsOf, removeReel, her, expressions, expNote, blocked, price, generate,
    again, accepts, receive, room, 
  };
}
