"use client";

// Reviews `/reviews` (R2, 2026-10-17 — Daniel: "I think we can remove the agent tab completely … what it's doing in Claude
// is doing fine"; opus5-changes/2026-10-17-agent-tab/BRIEF.md §2). What stayed of the Agent tab (Hairline A1, round 7
// CHANGES §4 Reviews-Board.dc.html; the phone package CHANGES §2 "Agent · Reviews") is its board:
//   - the title row: "Reviews" + "8 reviews · 1 waiting for you · 1 running", Any kind / Any character
//   - the board by state (Waiting for you · Queued · Marked · Done), newest first in each column; every card opens its
//     review at /reviews/<id>
//   - no review yet: "No reviews yet" + Connect (→ the Claude connector box on Costs, /credits#connect)
// What went: the Thread (the reviews in time order + their queue / send events), the Thread | Reviews switch and the
// Connect button + its panel (the panel's body is Costs' "Claude connector" box now — src/components/costs/ConnectPanel.tsx).
// The strip lights History for /reviews (ST1's destOf). Phone (< 700 px): a pushed screen (Back → History, "Reviews", the
// waiting count as its meta), the filters, the board as sections by state in one scroller.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { BoardCard, CONNECT_HREF } from "@/components/reviews/Cards";
import { Icon } from "@/components/reviews/parts";
import { usePushedStrip } from "@/components/shell/phoneSlots";
import { useIsPhone } from "@/lib/useIsPhone";
import { useReviews, EMPTY_NAMES } from "@/lib/reviews/client";
import { BOARD_COLUMNS, columnOfStatus, KIND_LABEL, REVIEW_COPY, tabMeta } from "@/lib/reviews/logic";
import { REVIEW_KINDS, type ReviewKind, type ReviewRow } from "@/lib/reviews/types";
import type { ReviewNamesMap } from "@/lib/reviews/store";

/** The phone's Back when there is no screen to return to: the reviews belong to History now (ST1's destOf). */
const PHONE_BACK = "/history";

type MenuWhich = "kind" | "character";

/** The board's columns (desktop) or sections by state (phone), each newest first (the list arrives newest first). */
export function Board({ reviews, names, phone, filters }: { reviews: readonly ReviewRow[]; names: ReviewNamesMap; phone: boolean; filters: ReactNode }) {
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

export type ReviewsViewProps = {
  /** every review, newest first (null = not read yet) */
  reviews: readonly ReviewRow[] | null;
  names: ReviewNamesMap;
  phone: boolean;
  error?: string | null;
  kind?: ReviewKind | null;
  character?: string | null;
  menuOpen?: MenuWhich | null;
  onMenu?: (which: MenuWhich, at: DOMRect) => void;
};

/** The page's markup, pure on its props (the golden renders it): the title row, the empty state or the board. */
export function ReviewsView({ reviews, names, phone, error = null, kind = null, character = null, menuOpen = null, onMenu }: ReviewsViewProps) {
  const all = reviews ?? [];
  const meta = tabMeta(all);
  const shown = all.filter((r) => (!kind || r.kind === kind) && (!character || r.character_id === character));
  const empty = reviews !== null && all.length === 0;
  const filters = (
    <>
      <button type="button" className={`ag-outline ag-filter${menuOpen === "kind" ? " open" : ""}`} data-filter="kind"
        onClick={(e) => onMenu?.("kind", e.currentTarget.getBoundingClientRect())}>
        {kind ? KIND_LABEL[kind] : REVIEW_COPY.anyKind}{Icon.chevD(10)}
      </button>
      <button type="button" className={`ag-outline ag-filter${menuOpen === "character" ? " open" : ""}`} data-filter="character"
        onClick={(e) => onMenu?.("character", e.currentTarget.getBoundingClientRect())}>
        {character ? (names.characters[character]?.name ?? REVIEW_COPY.anyCharacter) : REVIEW_COPY.anyCharacter}{Icon.chevD(10)}
      </button>
    </>
  );
  return (
    <div className="ag-root" data-reviews-page>
      {!phone && (
        <div className="ag-title board">
          <h1>{REVIEW_COPY.reviews}</h1>
          <span className="ag-meta">
            {meta.total}
            {meta.waiting && <>{" · "}<b>{meta.waiting}</b></>}
            {meta.running && <>{` · ${meta.running}`}</>}
          </span>
          <span className="ag-spacer" />
          {!empty && filters}
        </div>
      )}
      {error && reviews === null ? (
        <div className="ag-empty"><div className="in"><p>{error}</p></div></div>
      ) : empty ? (
        <div className="ag-empty" data-empty>
          <div className="in">
            <h2>{REVIEW_COPY.empty}</h2>
            <p>{REVIEW_COPY.emptySub}</p>
            <Link href={CONNECT_HREF} className="ag-outline" data-connect-link>
              {Icon.plug(14)}<span className="lbl">{REVIEW_COPY.connect}</span>
            </Link>
          </div>
        </div>
      ) : reviews === null ? null : (
        <Board reviews={shown} names={names} phone={phone} filters={filters} />
      )}
    </div>
  );
}

/** a menu under a button, portalled to the body (round 7: "a popup never sits inside an element with its own blur") */
function Menu({ anchor, onClose, children }: { anchor: DOMRect; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return createPortal(
    <>
      <button type="button" className="ag-scrim" aria-label="Close the menu" onClick={onClose} />
      <div className="ag-menu hl-pop" role="menu" style={{ top: anchor.bottom + 6, left: anchor.left }}>{children}</div>
    </>,
    document.body,
  );
}

export default function ReviewsBoard() {
  const phone = useIsPhone();
  const { data, error } = useReviews();
  const [kind, setKind] = useState<ReviewKind | null>(null);
  const [character, setCharacter] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ which: MenuWhich; at: DOMRect } | null>(null);
  const reviews = data?.reviews ?? null;
  const names = data?.names ?? EMPTY_NAMES;
  const waiting = tabMeta(reviews ?? []).waiting;

  // the phone: a pushed screen (Back → History, the reviews' tab now), the waiting count beside the title
  const pushed = useMemo(() => ({ title: REVIEW_COPY.reviews, back: PHONE_BACK, ...(waiting ? { meta: waiting } : {}) }), [waiting]);
  usePushedStrip(phone ? pushed : null);

  const charIds = [...new Set((reviews ?? []).map((r) => r.character_id).filter((x): x is string => !!x))];
  const close = () => setMenu(null);

  return (
    <>
      <ReviewsView reviews={reviews} names={names} phone={phone} error={error} kind={kind} character={character}
        menuOpen={menu?.which ?? null} onMenu={(which, at) => setMenu(menu?.which === which ? null : { which, at })} />
      {menu && (
        <Menu anchor={menu.at} onClose={close}>
          {menu.which === "kind" ? (
            <>
              <button type="button" className={!kind ? "on" : undefined} onClick={() => { setKind(null); close(); }}>{REVIEW_COPY.anyKind}</button>
              {REVIEW_KINDS.map((k) => (
                <button key={k} type="button" className={kind === k ? "on" : undefined} onClick={() => { setKind(k); close(); }}>{KIND_LABEL[k]}</button>
              ))}
            </>
          ) : (
            <>
              <button type="button" className={!character ? "on" : undefined} onClick={() => { setCharacter(null); close(); }}>{REVIEW_COPY.anyCharacter}</button>
              {charIds.map((id) => (
                <button key={id} type="button" className={character === id ? "on" : undefined} onClick={() => { setCharacter(id); close(); }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {names.characters[id]?.avatar && <img src={names.characters[id]!.avatar!} alt="" />}
                  {names.characters[id]?.name ?? id.slice(0, 8)}
                </button>
              ))}
            </>
          )}
        </Menu>
      )}
    </>
  );
}
