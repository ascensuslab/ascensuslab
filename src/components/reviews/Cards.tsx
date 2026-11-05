"use client";

// The review card (Hairline A1, 2026-10-12 — round 7 CHANGES §4 "Reviews board"; phone CHANGES §2): the board's card
// (media strip, kind · id, title, sub-line, foot = status · cost · when; a waiting card adds "Open the plan"). Pure markup
// from the review + its names (the golden renders it); every card opens its own review by id. R2 (2026-10-17): the
// thread's cards (compact + waiting, the Plan's pairs) went with the Agent tab's Thread.
import Link from "next/link";
import { Media, WithIds } from "@/components/reviews/parts";
import {
  boardFoot,
  KIND_LABEL,
  openWord,
  subLine,
  tilesOf,
  whenWord,
  type ReviewNames,
  type RunLite,
} from "@/lib/reviews/logic";
import { reviewShortId, type ReviewRow } from "@/lib/reviews/types";
import type { ReviewNamesMap } from "@/lib/reviews/store";

/** Where the board lives (R2, 2026-10-17: the Agent tab went; /agent redirects here), and where its empty state's Connect
 *  goes (the Claude connector box on Settings — ST1). */
export const REVIEWS_HREF = "/reviews";
export const CONNECT_HREF = "/settings#connect";
/** An opened review's URL (R2, 2026-10-17: /reviews/<id>; the old /agent/reviews/<id> redirects — next.config.ts). */
export const reviewHref = (r: Pick<ReviewRow, "id">) => `/reviews/${r.id}`;
export function namesOf(r: ReviewRow, names: ReviewNamesMap): ReviewNames & { avatar: string | null } {
  const c = r.character_id ? names.characters[r.character_id] : undefined;
  return { character: c?.name ?? null, avatar: c?.avatar ?? null, workflow: r.workflow_id ? (names.workflows[r.workflow_id] ?? null) : null };
}
export const runOf = (r: ReviewRow, names: ReviewNamesMap): RunLite | null => {
  const s = r.run_ids[0] ? names.runs[r.run_ids[0]] : undefined;
  return s ? { id: s.id, status: s.status, items: s.items, itemsDone: s.itemsDone, paidUsd: s.paidUsd, estimatedUsd: s.estimatedUsd } : null;
};

/** A card on the board (desktop 340 wide; phone 358): the whole card is one link. */
export function BoardCard({ r, names, now }: { r: ReviewRow; names: ReviewNamesMap; now?: Date }) {
  const n = namesOf(r, names);
  const { tiles } = tilesOf(r, 6);
  const foot = boardFoot(r, runOf(r, names));
  return (
    <Link href={reviewHref(r)} className="ag-bcard" data-review={r.id} data-state={r.status}>
      <span className="ag-bmedia">
        {tiles.map((t, i) => (
          <span key={i} className={`tl${t.groupEnd ? " end" : ""}${t.running ? " run" : ""}${t.failed ? " failed" : ""}`}>
            <Media url={t.url} poster={t.poster} width={200} />
          </span>
        ))}
      </span>
      <span className="ag-btext">
        <span className="k">{KIND_LABEL[r.kind]}<span className="ag-mono">{reviewShortId(r.id)}</span></span>
        <span className="t"><WithIds text={r.title} /></span>
        <span className="s">{subLine(r, n)}</span>
      </span>
      <span className="ag-bfoot">
        <span className="st"><WithIds text={foot.status} /></span>
        {foot.cost && <span className="c">{foot.cost}</span>}
        <span className="w">{whenWord(r.created_at, now)}</span>
      </span>
      {r.status === "waiting" && (
        <span className="ag-bbar"><span>{openWord(r.kind)}</span></span>
      )}
    </Link>
  );
}
