"use client";

// The Reel tab: who (her), which reel (from Saved, by folder) and which frame of it (scrub, "Use this frame").

import { useEffect, useMemo, useRef, useState } from "react";
import { blueprintById } from "@/lib/blueprints";
import { newRun, type RunState } from "@/lib/blueprints/model";
import { characterAvatar, type CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { TrendingItem } from "@/lib/trending/types";
import { readSavedList, useSavedTree } from "@/components/saved/useSaved";
import { folderChoicesOf } from "@/components/saved/savedView";
import { toast } from "@/components/ui/feedback";
import { Icon, Menu } from "./bits";
import FramePicker, { frameClock } from "./FramePicker";

const FOLDER_KEY = "bp-folder";
type Clip = { reel_id: string; url: string; seconds: number; handle: string; poster: string | null };

const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

export default function ReelPanel({ run, setRun, characters, onCharacter }: {
  run: RunState;
  setRun: (f: (r: RunState) => RunState) => void;
  characters: CharacterWithAssets[] | null;
  /** the character is the batch's: every reel gets her */
  onCharacter: (id: string) => void;
}) {
  const tree = useSavedTree();
  const choices = useMemo(() => folderChoicesOf(tree.folders ?? []), [tree.folders]);
  const [folder, setFolder] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ folder: string; items: TrendingItem[] } | null>(null);
  const reels = folder && loaded?.folder === folder ? loaded.items : null;
  const [opening, setOpening] = useState<string | null>(null);
  const [grabbing, setGrabbing] = useState(false);
  const [at, setAt] = useState(0);
  const video = useRef<HTMLVideoElement>(null);

  // the folder last used, once mounted (the server render has no storage)
  const reelFolder = run.reel?.folder ?? null;
  useEffect(() => {
    queueMicrotask(() => {
      let stored: string | null = null;
      try {
        stored = window.localStorage.getItem(FOLDER_KEY);
      } catch {
        stored = null;
      }
      setFolder(stored || reelFolder);
    });
  }, [reelFolder]);

  useEffect(() => {
    if (!folder) return;
    let live = true;
    readSavedList(folder, true, { limit: 200 })
      .then((a) => {
        if (!live) return;
        setLoaded({ folder, items: a.entries.filter((e) => e.slide === null && e.item.media?.[0]?.kind === "video").map((e) => e.item) });
      })
      .catch((e: unknown) => {
        if (!live) return;
        setLoaded({ folder, items: [] });
        toast({ kind: "err", title: "Saved could not be read", detail: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      live = false;
    };
  }, [folder]);

  const pickFolder = (id: string) => {
    setFolder(id || null);
    try {
      window.localStorage.setItem(FOLDER_KEY, id);
    } catch {
      // remembered for this visit only
    }
  };

  const pickReel = async (it: TrendingItem) => {
    if (opening) return;
    setOpening(it.id);
    try {
      const res = await fetch("/api/studio/clip", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reel_id: it.id }) });
      const b = (await res.json().catch(() => null)) as (Clip & { error?: string }) | null;
      if (!res.ok || !b?.url) throw new Error(b?.error ?? `HTTP ${res.status}`);
      const bp = blueprintById(run.blueprint);
      // a new reel = a new run (the steps' tries were for the old one; they stay in History)
      setRun((r) => ({
        ...(bp ? { ...newRun(bp, r.characterId), rid: r.rid } : r),
        reel: { id: b.reel_id, url: b.url, seconds: b.seconds, poster: b.poster, handle: b.handle, folder },
      }));
      setAt(0);
    } catch (e) {
      toast({ kind: "err", title: "The reel could not be opened", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setOpening(null);
    }
  };

  const takeFrame = async () => {
    const v = video.current;
    if (!v || !run.reel || grabbing) return;
    v.pause();
    const t = Math.round(v.currentTime * 1000) / 1000;
    setGrabbing(true);
    try {
      const res = await fetch("/api/blueprints/frame", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: run.reel.url, at: t }) });
      const b = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!res.ok || !b?.url) throw new Error(b?.error ?? `HTTP ${res.status}`);
      const url = b.url;
      setRun((r) => ({ ...r, frames: [{ url, at: t }, ...r.frames], frame: url }));
    } catch (e) {
      toast({ kind: "err", title: "The frame could not be taken", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setGrabbing(false);
    }
  };

  const folderOptions = choices.map((c) => ({ value: c.id, label: c.label, indent: c.level - 1 }));

  return (
    <div className="bp-body reel">
      <aside className="bp-side">
        <span className="bp-glass side" aria-hidden />
        <div className="bp-scroll">
          <div className="bp-step-hd">
            <div className="t">Reel</div>
            <div className="h">Who goes in, which reel she copies, and the frame her picture starts from.</div>
          </div>
          <section className="bp-sec">
            <div className="hd">
              <span className="l">Character</span>
            </div>
            {characters === null ? (
              <div className="bp-chars">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="bp-char skel">
                    <span className="rs-skel" />
                  </span>
                ))}
              </div>
            ) : (
              <div className="bp-chars">
                {characters.map((c) => {
                  const av = characterAvatar(c);
                  const on = run.characterId === c.id;
                  return (
                    <button key={c.id} type="button" className={`bp-char${on ? " on" : ""}`} onClick={() => onCharacter(c.id)} aria-pressed={on}>
                      <span className="av">{av ? <img src={thumbUrl(av, 64)} onError={thumbFallback} alt="" /> : null}</span>
                      <span className="nm">{c.name}</span>
                      {on ? <span className="ck">{Icon.check(11)}</span> : null}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
          <section className="bp-sec">
            <div className="bp-row">
              <span className="lb">
                <span className="l">Reel from Saved</span>
                {reels ? <span className="h">{reels.length} reel{reels.length === 1 ? "" : "s"} in this folder</span> : null}
              </span>
              <Menu label="Saved folder" value={folder} options={folderOptions} onPick={pickFolder} placeholder="Choose a folder" />
            </div>
            {!folder ? <div className="bp-note">Choose the Saved folder that holds her reels.</div> : null}
            {reels && !reels.length ? <div className="bp-note">No reels in this folder.</div> : null}
            {folder && reels === null ? (
              <div className="bp-reels">
                {Array.from({ length: 9 }, (_, i) => (
                  <span key={i} className="bp-reel">
                    <span className="rs-skel" />
                  </span>
                ))}
              </div>
            ) : null}
            {reels && reels.length > 0 ? (
              <div className="bp-reels">
                {reels.map((it) => {
                  const m = it.media[0];
                  const on = run.reel?.id === it.id;
                  return (
                    <button key={it.id} type="button" className={`bp-reel${on ? " on" : ""}${opening === it.id ? " busy" : ""}`} onClick={() => void pickReel(it)} title={`@${it.author_handle}`} aria-pressed={on}>
                      {m.poster_url ? <img src={m.poster_url} alt="" loading="lazy" /> : null}
                      {m.duration_seconds ? <span className="d">{Math.round(m.duration_seconds)} s</span> : null}
                      {on ? <span className="ck">{Icon.check(11)}</span> : null}
                      {opening === it.id ? <span className="rs-skel" /> : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>
        </div>
      </aside>
      <main className="bp-main">
        <div className="bp-out">
          <div className="hd">
            {run.reel ? (
              <>
                <b>@{run.reel.handle.replace(/^@/, "")}</b>
                <span className="st">{Math.round(run.reel.seconds)} s reel</span>
                <span className="sp" />
                <span className="tm">{frameClock(at)}</span>
                <button type="button" className="bp-use" onClick={() => void takeFrame()} disabled={grabbing}>
                  {Icon.camera(13)}
                  {grabbing ? "Taking the frame…" : "Use this frame"}
                </button>
              </>
            ) : (
              <>
                <b>Reel</b>
                <span className="st">None picked yet</span>
              </>
            )}
          </div>
          <div className={`stage${run.reel ? " pick" : ""}`}>
            {!run.reel ? (
              run.pending ? (
                <div className="bp-emptyout">
                  <span className="ic">{Icon.reel(26)}</span>
                  <b>Bringing the reel over…</b>
                  <span>It is copied from Trending into the app; this takes a few seconds. Nothing is spent.</span>
                </div>
              ) : (
                <div className="bp-emptyout">
                  <span className="ic">{Icon.reel(26)}</span>
                  <b>Pick her and a reel</b>
                  <span>Choose a character and a reel from Saved on the left. Then pause on a sharp frame and press Use this frame.</span>
                </div>
              )
            ) : (
              <FramePicker
                url={run.reel.url}
                poster={run.reel.poster}
                onVideo={(el) => {
                  video.current = el;
                }}
                at={at}
                setAt={setAt}
                marks={run.frames}
                inUse={run.frame}
                onJump={(u) => setRun((r) => ({ ...r, frame: u }))}
              />
            )}
          </div>
          {run.reel ? <div className="ft">Drag along the strip to find a moment where she is sharp and fully in view, facing the camera; fine-tune with ← →, then press Use this frame.</div> : null}
        </div>
        {run.reel ? (
          <div className="bp-runs">
            <div className="hd">
              <b>Frames</b>
              <span className="m">{run.frames.length || ""}</span>
              <span className="sp" />
              <span className="m">{run.frame ? "The frame in use goes to the Swap" : "No frame taken yet"}</span>
            </div>
            <div className="bp-strip">
              {run.frames.map((f) => (
                <button key={f.url} type="button" className={`bp-try done${run.frame === f.url ? " on" : ""}`} onClick={() => setRun((r) => ({ ...r, frame: f.url }))} title={`Frame at ${fmt(f.at)}`}>
                  <img src={thumbUrl(f.url, 200)} onError={thumbFallback} alt="" />
                  <span className="no">{fmt(f.at)}</span>
                  {run.frame === f.url ? <span className="inuse">{Icon.check(10)}</span> : null}
                </button>
              ))}
              {grabbing ? (
                <span className="bp-try working">
                  <span className="rs-skel" />
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
