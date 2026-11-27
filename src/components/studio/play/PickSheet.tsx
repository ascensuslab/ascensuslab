"use client";

// The Studio's "Add" sheet: one place for every picture the page can send — a reel's frame (or the whole reel, for a
// video model) from Trending or Saved, her reference pictures, the Library, the account's own results, or an upload.
// A tap adds the picture (a second tap takes it out); the sheet stays open until Done. Files dropped anywhere on the
// sheet are uploaded and added, as from the Upload tab (DD1, components/ui/useMediaDrop.tsx).

import { useEffect, useMemo, useRef, useState } from "react";
import { characterAvatar, type CharacterWithAssets } from "@/lib/characters";
import { characterPictureGroups } from "@/lib/blueprints/model";
import { REF_VIDEO_MAX_S, kindOfUrl, type StudioPic } from "@/lib/studio/play";
import { createClient } from "@/lib/supabase/client";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { posterUrlOf } from "@/lib/poster";
import type { TrendingItem, TrendingListAnswer } from "@/lib/trending/types";
import { LIBRARY_REFERENCES, fetchWardrobe, type WardrobeItem, type WardrobeKind } from "@/lib/wardrobe";
import { readSavedList, useSavedTree } from "@/components/saved/useSaved";
import { folderChoicesOf } from "@/components/saved/savedView";
import { toast } from "@/components/ui/feedback";
import { DropHint, useMediaDrop, type MediaDrop } from "@/components/ui/useMediaDrop";
import { Icon, Menu } from "@/components/blueprints/bits";
import FramePicker, { frameClock } from "@/components/blueprints/FramePicker";

export type PickTab = "trending" | "saved" | "characters" | "library" | "results" | "upload";
export const PICK_TABS: { key: PickTab; label: string }[] = [
  { key: "trending", label: "Trending" },
  { key: "saved", label: "Saved" },
  { key: "characters", label: "Characters" },
  { key: "library", label: "Library" },
  { key: "results", label: "My results" },
  { key: "upload", label: "Upload" },
];

/** a reel as the sheet lists it (Trending's and Saved's are both feed items) */
export type ReelItem = { id: string; poster: string | null; seconds: number | null; handle: string };
export const reelOfItem = (it: TrendingItem): ReelItem | null => {
  const m = it.media?.[0];
  if (!m || m.kind !== "video") return null;
  return { id: it.id, poster: m.poster_url || null, seconds: m.duration_seconds && m.duration_seconds > 0 ? m.duration_seconds : null, handle: it.author_handle.replace(/^@/, "") };
};

/** the newest Trending reels (for one of our characters: the reels the agency gave her name) */
export async function readTrendingReels(agencyName: string | null, limit = 48): Promise<ReelItem[]> {
  const q = new URLSearchParams({ type: "reel", limit: String(limit), ...(agencyName ? { model: agencyName } : {}) });
  const res = await fetch(`/api/trending?${q}`, { cache: "no-store" });
  const b = (await res.json().catch(() => null)) as (TrendingListAnswer & { error?: string }) | null;
  if (!res.ok || !b || !Array.isArray(b.items)) throw new Error(b?.error ?? `HTTP ${res.status}`);
  return (b.items as TrendingItem[]).map(reelOfItem).filter((r): r is ReelItem => !!r);
}

type Clip = { reel_id: string; url: string; seconds: number; handle: string; poster: string | null };
type Opened = { item: ReelItem; clip: Clip | null };

const VIDEO_RE = /\.(mp4|mov|webm|m4v)(?:[?#]|$)/i;

function Thumb({ url, kind }: { url: string; kind: "image" | "video" }) {
  return kind === "video" ? (
    <video src={`${url}#t=0.1`} poster={posterUrlOf(url) ?? undefined} muted playsInline preload="metadata" tabIndex={-1} />
  ) : (
    <img src={thumbUrl(url, 400)} onError={thumbFallback} alt="" loading="lazy" />
  );
}

export default function PickSheet({ start, reel, characters, characterId, agencyName, takesVideo, has, onToggle, onAdd, onDropped, onClose }: {
  start: PickTab;
  /** open straight on this reel (the page's Trending row) */
  reel: ReelItem | null;
  characters: CharacterWithAssets[] | null;
  characterId: string | null;
  /** the picked character's name in Trending (the "For her" filter); null = none */
  agencyName: string | null;
  takesVideo: boolean;
  has: (url: string) => boolean;
  /** a tile's tap: in when out, out when in */
  onToggle: (pic: StudioPic) => void;
  /** a frame or a reel: always in, as the first picture */
  onAdd: (pic: StudioPic) => void;
  /** files dropped on the sheet (or chosen on Upload), uploaded: all in, in order */
  onDropped: (pics: StudioPic[]) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<PickTab>(start);
  const [opened, setOpened] = useState<Opened | null>(reel ? { item: reel, clip: null } : null);
  const box = useRef<HTMLDivElement>(null);
  const drop = useMediaDrop({ accept: takesVideo ? "media" : "image", onPics: (ps) => onDropped(ps.filter((p) => !has(p.url))) });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (opened) setOpened(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [opened, onClose]);

  const tile = (pic: StudioPic, sub?: string) => {
    const on = has(pic.url);
    return (
      <button key={pic.url} type="button" className={`st-pt${on ? " on" : ""}`} onClick={() => onToggle(pic)} aria-pressed={on} title={pic.label}>
        <span className="m">
          <Thumb url={pic.url} kind={pic.kind} />
          <span className={`ck${on ? " on" : ""}`}>{on ? Icon.check(11) : null}</span>
        </span>
        <span className="nm">{pic.label}</span>
        {sub ? <span className="sb">{sub}</span> : null}
      </button>
    );
  };

  return (
    <div className="bp-ov st-ov" onClick={onClose} role="dialog" aria-modal="true" aria-label={takesVideo ? "Add media" : "Add a picture"}>
      <div className={`bp-sheet st-sheet bp-dropzone${drop.over ? " over" : ""}`} ref={box} onClick={(e) => e.stopPropagation()} {...drop.bind}>
        {tab === "upload" ? null : <DropHint drop={drop} label="Drop to upload and add" />}
        <div className="hd">
          <span className="t">{takesVideo ? "Add media" : "Add a picture"}</span>
          <span className="sp" />
          <button type="button" className="bp-use" onClick={onClose}>
            Done
          </button>
        </div>
        <nav className="st-tabs" aria-label="Where from">
          {PICK_TABS.map((t) => (
            <button key={t.key} type="button" className={tab === t.key ? "on" : undefined} aria-current={tab === t.key ? "page" : undefined} onClick={() => (setTab(t.key), setOpened(null))}>
              {t.label}
            </button>
          ))}
        </nav>
        <div className="bd">
          {opened ? (
            <ReelView opened={opened} setOpened={setOpened} takesVideo={takesVideo} onAdd={onAdd} />
          ) : tab === "trending" ? (
            <TrendingTab agencyName={agencyName} onOpen={(item) => setOpened({ item, clip: null })} />
          ) : tab === "saved" ? (
            <SavedTab onOpen={(item) => setOpened({ item, clip: null })} />
          ) : tab === "characters" ? (
            <CharactersTab characters={characters} characterId={characterId} tile={tile} />
          ) : tab === "library" ? (
            <LibraryTab characters={characters} characterId={characterId} tile={tile} />
          ) : tab === "results" ? (
            <ResultsTab tile={tile} />
          ) : (
            <UploadTab drop={drop} takesVideo={takesVideo} tile={tile} />
          )}
        </div>
      </div>
    </div>
  );
}

function ReelGrid({ reels, onOpen, empty }: { reels: ReelItem[] | null; onOpen: (r: ReelItem) => void; empty: string }) {
  if (reels === null)
    return (
      <div className="st-reels">
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} className="st-reel">
            <span className="rs-skel" />
          </span>
        ))}
      </div>
    );
  if (!reels.length) return <div className="bp-note">{empty}</div>;
  return (
    <div className="st-reels">
      {reels.map((r) => (
        <button key={r.id} type="button" className="st-reel" onClick={() => onOpen(r)} title={`@${r.handle}`}>
          {r.poster ? <img src={r.poster} alt="" loading="lazy" /> : null}
          {r.seconds ? <span className="d">{Math.round(r.seconds)} s</span> : null}
          <span className="h">@{r.handle}</span>
        </button>
      ))}
    </div>
  );
}

function TrendingTab({ agencyName, onOpen }: { agencyName: string | null; onOpen: (r: ReelItem) => void }) {
  const [hers, setHers] = useState(!!agencyName);
  const [got, setGot] = useState<{ key: string; reels: ReelItem[] } | null>(null);
  const key = hers && agencyName ? agencyName : "";
  useEffect(() => {
    let live = true;
    readTrendingReels(key || null)
      .then((reels) => live && setGot({ key, reels }))
      .catch((e: unknown) => {
        if (!live) return;
        setGot({ key, reels: [] });
        toast({ kind: "err", title: "Trending could not be read", detail: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      live = false;
    };
  }, [key]);
  return (
    <>
      {agencyName ? (
        <div className="st-chips">
          <button type="button" className={hers ? "on" : undefined} onClick={() => setHers(true)}>
            For {agencyName}
          </button>
          <button type="button" className={!hers ? "on" : undefined} onClick={() => setHers(false)}>
            All reels
          </button>
        </div>
      ) : null}
      <ReelGrid reels={got && got.key === key ? got.reels : null} onOpen={onOpen} empty="No reels in Trending yet." />
    </>
  );
}

function SavedTab({ onOpen }: { onOpen: (r: ReelItem) => void }) {
  const tree = useSavedTree();
  const choices = useMemo(() => folderChoicesOf(tree.folders ?? []), [tree.folders]);
  const [folder, setFolder] = useState<string>("");
  const [got, setGot] = useState<{ folder: string; reels: ReelItem[] } | null>(null);
  useEffect(() => {
    let live = true;
    readSavedList(folder || null, true, { limit: 200 })
      .then((a) => live && setGot({ folder, reels: a.entries.filter((e) => e.slide === null).map((e) => reelOfItem(e.item)).filter((r): r is ReelItem => !!r) }))
      .catch((e: unknown) => {
        if (!live) return;
        setGot({ folder, reels: [] });
        toast({ kind: "err", title: "Saved could not be read", detail: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      live = false;
    };
  }, [folder]);
  return (
    <>
      <div className="bp-row">
        <span className="lb">
          <span className="l">Folder</span>
        </span>
        <Menu label="Saved folder" value={folder} options={[{ value: "", label: "Every folder" }, ...choices.map((c) => ({ value: c.id, label: c.label, indent: c.level - 1 }))]} onPick={setFolder} />
      </div>
      <ReelGrid reels={got && got.folder === folder ? got.reels : null} onOpen={onOpen} empty="No reels in this folder." />
    </>
  );
}

/** one reel: its frames on a strip; Use this frame (a full-size picture) or, for a video model, the reel itself */
function ReelView({ opened, setOpened, takesVideo, onAdd }: {
  opened: Opened;
  setOpened: (o: Opened | null) => void;
  takesVideo: boolean;
  onAdd: (pic: StudioPic) => void;
}) {
  const { item, clip } = opened;
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState<null | "frame" | "reel">(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [marks, setMarks] = useState<{ at: number; url: string }[]>([]);
  const video = useRef<HTMLVideoElement | null>(null);

  // the reel is copied to our storage first (free; the store's shared copy when there is one)
  useEffect(() => {
    if (clip) return;
    let live = true;
    fetch("/api/studio/clip", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reel_id: item.id }) })
      .then(async (res) => {
        const b = (await res.json().catch(() => null)) as (Clip & { error?: string }) | null;
        if (!res.ok || !b?.url) throw new Error(b?.error ?? `HTTP ${res.status}`);
        if (live) setOpened({ item, clip: b });
      })
      .catch((e: unknown) => live && setFailed(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [item, clip, setOpened]);

  const from = `@${item.handle}`;
  const takeFrame = async () => {
    const v = video.current;
    if (!v || !clip || busy) return;
    v.pause();
    const t = Math.round(v.currentTime * 1000) / 1000;
    setBusy("frame");
    try {
      const res = await fetch("/api/blueprints/frame", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: clip.url, at: t }) });
      const b = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!res.ok || !b?.url) throw new Error(b?.error ?? `HTTP ${res.status}`);
      const url = b.url;
      setMarks((m) => [{ at: t, url }, ...m]);
      onAdd({ url, kind: "image", label: `Frame ${frameClock(t)}`, from });
      toast({ kind: "ok", title: "Frame added as the first picture" });
    } catch (e) {
      toast({ kind: "err", title: "The frame could not be taken", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };
  const takeReel = async () => {
    if (!clip || busy) return;
    setBusy("reel");
    try {
      let url = clip.url;
      // a video model takes at most 15 s: a longer reel goes in as its first 15 s (a copy; the reel stays whole)
      if (clip.seconds > REF_VIDEO_MAX_S) {
        const res = await fetch("/api/video/trim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: clip.url, start: 0, seconds: REF_VIDEO_MAX_S }) });
        const b = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
        if (!res.ok || !b?.url) throw new Error(`The reel could not be cut to ${REF_VIDEO_MAX_S} s: ${b?.error ?? `HTTP ${res.status}`}`);
        url = b.url;
      }
      onAdd({ url, kind: "video", label: clip.seconds > REF_VIDEO_MAX_S ? `Reel · first ${REF_VIDEO_MAX_S} s` : "Reel", from });
      toast({ kind: "ok", title: "Reel added" });
    } catch (e) {
      toast({ kind: "err", title: "The reel could not be added", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="st-reelv">
      <div className="st-reelhd">
        <button type="button" className="lnk" onClick={() => setOpened(null)}>
          ‹ All reels
        </button>
        <b>{from}</b>
        {clip ? <span className="m">{Math.round(clip.seconds)} s · {frameClock(at)}</span> : null}
        <span className="sp" />
        {clip && takesVideo ? (
          <button type="button" className="bp-hbtn" onClick={() => void takeReel()} disabled={!!busy}>
            {Icon.reel(13)} {busy === "reel" ? "Adding…" : "Use the whole reel"}
          </button>
        ) : null}
        {clip ? (
          <button type="button" className="bp-use" onClick={() => void takeFrame()} disabled={!!busy}>
            {Icon.camera(13)} {busy === "frame" ? "Taking the frame…" : "Use this frame"}
          </button>
        ) : null}
      </div>
      <div className="st-reelstage">
        {failed ? (
          <div className="bp-err">The reel could not be opened: {failed}</div>
        ) : clip ? (
          <FramePicker url={clip.url} poster={clip.poster} onVideo={(el) => { video.current = el; }} at={at} setAt={setAt} marks={marks} inUse={null} />
        ) : (
          <div className="bp-emptyout">
            <span className="ic">{Icon.reel(26)}</span>
            <b>Bringing the reel over…</b>
            <span>It is copied into the app; this takes a few seconds. Nothing is spent.</span>
          </div>
        )}
      </div>
      {clip ? <div className="bp-note">Drag along the strip to a moment where she is sharp and in full view, then press Use this frame.</div> : null}
    </div>
  );
}

function CharactersTab({ characters, characterId, tile }: { characters: CharacterWithAssets[] | null; characterId: string | null; tile: (p: StudioPic) => React.ReactNode }) {
  const [cid, setCid] = useState<string | null>(characterId ?? characters?.[0]?.id ?? null);
  const c = characters?.find((x) => x.id === (cid ?? characters?.[0]?.id)) ?? null;
  const { pictures, templates } = characterPictureGroups(c);
  const asPic = (p: { url: string; label: string }): StudioPic => ({ url: p.url, kind: kindOfUrl(p.url), label: p.label, from: c?.name ?? "" });
  if (characters === null) return <div className="bp-note">Loading…</div>;
  if (!characters.length) return <div className="bp-note">No characters yet.</div>;
  return (
    <>
      <div className="bp-chars">
        {characters.map((x) => {
          const av = characterAvatar(x);
          const on = c?.id === x.id;
          return (
            <button key={x.id} type="button" className={`bp-char${on ? " on" : ""}`} onClick={() => setCid(x.id)} aria-pressed={on}>
              <span className="av">{av ? <img src={thumbUrl(av, 64)} onError={thumbFallback} alt="" /> : null}</span>
              <span className="nm">{x.name}</span>
            </button>
          );
        })}
      </div>
      <div className="st-glabel">Pictures</div>
      {pictures.length ? <div className="st-grid">{pictures.map((p) => tile(asPic(p)))}</div> : <div className="bp-note">{c?.name} has no reference pictures yet.</div>}
      {templates.length ? (
        <>
          <div className="st-glabel">Templates</div>
          <div className="st-grid tpl">{templates.map((p) => tile(asPic(p)))}</div>
        </>
      ) : null}
    </>
  );
}

const KIND_LABEL: Record<WardrobeKind, string> = { outfit: "Outfits", background: "Backgrounds", misc: "Props" };
/** the Library by kind, filtered by character (Bartolic, 2026-11-26: "the outfits/clothes it should be a way to filter
 *  with the models"): Everyone, then each character with something of this kind (her count); her clean folder first */
function LibraryTab({ characters, characterId, tile }: { characters: CharacterWithAssets[] | null; characterId: string | null; tile: (p: StudioPic, sub?: string) => React.ReactNode }) {
  const [items, setItems] = useState<WardrobeItem[] | null>(null);
  const [kind, setKind] = useState<WardrobeKind>("outfit");
  /** undefined = not picked yet (the Studio's character when she has some, else everyone); null = everyone */
  const [who, setWho] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    fetchWardrobe()
      .then(setItems)
      .catch(() => setItems([]));
  }, []);
  const ofKind = useMemo(() => (items ?? []).filter((it) => it.kind === kind), [items, kind]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of ofKind) for (const c of it.characters ?? []) m.set(c, (m.get(c) ?? 0) + 1);
    return m;
  }, [ofKind]);
  const people = (characters ?? []).filter((c) => counts.has(c.id));
  const cur = who === undefined ? (characterId && counts.has(characterId) ? characterId : null) : who && counts.has(who) ? who : null;
  const list = useMemo(() => {
    const pick = cur ? ofKind.filter((it) => (it.characters ?? []).includes(cur)) : ofKind;
    const rank = (it: WardrobeItem) => (cur && (it.paths?.[cur] ?? "").startsWith("clean") ? 0 : 1);
    return [...pick].sort((a, b) => rank(a) - rank(b) || a.folder.localeCompare(b.folder) || a.sort - b.sort);
  }, [ofKind, cur]);
  return (
    <>
      <div className="st-chips">
        {(Object.keys(KIND_LABEL) as WardrobeKind[]).map((k) => (
          <button key={k} type="button" className={kind === k ? "on" : undefined} onClick={() => setKind(k)}>
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>
      {people.length ? (
        <div className="bp-chars st-libwho" role="group" aria-label="Whose">
          <button type="button" className={`bp-char${cur === null ? " on" : ""}`} onClick={() => setWho(null)} aria-pressed={cur === null}>
            <span className="nm">Everyone</span>
            <span className="ct">{ofKind.length}</span>
          </button>
          {people.map((x) => {
            const av = characterAvatar(x);
            const on = cur === x.id;
            return (
              <button key={x.id} type="button" className={`bp-char${on ? " on" : ""}`} onClick={() => setWho(x.id)} aria-pressed={on}>
                <span className="av">{av ? <img src={thumbUrl(av, 64)} onError={thumbFallback} alt="" /> : null}</span>
                <span className="nm">{x.name}</span>
                <span className="ct">{counts.get(x.id)}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      {items === null ? <div className="bp-note">Loading…</div> : null}
      {items && !list.length ? <div className="bp-note">Nothing here in the Library yet.</div> : null}
      <div className="st-grid">{list.map((it) => tile({ url: it.url, kind: "image", label: it.description || it.name || "Library picture", from: "Library" }, it.folder || undefined))}</div>
    </>
  );
}

type GenRow = { id: string; image_urls: string[] | null; model: string | null; created_at: string };
function ResultsTab({ tile }: { tile: (p: StudioPic, sub?: string) => React.ReactNode }) {
  const [rows, setRows] = useState<GenRow[] | null>(null);
  useEffect(() => {
    let live = true;
    createClient()
      .from("generations")
      .select("id, image_urls, model, created_at")
      .eq("status", "completed")
      .is("trashed_at", null)
      .order("created_at", { ascending: false })
      .limit(80)
      .then(({ data }) => live && setRows((data ?? []) as GenRow[]));
    return () => {
      live = false;
    };
  }, []);
  const pics = (rows ?? []).flatMap((r) => (r.image_urls ?? []).filter((u) => typeof u === "string" && /^https?:/.test(u)).slice(0, 1).map((u) => ({ u, r })));
  if (rows === null) return <div className="bp-note">Loading…</div>;
  if (!pics.length) return <div className="bp-note">No results yet.</div>;
  return <div className="st-grid">{pics.map(({ u, r }) => tile({ url: u, kind: VIDEO_RE.test(u) ? "video" : "image", label: (r.model ?? "Result").split("/").slice(1).join(" ") || "Result", from: "My results" }))}</div>;
}

/** how many recent uploads the Upload tab lists */
const RECENT_UPLOADS = 60;

/** Upload: the drop box, then the pictures uploaded lately (UR3, Bartolic: "so if we wanna add a same image it will
 *  work") — every picture uploaded into an input is filed in the Library's references (lib/uploadClient), newest first.
 *  A tap adds the stored file again, nothing is uploaded twice. Videos are not filed, so they are not listed. */
function UploadTab({ drop, takesVideo, tile }: { drop: MediaDrop; takesVideo: boolean; tile: (p: StudioPic, sub?: string) => React.ReactNode }) {
  const file = useRef<HTMLInputElement>(null);
  const [recent, setRecent] = useState<WardrobeItem[] | null>(null);
  // read again once a drop's uploads are in (the Library's cache is dropped by each new picture)
  const busy = drop.busy > 0;
  useEffect(() => {
    if (busy) return;
    let live = true;
    fetchWardrobe("misc")
      .then((items) => {
        if (!live) return;
        const mine = items.filter((it) => it.folder === LIBRARY_REFERENCES);
        setRecent(mine.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.sort - a.sort).slice(0, RECENT_UPLOADS));
      })
      .catch(() => live && setRecent([]));
    return () => {
      live = false;
    };
  }, [busy]);
  return (
    <>
      <div className={`st-drop${drop.over ? " over" : ""}`}>
        <b>{drop.busy ? `Uploading ${drop.busy}…` : takesVideo ? "Drop pictures or a video here" : "Drop pictures here"}</b>
        <button type="button" className="bp-hbtn" onClick={() => file.current?.click()}>
          {Icon.plus(12)} Choose files
        </button>
        <input
          ref={file}
          type="file"
          hidden
          multiple
          accept={takesVideo ? "image/*,video/*" : "image/*"}
          onChange={(e) => {
            drop.addFiles([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      </div>
      <div className="l">Recent uploads</div>
      {recent === null ? (
        <div className="bp-note">Loading…</div>
      ) : recent.length ? (
        <div className="st-grid">{recent.map((it) => tile({ url: it.url, kind: "image", label: it.name?.replace(/\.[^.]+$/, "") || "Upload", from: "Upload" }, shortDay(it.created_at)))}</div>
      ) : (
        <div className="bp-note">No uploads yet.</div>
      )}
    </>
  );
}

/** "27 Nov" */
const shortDay = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};
