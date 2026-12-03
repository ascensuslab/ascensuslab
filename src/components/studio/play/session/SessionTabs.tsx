"use client";

// The sessions in Your tries' header (SS1, 2026-12-02; SS3, 2026-12-03 in the site's look): a filter chip each (the
// open one black), + starts a new one (a clean slate), ⋯ holds the open one's Rename and Delete — Delete asks first; only
// the grouping goes, its tries stay in History and All generations; the last session stays. A double-click on a chip
// renames it too. The sessions are the account's: everyone on it sees, renames and deletes the same ones. While picking
// (`only`) the open one stands alone — a switch would end the picking — so the set bar has the room.

import { useEffect, useRef, useState } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { Glyph } from "@/components/saved/SavePicker";
import { SESSION_LIMITS, SESSION_WORDS, sessionOrder } from "@/lib/studio/session";
import type { Sessions } from "./useSessions";

export default function SessionTabs({ s, only = false }: { s: Sessions; only?: boolean }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [menu, setMenu] = useState(false);
  const [sure, setSure] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const openId = s.open?.id ?? null;
  // the open chip in view (a new one lands at the end)
  useEffect(() => {
    row.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [openId, s.list?.length]);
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
  const deletable = s.list.length > 1;
  const shown = only && open ? [open] : sessionOrder(s.list);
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
              title={`${x.name} · double-click to rename`}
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
      {open && !only ? (
        <>
          <button
            ref={more}
            type="button"
            className="st-sessic"
            aria-haspopup="menu"
            aria-expanded={menu}
            aria-label={`${open.name}: rename or delete`}
            title="Rename or delete this session"
            onClick={() => {
              setSure(false);
              setMenu((m) => !m);
            }}
          >
            {Glyph.dots(14)}
          </button>
          <AnchoredPop anchor={more} open={menu} onClose={() => setMenu(false)} className="bp-menu st-sessmenu" label={open.name}>
            {sure ? (
              <div className="st-sesssure" role="alertdialog" aria-label={SESSION_WORDS.deleteAsk(open.name)}>
                <span className="q">{SESSION_WORDS.deleteAsk(open.name)}</span>
                <span className="w">{SESSION_WORDS.deleteLine}</span>
                <span className="b">
                  <button
                    type="button"
                    className="bad"
                    autoFocus
                    onClick={() => {
                      setMenu(false);
                      s.remove(open.id);
                    }}
                  >
                    Delete
                  </button>
                  <button type="button" onClick={() => setSure(false)}>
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
                    rename(open.id, open.name);
                  }}
                >
                  <span className="v">Rename</span>
                </button>
                <button type="button" role="menuitem" disabled={!deletable} onClick={() => setSure(true)} title={deletable ? undefined : SESSION_WORDS.lastStays}>
                  <span className="v">Delete</span>
                </button>
              </>
            )}
          </AnchoredPop>
        </>
      ) : null}
    </div>
  );
}
