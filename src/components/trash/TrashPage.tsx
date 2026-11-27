"use client";

// The Trash (/trash, Media › Trash — docs/TRASH.md): everything deleted in the app, restorable until an OWNER deletes it for
// good (Delete forever — owners only, POST /api/trash/purge), and the Feed's outputs in Trash (kept until restored). One section per kind; a tile is a toggle (there is nothing to open here) with the
// same gestures as the Library, Trending and the Feed (src/lib/ui/useHold.ts): a click / tap / hold toggles, a mouse drag
// paints across the tiles. The set bar restores the selection (POST /api/trash/restore). Reads: GET /api/trash.

import { useCallback, useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Ic } from "@/components/library/LibraryBody";
import { useHideTabBar } from "@/components/shell/phoneSlots";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { invalidate } from "@/lib/clientCache";
import { CHARACTERS_KEY } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { TRASH_PAGE_COPY as C, deletedOn, entryCaption, generationOfEntry, trashSections, type TrashEntry, type TrashEntryKind } from "@/lib/trash/model";
import { paintAction, usePaint, useHold, type HoldPointer, type Paint } from "@/lib/ui/useHold";
import { useIsPhone } from "@/lib/useIsPhone";
import { useTeam } from "@/lib/useTeam";
import { WARDROBE_PREFIX } from "@/lib/wardrobe";

type Load = { entries: TrashEntry[]; ready: boolean } | "loading" | "failed";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const tileIdOf = (el: Element): string | null => el.closest(".trash-tile[data-id]")?.getAttribute("data-id") ?? null;

async function readTrash(): Promise<{ entries: TrashEntry[]; ready: boolean }> {
  const r = await fetch("/api/trash", { cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error(j?.error ?? `HTTP ${r.status}`);
  return j;
}

export default function TrashPage() {
  const phone = useIsPhone();
  const owner = useTeam().role === "owner";
  const [load, setLoad] = useState<Load>("loading");
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);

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
    try {
      const r = await fetch("/api/trash/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: list }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) throw new Error(j?.error ?? `HTTP ${r.status}`);
      const a = j as { restored: number; skipped: number; kinds: TrashEntryKind[] };
      // the pages that cache what came back read it again
      invalidate(WARDROBE_PREFIX);
      invalidate(CHARACTERS_KEY);
      toast({ kind: "ok", title: C.restored(a.restored), detail: a.skipped ? C.skipped(a.skipped) : undefined });
      setSel(new Set());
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
        <div className="lib-grid trash-grid">
          {s.entries.map((e) => (
            <TrashTile key={e.id} e={e} on={sel.has(e.id)} phone={phone} paint={paint} onToggle={() => toggle(e.id)} />
          ))}
        </div>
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
      </div>
      <div className="trash-body">{body}</div>
      {phone && selecting && <div className="trash-pbar">{setBar}</div>}
    </div>
  );
}

/** one deleted thing: its picture (or its kind's icon), its name, how long it stays. A click / a tap / a hold toggles it; a
 *  mouse press that moves paints (this tile first, then every tile entered takes the same value). */
function TrashTile({ e, on, phone, paint, onToggle }: { e: TrashEntry; on: boolean; phone: boolean; paint: Paint | null; onToggle: () => void }) {
  const value = paintAction({ select: true, may: true, enter: true, picked: on });
  const startPaint = paint && value !== null ? (p: HoldPointer) => {
    onToggle();
    paint.start(e.id, value, p);
  } : null;
  const hold = useHold(onToggle, { paint: startPaint });
  const caption = entryCaption(e);
  const left = deletedOn(e.deleted_at);
  const keys = (k: ReactKeyboardEvent<HTMLElement>) => {
    if (k.key === " " || k.key === "Enter") {
      k.preventDefault();
      onToggle();
    }
  };
  return (
    <div className="lib-cell">
      <div
        role="button"
        tabIndex={0}
        className={`lib-tile manage trash-tile${on ? " on" : ""}`}
        aria-pressed={on}
        title={caption}
        data-id={e.id}
        onClick={onToggle}
        onKeyDown={keys}
        {...hold}
      >
        <span className="pic">
          {e.thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(e.thumb, 200)} alt={caption} loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />
          ) : (
            <span className="trash-icon">{e.kind === "character" ? Ic.person() : Ic.folder()}</span>
          )}
          <span className="box">{on && Ic.tick(phone ? 13 : 12)}</span>
        </span>
        <span className="cap">{caption}</span>
        <span className="cap faint trash-left">{left}</span>
      </div>
    </div>
  );
}
