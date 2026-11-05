"use client";

// A picture's detail — the Library page's (LB1–LB3) and, since CH1 (2026-11-05 — opus5-changes/2026-11-05-character-library-
// voices-ch1/BRIEF.md §1), the Character page's Library section's (CharacterFolder.tsx): ONE piece, moved here from
// LibraryPage.tsx as it was, so the two frames draw the same detail. useLibraryDetail(...) holds the open picture, its menu
// (Move to · Default for… · Add to…), the rename's draft and the "Used in" read; it hands the body (useLibraryBody) what a
// tile click and an Esc do (`open`, `onEscape`) and the ★ chip (`chipOf`), and renders the detail's body for one picture with
// the body's writes (`render(body, it)`): the picture, its name, Name · Folder (the page's words) · the derived line · the
// labels as rows · the tags · Default for, the agent's note, Used in, then Default for… · Add to… · Open original and
// Rename · Move to · Remove — in a character's folder "Remove from <name>" in place of Remove (a link is removed, never the
// picture). DetailPanel is the desktop panel's frame (its 46 px head: the name · ×) — the page's `libp-detail` (fixed, the
// right 360) and the section's `chl-detail` (in the section's flow). The phone frames it in the shell's tall Sheet.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { toast } from "@/components/ui/feedback";
import { updateCharacter } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { fetchWardrobeUses, librarySlug, normalizeFolder, type WardrobeItem, type WardrobeUse } from "@/lib/wardrobe";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { CharacterMenu, FolderMenu, Ic, cls, errText, type LibraryBody, type LibraryData } from "./LibraryBody";
import {
  LIB_COPY,
  addToRow,
  canBeDefault,
  defaultPatchOf,
  defaultsByItem,
  isLinked,
  labelRowsOf,
  pagePathLabels,
  starChip,
  tagsLine,
  usedInHref,
  usedInLine,
  type LibCharacter,
} from "./libraryModel";

/** "Default for…": the character's default outfit becomes this picture — or none when it already was (a toggle) — through
 *  PATCH /api/characters {id, default_outfit_id}. → the character as the server answered. */
export async function writeDefaultFor(c: LibCharacter, itemId: string): Promise<LibCharacter> {
  const patch = defaultPatchOf(c, itemId);
  const out = await updateCharacter(patch.id, { default_outfit_id: patch.default_outfit_id });
  return { id: out.id, name: out.name, default_outfit_id: out.default_outfit_id ?? null };
}

export type DetailMenu = "move" | "default" | "add" | null;

export type LibraryDetailOptions = {
  /** the Library's data (useLibraryData — the frame reads it first) */
  lib: LibraryData;
  phone: boolean;
  /** the picture whose detail is open at first (the goldens) */
  open?: string;
  /** the detail's menu open at first (the goldens) */
  menu?: DetailMenu;
  /** LB2: a picture's "Used in" to show instead of the read (the golden): item id → its uses */
  uses?: Readonly<Record<string, readonly WardrobeUse[]>>;
  /** CH1: after a Default for… write landed (the character page reads its character again) */
  onDefault?: (c: LibCharacter) => void;
};

export function useLibraryDetail({ lib, phone, open: firstOpen, menu: firstMenu, uses: givenUses, onDefault }: LibraryDetailOptions) {
  // ── a picture's detail ──
  const [openId, setOpenId] = useState<string | null>(firstOpen ?? null);
  const [menu, setMenu] = useState<DetailMenu>(firstMenu ?? null);
  const [draft, setDraft] = useState<string | null>(null);
  // the rename's draft, synchronously (a blur after Esc must not save it)
  const draftRef = useRef<string | null>(null);
  const detail = useRef({ openId, menu });
  useEffect(() => {
    detail.current = { openId, menu };
  });
  const setRename = (v: string | null) => {
    draftRef.current = v;
    setDraft(v);
  };
  const closeDetail = () => {
    setOpenId(null);
    setMenu(null);
    setRename(null);
  };

  // ── LB2: the open picture's "Used in" — read each time the open picture changes; null = loading / not read (nothing shown)
  const [usesRead, setUsesRead] = useState<{ id: string; list: readonly WardrobeUse[] | null } | null>(null);
  useEffect(() => {
    if (!openId || givenUses?.[openId]) return;
    let live = true;
    fetchWardrobeUses(openId).then(
      (list) => live && setUsesRead({ id: openId, list }),
      () => live && setUsesRead({ id: openId, list: null }),
    );
    return () => {
      live = false;
    };
  }, [openId, givenUses]);
  const openUses: readonly WardrobeUse[] | null = openId ? (givenUses?.[openId] ?? (usesRead?.id === openId ? usesRead.list : null)) : null;

  const defaults = useMemo(() => defaultsByItem(lib.roster), [lib.roster]);

  /** a tile's click (outside Manage): its detail opens */
  const open = (it: WardrobeItem | null) => {
    if (!it) return;
    setOpenId(it.id);
    setMenu(null);
    setRename(null);
  };
  /** Esc: the detail's menu, its rename, then the detail; nothing open → not taken */
  const onEscape = () => {
    const d = detail.current;
    if (d.menu) setMenu(null);
    else if (draftRef.current !== null) setRename(null);
    else if (d.openId) closeDetail();
    else return false;
    return true;
  };
  /** the tile's chip: "★ Elena" on a character's default outfit */
  const chipOf = (it: WardrobeItem) => starChip(defaults.get(it.id));

  async function chooseDefault(c: LibCharacter, it: WardrobeItem) {
    setMenu(null);
    try {
      const next = await writeDefaultFor(c, it.id);
      lib.setRoster((r) => r.map((x) => (x.id === next.id ? next : x)));
      toast({ kind: "ok", title: next.default_outfit_id ? LIB_COPY.defaultSet(c.name) : LIB_COPY.defaultCleared(c.name) });
      onDefault?.(next);
    } catch (e) {
      toast({ title: LIB_COPY.defaultFailed, detail: errText(e) });
    }
  }

  // ── the detail's body (the panel's and the phone sheet's) ──
  const render = (body: LibraryBody, it: WardrobeItem): ReactNode => {
    const { busy, charFolder } = body;

    function saveRename(x: WardrobeItem) {
      const d = draftRef.current;
      setRename(null);
      if (d !== null) void body.renameItem(x.id, d);
    }

    async function removeOne(x: WardrobeItem) {
      const gone = await body.removeIds([x.id]);
      if (gone.includes(x.id)) closeDetail();
    }

    /** LB3 — Add to…: the picture's link to the character toggled (POST /api/wardrobe/links) */
    function chooseAddTo(c: LibCharacter, x: WardrobeItem, link: boolean) {
      setMenu(null);
      void body.linkIds([x.id], c, link);
    }

    const slug = librarySlug(it);
    const title = displayNameOf(it);
    const line = (it.description ?? "").trim();
    const rows = labelRowsOf(it.labels);
    const tags = tagsLine(it.tags);
    const wearers = defaults.get(it.id) ?? [];
    // LB3: the page's words — Clothing's folders under Everything ("street"), Backgrounds / Misc by their word
    const where = pagePathLabels(normalizeFolder(it.folder) ?? it.folder).join(" / ") || LIB_COPY.everything;
    const linkable = lib.roster.some((c) => !!c.id);
    const ar = it.width && it.height ? `${it.width} / ${it.height}` : undefined;
    const kv = (key: string, label: string, value: ReactNode) => (
      <div className="kv" key={key} data-row={key}>
        <span className="l">{label}</span>
        <span className="v">{value}</span>
      </div>
    );
    const defaultMenu = (
      <>
        <button type="button" className="lib-menu-scrim" aria-label={LIB_COPY.close} onClick={() => setMenu(null)} />
        <div className="lib-menu hl-pop libp-dmenu" role="menu" aria-label={LIB_COPY.defaultFor}>
          {lib.roster.map((c) => {
            const on = c.default_outfit_id === it.id;
            return (
              <button
                key={c.id || c.name}
                type="button"
                role="menuitemcheckbox"
                aria-checked={on}
                className={cls("row", on && "on")}
                title={on ? LIB_COPY.defaultClear : undefined}
                data-character={c.id}
                onClick={() => void chooseDefault(c, it)}
              >
                <span className="st" aria-hidden="true">
                  {on ? "★" : ""}
                </span>
                <span className="n">{c.name}</span>
                {on && <span className="x">{LIB_COPY.defaultClear}</span>}
              </button>
            );
          })}
        </div>
      </>
    );
    return (
      <div className={cls("libp-dbody", phone && "ph")} data-detail={it.id}>
        <div className="pic" style={ar ? { aspectRatio: ar } : undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(it.url, 400)} alt={slug} decoding="async" draggable={false} onError={thumbFallback} />
        </div>
        <div className="kvs">
          {kv(
            "name",
            LIB_COPY.name,
            draft !== null ? (
              <input
                className="libp-rename"
                autoFocus
                aria-label={LIB_COPY.rename}
                value={draft}
                onChange={(e) => setRename(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveRename(it);
                }}
                onBlur={() => saveRename(it)}
              />
            ) : (
              slug
            ),
          )}
          {kv("folder", LIB_COPY.folder, where)}
          {line && line !== title && kv("description", LIB_COPY.description, line)}
          {rows.map((r) => kv(r.key, r.label, r.value))}
          {tags && kv("tags", LIB_COPY.tags, tags)}
          {wearers.length > 0 && kv("default", LIB_COPY.defaultOf, wearers.join(", "))}
        </div>
        <p className="note">{rows.length || tags ? LIB_COPY.labelsNote : LIB_COPY.noLabels}</p>
        {openUses && (
          <div className="libp-uses" data-uses={openUses.length}>
            <span className="l">{LIB_COPY.usedIn}</span>
            {openUses.length ? (
              <ul>
                {openUses.map((u) => (
                  <li key={u.runId}>
                    <Link href={usedInHref(u.runId)} data-run={u.runId} data-status={u.status || undefined}>
                      {usedInLine(u)}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="none">{LIB_COPY.notUsed}</span>
            )}
          </div>
        )}
        <div className="acts">
          {canBeDefault(it) && lib.roster.length > 0 && (
            <div className="wrap">
              <button type="button" className="lib-act move" aria-expanded={menu === "default"} onClick={() => setMenu((m) => (m === "default" ? null : "default"))}>
                {LIB_COPY.defaultFor}
                {Ic.chev()}
              </button>
              {menu === "default" && defaultMenu}
            </div>
          )}
          {linkable && (
            <div className="wrap">
              <button
                type="button"
                className="lib-act move"
                style={{ opacity: busy ? 0.35 : 1 }}
                disabled={busy}
                aria-expanded={menu === "add"}
                data-add-to=""
                onClick={() => setMenu((m) => (m === "add" ? null : "add"))}
              >
                {LIB_COPY.addTo}
                {Ic.chev()}
              </button>
              {menu === "add" && (
                <CharacterMenu roster={lib.roster} rowOf={(c) => addToRow([it], c)} onPick={(c, link) => chooseAddTo(c, it, link)} onClose={() => setMenu(null)} className="libp-dmenu" />
              )}
            </div>
          )}
          <a className="lib-act" href={it.url} target="_blank" rel="noopener noreferrer">
            {LIB_COPY.openOriginal}
          </a>
        </div>
        <div className="acts">
          <button type="button" className="lib-act" style={{ opacity: busy ? 0.35 : 1 }} disabled={busy} onClick={() => setRename(slug)}>
            {LIB_COPY.rename}
          </button>
          <div className="wrap">
            <button
              type="button"
              className="lib-act move"
              style={{ opacity: busy ? 0.35 : 1 }}
              disabled={busy}
              aria-expanded={menu === "move"}
              onClick={() => setMenu((m) => (m === "move" ? null : "move"))}
            >
              {LIB_COPY.moveTo}
              {Ic.chev()}
            </button>
            {menu === "move" && (
              <FolderMenu
                tree={body.moveTree}
                onPick={(path) => {
                  setMenu(null);
                  void body.moveIds([it.id], path);
                }}
                onClose={() => setMenu(null)}
              />
            )}
          </div>
          {charFolder ? (
            // LB3: in her folder a link is removed, never the picture (her default outfit alone has no link to remove)
            <button
              type="button"
              className="lib-act"
              style={{ opacity: busy || !isLinked(it, charFolder) ? 0.35 : 1 }}
              disabled={busy || !isLinked(it, charFolder)}
              title={isLinked(it, charFolder) ? undefined : LIB_COPY.defaultStays(charFolder.name)}
              data-unlink=""
              onClick={() => void body.linkIds([it.id], charFolder, false)}
            >
              {LIB_COPY.removeFrom(charFolder.name)}
            </button>
          ) : (
            <button type="button" className="lib-act" style={{ opacity: busy ? 0.35 : 1 }} disabled={busy} onClick={() => void removeOne(it)}>
              {LIB_COPY.remove}
            </button>
          )}
        </div>
      </div>
    );
  };

  return { openId, close: closeDetail, open, onEscape, chipOf, render };
}

export type LibraryDetail = ReturnType<typeof useLibraryDetail>;

/** The desktop detail's frame: the 46 px head (the picture's name · ×) over the detail's body. `className` = the frame's —
 *  the page's `libp-detail` (fixed, the right 360), the Character page's section's `chl-detail`. */
export function DetailPanel({ className, it, onClose, children }: { className: string; it: WardrobeItem; onClose: () => void; children: ReactNode }) {
  return (
    <aside className={className} aria-label={LIB_COPY.picture}>
      <div className="hd">
        <span className="t" title={displayNameOf(it)}>
          {displayNameOf(it)}
        </span>
        <button type="button" className="lib-x" title={LIB_COPY.closeTip} aria-label={LIB_COPY.close} onClick={onClose}>
          {Ic.close()}
        </button>
      </div>
      {children}
    </aside>
  );
}
