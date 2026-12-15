"use client";

// TU3 (2026-12-15) — the Tutorials page. TU3d (his look at the live page, 06:39Z: "we need a better player ... Right now,
// it just opens in a very small ..."): a big player with the list beside it, as a course page.
// - The title row: Tutorials.
// - The player (Player below): the tutorial on show, in the video's own shape (16:10 for his recordings), as wide as
//   the page allows. Our own controls over the bottom
//   — the bar (drag or click to seek, the time under the pointer), play / pause, back / ahead 10 s, the time, the speed
//   (1× → 1.25× → 1.5× → 2×), the sound (the app's one volume: ui/volume.ts), full screen. They fade while it plays and
//   the pointer rests. Keys: space / k play, ← → 10 s, f full screen, m sound. At the end: Up next (the next tutorial
//   with a video) or Play again. Under it: the title and its section.
// - The list (right; under the player on a narrow screen): the sections, each under a clear heading, each tutorial a
//   row — its still, its length and its title; the one on show is marked. One not recorded yet is a row that says so
//   and cannot be pressed. A video that joins parts has its chapters marked on the player's bar (the time under the
//   pointer names its chapter); TU3e (his 07:44Z "it looks bad"): no chapter rows under a tile any more.
// - Subtitles (TU3e, his "english and french subtitles"): the CC button opens Off / English / Français (the languages
//   the tutorial has); the line being said shows over the picture, above the controls. The choice is kept for every
//   tutorial (localStorage) and Off by default. Key: c turns them on / off.
// - `?v=<id>` names the tutorial on show (kept in the address as the list is pressed, so a link opens it); none = the
//   first with a video. Nothing plays before a press.
// - Nothing here changes the list: tutorials are added internally (lib/tutorials/videosStore.ts).

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { stageVideo } from "@/components/lightbox/stageVideo";
import { POSTER_SUFFIX } from "@/lib/poster";
import { audibleOf, ensureAudible, percentOf, setVolumeLevel, toggleVolumeMuted, useAppVolume } from "@/lib/ui/volume";
import {
  chapterAt,
  clockOf,
  cueAt,
  isSubtitleLang,
  nextOf,
  nextSpeed,
  parseVtt,
  pickedOf,
  sectionsOf,
  SKIP_SECONDS,
  SUBTITLE_LANGS,
  SUBTITLE_STORE_KEY,
  TUTORIAL_SECTIONS,
  TUTORIALS_COPY as C,
  type Chapter,
  type Cue,
  type SubtitleLang,
  type Tutorial,
} from "@/lib/tutorials/videos";

type Props = { list: Tutorial[]; readFailed: boolean; asked: string | null };

const stillOf = (url: string) => `${url}${POSTER_SUFFIX}`;
const sectionLabel = (t: Tutorial) => TUTORIAL_SECTIONS.find((s) => s.key === t.section)?.label ?? "";

export default function TutorialsPage({ list, readFailed, asked }: Props) {
  const [pickedId, setPickedId] = useState<string | null>(() => pickedOf(list, asked)?.id ?? null);
  // a press in the list (or Up next) plays at once; the page's first tutorial waits for a press
  const [start, setStart] = useState(false);
  // the subtitles' language (null = Off), the same for every tutorial; `lastOn` = the one c turns back on
  const [lang, setLang] = useState<SubtitleLang | null>(null);
  const [lastOn, setLastOn] = useState<SubtitleLang>(SUBTITLE_LANGS[0].key);
  const picked = list.find((t) => t.id === pickedId && !!t.url) ?? pickedOf(list, null);
  const next = picked ? nextOf(list, picked.id) : null;

  useEffect(() => {
    try {
      const kept = window.localStorage.getItem(SUBTITLE_STORE_KEY);
      if (isSubtitleLang(kept)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- a read of localStorage after mount
        setLang(kept);
        setLastOn(kept);
      }
    } catch {
      // no storage: Off
    }
  }, []);
  const chooseLang = useCallback((l: SubtitleLang | null) => {
    setLang(l);
    if (l) setLastOn(l);
    try {
      if (l) window.localStorage.setItem(SUBTITLE_STORE_KEY, l);
      else window.localStorage.removeItem(SUBTITLE_STORE_KEY);
    } catch {
      // kept for this visit only
    }
  }, []);

  const pick = useCallback((t: Tutorial) => {
    setPickedId(t.id);
    setStart(true);
    try {
      window.history.replaceState(window.history.state, "", `?v=${encodeURIComponent(t.id)}`);
    } catch {
      // the address stays as it was; the page still shows the tutorial
    }
  }, []);

  const sections = sectionsOf(list);
  return (
    <div className="tu-page" data-testid="tutorials-page">
      <div className="tu-title">
        <h1 className="t">{C.title}</h1>
      </div>
      {readFailed && <p className="tu-note">{C.readFailed}</p>}
      <div className="tu-body">
        <main className="tu-main">
          {picked?.url ? (
            <Player key={picked.id} t={picked} url={picked.url} start={start} next={next} onNext={(t) => pick(t)} lang={lang} lastOn={lastOn} onLang={chooseLang} />
          ) : (
            <div className="tu-screen tu-blank">{readFailed ? "" : C.none}</div>
          )}
          {picked && (
            <div className="tu-now">
              <h2 className="tu-now-t">{picked.title}</h2>
              {sectionLabel(picked) !== picked.title && <span className="tu-now-s">{sectionLabel(picked)}</span>}
            </div>
          )}
        </main>
        <nav className="tu-list" aria-label={C.title}>
          {sections.map((sec) => (
            <section key={sec.key} className="tu-sec" data-section={sec.key}>
              <h3 className="tu-h">{sec.label}</h3>
              <div className="tu-rows">
              {sec.items.map((t) =>
                t.url ? (
                  <button
                    key={t.id}
                    type="button"
                    className={`tu-row${picked?.id === t.id ? " on" : ""}`}
                    aria-current={picked?.id === t.id ? "true" : undefined}
                    onClick={(e) => {
                      if (e.detail > 0) e.currentTarget.blur(); // a pointer press: the keys go back to the player
                      pick(t);
                    }}
                    data-tutorial={t.id}
                  >
                    <Still url={t.url} seconds={t.seconds} />
                    <span className="tu-rt">{t.title}</span>
                  </button>
                ) : (
                  <div key={t.id} className="tu-row off" data-tutorial={t.id} data-state="not-yet">
                    <span className="tu-th empty" aria-hidden />
                    <span className="tu-rt">
                      {t.title}
                      <small>{C.notYet}</small>
                    </span>
                  </div>
                ),
              )}
              </div>
            </section>
          ))}
        </nav>
      </div>
    </div>
  );
}

/** a row's still (the video's poster on our storage) with its length on it; a still that does not load stays dark */
function Still({ url, seconds }: { url: string; seconds: number }) {
  const [ok, setOk] = useState(true);
  return (
    <span className="tu-th">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {ok && <img src={stillOf(url)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setOk(false)} />}
      {seconds > 0 && <span className="d tnum">{clockOf(seconds)}</span>}
    </span>
  );
}

// the subtitle files read so far (one read per file per visit; a failed read is tried again next time)
const cueFiles = new Map<string, Promise<Cue[]>>();
function cuesOf(url: string): Promise<Cue[]> {
  let p = cueFiles.get(url);
  if (!p) {
    p = fetch(url, { mode: "cors", credentials: "omit" })
      .then((r) => {
        if (!r.ok) throw new Error(`subtitles ${r.status}`);
        return r.text();
      })
      .then(parseVtt);
    p.catch(() => cueFiles.delete(url));
    cueFiles.set(url, p);
  }
  return p;
}

const IDLE_MS = 2500;
/** the screen's shape before the video says its own (his recordings: 1728 × 1080) */
const SCREEN_AR = 16 / 10;

/** the big player (see the header) */
function Player({
  t,
  url,
  start,
  next,
  onNext,
  lang,
  lastOn,
  onLang,
}: {
  t: Tutorial;
  url: string;
  start: boolean;
  next: Tutorial | null;
  onNext: (t: Tutorial) => void;
  lang: SubtitleLang | null;
  lastOn: SubtitleLang;
  onLang: (l: SubtitleLang | null) => void;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const wrap = useRef<HTMLDivElement | null>(null);
  const setRef = useCallback((v: HTMLVideoElement | null) => {
    ref.current = v;
    if (v) return stageVideo(v); // the app's volume while mounted, the download released on unmount
  }, []);
  const vol = useAppVolume();
  const muted = !audibleOf(vol);
  const [begun, setBegun] = useState(false);
  const [paused, setPaused] = useState(true);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [time, setTime] = useState(0);
  const [len, setLen] = useState(t.seconds);
  // the screen takes the video's own shape (his recordings are 1728 × 1080, 16:10) — no black bars
  const [ar, setAr] = useState(SCREEN_AR);
  const [loaded, setLoaded] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [full, setFull] = useState(false);
  const [idle, setIdle] = useState(false);
  const [hover, setHover] = useState<{ x: number; at: number } | null>(null);
  const dragging = useRef(false);
  const chapters: readonly Chapter[] = t.chapters;
  const idleTimer = useRef<number | null>(null);
  // subtitles: the file of the language chosen (none = Off, or this tutorial lacks it), its lines once read, the one said
  const sub = t.subtitles.find((s) => s.lang === lang) ?? null;
  const subUrl = sub?.url ?? null;
  const [cueFile, setCueFile] = useState<{ url: string; cues: Cue[] } | null>(null);
  const cues = subUrl && cueFile?.url === subUrl ? cueFile.cues : null;
  const [said, setSaid] = useState("");
  const [menu, setMenu] = useState(false);
  const langs = SUBTITLE_LANGS.filter((l) => t.subtitles.some((s) => s.lang === l.key));

  const play = useCallback(() => {
    const v = ref.current;
    if (!v) return;
    ensureAudible(); // a tutorial is its voice: a press on play brings the sound back if the app is muted
    void v.play().catch(() => {});
  }, []);
  const toggle = useCallback(() => {
    const v = ref.current;
    if (!v) return;
    if (v.paused || v.ended) play();
    else v.pause();
  }, [play]);
  const skip = useCallback((by: number) => {
    const v = ref.current;
    if (!v || !Number.isFinite(v.duration)) return;
    v.currentTime = Math.max(0, Math.min(v.duration, v.currentTime + by));
  }, []);
  const toggleFull = useCallback(() => {
    const w = wrap.current;
    const v = ref.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!w) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else if (w.requestFullscreen) void w.requestFullscreen().catch(() => {});
    else v?.webkitEnterFullscreen?.(); // iPhone: only the video itself goes full screen
  }, []);

  // a press in the list plays at once (the press is the gesture the browser asks for)
  useEffect(() => {
    if (start) play();
  }, [start, play]);
  // the subtitle file of the language chosen, read once
  useEffect(() => {
    if (!subUrl) return;
    let live = true;
    cuesOf(subUrl).then(
      (c) => {
        if (live) setCueFile({ url: subUrl, cues: c });
      },
      () => {}, // unreadable: no subtitles, the video plays on
    );
    return () => {
      live = false;
    };
  }, [subUrl]);
  // the line being said, followed frame by frame while it plays (a pause or a seek reads it once)
  useEffect(() => {
    const v = ref.current;
    if (!v || !cues) return;
    let raf = 0;
    const tick = () => {
      const now = cueAt(cues, v.currentTime);
      setSaid((was) => (was === now ? was : now));
      raf = !v.paused && !v.ended ? window.requestAnimationFrame(tick) : 0;
    };
    const again = () => {
      window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(tick);
    };
    again();
    const on = ["play", "seeked", "seeking", "pause"] as const;
    for (const e of on) v.addEventListener(e, again);
    return () => {
      window.cancelAnimationFrame(raf);
      for (const e of on) v.removeEventListener(e, again);
    };
  }, [cues]);
  // the menu closes on a press outside it or Escape
  useEffect(() => {
    if (!menu) return;
    const out = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.(".tu-cc-w")) setMenu(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
    };
    document.addEventListener("pointerdown", out, true);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", out, true);
      window.removeEventListener("keydown", esc);
    };
  }, [menu]);
  const toggleSubs = useCallback(() => {
    if (!langs.length) return;
    onLang(sub ? null : (langs.find((l) => l.key === lastOn)?.key ?? langs[0].key));
  }, [langs, sub, lastOn, onLang]);
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === wrap.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  // the keys (the page has no field of its own; a field anywhere else — the search — keeps its keys)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (document.querySelector(".rs-modal-ov, [role='dialog']")) return;
      const k = e.key.toLowerCase();
      if (k === " " || k === "k") {
        // a focused button of the controls takes Space itself (its own press); a row of the list does not
        if (k === " " && el?.tagName === "BUTTON" && el.closest(".tu-ctl, .tu-over")) return;
        e.preventDefault();
        toggle();
      } else if (k === "arrowleft" || k === "j") {
        e.preventDefault();
        skip(-SKIP_SECONDS);
      } else if (k === "arrowright" || k === "l") {
        e.preventDefault();
        skip(SKIP_SECONDS);
      } else if (k === "f") {
        e.preventDefault();
        toggleFull();
      } else if (k === "m") {
        e.preventDefault();
        toggleVolumeMuted();
      } else if (k === "c") {
        e.preventDefault();
        toggleSubs();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, skip, toggleFull, toggleSubs]);
  useEffect(
    () => () => {
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
    },
    [],
  );

  // the controls fade while it plays and the pointer rests
  const wake = () => {
    setIdle(false);
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), IDLE_MS);
  };

  const total = len > 0 ? len : t.seconds;
  const atOf = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = r.width > 0 ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0;
    return { x: f * r.width, at: f * total };
  };
  const seekTo = (at: number) => {
    const v = ref.current;
    if (v && total > 0) {
      v.currentTime = at;
      setTime(at);
    }
  };
  const onBarDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!(total > 0)) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekTo(atOf(e).at);
  };
  const onBarMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = atOf(e);
    setHover(p);
    if (dragging.current) seekTo(p.at);
  };
  const onBarUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const shown = !begun || paused || ended || !idle || menu;
  const saying = cues && begun && !ended && !failed ? said : "";
  const pct = (n: number) => `${total > 0 ? Math.min(100, (n / total) * 100) : 0}%`;
  return (
    <div
      ref={wrap}
      className={`tu-screen tu-player${shown ? " show" : " idle"}${full ? " full" : ""}`}
      style={{ "--ar": ar } as CSSProperties}
      onPointerMove={wake}
      onPointerLeave={() => setHover(null)}
      data-player={t.id}
    >
      <video
        ref={setRef}
        src={url}
        poster={stillOf(url)}
        preload="metadata"
        playsInline
        onClick={toggle}
        onDoubleClick={toggleFull}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (Number.isFinite(v.duration) && v.duration > 0) setLen(v.duration);
          if (v.videoWidth > 0 && v.videoHeight > 0) setAr(Math.max(1, Math.min(2.4, v.videoWidth / v.videoHeight)));
        }}
        onTimeUpdate={(e) => {
          if (!dragging.current) setTime(e.currentTarget.currentTime);
        }}
        onProgress={(e) => {
          const b = e.currentTarget.buffered;
          if (b.length) setLoaded(b.end(b.length - 1));
        }}
        onPlay={() => {
          setBegun(true);
          setPaused(false);
          setEnded(false);
          wake();
        }}
        onPause={() => setPaused(true)}
        onEnded={() => setEnded(true)}
        onRateChange={(e) => setSpeed(e.currentTarget.playbackRate)}
        onError={() => setFailed(true)}
      />
      {saying && (
        <div className="tu-said" data-subtitles={sub?.lang}>
          <span>{saying}</span>
        </div>
      )}
      {failed ? (
        <div className="tu-over">
          <p className="tu-fail">{C.failed}</p>
        </div>
      ) : ended ? (
        <div className="tu-over tu-end">
          {next?.url ? (
            <button type="button" className="tu-next" onClick={() => onNext(next)} data-up-next={next.id}>
              <span className="tu-next-l">{C.upNext}</span>
              <span className="tu-next-c">
                <Still url={next.url} seconds={next.seconds} />
                <span className="tu-next-t">{next.title}</span>
              </span>
            </button>
          ) : null}
          <button
            type="button"
            className="tu-again"
            onClick={() => {
              seekTo(0);
              play();
            }}
          >
            <Ico d={I_AGAIN} size={14} />
            {C.replay}
          </button>
        </div>
      ) : !begun ? (
        <button type="button" className="tu-big" aria-label={`${C.play} ${t.title}`} onClick={play}>
          <Ico d={I_PLAY} size={26} fill />
        </button>
      ) : null}
      {begun && !failed && (
        <div className="tu-ctl" onPointerDown={(e) => e.stopPropagation()}>
          <div
            className="tu-bar"
            role="slider"
            tabIndex={-1}
            aria-label={t.title}
            aria-valuemin={0}
            aria-valuemax={Math.round(total)}
            aria-valuenow={Math.round(time)}
            aria-valuetext={`${clockOf(time)} / ${clockOf(total)}`}
            onPointerDown={onBarDown}
            onPointerMove={onBarMove}
            onPointerUp={onBarUp}
            onPointerCancel={onBarUp}
            onPointerLeave={() => setHover(null)}
          >
            <span className="tu-bar-in">
              <i className="ld" style={{ width: pct(loaded) }} />
              <i className="pl" style={{ width: pct(time) }} />
              {total > 0 && chapters.filter((c) => c.at > 0 && c.at < total).map((c) => <u key={c.at} className="cm" style={{ left: pct(c.at) }} />)}
              <b className="kn" style={{ left: pct(time) }} />
            </span>
            {hover && total > 0 && (
              <span className="tu-tip" style={{ left: hover.x }}>
                {chapters.length > 0 && <span className="c">{chapterAt(chapters, hover.at)?.title}</span>}
                <span className="tnum">{clockOf(hover.at)}</span>
              </span>
            )}
          </div>
          <div className="tu-ctl-row">
            <button type="button" className="tu-b" aria-label={paused || ended ? C.play : C.pause} title={paused || ended ? C.play : C.pause} onClick={toggle}>
              <Ico d={paused || ended ? I_PLAY : I_PAUSE} size={16} fill />
            </button>
            <button type="button" className="tu-b" aria-label={C.back} title={C.back} onClick={() => skip(-SKIP_SECONDS)}>
              <Ico d={I_BACK} size={17} />
            </button>
            <button type="button" className="tu-b" aria-label={C.ahead} title={C.ahead} onClick={() => skip(SKIP_SECONDS)}>
              <Ico d={I_AHEAD} size={17} />
            </button>
            <span className="tu-tm tnum">
              {clockOf(time)} / {clockOf(total)}
            </span>
            <span className="tu-sp" />
            <button
              type="button"
              className="tu-b tu-speed tnum"
              aria-label={C.speed(speed)}
              title={C.speed(speed)}
              onClick={() => {
                const v = ref.current;
                if (v) v.playbackRate = nextSpeed(v.playbackRate);
              }}
            >
              {speed}×
            </button>
            {langs.length > 0 && (
              <span className="tu-cc-w">
                <button
                  type="button"
                  className={`tu-b tu-cc${sub ? " on" : ""}`}
                  aria-label={C.subtitles}
                  title={C.subtitles}
                  aria-haspopup="menu"
                  aria-expanded={menu}
                  onClick={() => setMenu((m) => !m)}
                >
                  <Ico d={I_CC} size={18} />
                </button>
                {menu && (
                  <span className="tu-menu" role="menu" aria-label={C.subtitles}>
                    <span className="tu-menu-h">{C.subtitles}</span>
                    {[{ key: null, label: C.subtitlesOff }, ...langs].map((o) => {
                      const on = (sub?.lang ?? null) === o.key;
                      return (
                        <button
                          key={o.key ?? "off"}
                          type="button"
                          role="menuitemradio"
                          aria-checked={on}
                          className={`tu-mi${on ? " on" : ""}`}
                          onClick={() => {
                            onLang(o.key);
                            setMenu(false);
                          }}
                          data-lang={o.key ?? "off"}
                        >
                          <span className="ck">{on && <Ico d={I_CHECK} size={14} />}</span>
                          {o.label}
                        </button>
                      );
                    })}
                  </span>
                )}
              </span>
            )}
            <span className="tu-vol">
              <button type="button" className="tu-b" aria-label={muted ? C.soundOn : C.soundOff} title={muted ? C.soundOn : C.soundOff} onClick={() => toggleVolumeMuted()}>
                <Ico d={muted ? I_MUTE : I_SOUND} size={17} />
              </button>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={muted ? 0 : percentOf(vol.level)}
                aria-label={muted ? C.soundOn : C.soundOff}
                onChange={(e) => setVolumeLevel(Number(e.currentTarget.value) / 100)}
              />
            </span>
            <button type="button" className="tu-b" aria-label={full ? C.exitFull : C.full} title={full ? C.exitFull : C.full} onClick={toggleFull}>
              <Ico d={full ? I_SMALL : I_FULL} size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// lucide's paths (24 × 24)
const I_PLAY = "M7 4.5v15l12.5-7.5z";
const I_PAUSE = "M6 4.5h4v15H6z M14 4.5h4v15h-4z";
const I_BACK = "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3v5h5";
const I_AHEAD = "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8 M21 3v5h-5";
const I_AGAIN = "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3v5h5";
const SPEAKER = "M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6a1.4 1.4 0 0 1-1 .4H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z";
const I_SOUND = `${SPEAKER} M16 9a5 5 0 0 1 0 6 M19.4 18.4a9 9 0 0 0 0-12.8`;
const I_MUTE = `${SPEAKER} M22 9l-6 6 M16 9l6 6`;
const I_FULL = "M8 3H5a2 2 0 0 0-2 2v3 M21 8V5a2 2 0 0 0-2-2h-3 M3 16v3a2 2 0 0 0 2 2h3 M16 21h3a2 2 0 0 0 2-2v-3";
const I_CC = "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M7 15h4 M15 15h2 M7 11h2 M13 11h4";
const I_CHECK = "M20 6 9 17l-5-5";
const I_SMALL = "M8 3v3a2 2 0 0 1-2 2H3 M21 8h-3a2 2 0 0 1-2-2V3 M3 16h3a2 2 0 0 1 2 2v3 M16 21v-3a2 2 0 0 1 2-2h3";

function Ico({ d, size, fill = false }: { d: string; size: number; fill?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
