"use client";

// A picture's detail — shared by the Library page and the Character page's Library section (CharacterFolder.tsx), so the
// two frames draw the same detail. useLibraryDetail(...) holds the open picture, its menu, the rename's draft and the
// "Used in" read; it hands the body (useLibraryBody) what a tile click and an Esc do (`open`, `onEscape`), and renders
// the detail's body for one picture with the body's writes (`render(body, it)`).
// The rows: the picture, its name, Name · Folder (the WHERE row: "Pictures", or in her folder "Anna Lush / Clean / gym
// girl") · the derived line · the labels · Tags (the KIND first as a chip — Clothing · Backgrounds · Misc; a click → PATCH
// folder = the kind's top, the kind follows — then the agent's tags) · "Added by <name> · 5 Nov" (team mode only —
// team.ts saverName + saverRowOf over uploaded_by) · the agent's note · Used in. The actions: Open original · Rename ·
// Move to (in her folder: HER folders; in Pictures none — the kind chip says where it belongs) · Add to… (the phone only:
// every character's folders, the tick on the one it is in; another MOVES it, the ticked one unlinks — the desktop drags a
// tile onto her rows) · Remove, or in a character's folder "Remove from <name>" (a link is removed, never the picture).
// On her character page (`body.scope`): her Clean folders only. See docs/LIBRARY.md.
// DetailPanel is the desktop panel's frame (its 46 px head: the name · ×); the phone frames it in the shell's tall Sheet.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { saverName, saverRowOf } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { fetchWardrobeUses, librarySlug, type WardrobeItem, type WardrobeUse } from "@/lib/wardrobe";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { ChoiceMenu, Ic, KindMenu, cls, type LibraryBody, type LibraryData } from "./LibraryBody";
import { LIB_COPY, addToRow, doneActionOf, isLinked, kindWord, labelRowsOf, offersExtracted, tagsLine, usedInHref, usedInLine, whereOf } from "./libraryModel";
import { tipAttrs } from "@/components/ui/HoverTips";

/** the open menu: Move to · Add to… (the phone only) · the Tags row's kind chip (Tag as) */
export type DetailMenu = "move" | "add" | "kind" | null;

export type LibraryDetailOptions = {
  /** the Library's data (useLibraryData — the frame reads it first) */
  lib: LibraryData;
  phone: boolean;
  /** the picture whose detail is open at first (the goldens) */
  open?: string;
  /** the detail's menu open at first (the goldens) */
  menu?: DetailMenu;
  /** a picture's "Used in" to show instead of the read (the golden): item id → its uses */
  uses?: Readonly<Record<string, readonly WardrobeUse[]>>;
  /** RD1d (the Library page): "See extracted outfit" on a picture of hers in Raw › Done — `onSee` opens the Lightbox,
   *  `busy` = the picture whose outfits are being read (the button waits). Absent = no button (her character page). */
  extracted?: { onSee: (it: WardrobeItem) => void; busy: string | null };
};

export function useLibraryDetail({ lib, phone, open: firstOpen, menu: firstMenu, uses: givenUses, extracted }: LibraryDetailOptions) {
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

  // ── the open picture's "Used in" — read each time the open picture changes; null = loading / not read (nothing shown)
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

  // who added a picture — team mode only (the seed's live people; a name not among them → no line)
  const team = useTeam();
  const people = useMemo(() => Object.fromEntries(team.people.map((p) => [p.id, p.name])), [team.people]);

  /** a tile's click (outside Select mode): its detail opens */
  const open = (it: WardrobeItem | null) => {
    if (!it) return;
    setOpenId(it.id);
    setMenu(null);
    setRename(null);
  };
  /** RD1d: open this picture's detail by its id (the page's `&open=`; it shows once the view holds it) */
  const openById = (id: string) => {
    setOpenId(id);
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
    // Pictures, or where it sits in the open character's folders
    const where = whereOf(it, body.folder, lib.roster);
    const addedBy = saverRowOf(saverName(team.mode, it.uploaded_by, people), it.created_at);
    // Add to… on the phone only (the desktop drags a tile onto her rows)
    const linkable = phone && body.choices.length > 0;
    // RD1: in her Raw, Mark as done (→ Raw › Done); in Done, Move back to Raw
    const done = charFolder ? doneActionOf(it, charFolder) : null;
    const doneName = done?.done ? LIB_COPY.markDone : LIB_COPY.backToRaw;
    const doneTip = done?.done ? LIB_COPY.markDoneTip : LIB_COPY.backToRawTip;
    // RD1d: in Raw › Done, the outfit(s) extracted from it, side by side in the Lightbox
    const seeing = extracted && charFolder && offersExtracted(it, charFolder) ? extracted : null;
    const looking = seeing?.busy === it.id;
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
          {linkable && (
            // the wide folder menu anchors at the actions row (`aw`), not at the button — it stays inside the panel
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
                    return c ? addToRow([it], c, ch.path) : { on: false, link: true };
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
          {charFolder && done && (
            <button
              type="button"
              className="lib-act"
              style={{ opacity: busy ? 0.35 : 1 }}
              disabled={busy}
              data-raw-done={done.done ? "mark" : "back"}
              title={doneTip}
              {...tipAttrs({ name: doneName, say: doneTip })}
              onClick={() => void body.moveDone([it.id], charFolder, done.to)}
            >
              {doneName}
            </button>
          )}
          {seeing && (
            <button
              type="button"
              className="lib-act"
              style={{ opacity: looking ? 0.35 : 1 }}
              disabled={looking}
              data-see-extracted={it.id}
              title={LIB_COPY.seeExtractedTip}
              {...tipAttrs({ name: LIB_COPY.seeExtracted, say: LIB_COPY.seeExtractedTip })}
              onClick={() => seeing.onSee(it)}
            >
              {looking ? LIB_COPY.seeExtractedBusy : LIB_COPY.seeExtracted}
            </button>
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
            // in her folder, Move to lists HER folders (her character page: her Clean ones); Pictures has none (the kind chip)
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
            // in her folder a link is removed, never the picture (every picture there is linked — her folders are her links)
            <button
              type="button"
              className="lib-act"
              style={{ opacity: busy || !isLinked(it, charFolder) ? 0.35 : 1 }}
              disabled={busy || !isLinked(it, charFolder)}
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

  return { openId, close: closeDetail, open, openById, onEscape, render };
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
