"use client";

// The Recreate sheet (slice AR3, 2026-10-24 — opus5-changes/2026-10-24-adam-review/BRIEFS.md "AR3"; no designer round:
// the Copy sheet's pattern and material, copySheet.css — the `cs-*` parts + the few `rc-*` ones). A profile's Select mode
// opens it from `Recreate {n} with Qwen…`: the posts (slide 1 of each), ONE character for the whole set, her pictures for
// Qwen 2.1 (shown, not picked here — the Studio's picker is a result's Open in the Studio), Steps 80 / Batch 1 (fixed),
// the prompt written per post by Gemini 3.8 Flash (nothing to type), the price (the run route's dry run of one run, × n —
// "estimated"), Run. Run is the only button that spends: the posts' slide 1 onto our storage (POST /api/trending/copy —
// the store's copy when it landed), then ONE run of builtin:image with `items` (recreateModel.recreateRunBodyOf). Desktop:
// 440 wide under the strip (the Copy sheet's `page` placement); the phone: the sheet at top 56 over a scrim, Collapse.
// No mark is set on the posts (the copy path sets none either — Daniel 2026-10-14: Done is set by hand only).

import { useEffect, useState } from "react";
import { characterAvatar, fetchCharacters } from "@/lib/characters";
import { runWorkflow, type RunBody } from "@/lib/workflows/client";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { CS_COPY, shortName } from "@/components/trending/copy/copyModel";
import { lastUsed } from "@/components/trending/copy/useCopyData";
import type { EstStep } from "@/components/run/popoverView";
import type { ReelRow } from "@/components/trending/trendingModel";
import {
  RC_COPY,
  RECREATE_BATCH,
  RECREATE_MAX,
  RECREATE_ROLES,
  RECREATE_STEPS,
  recreateCharacterOf,
  recreateCopyBodyOf,
  recreatePriceBodyOf,
  recreatePriceOf,
  recreateRefsOf,
  recreateRunBodyOf,
  runLabelOf,
  type RecreateCharacter,
  type RecreatePrice,
} from "@/components/trending/recreateModel";

// ── the data ────────────────────────────────────────────────────────────────────────────────────────────────────
/** the user's characters with their pictures for Qwen 2.1 (the characters list through the client cache) */
export function useRecreateCharacters(on = true): RecreateCharacter[] | null {
  const [list, setList] = useState<RecreateCharacter[] | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    fetchCharacters()
      .then((cs) => live && setList(cs.map((c) => ({ id: c.id, name: c.name, avatar: characterAvatar(c), refs: recreateRefsOf(c) }))))
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, [on]);
  return list;
}

/** the dry run of ONE run per character (cached for the page's life; a failure is asked again next time) */
const PRICES = new Map<string, Promise<EstStep[]>>();
function priceSteps(characterId: string): Promise<EstStep[]> {
  let p = PRICES.get(characterId);
  if (!p) {
    const { ref, body } = recreatePriceBodyOf(characterId);
    p = runWorkflow(ref, body as RunBody).then((a) => ("dryRun" in a && a.estimate ? (a.estimate.steps as unknown as EstStep[]) : []));
    p.catch(() => PRICES.delete(characterId));
    PRICES.set(characterId, p);
  }
  return p;
}
export function useRecreatePrice(characterId: string | null): { steps: EstStep[] | null; error: string | null } {
  const [got, setGot] = useState<{ id: string; steps: EstStep[] | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!characterId) return;
    let live = true;
    const t = setTimeout(() => {
      priceSteps(characterId)
        .then((steps) => live && setGot({ id: characterId, steps, error: null }))
        .catch((e: unknown) => live && setGot({ id: characterId, steps: null, error: e instanceof Error ? e.message : String(e) }));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [characterId]);
  return got && got.id === characterId ? { steps: got.steps, error: got.error } : { steps: null, error: null };
}

/** Run: slide 1 of each post onto our storage, then ONE run of builtin:image — the batch's id */
async function recreateRun(o: { character: RecreateCharacter; ids: readonly string[] }): Promise<{ runId: string; n: number }> {
  const res = await fetch("/api/trending/copy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(recreateCopyBodyOf(o.ids)) });
  const d = (await res.json().catch(() => null)) as { files?: { url?: unknown }[]; error?: unknown } | null;
  const photos = (d?.files ?? []).map((f) => (typeof f.url === "string" ? f.url : ""));
  if (!res.ok || photos.length !== o.ids.length || photos.some((u) => !u)) throw new Error(typeof d?.error === "string" ? d.error : `The photos were not copied (HTTP ${res.status}).`);
  const { ref, body } = recreateRunBodyOf({ characterId: o.character.id, refs: o.character.refs, photos });
  const a = await runWorkflow(ref, body as RunBody);
  if (!("id" in a) || typeof a.id !== "string") throw new Error("The run was not created.");
  return { runId: a.id, n: photos.length };
}

// ── the sheet ───────────────────────────────────────────────────────────────────────────────────────────────────
export type RecreatePost = { id: string; handle: string; thumb: string | null };
export const recreatePostOf = (r: ReelRow): RecreatePost => ({
  id: r.item.id,
  handle: r.item.author_handle.startsWith("@") ? r.item.author_handle : `@${r.item.author_handle}`,
  thumb: r.item.media[0]?.url || null,
});
/** the character picked in the sheet survives a collapse (the page's life) */
let keptPick: string | null = null;

export default function RecreateSheet({ posts, skipped, phone = false, characterHint = null, onClose, onRan }: {
  /** the posts in grid order (newest first) — what Recreate takes */
  posts: readonly ReelRow[];
  /** the reels in the set (skipped) */
  skipped: number;
  phone?: boolean;
  /** the page's Character filter (the default when the posts do not share a For character) */
  characterHint?: string | null;
  onClose: () => void;
  /** after Run: the batch and how many pictures it makes */
  onRan: (a: { runId: string; n: number }) => void;
}) {
  const chars = useRecreateCharacters();
  const [picked, setPicked] = useState<string | null>(keptPick);
  const ids = (chars ?? []).map((c) => c.id);
  const charId = picked && ids.includes(picked) ? picked : chars ? recreateCharacterOf(posts, characterHint, lastUsed.character(), chars) : null;
  const ch = chars?.find((c) => c.id === charId) ?? null;
  const going = posts.slice(0, RECREATE_MAX);
  const { steps, error: priceError } = useRecreatePrice(ch?.refs.face ? ch.id : null);
  const price = recreatePriceOf(steps, going.length);
  const [state, setState] = useState<RunState>({ kind: "idle" });
  const run = async () => {
    if (!ch || !ch.refs.face || !going.length || state.kind === "busy") return;
    setState({ kind: "busy", words: RC_COPY.copying });
    const t = setTimeout(() => setState((s) => (s.kind === "busy" ? { kind: "busy", words: RC_COPY.starting } : s)), 1500);
    try {
      const a = await recreateRun({ character: ch, ids: going.map((r) => r.item.id) });
      lastUsed.keep("character", ch.id);
      setState({ kind: "idle" });
      onRan(a);
    } catch (e) {
      setState({ kind: "error", words: e instanceof Error ? e.message : String(e) });
    } finally {
      clearTimeout(t);
    }
  };
  return (
    <RecreateSheetView
      phone={phone}
      posts={posts.map(recreatePostOf)}
      skipped={skipped}
      chars={chars}
      charId={charId}
      onPick={(id) => {
        keptPick = id;
        setPicked(id);
        setState({ kind: "idle" });
      }}
      price={price}
      priceError={priceError}
      state={state}
      onRun={() => void run()}
      onClose={onClose}
    />
  );
}

export type RunState = { kind: "idle" } | { kind: "busy"; words: string } | { kind: "error"; words: string };

const Svg = ({ d, size = 16, sw = 2 }: { d: string; size?: number; sw?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
/** the Copy sheet's collapse glyph (two chevrons pointing right) */
const I_COLLAPSE = "M6 6l6 6-6 6 M12 6l6 6-6 6";
/** the thumbs shown for the posts (the rest as "+k") */
const POSTS_SHOWN = 14;

/** the sheet's markup from its props (the golden renders it) */
export function RecreateSheetView({ phone, posts, skipped, chars, charId, onPick, price, priceError, state, onRun, onClose }: {
  phone: boolean;
  posts: readonly RecreatePost[];
  skipped: number;
  chars: readonly RecreateCharacter[] | null;
  charId: string | null;
  onPick: (id: string) => void;
  price: RecreatePrice;
  priceError: string | null;
  state: RunState;
  onRun: () => void;
  onClose: () => void;
}) {
  const ch = chars?.find((c) => c.id === charId) ?? null;
  const n = Math.min(RECREATE_MAX, posts.length);
  const noFace = !!ch && !ch.refs.face;
  const busy = state.kind === "busy";
  const canRun = !!ch && !noFace && n > 0 && !busy && price.total > 0;
  const title = RC_COPY.title(n);
  const thumb = (url: string | null) => (url ? thumbUrl(url, 200) : null);

  const body = (
    <>
      <div className="cs-sec" data-rc-posts>
        <span className="cs-lab">{RC_COPY.posts(n)}</span>
        <div className="rc-posts">
          {posts.slice(0, POSTS_SHOWN).map((p) => (
            <span key={p.id} className="th" title={p.handle}>
              {p.thumb && (
                // eslint-disable-next-line @next/next/no-img-element -- the post's own picture (a preview; never re-encoded)
                <img src={thumb(p.thumb) ?? ""} alt="" loading="lazy" decoding="async" onError={thumbFallback} />
              )}
            </span>
          ))}
          {posts.length > POSTS_SHOWN && <span className="more">+{(posts.length - POSTS_SHOWN).toLocaleString("en-US")}</span>}
        </div>
        {posts.length > RECREATE_MAX && <span className="cs-mhint" data-rc-over>{RC_COPY.overMax(posts.length)}</span>}
        {skipped > 0 && (
          <span className="cs-mhint" data-rc-skipped>
            {RC_COPY.skippedLine(skipped)}
          </span>
        )}
      </div>
      <div className="cs-sec">
        <span className="cs-lab">{RC_COPY.character}</span>
        {chars && chars.length === 0 ? (
          <span className="cs-mhint">{RC_COPY.noCharacters}</span>
        ) : (
          <div className="cs-chars" role="radiogroup" aria-label={RC_COPY.character}>
            {(chars ?? []).map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={c.id === charId} className={c.id === charId ? "on" : ""} onClick={() => onPick(c.id)} data-character={c.id} data-noface={c.refs.face ? undefined : ""}>
                {c.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumbUrl(c.avatar, 64)} alt="" onError={thumbFallback} />
                ) : (
                  <span className="av" />
                )}
                {phone ? shortName(c.name) : c.name}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="cs-sec" data-rc-refs>
        <span className="cs-lab">{RC_COPY.references}</span>
        {ch && (
          <div className="rc-refs">
            {RECREATE_ROLES.map((role) => {
              const pic = ch.refs[role];
              return (
                <span key={role} className={`rc-ref${pic ? "" : " off"}`} data-role={role} data-sent={pic ? "1" : "0"}>
                  <span className="th">
                    {pic && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbUrl(pic.url, 200)} alt="" onError={thumbFallback} />
                    )}
                  </span>
                  <span className="l">{pic ? RC_COPY.roles[role] : `${RC_COPY.roles[role]} · ${RC_COPY.notSent}`}</span>
                </span>
              );
            })}
          </div>
        )}
        <span className={`cs-mhint${noFace ? " rc-warn" : ""}`} data-rc-refs-line>
          {noFace && ch ? RC_COPY.noFaceFor(ch.name) : RC_COPY.refsLine}
        </span>
      </div>
      <div className="cs-sec">
        <span className="cs-lab">{RC_COPY.settings}</span>
        <div className="rc-fixed" data-rc-fixed>
          <span aria-disabled="true">
            {RC_COPY.steps} <b>{RECREATE_STEPS}</b>
          </span>
          <span aria-disabled="true">
            {RC_COPY.batch} <b>{RECREATE_BATCH}</b>
          </span>
        </div>
        <span className="cs-mhint">{RC_COPY.fixed}</span>
      </div>
      <div className="cs-sec note">
        <span className="cs-lab">{RC_COPY.prompt}</span>
        <span className="cs-mhint">{RC_COPY.promptLine}</span>
      </div>
    </>
  );

  const priced = n > 0 && price.total > 0;
  const foot = (
    <>
      {priced &&
        (phone ? (
          <span className="cs-pline" data-rc-price>
            {price.lines.map((l) => `${l.label.split(" · ")[0]} ${l.amount}`).join(" · ")} · {RC_COPY.estimated}
          </span>
        ) : (
          <>
            <div className="cs-total" data-rc-price>
              <span className="v">{price.totalText}</span>
              <span className="s">
                {RC_COPY.pictures(n)} · {RC_COPY.estimated}
              </span>
            </div>
            {price.lines.map((l) => (
              <div key={l.label} className="cs-line">
                <span className="l">{l.label}</span>
                <span className="v">{l.amount}</span>
              </div>
            ))}
          </>
        ))}
      {state.kind === "error" && (
        <div className="cs-over" data-refused>
          <span className="t">{state.words}</span>
        </div>
      )}
      <button type="button" className="cs-queue" aria-disabled={!canRun} onClick={canRun ? onRun : undefined} data-rc-run>
        {busy ? state.words : runLabelOf(n, price.totalText)}
      </button>
      <span className="cs-hint">{!priced && priceError ? priceError : !priced && ch && !noFace && n > 0 ? RC_COPY.pricing : RC_COPY.hint}</span>
    </>
  );

  if (phone) {
    return (
      <div className="cs-phone page" data-recreate-sheet>
        <button type="button" className="cs-scrim" aria-label={CS_COPY.collapse} onClick={onClose} />
        <section className="cs-psheet" aria-label={title}>
          <span className="grab" aria-hidden="true" />
          <div className="cs-phead">
            <div className="tx">
              <span className="t">{title}</span>
              <span className="s">{RC_COPY.sub}</span>
            </div>
            <button type="button" className="cancel" title={CS_COPY.collapseTip} onClick={onClose} data-collapse>
              {CS_COPY.collapse}
            </button>
          </div>
          <div className="cs-body">{body}</div>
          <div className="cs-foot">{foot}</div>
        </section>
      </div>
    );
  }
  return (
    <aside className="cs-sheet page" aria-label={title} data-recreate-sheet onClick={(e) => e.stopPropagation()}>
      <div className="cs-head">
        <button type="button" className="cs-x" aria-label={CS_COPY.collapse} title={CS_COPY.collapseTip} onClick={onClose} data-collapse="">
          <Svg d={I_COLLAPSE} size={14} />
        </button>
        <div className="tx">
          <span className="t">{title}</span>
          <span className="s">{RC_COPY.sub}</span>
        </div>
      </div>
      <div className="cs-body">{body}</div>
      <div className="cs-foot">{foot}</div>
    </aside>
  );
}
