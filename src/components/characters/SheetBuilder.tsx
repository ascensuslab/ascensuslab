"use client";

// SB1 (2026-12-13, Adam — OWNER ONLY, local branch feat/sheet-builder): the character page's Sheet builder. Mounted by
// CharacterPage only when the layout's gate says so (AccountInfo.sheet); every call below is gated again by its route
// (/api/characters/sheet answers 404 to anyone else). The method and the steps: src/lib/sheetBuilder/plan.ts.
//   · her identity card (her face, and an optional look line) — kept with her (settings.sheet), the prompt's fixed part
//   · the steps in the method's order: status (empty / validated / candidate), the picture it is made from and its refs
//   · Generate: the price first (POST /api/models/estimate on the exact inputs), then Confirm = ONE run through POST
//     /api/workflows/run-definition, read back from /api/workflows/runs/<id> until it ends — never more than the click
//   · Mirror from X: the free flip of the validated twin
//   · a candidate sits next to what it was made from: Accept (the slot replace — the old picture goes to the Trash) or
//     Reject (then Generate again)

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CharacterWithAssets } from "@/lib/characters";
import { apiCall } from "@/lib/apiCall";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { toast } from "@/components/ui/feedback";
import {
  CARD_FACE_MAX, CARD_FACE_MIN, CARD_LOOK_MAX, SHEET_MODEL_NAME, imageKeysOf, stepOf, stepViews,
  type SheetState, type StepKey, type StepView,
} from "@/lib/sheetBuilder/plan";

const ROUTE = "/api/characters/sheet";
const POLL_MS = 5000;
const ENDED = new Set(["done", "failed", "cancelled"]);

type Prepared = {
  body: { id: string } & Record<string, unknown>;
  estimate: { model: string; inputs: Record<string, unknown> };
  prompt: string;
  images: { key: StepKey; url: string }[];
};
type Quote = { step: StepKey; prepared: Prepared; price: string | null; errors: string[] | null };
type EstimateAnswer = { ok: boolean; estimate?: { usd: number; text?: string; quoted?: boolean; estimated?: boolean }; errors?: string[] };

const usd = (n: number) => `$${n < 1 ? n.toFixed(4).replace(/0+$/, "").replace(/\.$/, "") : n.toFixed(2)}`;

export default function SheetBuilder({ c, phone, onChanged }: { c: CharacterWithAssets; phone: boolean; onChanged: () => void }) {
  const [state, setState] = useState<SheetState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<StepKey | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [draft, setDraft] = useState<{ face: string; look: string } | null>(null);
  const [savingCard, setSavingCard] = useState(false);
  const post = useCallback(<T,>(op: string, step: StepKey, more: Record<string, unknown> = {}) =>
    apiCall<T>("POST", ROUTE, { characterId: c.id, op, step, ...more }, "sheet builder"), [c.id]);

  useEffect(() => {
    let live = true;
    apiCall<{ state: SheetState }>("GET", `${ROUTE}?characterId=${encodeURIComponent(c.id)}`, undefined, "sheet builder")
      .then((r) => live && setState(r.state))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [c.id]);

  const views = useMemo(() => (state ? stepViews(c.assets, state) : []), [c.assets, state]);

  // the runs still making a candidate: read each until it ends, then the server settles it (one timer for all)
  const making = useMemo(() => views.filter((v) => v.candidate?.kind === "run" && v.candidate.state === "making" && v.candidate.runId).map((v) => [v.step.key, v.candidate?.runId as string] as const), [views]);
  const makingKey = making.map(([k, id]) => `${k}:${id}`).join("|");
  const settling = useRef(false);
  useEffect(() => {
    if (!making.length) return;
    let live = true;
    const tick = async () => {
      if (settling.current) return;
      settling.current = true;
      try {
        for (const [key, runId] of making) {
          const run = await apiCall<{ status?: string }>("GET", `/api/workflows/runs/${runId}`, undefined, "run").catch(() => null);
          // ended → the server reads it and settles the candidate (a failed read waits for the next tick)
          if (run?.status && ENDED.has(run.status)) {
            const r = await post<{ state: SheetState }>("settle", key).catch(() => null);
            if (live && r) setState(r.state);
          }
        }
      } finally {
        settling.current = false;
      }
    };
    const t = setInterval(() => void tick(), POLL_MS);
    void tick();
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [makingKey]); // eslint-disable-line react-hooks/exhaustive-deps -- the list is keyed by makingKey

  const fail = (title: string, e: unknown) => toast({ kind: "err", title, detail: e instanceof Error ? e.message : String(e) });

  // Generate → the price (nothing runs yet)
  const ask = async (v: StepView) => {
    setBusy(v.step.key);
    try {
      const prepared = await post<Prepared>("prepare", v.step.key);
      let price: string | null = null;
      let errors: string[] | null = null;
      try {
        const est = await apiCall<EstimateAnswer>("POST", "/api/models/estimate", prepared.estimate, "estimate");
        if (est.estimate) price = `${est.estimate.estimated && !est.estimate.quoted ? "≈ " : ""}${usd(est.estimate.usd)}${est.estimate.quoted ? " · quoted on your key" : ""}`;
        if (!est.ok) errors = est.errors?.length ? est.errors : ["The inputs were refused."];
      } catch (e) {
        errors = [e instanceof Error ? e.message : String(e)];
      }
      setQuote({ step: v.step.key, prepared, price, errors });
    } catch (e) {
      fail("Not ready", e);
    } finally {
      setBusy(null);
    }
  };

  // Confirm → ONE run: the candidate is recorded first (so the run is never lost), then the run starts
  const confirm = async (q: Quote) => {
    setBusy(q.step);
    setQuote(null);
    try {
      const pending = await post<{ state: SheetState }>("pending", q.step, { runId: q.prepared.body.id });
      setState(pending.state);
      try {
        await apiCall("POST", "/api/workflows/run-definition", q.prepared.body, "run");
        toast({ kind: "ok", title: `${stepOf(q.step)?.title ?? q.step}: generating`, detail: "The candidate appears here when it is ready." });
      } catch (e) {
        // refused before anything ran (a key missing, the inputs) — the candidate goes
        const back = await post<{ state: SheetState }>("reject", q.step).catch(() => null);
        if (back) setState(back.state);
        fail("Not started", e);
      }
    } catch (e) {
      fail("Not started", e);
    } finally {
      setBusy(null);
    }
  };

  const act = async (op: "mirror" | "accept" | "reject", v: StepView) => {
    setBusy(v.step.key);
    try {
      const r = await post<{ state: SheetState; replaced?: string | null; placed?: string | null }>(op, v.step.key);
      setState(r.state);
      if (op === "accept") {
        onChanged();
        toast({
          kind: "ok",
          title: `${v.step.title}: accepted`,
          detail: r.placed === "extras" && v.step.slot !== null ? "The slot changed in between: the picture went to Extras." : r.replaced ? "The picture it replaced is in the Trash." : undefined,
        });
      }
    } catch (e) {
      fail(op === "mirror" ? "Not mirrored" : op === "accept" ? "Not accepted" : "Not rejected", e);
    } finally {
      setBusy(null);
    }
  };

  const card = draft ?? state?.card ?? { face: "", look: "" };
  const cardDirty = !!draft && !!state && (draft.face.trim() !== state.card.face || draft.look.trim() !== state.card.look);
  const saveCard = async () => {
    if (!draft) return;
    setSavingCard(true);
    try {
      const r = await apiCall<{ state: SheetState }>("PATCH", ROUTE, { characterId: c.id, card: draft }, "sheet builder");
      setState(r.state);
      setDraft(null);
      toast({ kind: "ok", title: "Identity card saved" });
    } catch (e) {
      fail("Not saved", e);
    } finally {
      setSavingCard(false);
    }
  };

  if (error) {
    return (
      <section className="ch-sec ch-sb" aria-label="Sheet builder">
        <div className="ch-sech"><span className="t">Sheet builder</span><span className="s">{error}</span></div>
      </section>
    );
  }
  if (!state) return null;

  return (
    <section className={phone ? "ch-sec ch-sb phone" : "ch-sec ch-sb"} aria-label="Sheet builder" data-testid="sheet-builder">
      <div className="ch-sech">
        <span className="t">Sheet builder</span>
        <span className="s">Owner only · each step edits the nearest validated picture with {SHEET_MODEL_NAME} at 4K · nothing runs without your Confirm</span>
      </div>

      <div className="ch-sbcard">
        <label className="l" htmlFor="sb-face">Identity card · her face <span className="faint">(the same words in every prompt: face shape, eyes, brows, nose, lips, skin, look)</span></label>
        <textarea
          id="sb-face"
          className="ch-field ta"
          rows={phone ? 6 : 4}
          maxLength={CARD_FACE_MAX}
          value={card.face}
          placeholder="e.g. a soft oval face with full rounded cheeks and a gently tapered, softly rounded chin; large almond-shaped dark-brown eyes …"
          spellCheck={false}
          onChange={(e) => setDraft({ ...card, face: e.target.value })}
        />
        <label className="l" htmlFor="sb-look">Look line <span className="faint">(optional: hair, outfit, what never changes — e.g. no tattoos, no jewellery)</span></label>
        <textarea
          id="sb-look"
          className="ch-field ta"
          rows={2}
          maxLength={CARD_LOOK_MAX}
          value={card.look}
          spellCheck={false}
          onChange={(e) => setDraft({ ...card, look: e.target.value })}
        />
        <div className="ch-sbrow-actions">
          <span className="faint">{card.face.trim().length < CARD_FACE_MIN ? `Generate needs her face in at least ${CARD_FACE_MIN} characters.` : ""}</span>
          <span className="sp" />
          {cardDirty && (
            <>
              <button type="button" className="ch-libadd" disabled={savingCard} onClick={() => setDraft(null)}>Put it back</button>
              <button type="button" className="ch-libadd on" disabled={savingCard} onClick={() => void saveCard()}>{savingCard ? "Saving…" : "Save"}</button>
            </>
          )}
        </div>
      </div>

      <ol className="ch-sblist">
        {views.map((v) => (
          <StepRow
            key={v.step.key}
            v={v}
            busy={busy === v.step.key}
            anyBusy={busy !== null}
            quote={quote?.step === v.step.key ? quote : null}
            onGenerate={() => void ask(v)}
            onConfirm={(q) => void confirm(q)}
            onCancel={() => setQuote(null)}
            onMirror={() => void act("mirror", v)}
            onAccept={() => void act("accept", v)}
            onReject={() => void act("reject", v)}
          />
        ))}
      </ol>
      <p className="ch-sbnote faint">Not in this version: the face-similarity check, automatic retries, the templates and the 360° video.</p>
    </section>
  );
}

function Thumb({ url, label }: { url: string; label: string }) {
  return (
    <a className="ch-sbthumb" href={url} target="_blank" rel="noreferrer" title={`${label} — open the original`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- our storage's resized preview, as every reference tile */}
      <img src={thumbUrl(url, 200)} alt={label} loading="lazy" onError={thumbFallback} />
      <span>{label}</span>
    </a>
  );
}

const STATUS_WORDS: Record<StepView["status"], string> = { empty: "Empty", validated: "Validated", candidate: "Candidate" };

function StepRow({ v, busy, anyBusy, quote, onGenerate, onConfirm, onCancel, onMirror, onAccept, onReject }: {
  v: StepView; busy: boolean; anyBusy: boolean; quote: Quote | null;
  onGenerate: () => void; onConfirm: (q: Quote) => void; onCancel: () => void; onMirror: () => void; onAccept: () => void; onReject: () => void;
}) {
  const { step, candidate } = v;
  const plan = step.start
    ? "Starts from scratch or an upload: put it in the sheet above."
    : step.source
      ? `Edits ${stepOf(step.source)?.title ?? step.source} · refs ${imageKeysOf(step).slice(1).map((k) => stepOf(k)?.title ?? k).join(", ") || "none"}`
      : step.mirrorOf
        ? `Mirror of ${stepOf(step.mirrorOf)?.title ?? step.mirrorOf}`
        : "";
  const mirrorTitle = step.mirrorOf ? stepOf(step.mirrorOf)?.title ?? step.mirrorOf : "";
  return (
    <li className={`ch-sbstep ${v.status}`} data-step={step.key}>
      <div className="ch-sbhead">
        <b>{step.title}</b>
        <span className={`ch-sbchip ${v.status}`}>{candidate?.state === "making" ? "Making…" : candidate?.state === "failed" ? "Failed" : STATUS_WORDS[v.status]}</span>
        <span className="faint">{plan}</span>
      </div>
      <div className="ch-sbbody">
        {v.picture ? <Thumb url={v.picture.url} label="Validated" /> : null}
        {candidate?.url ? <Thumb url={candidate.url} label={candidate.kind === "mirror" ? `Mirror of ${stepOf(candidate.from)?.title ?? candidate.from}` : "Candidate"} /> : null}
        <div className="ch-sbacts">
          {candidate ? (
            <>
              {candidate.state === "failed" && <span className="ch-sberr">{candidate.error ?? "The run failed."}</span>}
              {candidate.state === "made" && (
                <button type="button" className="ch-libadd on" disabled={anyBusy} onClick={onAccept}>
                  {busy ? "Working…" : v.picture ? "Accept (replace)" : "Accept"}
                </button>
              )}
              {candidate.state === "making" ? (
                <button type="button" className="ch-libadd" disabled={anyBusy} title="Stop waiting for this run here (the run itself goes on; its picture stays in History)" onClick={onReject}>Stop waiting</button>
              ) : (
                <button type="button" className="ch-libadd" disabled={anyBusy} onClick={onReject}>{candidate.state === "failed" ? "Clear" : "Reject"}</button>
              )}
            </>
          ) : quote ? (
            <>
              <span className="ch-sbprice">{SHEET_MODEL_NAME} · 4K · {quote.price ?? "price unknown"}</span>
              {quote.errors && <span className="ch-sberr">{quote.errors.join(" · ")}</span>}
              <button type="button" className="ch-libadd on" disabled={anyBusy || !!quote.errors} onClick={() => onConfirm(quote)}>Confirm{quote.price ? ` · ${quote.price}` : ""}</button>
              <button type="button" className="ch-libadd" disabled={anyBusy} onClick={onCancel}>Cancel</button>
            </>
          ) : (
            <>
              {step.generate && (
                <button type="button" className="ch-libadd" disabled={anyBusy || !!v.blocked} title={v.blocked ?? "Shows the price first; nothing runs until Confirm"} onClick={onGenerate}>
                  {busy ? "Pricing…" : v.picture ? "Generate again" : "Generate"}
                </button>
              )}
              {step.mirrorOf && (
                <button type="button" className="ch-libadd" disabled={anyBusy || !v.mirrorFrom} title={v.mirrorFrom ? "Free: the validated picture flipped left ↔ right" : `Validate ${mirrorTitle} first`} onClick={onMirror}>
                  {busy && !step.generate ? "Mirroring…" : `Mirror from ${mirrorTitle} · free`}
                </button>
              )}
              {step.generate && v.blocked && <span className="faint">{v.blocked}</span>}
            </>
          )}
        </div>
      </div>
      {quote && (
        <details className="ch-sbprompt">
          <summary>The prompt and its {quote.prepared.images.length} pictures</summary>
          <p>{quote.prepared.images.map((im, i) => `@Image${i + 1} = ${stepOf(im.key)?.title ?? im.key}`).join(" · ")}</p>
          <p>{quote.prepared.prompt}</p>
        </details>
      )}
    </li>
  );
}
