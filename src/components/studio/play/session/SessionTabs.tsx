"use client";

// The sessions in Your tries' header (SS1, 2026-12-02; SS3, 2026-12-03 in the site's look): a filter chip each (the
// open one black), + starts a new one (a clean slate), ⋯ holds the open one's Rename, Clear (every try out of it, whatever
// its state) and Delete — both ask first; only
// the grouping goes, its tries stay in History and All generations; the last session stays. A double-click on a chip
// renames it too; SR1 (Adam, 2026-12-06): a right-click on a chip opens the same menu for THAT session (it is not opened).
// The sessions are the account's: everyone on it sees and renames the same ones; SM1 (2026-12-12): a manager deletes only
// the ones they made (an owner any), and the menu's "Only my sessions" leaves the person's own chips (and the open one),
// kept in this browser. While picking (`only`) the open one stands alone — a switch would end the picking — so the set
// bar has the room.
// BS1 (2026-12-13, Bartolic): the menu asks the server how many tries in the session are still queued or running; while
// there are any, Delete is off with a "N running" tag (its title says why — he asked to be told why something is off).
// And with "Only my sessions" on, a tag beside ⋯ says so (he: "it should be displayed like a tag next to the three dots").

import { useEffect, useRef, useState } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { Glyph } from "@/components/saved/SavePicker";
import { Icon } from "@/components/blueprints/bits";
import { SESSION_LIMITS, SESSION_WORDS, sessionOrder } from "@/lib/studio/session";
import type { Sessions } from "./useSessions";

export default function SessionTabs({ s, only = false }: { s: Sessions; only?: boolean }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [menu, setMenu] = useState(false);
  /** the session the menu acts on (⋯ = the open one; a right-click = the chip's) and the element it hangs from */
  const [target, setTarget] = useState<string | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const [sure, setSure] = useState<"clear" | "delete" | null>(null);
  /** BS1: the tries still queued or running in the session the menu is on (read when it opens) */
  const [busy, setBusy] = useState<{ id: string; n: number } | null>(null);
  const row = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const openId = s.open?.id ?? null;
  // the open chip in view (a new one lands at the end)
  useEffect(() => {
    row.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [openId, s.list?.length]);
  const menuOn = menu ? (target ?? openId) : null;
  const { running } = s;
  useEffect(() => {
    if (!menuOn) return;
    let live = true;
    running(menuOn)
      .then((n) => live && setBusy({ id: menuOn, n }))
      .catch(() => live && setBusy(null));
    return () => {
      live = false;
    };
  }, [menuOn, running]);
  if (!s.list?.length) return null;
  const rename = (id: string, was: string) => {
    setName(was);
    setEditing(id);
  };
  const done = (id: string, keep: boolean) => {
    const n = name.trim();
    const was = s.list?.find((x) => x.id === id)?.name;
    setEditing(null);
    if (keep && n && n !== was) s.rename(id, n);
  };
  const open = s.open;
  const of = (menu && target ? s.list.find((x) => x.id === target) : null) ?? open;
  const showMenu = (id: string, el: HTMLElement | null) => {
    anchor.current = el;
    setTarget(id);
    setSure(null);
    setBusy(null);
    setMenu(true);
  };
  const busyN = of && busy?.id === of.id ? busy.n : 0;
  const deletable = s.canDelete(of?.id ?? "") && !busyN;
  // the ask, once Delete went off meanwhile (the busy answer came after the press): the menu again, with the why
  const asking = sure === "delete" && !deletable ? null : sure;
  const shown = only && open ? [open] : sessionOrder(s.shown);
  return (
    <div className="st-sessbar">
      <div className="st-sess" role="tablist" aria-label="Sessions" ref={row}>
        {shown.map((x) =>
          editing === x.id ? (
            <input
              key={x.id}
              className="st-sessname"
              value={name}
              maxLength={SESSION_LIMITS.name}
              autoFocus
              aria-label="Session name"
              onChange={(e) => setName(e.target.value)}
              onBlur={() => done(x.id, true)}
              onKeyDown={(e) => {
                if (e.key === "Enter") done(x.id, true);
                if (e.key === "Escape") done(x.id, false);
              }}
              style={{ width: `${Math.max(6, name.length + 3)}ch` }}
            />
          ) : (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={x.id === openId}
              className={`st-sesstab${x.id === openId ? " on" : ""}`}
              onClick={() => s.pick(x.id)}
              onDoubleClick={() => rename(x.id, x.name)}
              onContextMenu={
                only
                  ? undefined
                  : (e) => {
                      e.preventDefault();
                      showMenu(x.id, e.currentTarget);
                    }
              }
              title={only ? `${x.name} · double-click to rename` : `${x.name} · double-click to rename, right-click to rename, clear or delete`}
            >
              {x.name}
            </button>
          ),
        )}
      </div>
      {only ? null : (
        <button type="button" className="st-sessic" onClick={s.add} aria-label={SESSION_WORDS.add} title={`${SESSION_WORDS.add}: a clean slate`}>
          {Glyph.plus(13)}
        </button>
      )}
      {open && of && !only ? (
        <>
          <button
            ref={more}
            type="button"
            className="st-sessic"
            aria-haspopup="menu"
            aria-expanded={menu}
            aria-label={`${open.name}: rename, clear or delete`}
            title="Rename, clear or delete this session"
            onClick={() => {
              if (menu && anchor.current === more.current) setMenu(false);
              else showMenu(open.id, more.current);
            }}
          >
            {Glyph.dots(14)}
          </button>
          {s.mine.on ? (
            <span className="st-sessmine" title={SESSION_WORDS.mineOn}>
              {SESSION_WORDS.mine}
            </span>
          ) : null}
          <AnchoredPop key={of.id} anchor={anchor} open={menu} onClose={() => setMenu(false)} className="bp-menu st-sessmenu" label={of.name}>
            {asking ? (
              <div className="st-sesssure" role="alertdialog" aria-label={asking === "clear" ? SESSION_WORDS.clearAsk(of.name) : SESSION_WORDS.deleteAsk(of.name)}>
                <span className="q">{asking === "clear" ? SESSION_WORDS.clearAsk(of.name) : SESSION_WORDS.deleteAsk(of.name)}</span>
                <span className="w">{asking === "clear" ? SESSION_WORDS.clearLine : SESSION_WORDS.deleteLine}</span>
                <span className="b">
                  <button
                    type="button"
                    className="bad"
                    autoFocus
                    onClick={() => {
                      setMenu(false);
                      if (asking === "clear") s.clear(of.id);
                      else s.remove(of.id);
                    }}
                  >
                    {asking === "clear" ? "Clear" : "Delete"}
                  </button>
                  <button type="button" onClick={() => setSure(null)}>
                    Cancel
                  </button>
                </span>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    rename(of.id, of.name);
                  }}
                >
                  <span className="v">Rename</span>
                </button>
                <button type="button" role="menuitem" onClick={() => setSure("clear")}>
                  <span className="v">Clear</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!deletable}
                  onClick={() => setSure("delete")}
                  title={deletable ? undefined : busyN ? SESSION_WORDS.busy(busyN) : s.list.length < 2 ? SESSION_WORDS.lastStays : SESSION_WORDS.notYours}
                >
                  <span className="v">Delete</span>
                  {busyN ? <span className="nt">{SESSION_WORDS.busyTag(busyN)}</span> : null}
                </button>
                <span className="sep" role="separator" />
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={s.mine.on}
                  disabled={!s.mine.any}
                  title={s.mine.any ? undefined : SESSION_WORDS.noneMine}
                  onClick={() => {
                    setMenu(false);
                    s.mine.set(!s.mine.on);
                  }}
                >
                  <span className="v">{SESSION_WORDS.mine}</span>
                  <span className="ck">{s.mine.on ? Icon.check(12) : null}</span>
                </button>
              </>
            )}
          </AnchoredPop>
        </>
      ) : null}
    </div>
  );
}
