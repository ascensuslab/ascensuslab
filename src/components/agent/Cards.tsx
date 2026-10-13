"use client";

// The review cards (Hairline A1, 2026-10-12 — round 7 CHANGES §4 "Review card in the thread" and "Reviews board";
// phone CHANGES §2): the thread's two sizes (compact = marked / queued / done; the WAITING card = the bigger header,
// the bold state word, the id chip and the one primary "Open", a Plan's pairs + foot) and the board's card (media strip,
// kind · id, title, sub-line, foot = status · cost · when; a waiting card adds "Open the plan"). Pure markup from the
// review + its names (the golden renders them); every card opens its own review by id.
import Link from "next/link";
import { Icon, IdChip, Media, WithIds } from "@/components/agent/parts";
import {
  approx,
  boardFoot,
  cardState,
  clock,
  countsOf,
  effectiveOutfit,
  KIND_LABEL,
  openWord,
  planEstimate,
  REVIEW_COPY,
  resultsMeta,
  settingsLine,
  spent,
  splitLabel,
  subLine,
  tilesOf,
  whenWord,
  type ReviewNames,
  type RunLite,
} from "@/lib/reviews/logic";
import { reviewShortId, type PlanItem, type ReviewRow } from "@/lib/reviews/types";
import type { ReviewNamesMap } from "@/lib/reviews/store";

export const reviewHref = (r: Pick<ReviewRow, "id">) => `/agent/reviews/${r.id}`;
export function namesOf(r: ReviewRow, names: ReviewNamesMap): ReviewNames & { avatar: string | null } {
  const c = r.character_id ? names.characters[r.character_id] : undefined;
  return { character: c?.name ?? null, avatar: c?.avatar ?? null, workflow: r.workflow_id ? (names.workflows[r.workflow_id] ?? null) : null };
}
export const runOf = (r: ReviewRow, names: ReviewNamesMap): RunLite | null => {
  const s = r.run_ids[0] ? names.runs[r.run_ids[0]] : undefined;
  return s ? { id: s.id, status: s.status, items: s.items, itemsDone: s.itemsDone, paidUsd: s.paidUsd, estimatedUsd: s.estimatedUsd } : null;
};

/** The compact card's sub-line: a plan "Wan 3.0 · one call · 480p · ≈ $21.48"; results "28 clips · 26 finished · 2 failed · $19.84". */
function compactSub(r: ReviewRow, names: ReviewNamesMap) {
  const n = namesOf(r, names);
  if (r.kind === "results") {
    const m = resultsMeta(r);
    const noun = m.video ? "clips" : "pictures";
    return (
      <>
        {`${m.total} ${noun} · ${m.finished} finished`}
        {m.failed > 0 && <> · <span className="ag-red">{`${m.failed} failed`}</span></>}
        {m.spent ? ` · ${spent(m.spent)}` : ""}
      </>
    );
  }
  const est = r.kind === "plan" ? planEstimate(r.items as PlanItem[], r.decisions) : null;
  const line = settingsLine(r, { ...n, character: null });
  return <>{[line || subLine(r, n), est ? approx(est) : null].filter(Boolean).join(" · ")}</>;
}

function StateWord({ r }: { r: ReviewRow }) {
  const s = cardState(r);
  return (
    <span className="ag-state">
      {s.word}
      {s.run && <> <span className="ag-mono">{s.run}</span></>}
    </span>
  );
}

function Tiles({ r, max = 10 }: { r: ReviewRow; max?: number }) {
  const { tiles, more } = tilesOf(r, max);
  return (
    <div className="ag-strip ns">
      {tiles.map((t, i) => (
        <span key={i} className={`ag-tile${t.failed ? " failed" : ""}`}>
          <Media url={t.url} poster={t.poster} />
          {t.failed && <span className="lab">{REVIEW_COPY.failed}</span>}
        </span>
      ))}
      {more > 0 && <span className="ag-tile more">+{more}</span>}
    </div>
  );
}

/** The Plan's pairs (clip on the left, what goes with it on the right) + the "+N more clips" tile. */
function Pairs({ r, max = 5 }: { r: ReviewRow; max?: number }) {
  const items = r.items as PlanItem[];
  const shown = items.slice(0, max);
  const more = items.length - shown.length;
  const href = reviewHref(r);
  return (
    <div className="ag-pairs ns">
      {shown.map((it) => {
        const d = r.decisions.items?.[it.key];
        const of = effectiveOutfit(it, d);
        const second = of?.url || (!of ? it.companion?.url : "") || "";
        const { id, place } = splitLabel(it.label);
        const rejected = d?.decision === "rejected";
        const what = rejected ? "rejected" : of ? of.name : it.companion ? "picture · own clothes" : "own clothes";
        return (
          <Link key={it.key} href={href} className={`ag-pair${rejected ? " rejected" : ""}`} title={`${id} · ${place}${rejected ? " · rejected" : ""}`}>
            <span className="two">
              <span className="ag-tile">
                <Media url={it.source.url} poster={it.source.poster} alt={`Clip ${id}`} />
                {it.source.kind === "clip" && <span className="play">{Icon.play(10)}</span>}
                {clock(it.source.seconds) && <span className="len">{clock(it.source.seconds)}</span>}
              </span>
              <span className="ag-tile">{second ? <Media url={second} alt={what} /> : null}</span>
            </span>
            <span className="cap">
              <span className="ag-mono">{id}</span>
              <span>{` · ${what}`}</span>
            </span>
          </Link>
        );
      })}
      {more > 0 && (
        <Link href={href} className="ag-pair-more">
          <b>+{more}</b>
          <span>{REVIEW_COPY.moreClips}</span>
        </Link>
      )}
    </div>
  );
}

/** A card in the thread (desktop and phone: the phone stacks the header lines, CSS + the `phone` markup). */
export function ThreadCard({ r, names, phone = false }: { r: ReviewRow; names: ReviewNamesMap; phone?: boolean }) {
  const label = `${KIND_LABEL[r.kind]} ${r.number}`;
  const n = namesOf(r, names);
  const href = reviewHref(r);
  if (r.status !== "waiting") {
    return (
      <section className="ag-card" aria-label={label} data-review={r.id} data-state={r.status}>
        <Link href={href} className="head">
          {phone ? (
            <>
              <span className="l1"><span className="ag-kind">{KIND_LABEL[r.kind]}</span><StateWord r={r} />{Icon.chevR(11)}</span>
              <span className="ag-ttl"><span className="t"><WithIds text={r.title} /></span><span className="s">{compactSub(r, names)}</span></span>
            </>
          ) : (
            <>
              <span className="ag-kind">{KIND_LABEL[r.kind]}</span>
              <span className="ag-ttl"><span className="t"><WithIds text={r.title} /></span><span className="s">{compactSub(r, names)}</span></span>
              <span className="ag-spacer" />
              <StateWord r={r} />
              <span style={{ color: "var(--m-mute)", display: "flex" }}>{Icon.chevR(11)}</span>
            </>
          )}
        </Link>
        <Tiles r={r} max={phone ? 5 : 10} />
      </section>
    );
  }
  const c = countsOf(r);
  const est = r.kind === "plan" ? planEstimate(r.items as PlanItem[], r.decisions) : null;
  const sub = (
    <span className="s">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {n.avatar && <img src={n.avatar} alt="" />}
      <span>{settingsLine(r, n)}</span>
    </span>
  );
  const chip = <IdChip id={r.id} label={reviewShortId(r.id)} />;
  return (
    <section className="ag-card" aria-label={label} data-review={r.id} data-state="waiting">
      {phone ? (
        <>
          <div className="head">
            <span className="l1"><span className="ag-kind">{KIND_LABEL[r.kind]}</span><span className="ag-state wait">{REVIEW_COPY.waiting}</span></span>
            <span className="ag-ttl"><Link href={href} className="t"><WithIds text={r.title} /></Link>{sub}</span>
          </div>
          <div className="ag-pact">
            <IdChip id={r.id} label={reviewShortId(r.id)}>{(t) => <span>{t}</span>}</IdChip>
            <Link href={href} className="ag-open">{REVIEW_COPY.open}{Icon.chevR(12)}</Link>
          </div>
        </>
      ) : (
        <div className="head">
          <span className="ag-kind">{KIND_LABEL[r.kind]}</span>
          <span className="ag-ttl"><Link href={href} className="t"><WithIds text={r.title} /></Link>{sub}</span>
          <span className="ag-spacer" />
          <span className="ag-state wait">{REVIEW_COPY.waiting}</span>
          {chip}
          <Link href={href} className="ag-open">{REVIEW_COPY.open}{Icon.chevR(11)}</Link>
        </div>
      )}
      {r.kind === "plan" ? <Pairs r={r} max={phone ? 3 : 5} /> : <Tiles r={r} max={phone ? 5 : 10} />}
      {r.kind === "plan" && (
        <div className="ag-foot">
          <span>
            <b>{`${c.yes} approved`}</b>{` · ${c.no} rejected · ${c.todo} to mark`}
            {est ? ` · ${approx(est)} for the approved` : ""}
          </span>
          {phone ? <span className="lg">{REVIEW_COPY.legend}</span> : <><span className="ag-spacer" /><span>{REVIEW_COPY.legend}</span></>}
        </div>
      )}
    </section>
  );
}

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
