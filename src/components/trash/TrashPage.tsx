"use client";

// The Trash (/trash, Media › Trash — docs/TRASH.md): everything deleted in the app, restorable until an OWNER deletes it for
// good (Delete forever — owners only, POST /api/trash/purge), and the Feed's outputs in Trash (kept until restored). One section per kind; a tile is a toggle (there is nothing to open here) with the
// same gestures as the Library, Trending and the Feed (src/lib/ui/useHold.ts): a click / tap / hold toggles, a mouse drag
// paints across the tiles. The set bar restores the selection (POST /api/trash/restore). Reads: GET /api/trash.
// NV2 (2026-12-01): by default no media — each deleted thing is one row (its name, its reference = the id's first 8, the
// day it was deleted), the same gestures; "Show media" in the title row brings the picture tiles back (per device).
// TW1 (2026-12-07): in team mode each row and tile wears who added it and who deleted it (trash/model.ts trashTagsOf —
// the Library's white tag, its tooltip in words; unknown → no tag).

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Ic } from "@/components/library/LibraryBody";
import { useHideTabBar } from "@/components/shell/phoneSlots";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { invalidate } from "@/lib/clientCache";
import { CHARACTERS_KEY } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { TRASH_PAGE_COPY as C, deletedOn, entryCaption, entryFullId, entryRef, generationOfEntry, restoreDetail, trashSections, trashTagsOf, type TrashEntry, type TrashEntryKind } from "@/lib/trash/model";
import { peopleNames } from "@/lib/team";
import TileTag from "@/components/ui/TileTag";
import { paintAction, usePaint, useHold, type HoldPointer, type Paint } from "@/lib/ui/useHold";
import { useIsPhone } from "@/lib/useIsPhone";
import { useTeam } from "@/lib/useTeam";
import { WARDROBE_PREFIX } from "@/lib/wardrobe";
import CompareLightbox from "@/components/lightbox/CompareLightbox";
import { CMP_COPY, plainLbItem } from "@/components/lightbox/compareModel";
import { CompareGlyph } from "@/components/saved/SetButtons";
import { dropCharacterEarly } from "@/lib/early/characterEarly";

type Load = { entries: TrashEntry[]; ready: boolean } | "loading" | "failed";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const tileIdOf = (el: Element): string | null => el.closest(".trash-tile[data-id]")?.getAttribute("data-id") ?? null;

/** "Show media" — per device (a viewer's convenience; off when storage is out of reach, and on the server) */
const MEDIA_KEY = "trash:show-media";
const MEDIA_EVENT = "trash:show-media";
/** the toggle's value for this tab when storage is blocked */
let mediaHere = false;
const readMedia = (): boolean => {
  try {
    return localStorage.getItem(MEDIA_KEY) === "1";
  } catch {
    return mediaHere;
  }
};
const subscribeMedia = (fn: () => void) => {
  window.addEventListener(MEDIA_EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(MEDIA_EVENT, fn);
    window.removeEventListener("storage", fn);
  };
};
function useShowMedia(): [boolean, (v: boolean) => void] {
  const on = useSyncExternalStore(subscribeMedia, readMedia, () => false);
  const set = useCallback((v: boolean) => {
    mediaHere = v;
    try {
      if (v) localStorage.setItem(MEDIA_KEY, "1");
      else localStorage.removeItem(MEDIA_KEY);
    } catch {}
    window.dispatchEvent(new Event(MEDIA_EVENT));
  }, []);
  return [on, set];
}

async function readTrash(): Promise<{ entries: TrashEntry[]; ready: boolean }> {
  const r = await fetch("/api/trash", { cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error(j?.error ?? `HTTP ${r.status}`);
  return j;
}

export default function TrashPage() {
  const phone = useIsPhone();
  const team = useTeam();
  const owner = team.role === "owner";
  // TW1: who added / deleted each row — team mode only, the seed's live people (AB1's rule)
  const people = useMemo(() => peopleNames(team.people), [team.people]);
  const tagsOf = useCallback((e: TrashEntry) => trashTagsOf(e, team.mode, people), [team.mode, people]);
  const [load, setLoad] = useState<Load>("loading");
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [media, setMedia] = useShowMedia();

  const refresh = useCallback(
    () =>
      readTrash().then(setLoad, () => setLoad((l) => (typeof l === "object" ? l : "failed"))),
    [],
  );
  useEffect(() => {
    let live = true;
    readTrash().then(
      (d) => live && setLoad(d),
      () => live && setLoad("failed"),
    );
    return () => {
      live = false;
    };
  }, []);

  const entries = useMemo(() => (typeof load === "object" ? load.entries : []), [load]);
  const sections = useMemo(() => trashSections(entries), [entries]);
  const ids = useMemo(() => new Set(entries.map((e) => e.id)), [entries]);
  // a row restored elsewhere (another tab) leaves the set when the list is read again
  const picked = [...sel].filter((x) => ids.has(x));

  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const paintSet = (id: string, value: boolean) =>
    setSel((s) => {
      if (s.has(id) === value) return s;
      const n = new Set(s);
      if (value) n.add(id);
      else n.delete(id);
      return n;
    });
  const paint = usePaint(paintSet, (id) => ids.has(id), tileIdOf);

  async function restore(list: string[]) {
    if (!list.length || busy) return;
    setBusy(true);
    // C1 / C2: a restore may bring back a character, a reference or her generations — no early character read
    // (lib/early/characterEarly.ts) from before it, or from a press during it, is used after it
    dropCharacterEarly();
    try {
      const r = await fetch("/api/trash/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: list }) }).finally(() => dropCharacterEarly());
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) throw new Error(j?.error ?? `HTTP ${r.status}`);
      const a = j as { restored: number; skipped: number; left?: number; kinds: TrashEntryKind[] };
      // the pages that cache what came back read it again
      invalidate(WARDROBE_PREFIX);
      invalidate(CHARACTERS_KEY);
      toast({ kind: "ok", title: C.restored(a.restored), detail: restoreDetail(a) });
      setSel(new Set());
      // re-read from the server: a Trash row with `left` > 0 stays, with its new count (TR1b)
      await refresh();
    } catch (e) {
      toast({ title: C.restoreFailed, detail: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  // Delete forever — owners only (the server refuses a manager); the Feed's outputs are not Trash rows and stay
  async function purge(list: string[]) {
    const rows = list.filter((x) => !generationOfEntry(x));
    if (!rows.length || busy) {
      if (!rows.length) toast({ kind: "ok", title: C.feedStays });
      return;
    }
    const ok = await confirm({ title: C.confirmTitle(rows.length), body: C.confirmBody, confirmLabel: C.confirmYes, cancelLabel: C.cancel, danger: true });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await fetch("/api/trash/purge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: rows }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) throw new Error(j?.error ?? `HTTP ${r.status}`);
      toast({ kind: "ok", title: C.purged((j as { purged: number }).purged), detail: rows.length < list.length ? C.feedStays : undefined });
      setSel(new Set());
      await refresh();
    } catch (e) {
      toast({ title: C.purgeFailed, detail: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  const selecting = picked.length > 0;
  // CP1: Compare — the picked things that have a picture, side by side in the Lightbox (a video shows its poster)
  const [comparing, setComparing] = useState(false);
  if (comparing && !selecting) setComparing(false);
  const pickedSet = new Set(picked);
  const compareItems = entries.filter((e) => pickedSet.has(e.id) && e.thumb).map((e) => plainLbItem({ key: e.id, url: e.thumb ?? "", video: false, name: entryCaption(e) }));
  // the phone's set bar takes the tab bar's place
  useHideTabBar(phone && selecting);
  const setBar = (
    <div className="trash-set" data-setbar>
      <span className="n tnum">{C.selected(picked.length)}</span>
      {!phone && entries.length > picked.length && (
        <button type="button" className="lib-btn" onClick={() => setSel(new Set(ids))}>
          {C.selectAll(entries.length)}
        </button>
      )}
      <button type="button" className="lib-btn" onClick={() => setSel(new Set())}>
        {C.clear}
      </button>
      <button type="button" className="lib-btn" disabled={compareItems.length < 2} title={compareItems.length < 2 ? CMP_COPY.buttonTipFew : CMP_COPY.buttonTip} onClick={() => setComparing(true)} data-set-compare>
        <CompareGlyph size={13} />
        {compareItems.length > 1 ? `${CMP_COPY.button} ${compareItems.length}` : CMP_COPY.button}
      </button>
      {owner && (
        <button type="button" className="lib-btn" disabled={busy} onClick={() => void purge(picked)} data-purge>
          {C.deleteForever(picked.length)}
        </button>
      )}
      <button type="button" className="lib-btn on" disabled={busy} onClick={() => void restore(picked)} data-restore>
        {C.restore(picked.length)}
      </button>
    </div>
  );

  let body;
  if (load === "loading") body = <p className="trash-note">{C.loading}</p>;
  else if (load === "failed") body = <p className="trash-note">{C.failed}</p>;
  else if (!sections.length) body = <p className="trash-note">{C.empty}</p>;
  else
    body = sections.map((s) => (
      <section key={s.kind} className="trash-sec" data-kind={s.kind}>
        <h2 className="trash-h">
          {s.title}
          <span className="k tnum">{s.entries.length}</span>
        </h2>
        {media ? (
          <div className="lib-grid trash-grid">
            {s.entries.map((e) => (
              <TrashTile key={e.id} e={e} on={sel.has(e.id)} phone={phone} paint={paint} tags={tagsOf(e)} onToggle={() => toggle(e.id)} />
            ))}
          </div>
        ) : (
          <div className="trash-list" role="list">
            {s.entries.map((e) => (
              <TrashRow key={e.id} e={e} on={sel.has(e.id)} phone={phone} paint={paint} tags={tagsOf(e)} onToggle={() => toggle(e.id)} />
            ))}
          </div>
        )}
      </section>
    ));

  return (
    <div className={`trash-root${phone ? " phone" : ""}`} data-testid="trash-page" data-select={selecting ? "on" : undefined}>
      <div className="trash-head">
        <div className="trash-h1">
          <h1 className="t">{C.title}</h1>
          {!phone && selecting && setBar}
        </div>
        <p className="trash-sub">{typeof load === "object" && !load.ready ? C.setup : C.sub}</p>
        <button type="button" className={`lib-btn trash-media${media ? " on" : ""}`} aria-pressed={media} title={C.showMediaTip} onClick={() => setMedia(!media)} data-show-media>
          {C.showMedia}
        </button>
      </div>
      <div className="trash-body">{body}</div>
      {phone && selecting && <div className="trash-pbar">{setBar}</div>}
      {comparing && compareItems.length > 0 && <CompareLightbox items={compareItems} onClose={() => setComparing(false)} />}
    </div>
  );
}

/** one deleted thing: its picture (or its kind's icon), its name, how long it stays. A click / a tap / a hold toggles it; a
 *  mouse press that moves paints (this tile first, then every tile entered takes the same value). */
type ItemProps = { e: TrashEntry; on: boolean; phone: boolean; paint: Paint | null; tags: ReturnType<typeof trashTagsOf>; onToggle: () => void };

/** TW1: the deleted tag's glyph (a bin — the Saved tag's bookmark's size) */
const binGlyph = (
  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13" />
  </svg>
);

/** TW1: who added it ("daniel · 6 Dec") then who deleted it (the bin + "daniel"), each its tooltip; none known → nothing */
function WhoTags({ tags }: { tags: ItemProps["tags"] }) {
  if (!tags.added && !tags.deleted) return null;
  return (
    <span className="trash-bys">
      {tags.added && <TileTag tag={tags.added} className="by" />}
      {tags.deleted && <TileTag tag={tags.deleted} className="by del" icon={binGlyph} />}
    </span>
  );
}

/** a row's or a tile's toggle gestures (a click / tap / hold toggles; a mouse press that moves paints) */
function useToggleGestures({ e, on, paint, onToggle }: ItemProps) {
  const value = paintAction({ select: true, may: true, enter: true, picked: on });
  const startPaint = paint && value !== null ? (p: HoldPointer) => {
    onToggle();
    paint.start(e.id, value, p);
  } : null;
  const hold = useHold(onToggle, { paint: startPaint });
  const onKeyDown = (k: ReactKeyboardEvent<HTMLElement>) => {
    if (k.key === " " || k.key === "Enter") {
      k.preventDefault();
      onToggle();
    }
  };
  return { role: "button", tabIndex: 0, "aria-pressed": on, "data-id": e.id, onClick: onToggle, onKeyDown, ...hold } as const;
}

/** one deleted thing without its picture: the box, its name, its reference, the day */
function TrashRow(props: ItemProps) {
  const { e, on, phone } = props;
  const g = useToggleGestures(props);
  const caption = entryCaption(e);
  return (
    <div role="listitem">
      <div className={`trash-row trash-tile${on ? " on" : ""}`} title={entryFullId(e)} {...g}>
        <span className="box">{on && Ic.tick(phone ? 13 : 12)}</span>
        <span className="n">{caption}</span>
        <WhoTags tags={props.tags} />
        <span className="ref tnum">{entryRef(e)}</span>
        <span className="d">{deletedOn(e.deleted_at)}</span>
      </div>
    </div>
  );
}

function TrashTile(props: ItemProps) {
  const { e, on, phone } = props;
  const g = useToggleGestures(props);
  const caption = entryCaption(e);
  const left = deletedOn(e.deleted_at);
  return (
    <div className="lib-cell">
      <div className={`lib-tile manage trash-tile${on ? " on" : ""}`} title={caption} {...g}>
        <span className="pic">
          {e.thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(e.thumb, 200)} alt={caption} loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />
          ) : (
            <span className="trash-icon">{e.kind === "character" ? Ic.person() : Ic.folder()}</span>
          )}
          <span className="box">{on && Ic.tick(phone ? 13 : 12)}</span>
          <WhoTags tags={props.tags} />
        </span>
        <span className="cap">{caption}</span>
        <span className="cap faint trash-left">{left}</span>
      </div>
    </div>
  );
}
