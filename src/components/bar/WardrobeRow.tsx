"use client";

// One wardrobe group of the generation bar — Outfit OR Background, the same UX for both
// (R6, Daniel 2026-09-26: "the outfits and the background should have same UX"). Layout:
//   head   — the title (13/700) and, on the same line, the tools: FolderChip (every folder of
//            this kind, searchable, "Recent" first), a search disc (filters ALL of this kind —
//            the parent answers onSearch), "All" (the Wardrobe finder on this kind);
//   body   — fills the group's height: the picked picture (9:16 slot, radius 14, ring + ✕; none =
//            the dashed "Use the clip’s outfit" / "Keep the clip’s background" card with the
//            frame icon), then ONE row of this kind's pictures (9:16 tiles as tall as the slot,
//            radius 10, gap 5, horizontal scroll-snap, no visible scrollbar; ✓ ring on the picked,
//            "★ default" on the character's default) ending in a dashed "+ Upload" tile.
// Outfits only: with 2+ people, the who chips (avatars) sit on the slot and switch whose outfit
// is shown. Pure and props-driven (the items come from the parent — useWardrobe there).

import { useEffect, useRef, useState, type DragEvent } from "react";
import type { WardrobeItem } from "@/lib/wardrobe";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

export type WardrobeRowKind = "outfit" | "background";
export type WhoChip = { id: string; name: string; avatar?: string | null };
export type FolderCount = { path: string; n: number; label?: string };
/** The picture fields the bar needs (a WardrobeItem fits). */
export type WardrobePic = Pick<WardrobeItem, "id" | "url" | "name" | "folder">;

export type WardrobeRowProps = {
  kind: WardrobeRowKind;
  /** "Outfit" / "Background" by default */
  title?: string;
  /** outfits, 2+ people: whose outfit is shown */
  who?: WhoChip[];
  activeWho?: string;
  onWho?: (id: string) => void;
  /** the picked picture (null = the clip's own) */
  slot: WardrobePic | null;
  onClear: () => void;
  folders: FolderCount[];
  folder: string;
  onFolder: (path: string) => void;
  items: WardrobePic[];
  selectedId: string | null;
  defaultId?: string | null;
  onPick: (item: WardrobePic) => void;
  /** "" when the search closes */
  onSearch?: (q: string) => void;
  onAll: () => void;
  /** the "+ Upload" tile (a click opens the file picker; pictures dropped on it too) */
  onUpload?: (files: File[]) => void;
  onHover?: (item: WardrobePic | null, el?: HTMLElement | null) => void;
};

const NONE: Record<WardrobeRowKind, string> = { outfit: "Use the clip’s outfit", background: "Keep the clip’s background" };
const TITLE: Record<WardrobeRowKind, string> = { outfit: "Outfit", background: "Background" };

export const RECENT_KEY = "rs.wardrobe.recent";
const RECENT_MAX = 5;

function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}
function pushRecent(path: string) {
  try {
    const next = [path, ...readRecent().filter((p) => p !== path)].slice(0, RECENT_MAX);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {}
}

const folderName = (f: FolderCount) => f.label ?? (f.path === "" ? "All" : f.path.slice(f.path.lastIndexOf("/") + 1));
/** Nested folders (R11/R12): "anna/dresses" → "anna / dresses" (the chip shows the whole path). */
const folderPath = (f: FolderCount) => f.label ?? (f.path === "" ? "All" : f.path.split("/").join(" / "));
const depthOf = (path: string) => (path ? path.split("/").length - 1 : 0);

function FolderIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
      <path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
    </svg>
  );
}
function SearchIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </svg>
  );
}
/** "Use the clip’s outfit": a play triangle in a frame. */
export function ClipFrameIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
      <rect x="5" y="4" width="14" height="16" rx="2.5" />
      <path d="M10 9.5v5l4-2.5z" fill="currentColor" />
    </svg>
  );
}

/** The folder picker chip + its searchable list (scales to 100+ folders: a plain scrolled
 *  list with a search input, "Recent" first — localStorage rs.wardrobe.recent, last 5). */
export function FolderChip({ folders, folder, onFolder }: {
  folders: FolderCount[];
  folder: string;
  onFolder: (path: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const cur = folders.find((f) => f.path === folder);
  const needle = q.trim().toLowerCase();
  const shown = needle ? folders.filter((f) => f.path.toLowerCase().includes(needle) || folderName(f).toLowerCase().includes(needle)) : folders;
  const byPath = new Map(folders.map((f) => [f.path, f]));
  const recents = needle ? [] : recent.map((p) => byPath.get(p)).filter((f): f is FolderCount => !!f);
  const pick = (path: string) => {
    pushRecent(path);
    onFolder(path);
    setOpen(false);
    setQ("");
  };
  // in the tree ("All folders", no search) a folder is its last name, indented 10 px per level;
  // recents and search hits stand alone, so they show the whole path
  const row = (f: FolderCount, key: string, tree = false) => (
    <button
      key={key}
      type="button"
      className={`fr${f.path === folder ? " on" : ""}`}
      title={folderPath(f)}
      style={tree && depthOf(f.path) ? { paddingLeft: 8 + 10 * depthOf(f.path) } : undefined}
      onClick={() => pick(f.path)}
    >
      <FolderIcon />
      <span className="nm">{tree ? folderName(f) : folderPath(f)}</span>
      <span className="n">{f.n}</span>
    </button>
  );
  return (
    <div ref={ref} style={{ position: "relative", minWidth: 0, display: "flex" }}>
      <button
        type="button"
        className="st-folder"
        title={cur ? `${folderPath(cur)} · pick a folder` : "Pick a folder"}
        aria-expanded={open}
        onClick={() => {
          if (!open) setRecent(readRecent());
          setOpen((o) => !o);
        }}
      >
        <FolderIcon />
        <b>{cur ? folderPath(cur) : folder ? folder.split("/").join(" / ") : "All"}</b>
        <span className="v">▾</span>
      </button>
      {open && (
        <div className="st-pop st-folders" role="dialog" aria-label="Folders">
          <input autoFocus value={q} placeholder={`Search ${folders.length} folders`} aria-label="Search folders" onChange={(e) => setQ(e.target.value)} />
          <div className="list">
            {recents.length > 0 && (
              <>
                <span className="cap">Recent</span>
                {recents.map((f) => row(f, `r-${f.path}`))}
                <span className="cap">All folders</span>
              </>
            )}
            {shown.map((f) => row(f, `a-${f.path}`, !needle))}
            {shown.length === 0 && <span className="empty">No folder matches “{q.trim()}”.</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function WardrobeRow({
  kind,
  title,
  who,
  activeWho,
  onWho,
  slot,
  onClear,
  folders,
  folder,
  onFolder,
  items,
  selectedId,
  defaultId,
  onPick,
  onSearch,
  onAll,
  onUpload,
  onHover,
}: WardrobeRowProps) {
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState("");
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const tilesRef = useRef<HTMLDivElement>(null);
  // the row opens at its start — or at the picked picture when it is in the row (a changed list
  // must never leave the row scrolled to its end)
  const listKey = items.map((it) => it.id).join("|");
  useEffect(() => {
    const row = tilesRef.current;
    if (!row) return;
    const on = selectedId ? row.querySelector<HTMLElement>(`[data-id="${CSS.escape(selectedId)}"]`) : null;
    row.scrollTo({ left: on ? Math.max(0, on.offsetLeft - row.offsetLeft) : 0 });
  }, [selectedId, listKey, folder]);
  const many = kind === "outfit" && (who?.length ?? 0) > 1;
  const images = (list: FileList | null | undefined) => Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const files = images(e.dataTransfer.files);
    if (files.length) onUpload?.(files.slice(0, 1));
  };
  const noun = kind === "outfit" ? "outfit" : "background";
  return (
    <div className={`st-wrow ${kind}`}>
      <div className="st-wrow-head">
        <span className="st-h">{title ?? TITLE[kind]}</span>
        <div className="st-wrow-tools">
          {searching ? (
            <input
              className="st-search"
              autoFocus
              value={q}
              placeholder={`Search ${kind === "outfit" ? "outfits" : "backgrounds"}`}
              aria-label={`Search ${kind === "outfit" ? "outfits" : "backgrounds"}`}
              onChange={(e) => {
                setQ(e.target.value);
                onSearch?.(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setSearching(false);
                  setQ("");
                  onSearch?.("");
                }
              }}
            />
          ) : (
            <FolderChip folders={folders} folder={folder} onFolder={onFolder} />
          )}
          <button
            type="button"
            className={`st-disc${searching ? " on" : ""}`}
            title={searching ? "Close the search" : `Search the ${kind === "outfit" ? "outfits" : "backgrounds"}`}
            aria-pressed={searching}
            onClick={() => {
              if (searching) {
                setQ("");
                onSearch?.("");
              }
              setSearching((s) => !s);
            }}
          >
            <SearchIcon />
          </button>
          <button type="button" className="st-link" title="Open the wardrobe" onClick={onAll}>
            All
          </button>
        </div>
      </div>
      <div className="st-wrow-body">
        <div className="st-wrow-slot">
          {slot ? (
            <div
              className="st-slot on"
              title={slot.name ?? slot.folder}
              onMouseEnter={(e) => onHover?.(slot, e.currentTarget)}
              onMouseLeave={() => onHover?.(null)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(slot.url, 400)} alt={slot.name ?? ""} onError={thumbFallback} draggable={false} />
              <button type="button" className="st-x" title={`Remove the ${noun}`} aria-label={`Remove the ${noun}`} onClick={onClear}>
                ✕
              </button>
            </div>
          ) : (
            <div className="none">
              <ClipFrameIcon />
              <b>{NONE[kind]}</b>
            </div>
          )}
          {many && (
            <div className="st-wrow-who" role="group" aria-label="Whose outfit">
              {who!.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  className={w.id === activeWho ? "on" : undefined}
                  aria-pressed={w.id === activeWho}
                  title={`Outfit for ${w.name}`}
                  onClick={() => onWho?.(w.id)}
                >
                  {w.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumbUrl(w.avatar, 64)} alt="" onError={thumbFallback} />
                  ) : (
                    <span>{w.name.trim().charAt(0).toUpperCase() || "?"}</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="st-wrow-tiles" ref={tilesRef}>
          {items.map((it) => (
            <button
              key={it.id}
              data-id={it.id}
              type="button"
              className={`st-alt${it.id === selectedId ? " st-ring" : ""}`}
              title={it.name ?? it.folder}
              aria-pressed={it.id === selectedId}
              onClick={() => onPick(it)}
              onMouseEnter={(e) => onHover?.(it, e.currentTarget)}
              onMouseLeave={() => onHover?.(null)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(it.url, 200)} alt={it.name ?? ""} loading="lazy" onError={thumbFallback} draggable={false} />
              {it.id === selectedId && <span className="st-okdisc">✓</span>}
              {it.id === defaultId && <span className="dflt">★ default</span>}
            </button>
          ))}
          {items.length === 0 && searching && q.trim() && <span className="empty">Nothing matches “{q.trim()}”.</span>}
          {onUpload && (
            <button
              type="button"
              className={`st-dash st-wrow-up${over ? " over" : ""}`}
              title={`Upload ${kind === "outfit" ? "an outfit" : "a background"} into ${folder ? `“${folder}”` : "the wardrobe"}`}
              onClick={() => input.current?.click()}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes("Files")) {
                  e.preventDefault();
                  setOver(true);
                }
              }}
              onDragLeave={() => setOver(false)}
              onDrop={drop}
            >
              + Upload
            </button>
          )}
        </div>
      </div>
      {onUpload && (
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          data-kind={kind}
          onChange={(e) => {
            const files = images(e.target.files);
            if (files.length) onUpload(files.slice(0, 1));
            e.target.value = "";
          }}
        />
      )}
    </div>
  );
}
