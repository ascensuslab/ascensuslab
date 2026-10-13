"use client";

// The Agent tab (Hairline A1, 2026-10-12 — round 7 CHANGES §4: Main.dc.html = the Thread, Reviews-Board.dc.html = the
// board; the phone package CHANGES §2 "Agent · Thread" / "Agent · Reviews"). /agent (?view=reviews for the board):
//   - the title row: "Agent" + "8 reviews · 1 waiting for you · 1 running", the Thread | Reviews switch, the Connect button
//     ("Claude · Connected · 78 tools" — the count from the MCP server) → the Connect panel (today's AgentConnect, restyled)
//   - Thread: the entries are the reviews in time order (the agent's note + its card; a Results review the app made after a
//     run: the settle line + its card), their queue / send events as agent-less rows, and — since A3 (2026-10-13) — the
//     in-app agent's turns: the owner's message (avatar · You · time) and the agent's answer (its text, the tool lines, the
//     working line while it runs, the cost when it cost something; src/components/agent/Turn.tsx). The composer is LIVE:
//     ↵ sends, ⇧↵ a new line, it locks while a turn runs and Stop replaces Send; + attaches pictures / clips (+ drop, paste — Attach.tsx); ⋯ = New conversation · Compact now · Conversations; /agent?ask= prefills it.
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
import { TurnBody } from "@/components/agent/Turn";
import { AttachChips, ConversationMenu, FilePicker, UserAttachments, useAttachments, type Pending } from "@/components/agent/Attach";
import type { Attachment } from "@/lib/agent/attachments";
import { AGENT_COPY } from "@/lib/agent/copy";
import { useAgentThread } from "@/lib/agent/client";
import type { TurnView } from "@/lib/agent/view";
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
  | { kind: "event"; at: string; text: string; review: ReviewRow }
  | { kind: "you"; at: string; text: string; turnId: string; attachments?: Attachment[] }
  | { kind: "turn"; at: string; turn: TurnView; live: boolean };

/** The reviews in time order + their queue / send events (the brief: "the review's queue / settle events as agent-less
 *  rows"; the settle itself is the app's Results review, which carries "Run fde5 settled: …") + the agent's turns (A3):
 *  the owner's message at its time, the answer right after it (a review the turn presented sorts after the answer). */
export function threadEntries(reviews: readonly ReviewRow[], turns: readonly TurnView[] = [], liveTurnId: string | null = null): Entry[] {
  const out: Entry[] = [];
  for (const t of turns) {
    const at = t.user?.at ?? t.at;
    if (t.user) out.push({ kind: "you", at, text: t.user.text, turnId: t.turnId, ...(t.user.attachments?.length ? { attachments: t.user.attachments } : {}) });
    const live = t.turnId === liveTurnId;
    // the answer sorts right after the message (+1 ms), before anything the turn made
    if (t.parts.length || live) out.push({ kind: "turn", at: new Date(Date.parse(at) + 1).toISOString(), turn: t, live });
  }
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
export function Thread({ entries, names, phone, initial = "", working = null, tick = 0 }: {
  entries: Entry[];
  names: ReviewNamesMap;
  phone: boolean;
  /** the account's initial (the owner's avatar on his messages) */
  initial?: string;
  /** the tool in flight of the live turn (its working line names it) */
  working?: string | null;
  /** grows while a turn streams: the thread follows the newest line */
  tick?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !phone) el.scrollTop = el.scrollHeight;
  }, [entries.length, phone, tick]);
  const rows: ReactNode[] = [];
  let day = "";
  for (const [i, e] of entries.entries()) {
    const d = dayLabel(e.at);
    if (d !== day) {
      day = d;
      rows.push(<div className="ag-pday" key={`d${i}`}>{d}</div>);
    }
    if (e.kind === "you") {
      rows.push(
        <div key={`u${i}`} className="ag-entry ag-you" data-you={e.turnId}>
          <div className="ag-phead"><Avatar who="you" initial={initial} /><b>{AGENT_COPY.you}</b><span className="t">{hhmm(e.at)}</span></div>
          <div className="ag-pbody">
            {e.attachments && <UserAttachments atts={e.attachments} />}
            <p className="ag-text ag-say"><WithIds text={e.text} /></p>
          </div>
        </div>,
      );
      continue;
    }
    if (e.kind === "turn") {
      rows.push(
        <div key={`t${i}`} className="ag-entry ag-turn" data-turn={e.turn.turnId} data-live={e.live ? "1" : undefined}>
          <div className="ag-phead"><Avatar who="agent" /><b>{REVIEW_COPY.agent}</b><span className="t">{hhmm(e.turn.doneAt ?? e.at)}</span></div>
          <div className="ag-pbody"><TurnBody turn={e.turn} live={e.live} working={e.live ? working : null} /></div>
        </div>,
      );
      continue;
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

/** The composer (CHANGES §4 "Composer"; LIVE since A3): ↵ sends, ⇧↵ a new line (IME composition never sends); it locks while
 *  a turn runs and Stop replaces Send; the + opens the file picker, a drop / a pasted picture attach too (the chips above the box). Desktop: the glass bar full width, the box in
 *  the thread's centered column — the account's avatar, +, the field, the hint, Send / Stop. The field grows to 4 lines. */
export function Composer({ phone, initial, value = "", onChange, onSend, onStop, busy = false, inputRef, atts = [], attNote = null, onFiles, onRemove, uploading = false }: {
  phone: boolean;
  initial: string;
  value?: string;
  onChange?: (v: string) => void;
  onSend?: () => void;
  onStop?: () => void;
  busy?: boolean;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  /** the attachments (A3 follow-up): the chips, the refusal words, a picker / drop / paste, an upload still running */
  atts?: readonly Pending[];
  attNote?: string | null;
  onFiles?: (files: File[], origin: Pending["origin"]) => void;
  onRemove?: (key: string) => void;
  uploading?: boolean;
}) {
  const live = !!onSend;
  const pickRef = useRef<HTMLInputElement | null>(null);
  const canSend = live && !busy && !uploading && !atts.some((a) => a.failed) && value.trim().length > 0;
  const attachable = live && !!onFiles && !busy;
  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
    if (files.length && onFiles) {
      e.preventDefault();
      onFiles(files, "pasted");
    }
  };
  const drop = attachable
    ? {
        onDragOver: (e: React.DragEvent) => {
          if (Array.from(e.dataTransfer?.types ?? []).includes("Files")) e.preventDefault();
        },
        onDrop: (e: React.DragEvent) => {
          const files = Array.from(e.dataTransfer?.files ?? []);
          if (!files.length) return;
          e.preventDefault();
          onFiles?.(files, "dropped");
        },
      }
    : {};
  const attachButton = (size: number) => (
    <button type="button" className="ag-attach" aria-label={REVIEW_COPY.attach} title={REVIEW_COPY.attachTitle} disabled={!attachable}
      onClick={() => pickRef.current?.click()} data-attach>{Icon.plus(size)}</button>
  );
  const chips = <AttachChips atts={atts} note={attNote} onRemove={(k) => onRemove?.(k)} />;
  const picker = onFiles ? <FilePicker inputRef={pickRef} onFiles={(f) => onFiles(f, "picked")} /> : null;
  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) onSend?.();
    }
  };
  const field = (
    <textarea ref={inputRef} rows={1} placeholder={live ? AGENT_COPY.placeholder : REVIEW_COPY.composerPlaceholder} aria-label={REVIEW_COPY.composerLabel}
      disabled={!live || busy} value={live ? value : undefined} onChange={(e) => onChange?.(e.target.value)} onKeyDown={onKeyDown} onPaste={onPaste} />
  );
  const action = busy ? (
    <button type="button" className="ag-send ag-stop" onClick={onStop} title={AGENT_COPY.stopTitle} data-stop>
      {phone ? <span>{AGENT_COPY.stop}</span> : AGENT_COPY.stop}
    </button>
  ) : (
    <button type="button" className={`ag-send${canSend ? " on" : ""}`} disabled={!canSend} onClick={() => canSend && onSend?.()} data-send>
      {phone ? <span>{REVIEW_COPY.send}</span> : <>{REVIEW_COPY.send}{Icon.arrowUp(11)}</>}
    </button>
  );
  if (phone) {
    return (
      <div className="ag-pchat" data-composer {...drop}>
        {chips}
        {attachButton(20)}
        {field}
        {action}
        {picker}
      </div>
    );
  }
  return (
    <div className="ag-composer" data-composer {...drop}>
      <div className="cell">
        {chips}
        <div className="ag-box">
          <Avatar who="you" initial={initial} />
          {attachButton(16)}
          {field}
          <span className="hint">{REVIEW_COPY.keyHint}</span>
          {action}
        </div>
        {picker}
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
  // the in-app agent (A3): the current thread, the draft, ⌘K's hand-off (?ask= prefills the field and focuses it)
  const agent = useAgentThread();
  const files = useAttachments();
  const [draft, setDraft] = useState("");
  const [askedFrom, setAskedFrom] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const askParam = search?.get("ask") ?? null;
  // the hand-off is taken while rendering (React's "adjust state on a prop change"), the URL cleaned after
  const [seenAsk, setSeenAsk] = useState<string | null>(null);
  if (askParam !== seenAsk) {
    setSeenAsk(askParam);
    if (askParam) {
      setDraft(askParam);
      setAskedFrom(askParam);
    }
  }
  useEffect(() => {
    if (!askParam) return;
    router.replace(view === "reviews" ? "/agent?view=reviews" : "/agent", { scroll: false });
    requestAnimationFrame(() => inputRef.current?.focus());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askParam]);
  // the field grows with its lines (≤ 4), the composer and the thread's bottom with it
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    const max = phone ? 110 : 96;
    // an empty field keeps its one line (the placeholder never grows it)
    el.style.height = `${draft ? Math.min(max, Math.max(phone ? 44 : 24, el.scrollHeight)) : phone ? 44 : 24}px`;
    const extra = Math.max(0, el.offsetHeight - (phone ? 44 : 24));
    // the chips row (56 + its 8 gap) and the refusal line grow the composer too
    const chips = files.atts.length ? 64 : 0;
    const note = files.note ? 22 : 0;
    el.closest<HTMLElement>(".ag-root")?.style.setProperty("--ag-grow", `${extra + chips + note}px`);
  }, [draft, phone, files.atts.length, files.note]);
  const sendDraft = () => {
    const text = draft.trim();
    const atts = files.ready();
    if (!text || agent.busy || !atts) return;
    setDraft("");
    files.clear();
    void agent.send(text, askedFrom && text.includes(askedFrom.slice(0, 40)) ? askedFrom : null, atts);
    setAskedFrom(null);
  };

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

  const liveTurnId = agent.busy ? (agent.turns[agent.turns.length - 1]?.turnId ?? null) : null;
  // the Thread shows the reviews of THIS conversation (made since it started — a new conversation starts clean); the
  // board keeps every review (they are per user, not per thread)
  const since = agent.thread?.created_at ?? null;
  const threadReviews = useMemo(() => (since ? reviews.filter((r) => r.created_at >= since) : reviews), [reviews, since]);
  const entries = useMemo(() => threadEntries([...threadReviews].reverse(), agent.turns, liveTurnId), [threadReviews, agent.turns, liveTurnId]);
  const tick = agent.turns.reduce((n, t) => n + t.parts.length + t.parts.reduce((m, p) => m + (p.type === "text" ? p.text.length : 0), 0), 0);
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
  // ⋯ New conversation · Compact now · Conversations (Daniel 2026-10-13); reviews are per user — the board is unchanged
  const convMenu = (
    <ConversationMenu phone={phone} busy={agent.busy} empty={agent.turns.length === 0}
      onNew={() => void agent.fresh()} onCompact={() => void agent.compact()} list={agent.threads} onOpen={(id) => void agent.open(id)} />
  );
  const empty = !!data && threadReviews.length === 0 && agent.turns.length === 0;

  return (
    <div className="ag-root" data-agent-tab data-view={view}>
      {phone ? (
        <div className="ag-status">{metaNode}{connectButton}{view === "thread" && convMenu}</div>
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
          {view === "thread" && convMenu}
        </div>
      )}

      {error && !data && <div className="ag-empty"><div className="in"><p>{error}</p></div></div>}
      {view === "thread" ? (
        <>
          {empty ? (
            <div className="ag-empty" data-empty>
              <div className="in">
                <h2>{REVIEW_COPY.empty}</h2>
                <p>{AGENT_COPY.emptySub}</p>
                <ConnectButton word={word} open={!!connectAt} onClick={openConnect} />
              </div>
            </div>
          ) : (
            <Thread entries={entries} names={names} phone={phone} initial={initialOf(account.name)} working={agent.working} tick={tick} />
          )}
          <Composer phone={phone} initial={initialOf(account.name)} value={draft} onChange={setDraft} onSend={sendDraft}
            onStop={() => void agent.stop()} busy={agent.busy} inputRef={inputRef}
            atts={files.atts} attNote={files.note} onFiles={files.add} onRemove={files.remove} uploading={files.uploading} />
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
