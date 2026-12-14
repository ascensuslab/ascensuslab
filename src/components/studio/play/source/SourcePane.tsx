"use client";

// The right side showing a source (CSW2 — the handoff's README 2, screen 01): Trending, Saved, Library or Her photos
// as a feed in Output's place, edge to edge — a filter row (44 px), then flush 9:16 tiles, 6 across at 1440, 2 px apart.
// A tile drags into the bar, or + (hover / keyboard focus; always on the phone, where a tap on the tile is + too) puts
// it there (./useBar.tsx). Each feed mounts the first time it is shown and stays, so it keeps its scroll place.
//   Trending  — ST1: the Trending Hub itself, every view and filter, a carousel's slides a tile each (./trending/)
//   Saved     — the Saved folders' reels, carousels and slides (the Add sheet's reader, readSavedList), a folder menu
//   Library   — SL1 (12-02): the Library by kind and by whose (components/library/useLibraryPicks.ts, as the Add sheet's);
//               SL3 (12-03): clean pictures only; SL4 (12-06): a folder rail at its left — the Library page's tree
//               (libraryModel.libraryTree): "All clean" (the SL3 view, the default), each character's folders (Raw, Clean,
//               hers under them), Pictures — a folder shows its pictures as the page does, Raw included (so a raw outfit
//               can be picked to clean it); on the phone the same folders are a Menu
//   Her photos — the picked character's pictures in her character page's order (SO1, ./herSheetOrder.ts), as tabs
//               (CA1): References (360° videos · Character sheet (as drawn) · Extras · Other pictures) · Templates ·
//               Candid photos
// A click on one of her three in Character swap's bar opens Her photos to pick the one that replaces it (`herFor`).

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CharacterWithAssets } from "@/lib/characters";
import { kindOfUrl, type StudioKind, type StudioPic } from "@/lib/studio/play";
import { HER_LABELS, type HerThree } from "@/lib/studio/characterSwap";
import { HER_TABS, isHerTab, reelLength, type BarItem, type HerTab, type SourceKey, type TrendingDrop } from "@/lib/studio/source";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { WARDROBE_KINDS, type WardrobeKind } from "@/lib/wardrobe";
import { LIBRARY_KIND_LABEL, libraryLabel, useLibraryFolders, useLibraryPicks } from "@/components/library/useLibraryPicks";
import LibrarySearch from "@/components/library/LibrarySearch";
import { LIB_COPY, folderPicks, railFolders, railPick } from "@/components/library/libraryModel";
import { TreeRow } from "@/components/library/LibraryBody";
import "@/components/library/library.css";
import { readSavedList, useSavedTree } from "@/components/saved/useSaved";
import { folderChoicesOf } from "@/components/saved/savedView";
import { entryMedia } from "@/lib/saved/model";
import VideoStill from "@/components/ui/VideoStill";
import { Icon, Menu } from "@/components/blueprints/bits";
import { toast } from "@/components/ui/feedback";
import { useBar, useDragItem } from "./useBar";
import { DragsItself } from "./dragMedia";
import type { KeptView } from "@/lib/studio/keep";
import { useScrollBack } from "../keep/useScrollBack";
import { useReducedMotion } from "@/lib/ui/useReducedMotion";
import dynamic from "next/dynamic";
import { dropOfEntry } from "./trending/model";
import { useOriginalUses } from "@/components/originals/useOriginalUses";
import { DoneTag, UsesBadge, useOriginalBox } from "@/components/originals/OriginalBox";
import { runsFor, runsOf } from "@/lib/originals";
import type { TrendingItem } from "@/lib/trending/types";
import { herCandidGroups, herSheetGroups, herTemplateGroups, sheetTag } from "./herSheetOrder";
import "./source.css";

/** OP3 / TR-9: the Trending Hub (and its stylesheets) loads when its tab is first opened, never with the Studio */
const TrendingSource = dynamic(() => import("./trending/TrendingSource"), { ssr: false });

type Feed = Exclude<SourceKey, "output">;
/** CSW7: the feeds as left (keep/useKept.ts) — each one's scroll place, the Trending Hub's query (ST1), Saved's folder */
export type SourceKeep = {
  places: Partial<Record<Feed, number>>;
  onPlace: (f: Feed, top: number) => void;
  start: Pick<KeptView, "trq" | "folder">;
  set: (p: Partial<Pick<KeptView, "trq" | "folder">>) => void;
};
type FeedKeep = Pick<SourceKeep, "start" | "set">;

/** one tile of a feed: its picture (a reel's still, its clip on hover), a word at its top right, + at its bottom right */
function Tile({ k, item, still, video, loop, top, tag, label, contain, onPlus, plusLabel, badge }: {
  k: string;
  item: BarItem;
  /** the picture shown (and lifted) */
  still: string | null;
  /** a reel: its file (the still is its poster) */
  video?: string | null;
  /** SO1: the video plays by itself, muted and looped, while the tile is on screen (her 360° videos); with "reduce
   *  motion" on, on hover as any reel */
  loop?: boolean;
  top?: string | null;
  /** SO1: a small word at its top left (her slot's number on Her photos' sheet tiles) */
  tag?: string | null;
  label: string;
  contain?: boolean;
  /** + (null = puts it in the bar) */
  onPlus?: () => void;
  plusLabel?: string;
  /** OG1: an original's use badge in place of + (Saved: an item from Trending — a tap still lands it on the phone) */
  badge?: ReactNode;
}) {
  const bar = useBar();
  const d = useDragItem(onPlus ? null : item, k, still);
  const plus = onPlus ?? (() => bar.land(item));
  // a reel plays while the tile is hovered (the tile's hover, so the badge / + over it never stop it; Trending's rule)
  const [hover, setHover] = useState(false);
  // SO1: a looping tile plays while on screen (an IntersectionObserver), so a grid never decodes its videos all at once
  const reduced = useReducedMotion();
  const auto = !!loop && !!video && !reduced;
  const box = useRef<HTMLDivElement | null>(null);
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!auto || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOnScreen(!!e?.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, [auto]);
  const looping = auto && onScreen;
  return (
    <div
      ref={box}
      className={`src-tile${d.lifted ? " src" : ""}${contain ? " contain" : ""}`}
      role="group"
      aria-label={label}
      onClick={bar.phone || onPlus ? plus : undefined}
      onMouseEnter={video && !bar.phone ? () => setHover(true) : undefined}
      onMouseLeave={video && !bar.phone ? () => setHover(false) : undefined}
      {...d.props}
    >
      {video ? (
        <VideoStill
          src={video}
          poster={still}
          thumbWidth={400}
          hoverPlay={!bar.phone || auto}
          playing={(hover || looping) && !d.lifted}
          {...(auto ? { touchPlay: true, silent: true } : {})}
          className="src-media"
        />
      ) : still ? (
        // eslint-disable-next-line @next/next/no-img-element -- a feed's picture, lazy; never re-encoded
        <img className="src-media" src={still} alt="" loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />
      ) : null}
      {top ? <span className="dur">{top}</span> : null}
      {tag ? <span className="src-tag">{tag}</span> : null}
      {badge !== undefined ? badge : <button
        type="button"
        className="use"
        aria-label={plusLabel ?? "Put it in the bar"}
        title={plusLabel ?? "Put it in the bar"}
        onClick={(e) => {
          e.stopPropagation();
          plus();
        }}
      >
        {Icon.plus(14)}
      </button>}
    </div>
  );
}

/** a picture of ours as a tile (her photos, templates) */
const ownStill = (url: string) => (kindOfUrl(url) === "video" ? null : thumbUrl(url, 400));

function Grid({ children, more, onMore }: { children: React.ReactNode; more?: boolean; onMore?: () => void }) {
  const end = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!more || !onMore || !end.current) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && onMore(), { rootMargin: "600px" });
    io.observe(end.current);
    return () => io.disconnect();
  }, [more, onMore]);
  return (
    <>
      <div className="src-grid">{children}</div>
      {more ? <div ref={end} className="src-more" aria-hidden /> : null}
    </>
  );
}
const Skels = ({ n = 12 }: { n?: number }) => (
  <div className="src-grid">
    {Array.from({ length: n }, (_, i) => (
      <span key={i} className="src-tile skel">
        <span className="rs-skel" />
      </span>
    ))}
  </div>
);

const HINT = "Drag one into the bar, or press + on it";
const Hint = () => {
  const bar = useBar();
  return <span className="src-hint">{bar.phone ? "Press + to put one in the bar" : HINT}</span>;
};

// ── Saved ──
function SavedFeed({ keep, her }: { keep?: FeedKeep; her: { id: string; name: string } | null }) {
  const tree = useSavedTree();
  const choices = useMemo(() => folderChoicesOf(tree.folders ?? []), [tree.folders]);
  const [picked, setPicked] = useState(keep?.start.folder ?? "");
  const setFolder = (f: string) => (setPicked(f), keep?.set({ folder: f }));
  // CSW7: a kept folder that is gone since → every folder
  const folder = picked && tree.folders && !choices.some((c) => c.id === picked) ? "" : picked;
  const [got, setGot] = useState<{ folder: string; tiles: { key: string; t: TrendingDrop; still: string | null; video: string | null; item: TrendingItem; n: number | null }[] } | null>(null);
  // OG1: every save is a Trending item — its use badge where + was (a whole post counts any of its pictures)
  const uses = useOriginalUses();
  const ogBox = useOriginalBox();
  useEffect(() => {
    let live = true;
    readSavedList(folder || null, true, { limit: 200 })
      .then((a) => {
        if (!live) return;
        const tiles = a.entries.flatMap((e) => {
          // a slide saved alone is one picture of its post (dropOfEntry); SV2b: its own stored file first (entryMedia)
          const one = dropOfEntry(e);
          const m = entryMedia(e);
          if (!one || !m) return [];
          const n = e.slide !== null ? e.slide : e.item.type === "carousel" && e.item.media.length > 1 ? null : 0;
          return [{ key: `${e.item.id}:${e.slide ?? ""}`, t: one, still: m.kind === "video" ? (m.poster_url ? thumbUrl(m.poster_url, 400) : null) : thumbUrl(m.url, 400), video: m.kind === "video" ? m.url : null, item: e.item, n }];
        });
        setGot({ folder, tiles });
      })
      .catch((e: unknown) => {
        if (!live) return;
        setGot({ folder, tiles: [] });
        toast({ kind: "err", title: "Saved could not be read", detail: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      live = false;
    };
  }, [folder]);
  const tiles = got && got.folder === folder ? got.tiles : null;
  return (
    <>
      <div className="src-fbar">
        <Menu label="Saved folder" value={folder} options={[{ value: "", label: "Every folder" }, ...choices.map((c) => ({ value: c.id, label: c.label, indent: c.level - 1 }))]} onPick={setFolder} />
        {tiles ? <span className="src-count">{tiles.length.toLocaleString("en-US")}</span> : null}
        <span className="sp" />
        <Hint />
      </div>
      {!tiles ? (
        <Skels />
      ) : !tiles.length ? (
        <div className="src-note">Nothing saved in this folder yet.</div>
      ) : (
        <Grid>
          {tiles.map((x) => {
            const len = x.t.kind === "video" ? reelLength(x.t.seconds) : null;
            const top = len ?? (x.t.slides && x.t.slides > 1 ? (x.key.endsWith(":") ? `${x.t.slides} slides` : `${x.t.slide + 1} of ${x.t.slides}`) : null);
            const runs = runsOf(uses, x.item.id, x.n);
            const hers = her ? runsFor(uses, runs, her.id) : [];
            const badge = (
              <>
                {her && <DoneTag name={her.name} n={hers.length} onOpen={() => ogBox.open({ item: x.item, n: x.n, runs: hers })} />}
                <UsesBadge n={runs.length} onOpen={() => ogBox.open({ item: x.item, n: x.n, runs })} />
              </>
            );
            return <Tile key={x.key} k={`sv:${x.key}`} item={{ from: "trending", t: x.t }} still={x.still} video={x.video} top={top} label={x.t.kind === "video" ? `A saved reel${len ? `, ${len}` : ""}` : "A saved picture"} badge={badge} />;
          })}
        </Grid>
      )}
      {ogBox.node}
    </>
  );
}

// ── Library ──
const EVERYONE = "";
/** SL4: the rail's first entry — today's clean view (the Kind and Whose menus); the Menu's value for it on the phone */
const ALL_CLEAN = "*clean";
const ALL_CLEAN_LABEL = "All clean";
const RAIL_COPY = { hide: "Hide the folders", show: "Show the folders", menu: "Library folder" } as const;
const railIcon = (open: boolean) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <path d={open ? "M9.5 4.5v15" : "M9.5 4.5v15 M5.5 8h2 M5.5 11h2"} />
  </svg>
);

function LibraryFeed({ characters, character }: { characters: CharacterWithAssets[] | null; character: CharacterWithAssets | null }) {
  const bar = useBar();
  const lib = useLibraryPicks(characters, character?.id ?? null);
  // SL4: the Library page's folders — null = All clean (the view above, unchanged); "" = Pictures; else her folder
  const lf = useLibraryFolders(characters);
  const [picked, setPicked] = useState<string | null>(null);
  const pick = railPick(picked, lf.tree);
  const [railOpen, setRailOpen] = useState(true);
  const inFolder = pick !== null;
  const folderList = useMemo(
    () => (pick === null || !lf.items ? null : folderPicks(lf.items, pick, lib.kind, lf.roster, lib.q)),
    [pick, lf.items, lf.roster, lib.kind, lib.q],
  );
  const loaded = inFolder ? !!folderList : lib.loaded;
  const list = inFolder ? (folderList ?? []) : lib.list;
  const rows = useMemo(() => (lf.tree ? railFolders(lf.tree) : []), [lf.tree]);
  // the rail is as tall as the pane (sticky at its top; its own list scrolls)
  const railRef = useRef<HTMLElement | null>(null);
  const showRail = !bar.phone && railOpen;
  useLayoutEffect(() => {
    const rail = railRef.current;
    const pane = rail?.closest<HTMLElement>(".src-pane");
    if (!rail || !pane) return;
    const fit = () => {
      rail.style.height = `${pane.clientHeight}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(pane);
    return () => ro.disconnect();
  }, [showRail]);
  const fbar = (
    <div className="src-fbar">
      {bar.phone ? (
        <Menu
          label={RAIL_COPY.menu}
          value={pick ?? ALL_CLEAN}
          options={[{ value: ALL_CLEAN, label: ALL_CLEAN_LABEL }, ...rows.map((f) => ({ value: f.path, label: f.label, indent: f.depth }))]}
          onPick={(v) => setPicked(v === ALL_CLEAN ? null : v)}
        />
      ) : (
        <button
          type="button"
          className={`src-railbtn${railOpen ? " on" : ""}`}
          aria-pressed={railOpen}
          aria-label={railOpen ? RAIL_COPY.hide : RAIL_COPY.show}
          title={railOpen ? RAIL_COPY.hide : RAIL_COPY.show}
          onClick={() => setRailOpen((o) => !o)}
        >
          {railIcon(railOpen)}
        </button>
      )}
      <Menu label="Library kind" value={lib.kind} options={WARDROBE_KINDS.map((k) => ({ value: k, label: LIBRARY_KIND_LABEL[k] }))} onPick={(v) => lib.setKind(v as WardrobeKind)} />
      {!inFolder && lib.people.length ? (
        <Menu
          label="Whose"
          value={lib.who ?? EVERYONE}
          options={[{ value: EVERYONE, label: `Everyone · ${lib.total}` }, ...lib.people.map((c) => ({ value: c.id, label: `${c.name} · ${lib.counts.get(c.id) ?? 0}` }))]}
          onPick={(v) => lib.setWho(v || null)}
        />
      ) : null}
      <LibrarySearch className="st-libsearch" q={lib.q} onQ={lib.setQ} />
      {loaded ? <span className="src-count">{list.length.toLocaleString("en-US")}</span> : null}
      <span className="sp" />
      <Hint />
    </div>
  );
  const body = !loaded ? (
    <Skels />
  ) : !list.length ? (
    <div className="src-note">{lib.q.trim() ? LIB_COPY.emptySearch : inFolder ? LIB_COPY.emptyFolder : "No clean pictures here yet."}</div>
  ) : (
    <Grid>
      {list.map((it) => {
        const pic: StudioPic = { url: it.url, kind: kindOfUrl(it.url), label: libraryLabel(it), from: "Library", lib: it.kind };
        return <Tile key={it.id} k={`lib:${it.id}`} item={{ from: "pic", pic }} still={ownStill(it.url)} video={pic.kind === "video" ? it.url : null} label={pic.label} contain={it.kind !== "background"} />;
      })}
    </Grid>
  );
  if (!showRail) return (
    <>
      {fbar}
      {body}
    </>
  );
  return (
    <div className="src-lib">
      {/* the Library page's tree (its rows — TreeRow, library.css), "All clean" first */}
      <nav ref={railRef} className="lib-tree src-lrail" aria-label={LIB_COPY.folders}>
        <div className="list">
          <button type="button" className={`lib-frow${pick === null ? " on" : ""}`} aria-current={pick === null ? "true" : undefined} data-folder={ALL_CLEAN} title="Every clean picture, by kind and by whose" onClick={() => setPicked(null)}>
            <span className="ic">{Icon.check(15)}</span>
            <span className="n">{ALL_CLEAN_LABEL}</span>
          </button>
          {lf.tree && lf.tree.characters.length > 0 ? <span className="lib-tgrp">{LIB_COPY.characters}</span> : null}
          {rows.map((f) => (
            <TreeRow key={f.path || "pictures"} f={f} on={pick === f.path} onClick={() => setPicked(f.path)} />
          ))}
        </div>
      </nav>
      <div className="src-lmain">
        {fbar}
        {body}
      </div>
    </div>
  );
}

// ── Her photos: References · Templates · Candid photos ──
// SO1 (2026-12-13): in her character page's order (./herSheetOrder.ts) — References in sections with small titles (360°
// videos · Character sheet · Extras · Other pictures), her slot's number on each sheet tile; Templates in the page's
// order. CA1 (2026-12-13 — Bartolic: "there should be tabs here to show templates, references, and her candid photos"):
// the three are tabs of Her photos (Templates was a source of its own); the tab shown is kept for the next visit.
const HER_TAB_KEY = "studio-src:v1:her-tab";
const readHerTab = (): HerTab => {
  try {
    const v = window.localStorage.getItem(HER_TAB_KEY);
    return isHerTab(v) ? v : "references";
  } catch {
    return "references";
  }
};
const HER_WORDS: Readonly<Record<HerTab, { none: string; key: string }>> = {
  references: { none: "reference pictures", key: "her" },
  templates: { none: "templates", key: "templates" },
  candids: { none: "candid photos", key: "candid" },
};
function HerFeed({ character, onPickHer, herFor, onHer, onHerCancel }: {
  character: CharacterWithAssets | null;
  onPickHer: () => void;
  herFor: keyof HerThree | null;
  onHer: (k: keyof HerThree, url: string) => void;
  onHerCancel: () => void;
}) {
  const [tab, setTabState] = useState<HerTab>(() => (typeof window === "undefined" ? "references" : readHerTab()));
  const setTab = (t: HerTab) => {
    setTabState(t);
    try {
      window.localStorage.setItem(HER_TAB_KEY, t);
    } catch {
      // a private window: this visit only
    }
  };
  // a click on one of her three opens her references when Templates was shown (a template is no picture of her face, bust
  // or body); her candid photos can give one too
  const [openedFor, setOpenedFor] = useState(herFor);
  if (openedFor !== herFor) {
    setOpenedFor(herFor);
    if (herFor && tab === "templates") setTabState("references");
  }
  const picking = tab === "templates" ? null : herFor;
  // while one of her three is being picked, no video (not a picture of her face, bust or body)
  const sections = useMemo(() => {
    const g = tab === "references" ? herSheetGroups(character) : tab === "templates" ? herTemplateGroups(character) : herCandidGroups(character);
    return picking ? g.map((x) => ({ ...x, pics: x.pics.filter((p) => kindOfUrl(p.url) !== "video") })).filter((x) => x.pics.length) : g;
  }, [tab, character, picking]);
  const count = sections.reduce((n, x) => n + x.pics.length, 0);
  const words = HER_WORDS[tab];
  return (
    <>
      <div className="src-fbar">
        {character ? <b className="src-who">{character.name}</b> : null}
        <div className="bp-seg src-hertabs" role="group" aria-label="Her photos show">
          {HER_TABS.map((t) => (
            <button key={t.key} type="button" aria-pressed={t.key === tab} className={t.key === tab ? "on" : undefined} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
        {character ? <span className="src-count">{count}</span> : null}
        <span className="sp" />
        {herFor ? (
          <>
            <span className="src-hint on">Pick her {HER_LABELS[herFor].name.toLowerCase()} for this bar</span>
            <button type="button" className="bp-hbtn" onClick={onHerCancel}>
              Cancel
            </button>
          </>
        ) : (
          <Hint />
        )}
      </div>
      {!character ? (
        <div className="src-note">
          Pick her to see her {words.none}.{" "}
          <button type="button" className="lnk" onClick={onPickHer}>
            Pick her
          </button>
        </div>
      ) : !count ? (
        <div className="src-note">{character.name} has no {words.none} yet (Characters › {character.name}).</div>
      ) : (
        <Grid>
          {sections.map((g) => [
            tab === "references" ? (
              <div key={`h:${g.key}`} className="src-sec" role="heading" aria-level={3}>
                {g.title}
                <span className="n">{g.pics.length}</span>
              </div>
            ) : null,
            ...g.pics.map((p) => {
              // CSW7: marked as hers (whose, which place) — a switch of character puts her successor's in its place
              const pic: StudioPic = { url: p.url, kind: kindOfUrl(p.url), label: p.label, from: character.name, her: { id: character.id.toLowerCase(), ref: p.ref } };
              const tag = sheetTag(p);
              return (
                <Tile
                  key={p.url}
                  k={`${words.key}:${p.url}`}
                  item={{ from: "pic", pic }}
                  still={p.poster ? thumbUrl(p.poster, 400) : ownStill(p.url)}
                  video={pic.kind === "video" ? p.url : null}
                  loop={p.section === "videos"}
                  tag={tag}
                  label={p.label || `${character.name}'s picture`}
                  contain={tab === "templates"}
                  {...(picking ? { onPlus: () => onHer(picking, p.url), plusLabel: `Use as her ${HER_LABELS[picking].name.toLowerCase()}` } : {})}
                />
              );
            }),
          ])}
        </Grid>
      )}
    </>
  );
}

/** a tile that is not a feed's (Your tries): drags into the bar as it is */
export function DragTile({ item, k, still, children }: { item: BarItem | null; k: string; still: string | null; children: React.ReactNode }) {
  const d = useDragItem(item, k, still);
  return (
    <span className="src-dragw" data-lifted={d.lifted || undefined} {...d.props}>
      <DragsItself>{children}</DragsItself>
    </span>
  );
}

/** the right side when it shows a source (hidden on Output: the feeds stay, with their places) */
export default function SourcePane({ on, studio, characters, character, onPickHer, herFor, onHer, onHerCancel, keep }: {
  on: SourceKey;
  studio: StudioKind;
  /** the account's characters (the Library's "whose" filter) */
  characters: CharacterWithAssets[] | null;
  character: CharacterWithAssets | null;
  onPickHer: () => void;
  herFor: keyof HerThree | null;
  onHer: (k: keyof HerThree, url: string) => void;
  onHerCancel: () => void;
  /** CSW7: the feeds as left last visit (absent = none kept) */
  keep?: SourceKeep;
}) {
  const [seen, setSeen] = useState<Feed[]>([]);
  if (on !== "output" && !seen.includes(on)) setSeen([...seen, on]);
  // each feed's scroll place, kept for when it shows again (CSW7: and for the next visit — put back as its pictures arrive)
  const scroll = useRef<Partial<Record<Feed, number>>>({});
  const box = useRef<HTMLDivElement | null>(null);
  const { apply: scrollBack, stop: scrollStop, busy: scrolling } = useScrollBack();
  const places = keep?.places;
  useLayoutEffect(() => {
    if (on === "output" || !box.current) return;
    scrollBack(box.current, scroll.current[on] ?? places?.[on] ?? 0);
    return scrollStop;
  }, [on, places, scrollBack, scrollStop]);
  // OG2: the character picked — the Trending / Saved tiles she has outputs from say so
  const her = useMemo(() => (character ? { id: character.id, name: character.name } : null), [character]);
  if (!seen.length) return null;
  const feed = (k: Feed) =>
    k === "trending" ? <TrendingSource studio={studio} keep={keep} character={her} active={on === "trending"} /> : k === "saved" ? (
      <SavedFeed keep={keep} her={her} />
    ) : k === "library" ? (
      <LibraryFeed characters={characters} character={character} />
    ) : (
      <HerFeed character={character} onPickHer={onPickHer} herFor={herFor} onHer={onHer} onHerCancel={onHerCancel} />
    );
  return (
    <section
      ref={box}
      className="src-pane"
      hidden={on === "output"}
      aria-label={on === "output" ? undefined : `The right side: ${on === "her" ? "her photos" : on}`}
      onScroll={(e) => {
        if (on === "output" || scrolling()) return;
        scroll.current[on] = e.currentTarget.scrollTop;
        keep?.onPlace(on, e.currentTarget.scrollTop);
      }}
    >
      {seen.map((k) => (
        <div key={k} className="src-feed" hidden={k !== on}>
          {feed(k)}
        </div>
      ))}
    </section>
  );
}
