"use client";

// The Feed header's "Run…" menu (2026-10-07, slice U5 — design/handoff-workflows-2026-10-07/CHANGES.md "Feed": "'Run…'
// menu (.st-pop, 320 wide, rows 40 px): groups 'Built-in' (name left, model in --text-3 right), 'Mine' (meta '4 steps'),
// 'Presets' (meta '10 of 14 saved'). Foot link 'All workflows'. A row opens the Run sheet."). The trigger is the 36 px
// pill on --surface-2 (feed.css .fd-runbtn); the list is the library (GET /api/workflows through the client cache —
// useWorkflowLibrary: the last value at once, read again in the background; FeedNext reads it after the first paint, so
// the menu opens full). A row → useRunSheet().open({ workflow, presetId?, source: "feed" }) — the Run sheet (slice U2)
// is the one manual runner. Outside click and Esc close it; on the phone .st-pop is the bottom sheet (stone.css).
//   runMenuOf(library) — the groups and rows (pure; scripts/feed-ui-golden.mts): a system workflow "Video · Wan 3.0" →
//   "Video" · "Wan 3.0" (the group "System" — S4b, RAW 2026-10-07: the built-ins are the system library; one the user
//   hid is left out); a saved workflow → its name · "n steps"; a preset → its name · "<saved> of <inputs> saved" (the
//   values its workflow's inputs hold — a partial preset says so); an empty group is left out.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { peek, subscribe } from "@/lib/clientCache";
import { WF_KEYS, getLibrary, type LibraryAnswer } from "@/lib/workflows/client";
import { useRunSheet, type RunSheetRequest } from "@/components/run/useRunSheet";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** The library through the client cache: the last value at once (null until the first read lands), read again in the
 *  background when it is older than the cache's 15 s. `enabled` false = no read (the value still shows when one landed). */
export function useWorkflowLibrary(enabled = true): LibraryAnswer | null {
  const listen = useCallback((cb: () => void) => subscribe(WF_KEYS.library, cb), []);
  const read = useCallback(() => (peek<LibraryAnswer>(WF_KEYS.library) ?? null), []);
  const lib = useSyncExternalStore(listen, read, () => null);
  useEffect(() => {
    if (enabled) void getLibrary().catch(() => {});
  }, [enabled]);
  return lib;
}

/** a value a preset holds (null / "" / [] / {} = none — presets.ts's empty rule) */
const filled = (v: unknown): boolean =>
  v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0) && !(isObj(v) && Object.keys(v).length === 0);

export type RunMenuRow = { key: string; name: string; meta: string; request: RunSheetRequest };
export type RunMenuGroup = { head: "System" | "Mine" | "Presets"; rows: RunMenuRow[] };

/** The menu's groups (see the header). */
export function runMenuOf(lib: Pick<LibraryAnswer, "builtins" | "workflows" | "presets">): RunMenuGroup[] {
  const cards = [...lib.builtins, ...lib.workflows];
  const builtins: RunMenuRow[] = lib.builtins.filter((c) => !c.hidden).map((c) => {
    const [name, ...model] = c.name.split(" · ");
    return { key: c.ref, name: name.trim() || c.name, meta: model.join(" · ").trim(), request: { workflow: c.ref, source: "feed" } };
  });
  const mine: RunMenuRow[] = lib.workflows.map((c) => ({
    key: c.ref,
    name: c.name,
    meta: `${c.steps.length} ${c.steps.length === 1 ? "step" : "steps"}`,
    request: { workflow: c.ref, source: "feed" },
  }));
  const presets: RunMenuRow[] = lib.presets.flatMap((p) => {
    const ref = p.workflowId ?? p.workflowSlug;
    if (!ref) return [];
    const card = cards.find((c) => (p.workflowId ? c.id === p.workflowId : c.slug === p.workflowSlug || c.ref === p.workflowSlug));
    const values = isObj(p.values) ? p.values : {};
    const total = card ? card.inputs.length : (p.inputCount ?? 0);
    const saved = card ? card.inputs.filter((i) => filled(values[i.key])).length : (p.savedCount ?? 0);
    return [{ key: p.id, name: p.name, meta: total ? `${saved} of ${total} saved` : "", request: { workflow: ref, presetId: p.id, source: "feed" } }];
  });
  const groups: RunMenuGroup[] = [
    { head: "System", rows: builtins },
    { head: "Mine", rows: mine },
    { head: "Presets", rows: presets },
  ];
  return groups.filter((g) => g.rows.length > 0);
}

export default function RunMenu() {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const lib = useWorkflowLibrary(open);
  const sheet = useRunSheet();
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const groups = lib ? runMenuOf(lib) : null;

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [open]);

  const toggle = () => {
    if (!open && !lib) {
      setFailed(false);
      getLibrary().catch(() => setFailed(true));
    }
    setOpen((o) => !o);
  };
  const pick = (r: RunMenuRow) => {
    setOpen(false);
    sheet.open(r.request);
  };

  return (
    <span className="fd-runwrap">
      <button
        ref={trigger}
        type="button"
        className="fd-runbtn"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="feed-run-menu"
        // the menu closes on an outside mousedown — the trigger is outside it
        onMouseDown={(e) => e.stopPropagation()}
        onClick={toggle}
      >
        Run…
      </button>
      {open && (
        <div ref={box} className="st-pop fd-menu fd-runmenu" role="menu" aria-label="Run a workflow" data-testid="feed-run-menu-list">
          {groups === null ? (
            <span className="fd-menu-note">{failed ? "Couldn't load the workflows." : "…"}</span>
          ) : (
            groups.map((g) => (
              <div key={g.head} className="fd-menu-g" role="group" aria-label={g.head}>
                <span className="fd-menu-h">{g.head}</span>
                {g.rows.map((r) => (
                  <button key={r.key} type="button" role="menuitem" className="fd-menu-row" onClick={() => pick(r)}>
                    <span className="nm">{r.name}</span>
                    {r.meta && <span className="mt">{r.meta}</span>}
                  </button>
                ))}
              </div>
            ))
          )}
          <i className="fd-menu-line" aria-hidden />
          <Link className="fd-menu-all" href="/workflows" onClick={() => setOpen(false)}>
            All workflows
          </Link>
        </div>
      )}
    </span>
  );
}
