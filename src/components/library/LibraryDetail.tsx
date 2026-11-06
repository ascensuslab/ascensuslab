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
// LB5 (2026-11-06 — docs/LIBRARY.md "Flat (LB5)"): the Folder row is the WHERE row ("Pictures"; in her folder where the picture sits
// in hers — "Anna Lush / Clean / gym girl"); the Tags row starts with the KIND as a chip (Clothing · Backgrounds · Misc — a click
// opens the three: PATCH folder = the kind's top, the kind follows), then the agent's tags as words; ONE new line "Added by
// <name> · 5 Nov" (team mode only — useTeam().mode; team.ts saverName + saverRowOf over uploaded_by; none → no line). Add to…
// lists every character's folders ("Anna Lush · Clean · gym girl" — the tick on the one it is in; another MOVES it, the ticked one
// unlinks); in her folder Move to lists HER folders; in Pictures there is no Move to (the kind chip says where it belongs). Her
// character page (`body.scope`): her Clean folders only.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { toast } from "@/components/ui/feedback";
import { updateCharacter } from "@/lib/characters";
import { saverName, saverRowOf } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { fetchWardrobeUses, librarySlug, type WardrobeItem, type WardrobeUse } from "@/lib/wardrobe";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { ChoiceMenu, Ic, KindMenu, cls, errText, type LibraryBody, type LibraryData } from "./LibraryBody";
import {
  LIB_COPY,
  addToRow,
  canBeDefault,
  defaultPatchOf,
  defaultsByItem,
  isLinked,
  kindWord,
  labelRowsOf,
  starChip,
  tagsLine,
  usedInHref,
  usedInLine,
  whereOf,
  type LibCharacter,
} from "./libraryModel";

/** "Default for…": the character's default outfit becomes this picture — or none when it already was (a toggle) — through
 *  PATCH /api/characters {id, default_outfit_id}. → the character as the server answered. */
export async function writeDefaultFor(c: LibCharacter, itemId: string): Promise<LibCharacter> {
  const patch = defaultPatchOf(c, itemId);
  const out = await updateCharacter(patch.id, { default_outfit_id: patch.default_outfit_id });
  return { id: out.id, name: out.name, default_outfit_id: out.default_outfit_id ?? null };
}

/** LB5: + "kind" — the Tags row's kind chip (Tag as) */
export type DetailMenu = "move" | "default" | "add" | "kind" | null;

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
  // LB5: who added a picture — team mode only (the seed's live people; a name not among them → no line)
  const team = useTeam();
  const people = useMemo(() => Object.fromEntries(team.people.map((p) => [p.id, p.name])), [team.people]);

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

    const slug = librarySlug(it);
    const title = displayNameOf(it);
    const line = (it.description ?? "").trim();
    const rows = labelRowsOf(it.labels);
    const tags = tagsLine(it.tags);
    const wearers = defaults.get(it.id) ?? [];
    // LB5: Pictures, or where it sits in the open character's folders
    const where = whereOf(it, body.folder, lib.roster);
    const addedBy = saverRowOf(saverName(team.mode, it.uploaded_by, people), it.created_at);
    const linkable = body.choices.length > 0;
    /** the kind chip (the Tags row's first word): the three kinds → PATCH folder = the kind's top (the kind follows) */
    const kindChip = (
      <span className="wrap libp-kwrap">
        <button
          type="button"
          className="libp-kind"
          title={LIB_COPY.tagAs}
          aria-label={`${LIB_COPY.tagAs}: ${kindWord(it.kind)}`}
          aria-expanded={menu === "kind"}
          disabled={busy}
          data-kind-chip={it.kind}
          onClick={() => setMenu((m) => (m === "kind" ? null : "kind"))}
        >
          {kindWord(it.kind)}
          {Ic.chev()}
        </button>
        {menu === "kind" && (
          <KindMenu
            current={it.kind}
            className="libp-dmenu"
            onPick={(k) => {
              setMenu(null);
              void body.tagIds([it.id], k);
            }}
            onClose={() => setMenu(null)}
          />
        )}
      </span>
    );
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
          {kv("where", LIB_COPY.where, where)}
          {addedBy && kv("added", LIB_COPY.addedBy, addedBy)}
          {line && line !== title && kv("description", LIB_COPY.description, line)}
          {rows.map((r) => kv(r.key, r.label, r.value))}
          {kv(
            "tags",
            LIB_COPY.tags,
            <>
              {kindChip}
              {tags && <span className="tw">{tags}</span>}
            </>,
          )}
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
            // LB5: the wide folder menu anchors at the actions row (`aw`), not at the button — it stays inside the panel
            <div className="wrap aw">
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
                <ChoiceMenu
                  label={LIB_COPY.addTo}
                  choices={body.choices}
                  short={!!body.scope}
                  rowOf={(ch) => {
                    const c = lib.roster.find((x) => x.id === ch.character);
                    return c ? addToRow([it], c, ch.path) : { on: false, locked: false, link: true };
                  }}
                  onPick={(ch) => {
                    setMenu(null);
                    body.chooseFolder([it.id], ch);
                  }}
                  onClose={() => setMenu(null)}
                  className="libp-dmenu"
                />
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
          {charFolder && (
            // LB5: in her folder, Move to lists HER folders (her character page: her Clean ones); Pictures has none (the kind chip)
            <div className="wrap aw">
              <button
                type="button"
                className="lib-act move"
                style={{ opacity: busy ? 0.35 : 1 }}
                disabled={busy}
                aria-expanded={menu === "move"}
                data-move-to=""
                onClick={() => setMenu((m) => (m === "move" ? null : "move"))}
              >
                {LIB_COPY.moveTo}
                {Ic.chev()}
              </button>
              {menu === "move" && (
                <ChoiceMenu
                  label={LIB_COPY.moveTo}
                  choices={body.herChoices}
                  short
                  rowOf={(ch) => addToRow([it], charFolder, ch.path)}
                  onPick={(ch) => {
                    setMenu(null);
                    if (!addToRow([it], charFolder, ch.path).on) void body.linkIds([it.id], charFolder, true, ch.path);
                  }}
                  onClose={() => setMenu(null)}
                  className="libp-dmenu"
                />
              )}
            </div>
          )}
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
