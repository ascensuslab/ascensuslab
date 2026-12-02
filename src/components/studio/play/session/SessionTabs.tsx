"use client";

// The sessions as tabs in Your tries' header (SS1): a tap opens one, + starts a new one (a clean strip), a double-click
// renames, × deletes the grouping (its tries stay in History). The last session has no ×.

import { useEffect, useRef, useState } from "react";
import { SESSION_LIMITS, SESSION_WORDS, sessionOrder } from "@/lib/studio/session";
import type { Sessions } from "./useSessions";

export default function SessionTabs({ s }: { s: Sessions }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const row = useRef<HTMLDivElement>(null);
  const openId = s.open?.id ?? null;
  // the open tab in view (a new one lands at the end)
  useEffect(() => {
    row.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [openId, s.list?.length]);
  if (!s.list?.length) return null;
  const done = (id: string, keep: boolean) => {
    const n = name.trim();
    const was = s.list?.find((x) => x.id === id)?.name;
    setEditing(null);
    if (keep && n && n !== was) s.rename(id, n);
  };
  const deletable = s.list.length > 1;
  return (
    <div className="st-sess" role="tablist" aria-label="Sessions" ref={row}>
      {sessionOrder(s.list).map((x) =>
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
            style={{ width: `${Math.max(6, name.length + 2)}ch` }}
          />
        ) : (
          <span key={x.id} className={`st-sesstab${x.id === openId ? " on" : ""}`}>
            <button
              type="button"
              role="tab"
              aria-selected={x.id === openId}
              onClick={() => s.pick(x.id)}
              onDoubleClick={() => {
                setName(x.name);
                setEditing(x.id);
              }}
              title={`${x.name} · double-click to rename`}
            >
              {x.name}
            </button>
            {deletable ? (
              <button type="button" className="x" onClick={() => s.remove(x.id)} aria-label={`Delete ${x.name}`} title="Delete this session (its tries stay in History)">
                ×
              </button>
            ) : null}
          </span>
        ),
      )}
      <button type="button" className="st-sessadd" onClick={s.add} aria-label={SESSION_WORDS.add} title={`${SESSION_WORDS.add}: a clean strip`}>
        +
      </button>
    </div>
  );
}
