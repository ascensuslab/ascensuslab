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

const FOLDER_KEY = "bp-folder";
type Clip = { reel_id: string; url: string; seconds: number; handle: string; poster: string | null };

const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

export default function ReelPanel({ run, setRun, characters }: {
  run: RunState;
  setRun: (f: (r: RunState) => RunState) => void;
  characters: CharacterWithAssets[] | null;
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
        ...(bp ? newRun(bp, r.characterId) : r),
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

  return (
    <div className="bp-body reel">
      <aside className="bp-side">
        <div className="bp-scroll">
          <section className="bp-field">
            <div className="l">Character</div>
            {characters === null ? (
              <div className="bp-note">Loading…</div>
            ) : (
              <div className="bp-chars">
                {characters.map((c) => {
                  const av = characterAvatar(c);
                  return (
                    <button key={c.id} type="button" className={`bp-char${run.characterId === c.id ? " on" : ""}`} onClick={() => setRun((r) => ({ ...r, characterId: c.id }))}>
                      <span className="av">{av ? <img src={thumbUrl(av, 64)} onError={thumbFallback} alt="" /> : null}</span>
                      <span className="nm">{c.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
          <section className="bp-field">
            <div className="l">Reel from Saved</div>
            <select className="bp-sel wide" aria-label="Saved folder" value={folder ?? ""} onChange={(e) => pickFolder(e.target.value)}>
              <option value="">Choose a folder…</option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>{`${"  ".repeat(c.level - 1)}${c.label}`}</option>
              ))}
            </select>
            {folder && reels === null ? <div className="bp-note">Loading…</div> : null}
            {reels && !reels.length ? <div className="bp-note">No reels in this folder.</div> : null}
            {reels && reels.length > 0 ? (
              <div className="bp-reels">
                {reels.map((it) => {
                  const m = it.media[0];
                  const on = run.reel?.id === it.id;
                  return (
                    <button key={it.id} type="button" className={`bp-reel${on ? " on" : ""}${opening === it.id ? " busy" : ""}`} onClick={() => void pickReel(it)} title={`@${it.author_handle}`}>
                      {m.poster_url ? <img src={m.poster_url} alt="" loading="lazy" /> : null}
                      {m.duration_seconds ? <span className="d">{Math.round(m.duration_seconds)} s</span> : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>
        </div>
      </aside>
      <main className="bp-main">
        {!run.reel ? (
          <div className="bp-empty">Pick her and a reel on the left.</div>
        ) : (
          <div className="bp-reelview">
            <div className="player">
              <video
                ref={video}
                key={run.reel.url}
                src={run.reel.url}
                poster={run.reel.poster ?? undefined}
                controls
                playsInline
                muted
                preload="auto"
                onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
                onSeeked={(e) => setAt(e.currentTarget.currentTime)}
              />
              <div className="row">
                <span className="tm">{fmt(at)}</span>
                <button type="button" className="bp-btn" onClick={() => void takeFrame()} disabled={grabbing}>
                  {grabbing ? "Taking the frame…" : "Use this frame"}
                </button>
              </div>
              <div className="bp-note">Pause on a frame where she is sharp and fully in view, then press Use this frame.</div>
            </div>
            <div className="frames">
              <div className="l">Frames {run.frames.length ? `· ${run.frames.length}` : ""}</div>
              {!run.frames.length ? <div className="bp-note">No frame taken yet.</div> : null}
              <div className="bp-grid">
                {run.frames.map((f) => (
                  <button key={f.url} type="button" className={`bp-card${run.frame === f.url ? " on" : ""}`} onClick={() => setRun((r) => ({ ...r, frame: f.url }))}>
                    <img src={thumbUrl(f.url, 400)} onError={thumbFallback} alt="" />
                    <span className="cap">{fmt(f.at)}</span>
                    {run.frame === f.url ? <span className="use">In use</span> : null}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
