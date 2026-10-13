"use client";

// The Agent tab (Hairline A1, 2026-10-12 — round 7 CHANGES §4: Main.dc.html = the Thread, Reviews-Board.dc.html = the
// board; the phone package CHANGES §2 "Agent · Thread" / "Agent · Reviews"). /agent (?view=reviews for the board):
//   - the title row: "Agent" + "8 reviews · 1 waiting for you · 1 running", the Thread | Reviews switch, the Connect button
//     ("Claude · Connected · 78 tools" — the count from the MCP server) → the Connect panel (today's AgentConnect, restyled)
//   - Thread: for release 1 the entries are the reviews in time order (the agent's note + its card; a Results review the
//     app made after a run: the settle line + its card) and their queue / send events as agent-less rows. The composer is
//     drawn and INERT (A3 wires the in-app agent; its placeholder says so).
//   - Reviews: the board by state (Waiting for you · Queued · Marked · Done), Any kind / Any character, newest first.
//   - the empty tab (no review yet): "Ask the agent anything" + Connect.
// Phone (< 700 px): the switch in the strip (useStripSwitch), a 44 px status row (meta + "Connected"), the thread opening
// at the newest entry (column-reverse), the chat box above the tab bar (inert), the board as sections by state.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { BoardCard, ThreadCard } from "@/components/agent/Cards";
import { ConnectBody, ConnectButton, connectionWord, useConnection } from "@/components/agent/ConnectPanel";
import { Icon, WithIds } from "@/components/agent/parts";
import Segmented from "@/components/shell/Segmented";
import Sheet from "@/components/shell/Sheet";
import { useStripSwitch } from "@/components/shell/phoneSlots";
import { useAccount } from "@/components/shell/AppShell";
import { initialOf } from "@/components/shell/KeyMeta";
import { useIsPhone } from "@/lib/useIsPhone";
import { useReviews, EMPTY_NAMES } from "@/lib/reviews/client";
import {
  BOARD_COLUMNS,
  columnOfStatus,
  countsOf,
  dayLabel,
  hhmm,
  KIND_LABEL,
  plural,
  REVIEW_COPY,
  shortRun,
  tabMeta,
} from "@/lib/reviews/logic";
import { REVIEW_KINDS, type ReviewKind, type ReviewRow } from "@/lib/reviews/types";
import type { ReviewNamesMap } from "@/lib/reviews/store";

type View = "thread" | "reviews";

// ── the thread's entries ──────────────────────────────────────────────────────────────────────────────────────────
export type Entry =
  | { kind: "review"; at: string; author: "agent" | "app"; review: ReviewRow }
  | { kind: "event"; at: string; text: string; review: ReviewRow };

/** The reviews in time order + their queue / send events (the brief: "the review's queue / settle events as agent-less
 *  rows"; the settle itself is the app's Results review, which carries "Run fde5 settled: …"). */
export function threadEntries(reviews: readonly ReviewRow[]): Entry[] {
  const out: Entry[] = [];
  for (const r of reviews) {
    out.push({ kind: "review", at: r.created_at, author: r.created_by, review: r });
    if (r.locked_at && r.status !== "cancelled") {
      const label = `${KIND_LABEL[r.kind]} ${r.number}`;
      const run = r.run_ids[0] ? shortRun(r.run_ids[0]) : null;
      const n = countsOf(r).yes;
      const text =
        r.kind === "plan"
          ? `${label} queued${run ? ` · run ${run}` : ""} · ${plural(r.decisions.queued_keys?.length ?? n, "item")}`
          : `${label} sent to the agent · ${plural(n, "pick")}`;
      out.push({ kind: "event", at: r.locked_at, text, review: r });
    }
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** The avatars (CHANGES §4 "Avatars"): the agent's sparkle on --m-sel; the user's = the ACCOUNT's initial (Daniel
 *  2026-10-12: the same letter as the strip's account button, never a hardcoded one). */
function Avatar({ who, initial }: { who: "agent" | "you"; initial?: string }) {
  return who === "agent" ? <span className="ag-av agent">{Icon.sparkle(12)}</span> : <span className="ag-av you">{initial}</span>;
}

/** The thread — ONE centered column on desktop (Daniel 2026-10-12 23:45: the designer's 200 px gutter layout rejected,
 *  "it looks so uncentered"), the same stack as the phone (CHANGES phone §2): a day label with its hairline, per entry a
 *  header (avatar · name · time) over the body (the note, then the card). Events (queued / sent) are a 12.5 mute line
 *  with the time only. Newest at the bottom; it opens there. */
export function Thread({ entries, names, phone }: { entries: Entry[]; names: ReviewNamesMap; phone: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !phone) el.scrollTop = el.scrollHeight;
  }, [entries.length, phone]);
  const rows: ReactNode[] = [];
  let day = "";
  for (const [i, e] of entries.entries()) {
    const d = dayLabel(e.at);
    if (d !== day) {
      day = d;
      rows.push(<div className="ag-pday" key={`d${i}`}>{d}</div>);
    }
    const agent = e.kind === "review" && e.author === "agent";
    rows.push(
      <div key={`x${i}`} className="ag-entry" data-event={e.kind === "event" ? e.review.id : undefined}>
        <div className="ag-phead">
          {agent && <Avatar who="agent" />}
          {agent && <b>{REVIEW_COPY.agent}</b>}
          <span className="t">{hhmm(e.at)}</span>
        </div>
        <div className="ag-pbody">
          {e.kind === "event" ? (
            <p className="ag-ev"><WithIds text={e.text} /></p>
          ) : (
            <>
              {e.review.note && <p className={agent ? "ag-text" : "ag-ev"}><WithIds text={e.review.note} /></p>}
              <ThreadCard r={e.review} names={names} phone={phone} />
            </>
          )}
        </div>
      </div>,
    );
  }
  return (
    <div className="ag-thread" ref={ref} aria-label={REVIEW_COPY.thread}>
      <div className="in">{rows}</div>
    </div>
  );
}

/** The composer: drawn, INERT in release 1 (A3 wires the in-app agent). Desktop: the glass bar full width, the box in the
 *  thread's centered column — the account's avatar, +, the field, the hint, Send. */
export function Composer({ phone, initial }: { phone: boolean; initial: string }) {
  if (phone) {
    return (
      <div className="ag-pchat" data-composer>
        <button type="button" className="ag-attach" aria-label={REVIEW_COPY.attach} title={REVIEW_COPY.attachTitle} disabled>{Icon.plus(20)}</button>
        <textarea rows={1} placeholder={REVIEW_COPY.composerPlaceholder} aria-label={REVIEW_COPY.composerLabel} disabled />
        <button type="button" className="ag-send" disabled><span>{REVIEW_COPY.send}</span></button>
      </div>
    );
  }
  return (
    <div className="ag-composer" data-composer>
      <div className="cell">
        <div className="ag-box">
          <Avatar who="you" initial={initial} />
          <button type="button" className="ag-attach" aria-label={REVIEW_COPY.attach} title={REVIEW_COPY.attachTitle} disabled>{Icon.plus(16)}</button>
          <textarea rows={1} placeholder={REVIEW_COPY.composerPlaceholder} aria-label={REVIEW_COPY.composerLabel} disabled />
          <span className="hint">{REVIEW_COPY.keyHint}</span>
          <button type="button" className="ag-send" disabled>{REVIEW_COPY.send}{Icon.arrowUp(11)}</button>
        </div>
      </div>
    </div>
  );
}

// ── the board ─────────────────────────────────────────────────────────────────────────────────────────────────────
function Board({ reviews, names, phone, filters }: { reviews: ReviewRow[]; names: ReviewNamesMap; phone: boolean; filters: ReactNode }) {
  const cols = BOARD_COLUMNS.map((c) => ({ ...c, rows: reviews.filter((r) => columnOfStatus(r.status) === c.key) }));
  if (phone) {
    return (
      <div className="ag-plist">
        <div className="ag-pfilters">{filters}</div>
        {cols.map((c) => (
          <section key={c.key} className={`ag-psec ${c.key}`} aria-label={c.label} data-col={c.key}>
            <div className="ch"><b>{c.label}</b><span className="n">{c.rows.length}</span>{c.hint && <span className="hint">{c.hint}</span>}</div>
            <div className="cb">{c.rows.map((r) => <BoardCard key={r.id} r={r} names={names} />)}</div>
          </section>
        ))}
      </div>
    );
  }
  return (
    <div className="ag-board">
      {cols.map((c) => (
        <section key={c.key} className={`ag-col ${c.key}`} aria-label={c.label} data-col={c.key}>
          <div className="ch"><b>{c.label}</b><span className="n">{c.rows.length}</span>{c.hint && <span className="hint">{c.hint}</span>}</div>
          <div className="cb">{c.rows.map((r) => <BoardCard key={r.id} r={r} names={names} />)}</div>
        </section>
      ))}
    </div>
  );
}

/** a menu under a button, portalled to the body (round 7: "a popup never sits inside an element with its own blur") */
function Menu({ anchor, onClose, children, align = "left" }: { anchor: DOMRect; onClose: () => void; children: ReactNode; align?: "left" | "right" }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const style = align === "right" ? { top: anchor.bottom + 6, right: Math.max(8, window.innerWidth - anchor.right) } : { top: anchor.bottom + 6, left: anchor.left };
  return createPortal(
    <>
      <button type="button" className="ag-scrim" aria-label="Close the menu" onClick={onClose} />
      <div className="ag-menu hl-pop" role="menu" style={style}>{children}</div>
    </>,
    document.body,
  );
}

export default function AgentTab() {
  const phone = useIsPhone();
  const account = useAccount();
  const router = useRouter();
  const search = useSearchParams();
  const view: View = search?.get("view") === "reviews" ? "reviews" : "thread";
  const { data, error } = useReviews();
  const conn = useConnection();
  const [connectAt, setConnectAt] = useState<DOMRect | null | "sheet">(null);
  const [kind, setKind] = useState<ReviewKind | null>(null);
  const [character, setCharacter] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ which: "kind" | "character"; at: DOMRect } | null>(null);

  const reviews = useMemo(() => data?.reviews ?? [], [data]);
  const names = data?.names ?? EMPTY_NAMES;
  const meta = tabMeta(reviews);
  const go = (v: View) => router.replace(v === "reviews" ? "/agent?view=reviews" : "/agent", { scroll: false });

  // the phone's strip carries the switch (phone CHANGES §2: "Thread | Reviews 8", buttons on local state → the URL here)
  const switchNode = useMemo(
    () => (
      <Segmented label={REVIEW_COPY.switchLabel} value={view} onChange={(k) => go(k as View)}
        items={[{ key: "thread", label: REVIEW_COPY.thread }, { key: "reviews", label: REVIEW_COPY.reviews, count: reviews.length }]} />
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, reviews.length],
  );
  useStripSwitch(phone ? switchNode : null);

  const entries = useMemo(() => threadEntries([...reviews].reverse()), [reviews]);
  const shown = reviews.filter((r) => (!kind || r.kind === kind) && (!character || r.character_id === character));
  const word = connectionWord(conn.st);
  const charIds = [...new Set(reviews.map((r) => r.character_id).filter((x): x is string => !!x))];

  const metaNode = (
    <span className="ag-meta">
      {meta.total}
      {meta.waiting && <>{" · "}<b>{meta.waiting}</b></>}
      {meta.running && <>{` · ${meta.running}`}</>}
    </span>
  );
  const filters = (
    <>
      <button type="button" className={`ag-outline ag-filter${menu?.which === "kind" ? " open" : ""}`} data-filter="kind"
        onClick={(e) => setMenu({ which: "kind", at: e.currentTarget.getBoundingClientRect() })}>
        {kind ? KIND_LABEL[kind] : REVIEW_COPY.anyKind}{Icon.chevD(10)}
      </button>
      <button type="button" className={`ag-outline ag-filter${menu?.which === "character" ? " open" : ""}`} data-filter="character"
        onClick={(e) => setMenu({ which: "character", at: e.currentTarget.getBoundingClientRect() })}>
        {character ? (names.characters[character]?.name ?? REVIEW_COPY.anyCharacter) : REVIEW_COPY.anyCharacter}{Icon.chevD(10)}
      </button>
    </>
  );
  const openConnect = (e: React.MouseEvent<HTMLButtonElement>) => setConnectAt(phone ? "sheet" : connectAt ? null : e.currentTarget.getBoundingClientRect());
  const connectButton = <ConnectButton word={word} tools={view === "thread" ? data?.tools : null} open={!!connectAt} onClick={openConnect} phone={phone} />;
  const empty = !!data && reviews.length === 0;

  return (
    <div className="ag-root" data-agent-tab data-view={view}>
      {phone ? (
        <div className="ag-status">{metaNode}{connectButton}</div>
      ) : (
        <div className={`ag-title${view === "reviews" ? " board" : ""}`}>
          <h1>{REVIEW_COPY.tab}</h1>
          {metaNode}
          <span className="ag-spacer" />
          {view === "reviews" && <>{filters}<span className="ag-div" /></>}
          <div className="ag-switch" role="tablist" aria-label={REVIEW_COPY.switchLabel}>
            <button type="button" role="tab" aria-selected={view === "thread"} className={view === "thread" ? "on" : undefined} onClick={() => go("thread")}>{REVIEW_COPY.thread}</button>
            <button type="button" role="tab" aria-selected={view === "reviews"} className={view === "reviews" ? "on" : undefined} onClick={() => go("reviews")}>
              {REVIEW_COPY.reviews}<span className="n">{reviews.length}</span>
            </button>
          </div>
          <span className="ag-div" />
          {connectButton}
        </div>
      )}

      {error && !data && <div className="ag-empty"><div className="in"><p>{error}</p></div></div>}
      {view === "thread" ? (
        <>
          {empty ? (
            <div className="ag-empty" data-empty>
              <div className="in">
                <h2>{REVIEW_COPY.empty}</h2>
                <p>{REVIEW_COPY.emptySub}</p>
                <ConnectButton word={word} open={!!connectAt} onClick={openConnect} />
              </div>
            </div>
          ) : (
            <Thread entries={entries} names={names} phone={phone} />
          )}
          <Composer phone={phone} initial={initialOf(account.name)} />
        </>
      ) : (
        <Board reviews={shown} names={names} phone={phone} filters={filters} />
      )}

      {menu && (
        <Menu anchor={menu.at} onClose={() => setMenu(null)}>
          {menu.which === "kind" ? (
            <>
              <button type="button" className={!kind ? "on" : undefined} onClick={() => { setKind(null); setMenu(null); }}>{REVIEW_COPY.anyKind}</button>
              {REVIEW_KINDS.map((k) => (
                <button key={k} type="button" className={kind === k ? "on" : undefined} onClick={() => { setKind(k); setMenu(null); }}>{KIND_LABEL[k]}</button>
              ))}
            </>
          ) : (
            <>
              <button type="button" className={!character ? "on" : undefined} onClick={() => { setCharacter(null); setMenu(null); }}>{REVIEW_COPY.anyCharacter}</button>
              {charIds.map((id) => (
                <button key={id} type="button" className={character === id ? "on" : undefined} onClick={() => { setCharacter(id); setMenu(null); }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {names.characters[id]?.avatar && <img src={names.characters[id]!.avatar!} alt="" />}
                  {names.characters[id]?.name ?? id.slice(0, 8)}
                </button>
              ))}
            </>
          )}
        </Menu>
      )}

      {connectAt === "sheet" ? (
        <Sheet title={REVIEW_COPY.claude} onClose={() => setConnectAt(null)} tall>
          <ConnectBody st={conn.st} notSetUp={conn.notSetUp} take={conn.take} />
        </Sheet>
      ) : connectAt ? (
        createPortal(
          <>
            <button type="button" className="ag-scrim" aria-label="Close the menu" onClick={() => setConnectAt(null)} />
            <section className="ag-connect hl-pop" aria-label="Connect" data-connect-panel
              style={{ top: connectAt.bottom + 6, right: Math.max(8, window.innerWidth - connectAt.right) }}>
              <div className="cn-h">{Icon.plug(16)}<b>{REVIEW_COPY.claude}</b><span className="m">{word === "connected" ? REVIEW_COPY.connected : word === "off" ? REVIEW_COPY.off : ""}</span></div>
              <ConnectBody st={conn.st} notSetUp={conn.notSetUp} take={conn.take} />
            </section>
          </>,
          document.body,
        )
      ) : null}
    </div>
  );
}
