"use client";

// One generating step: the settings on the left (model, pictures in order, the outfit when the step takes one, the
// prompt, the model's few settings) with one Generate button; the tries on the right, newest first, each with
// "Use this". A Generate is a one-step run on the Playground's path (runDefinition + modelDefinition).

import { useEffect, useMemo, useRef, useState } from "react";
import { DAILY_MODELS, modelLabel, type Blueprint, type BlueprintStep } from "@/lib/blueprints";
import {
  REF_VIDEO_MAX_S, buildInputs, characterPictures, resolveRef, shownSettings,
  type ResolveCtx, type RunState, type RunStep,
} from "@/lib/blueprints/model";
import type { CharacterWithAssets } from "@/lib/characters";
import { cachedFetch } from "@/lib/clientCache";
import type { ModelInfoAnswer } from "@/lib/models/types";
import { posterUrlOf } from "@/lib/poster";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { uploadFile } from "@/lib/uploadClient";
import { fetchWardrobe, type WardrobeItem } from "@/lib/wardrobe";
import { WorkflowsApiError, runDefinition, type RunStartAnswer } from "@/lib/workflows/client";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { openProviderKeyDialog } from "@/components/shell/KeyMeta";
import { toast } from "@/components/ui/feedback";
import type { ModelEstimateAnswer } from "@/components/models/modelsView";
import type { TryView } from "./useTries";

const INFO_TTL = 10 * 60_000;
const readInfo = (id: string) =>
  cachedFetch(
    `models:info:${id}`,
    async () => {
      const res = await fetch(`/api/models/info?model=${encodeURIComponent(id)}`, { cache: "no-store" });
      const b = (await res.json().catch(() => null)) as (ModelInfoAnswer & { error?: string }) | null;
      if (!res.ok || !b?.model) throw new Error(res.status === 404 ? "This model is not in the app's model list yet." : (b?.error ?? `HTTP ${res.status}`));
      return b;
    },
    { ttlMs: INFO_TTL },
  );

type Props = {
  bp: Blueprint;
  step: BlueprintStep;
  run: RunState;
  setRun: (f: (r: RunState) => RunState) => void;
  character: CharacterWithAssets | null;
  tries: Record<string, TryView>;
  refreshTries: () => void;
  chosenUrl: (key: string) => string | null;
};

function Media({ url, kind, big }: { url: string; kind: "image" | "video"; big?: boolean }) {
  if (kind === "video") return <video src={url} poster={posterUrlOf(url) ?? undefined} muted loop playsInline autoPlay={!big} controls={big} preload="metadata" />;
  return <img src={big ? url : thumbUrl(url, 400)} onError={thumbFallback} alt="" loading="lazy" />;
}

export default function StepPanel({ bp, step, run, setRun, character, tries, refreshTries, chosenUrl }: Props) {
  const s = run.steps[step.key];
  const patch = (p: Partial<RunStep>) => setRun((r) => ({ ...r, steps: { ...r.steps, [step.key]: { ...r.steps[step.key], ...p } } }));
  const [info, setInfo] = useState<ModelInfoAnswer | null>(null);
  const [infoErr, setInfoErr] = useState<string | null>(null);
  const [sending, setSending] = useState(0);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [view, setView] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [estimate, setEstimate] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setInfo(null);
    setInfoErr(null);
    readInfo(s.model)
      .then((b) => live && setInfo(b))
      .catch((e: unknown) => live && setInfoErr(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [s.model]);

  const ctx: ResolveCtx = { bp, run, stepKey: step.key, character, chosenUrl };
  const resolved = s.pictures.map((p) => ({ ...p, r: resolveRef(p.ref, ctx) }));
  const media = resolved.filter((p) => p.on && p.r.url).map((p) => ({ url: p.r.url as string, kind: p.r.url ? (p.r as { kind: "image" | "video" }).kind : "image" }));
  const missing = resolved.find((p) => p.on && !p.r.url);
  const reelLong = !!run.reel && run.reel.seconds > REF_VIDEO_MAX_S;
  const reelSeconds = run.reel ? Math.min(run.reel.seconds, REF_VIDEO_MAX_S) : null;
  const built = info ? buildInputs(info.model.fields, s, media, reelSeconds) : null;

  // the price, read again a moment after the inputs change
  const builtKey = built?.ok ? JSON.stringify(built.inputs) : "";
  useEffect(() => {
    if (!builtKey || !info) return setEstimate(null);
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/models/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: info.model.id, inputs: JSON.parse(builtKey) }) });
        const b = (await res.json().catch(() => null)) as ModelEstimateAnswer | null;
        const usd = b?.estimate?.usd;
        setEstimate(typeof usd === "number" && usd > 0 ? `≈ $${usd < 1 ? usd.toFixed(3).replace(/0$/, "") : usd.toFixed(2)}` : null);
      } catch {
        setEstimate(null);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [builtKey, info]);

  const generate = async () => {
    if (!info) return toast({ kind: "err", title: infoErr ?? "The model is still loading." });
    if (missing) return toast({ kind: "err", title: `${missing.r.label}: ${"missing" in missing.r ? missing.r.missing : ""}` });
    if (!run.characterId) return toast({ kind: "err", title: "Pick a character on the Reel tab." });
    setSending((n) => n + 1);
    try {
      let files = media;
      // the reel as a reference video: at most 15 s — a longer one goes in as its first 15 s (cut once, kept)
      if (run.reel && reelLong && files.some((m) => m.url === run.reel!.url)) {
        let cut = run.reelCut;
        if (!cut) {
          const res = await fetch("/api/video/trim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: run.reel.url, start: 0, seconds: REF_VIDEO_MAX_S }) });
          const b = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
          if (!res.ok || !b?.url) throw new Error(`The reel could not be cut to 15 s: ${b?.error ?? `HTTP ${res.status}`}`);
          cut = b.url;
          const c = cut;
          setRun((r) => ({ ...r, reelCut: c }));
        }
        files = files.map((m) => (m.url === run.reel!.url ? { url: cut!, kind: "video" as const } : m));
      }
      const inputs = buildInputs(info.model.fields, s, files, reelSeconds);
      if (!inputs.ok) throw new Error(inputs.error);
      const id = crypto.randomUUID();
      patch({ tries: [{ id, at: Date.now(), model: info.model.id }, ...s.tries] });
      try {
        const out = (await runDefinition({
          definition: modelDefinition(info.model, { advanced: true }),
          inputs: inputs.inputs,
          id,
          characterId: run.characterId,
          note: `Blueprint · ${bp.name} · ${step.label}`,
          stamp: { model: info.model.id, provider: "atlas" },
        })) as RunStartAnswer;
        if (out.status === "failed" || out.status === "cancelled") {
          const e = (out.steps as { error?: string | null }[]).find((x) => typeof x.error === "string" && x.error)?.error;
          setErrs((m) => ({ ...m, [id]: e ?? "The run failed." }));
        }
        refreshTries();
      } catch (e) {
        if (e instanceof WorkflowsApiError && e.status === 428) openProviderKeyDialog("atlas");
        setErrs((m) => ({ ...m, [id]: e instanceof Error ? e.message : String(e) }));
      }
    } catch (e) {
      toast({ kind: "err", title: "Not sent", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setSending((n) => n - 1);
    }
  };

  const models = useMemo(() => {
    const list = DAILY_MODELS[step.kind];
    return [step.model, s.model, ...list.map((m) => m.id)].filter((id, i, a) => a.indexOf(id) === i);
  }, [step.kind, step.model, s.model]);
  const settingsShown = info ? shownSettings(info.model.fields) : [];
  let imgN = 0;
  let vidN = 0;
  const viewed = view ? tries[view] : null;

  return (
    <div className="bp-body">
      <aside className="bp-side">
        <div className="bp-scroll">
          <div className="bp-step-hd">
            <div className="t">{step.label}</div>
            <div className="bp-note">{step.hint}</div>
          </div>
          <section className="bp-field">
            <div className="l">Model</div>
            <select className="bp-sel wide" value={s.model} onChange={(e) => patch({ model: e.target.value })} aria-label="Model">
              {models.map((id) => (
                <option key={id} value={id}>
                  {modelLabel(id)}
                  {id === step.model ? " (blueprint)" : ""}
                </option>
              ))}
            </select>
            {infoErr ? <div className="bp-err">{infoErr}</div> : null}
          </section>
          <section className="bp-field">
            <div className="l">
              Pictures <span className="c">in this order: image 1, image 2, …</span>
            </div>
            <div className="bp-pics">
              {resolved.map((p, i) => {
                const vid = p.r.url && "kind" in p.r && p.r.kind === "video";
                const num = p.on && p.r.url ? (vid ? `V${++vidN}` : String(++imgN)) : "";
                return (
                  <div key={`${p.ref}-${i}`} className={`bp-pic${p.on ? "" : " off"}${p.r.url ? "" : " miss"}`}>
                    <button type="button" className="th" onClick={() => patch({ pictures: s.pictures.map((x, k) => (k === i ? { ...x, on: !x.on } : x)) })} title={p.on ? "Untick" : "Tick"}>
                      {p.r.url ? vid ? <video src={p.r.url} poster={posterUrlOf(p.r.url) ?? undefined} muted playsInline preload="metadata" /> : <img src={thumbUrl(p.r.url, 200)} onError={thumbFallback} alt="" /> : <span className="none">?</span>}
                      <span className={`tick${p.on ? " on" : ""}`}>{p.on ? "✓" : ""}</span>
                      {num ? <span className="n">{num}</span> : null}
                    </button>
                    <span className="nm" title={"missing" in p.r ? p.r.missing : p.r.label}>
                      {p.r.label}
                    </span>
                    {p.ref.startsWith("url:") ? (
                      <button type="button" className="rm" onClick={() => patch({ pictures: s.pictures.filter((_, k) => k !== i) })} aria-label="Remove">
                        ×
                      </button>
                    ) : null}
                  </div>
                );
              })}
              <button type="button" className="bp-pic add" onClick={() => setAdding(true)}>
                <span className="th">+</span>
                <span className="nm">Add</span>
              </button>
            </div>
            {missing ? <div className="bp-err">{"missing" in missing.r ? missing.r.missing : ""}</div> : null}
            {reelLong && media.some((m) => m.kind === "video") ? <div className="bp-note">The reel is {Math.round(run.reel!.seconds)} s; its first 15 s go in.</div> : null}
          </section>
          {step.outfit ? <OutfitPicker run={run} setRun={setRun} /> : null}
          <section className="bp-field">
            <div className="l">
              Prompt
              {s.prompt !== step.prompt ? (
                <button type="button" className="lnk" onClick={() => patch({ prompt: step.prompt })}>
                  Reset to blueprint
                </button>
              ) : null}
            </div>
            <textarea className="bp-prompt" value={s.prompt} onChange={(e) => patch({ prompt: e.target.value })} rows={12} spellCheck={false} />
          </section>
          {settingsShown.length ? (
            <section className="bp-field">
              <div className="l">Settings</div>
              <div className="bp-sets">
                {settingsShown.map((f) => {
                  const v = s.settings[f.name] ?? (f.default as string | number | undefined) ?? "";
                  return (
                    <label key={f.name} className="bp-set">
                      <span>{f.label || f.name}</span>
                      <select className="bp-sel" value={String(v)} onChange={(e) => patch({ settings: { ...s.settings, [f.name]: e.target.value } })}>
                        {f.name === "duration" ? <option value="reel">Reel length{reelSeconds ? ` (${Math.round(reelSeconds)} s)` : ""}</option> : null}
                        {(f.options ?? []).map((o) => (
                          <option key={String(o.value)} value={String(o.value)}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>
        <div className="bp-foot">
          <span className="est">{estimate ?? ""}</span>
          <span className="sp" />
          <button type="button" className="bp-gen" onClick={() => void generate()} disabled={!info || sending > 0}>
            {sending > 0 ? "Sending…" : "Generate"}
          </button>
        </div>
      </aside>
      <main className="bp-main">
        {!s.tries.length ? (
          <div className="bp-empty">
            Nothing generated in this step yet.
            <br />
            Check the pictures and the prompt, then press Generate.
          </div>
        ) : (
          <div className="bp-grid">
            {s.tries.map((t) => {
              const v = tries[t.id];
              const err = errs[t.id] ?? (v?.status === "failed" ? v.error : null);
              const on = s.chosen === t.id;
              return (
                <div key={t.id} className={`bp-card${on ? " on" : ""}${step.kind === "video" ? " vid" : ""}`}>
                  {v?.status === "done" && v.url ? (
                    <button type="button" className="m" onClick={() => setView(t.id)} aria-label="Open">
                      <Media url={v.url} kind={v.kind} />
                    </button>
                  ) : (
                    <div className={`m wait${err ? " bad" : ""}`}>{err ? <span className="err">{err}</span> : <span className="spin">Generating…</span>}</div>
                  )}
                  <div className="foot">
                    <span className="cap">{modelLabel(t.model)}</span>
                    {v?.status === "done" ? (
                      on ? (
                        <span className="use">In use</span>
                      ) : (
                        <button type="button" className="bp-btn sm" onClick={() => patch({ chosen: t.id, skipped: false })}>
                          Use this
                        </button>
                      )
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
      {viewed?.url ? (
        <div className="bp-ov" onClick={() => setView(null)} role="dialog" aria-modal="true">
          <div className="bp-viewer" onClick={(e) => e.stopPropagation()}>
            <Media url={viewed.url} kind={viewed.kind} big />
            <div className="row">
              <a className="bp-btn ghost" href={viewed.url} target="_blank" rel="noreferrer">
                Open original
              </a>
              <span className="sp" />
              <button type="button" className="bp-btn ghost" onClick={() => setView(null)}>
                Close
              </button>
              {s.chosen === viewed.id ? (
                <span className="use">In use</span>
              ) : (
                <button type="button" className="bp-btn" onClick={() => (patch({ chosen: viewed.id, skipped: false }), setView(null))}>
                  Use this
                </button>
              )}
            </div>
          </div>
        </div>
      ) : null}
      {adding ? (
        <AddSheet
          character={character}
          run={run}
          tries={tries}
          onPick={(url) => {
            patch({ pictures: [...s.pictures, { ref: `url:${url}`, on: true }] });
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </div>
  );
}

/** the Outfit step's outfit: her outfits in the Library ("clean" folders first), picked by hand */
function OutfitPicker({ run, setRun }: { run: RunState; setRun: (f: (r: RunState) => RunState) => void }) {
  const [items, setItems] = useState<WardrobeItem[] | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    fetchWardrobe("outfit")
      .then(setItems)
      .catch(() => setItems([]));
  }, []);
  const cid = run.characterId;
  const list = useMemo(() => {
    if (!items) return [];
    const hers = items.filter((it) => !!cid && (it.characters ?? []).includes(cid));
    const pick = all || !hers.length ? items : hers;
    const rank = (it: WardrobeItem) => (cid && (it.paths?.[cid] ?? "").startsWith("clean") ? 0 : 1);
    return [...pick].sort((a, b) => rank(a) - rank(b) || a.folder.localeCompare(b.folder) || a.sort - b.sort);
  }, [items, all, cid]);
  return (
    <section className="bp-field">
      <div className="l">
        Outfit
        <button type="button" className="lnk" onClick={() => setAll((x) => !x)}>
          {all ? "Only hers" : "All outfits"}
        </button>
      </div>
      {items === null ? <div className="bp-note">Loading…</div> : null}
      {items && !list.length ? <div className="bp-note">No outfits in the Library yet.</div> : null}
      <div className="bp-outfits">
        {list.map((it) => (
          <button
            key={it.id}
            type="button"
            className={`bp-out${run.outfit?.id === it.id ? " on" : ""}`}
            onClick={() => setRun((r) => ({ ...r, outfit: { id: it.id, url: it.url } }))}
            title={it.description ?? it.name ?? ""}
          >
            <img src={thumbUrl(it.url, 200)} onError={thumbFallback} alt="" loading="lazy" />
          </button>
        ))}
      </div>
    </section>
  );
}

/** "+ Add": one of her pictures, a frame or a result of this run, or an upload */
function AddSheet({ character, run, tries, onPick, onClose }: {
  character: CharacterWithAssets | null;
  run: RunState;
  tries: Record<string, TryView>;
  onPick: (url: string) => void;
  onClose: () => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const hers = characterPictures(character);
  const made = Object.values(run.steps)
    .flatMap((s) => s.tries)
    .map((t) => tries[t.id])
    .filter((t): t is TryView => !!t && t.status === "done" && !!t.url);
  const upload = async (f: File) => {
    setBusy(true);
    try {
      onPick(await uploadFile(f));
    } catch (e) {
      toast({ kind: "err", title: "Upload failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  const tile = (url: string, label: string, kind: "image" | "video" = "image") => (
    <button key={url} type="button" className="bp-addt" onClick={() => onPick(url)} title={label}>
      {kind === "video" ? <video src={url} poster={posterUrlOf(url) ?? undefined} muted playsInline preload="metadata" /> : <img src={thumbUrl(url, 200)} onError={thumbFallback} alt="" loading="lazy" />}
      <span className="nm">{label}</span>
    </button>
  );
  return (
    <div className="bp-ov" onClick={onClose} role="dialog" aria-modal="true">
      <div className="bp-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="hd">
          <span className="t">Add a picture</span>
          <span className="sp" />
          <button type="button" className="bp-btn" disabled={busy} onClick={() => file.current?.click()}>
            {busy ? "Uploading…" : "Upload"}
          </button>
          <button type="button" className="bp-btn ghost" onClick={onClose}>
            Close
          </button>
          <input ref={file} type="file" accept="image/*,video/mp4,video/quicktime" hidden onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
        </div>
        <div className="bd">
          {made.length || run.frames.length ? (
            <>
              <div className="l">From this reel</div>
              <div className="bp-addg">
                {run.frames.map((f) => tile(f.url, "Frame"))}
                {made.map((t) => tile(t.url!, "Result", t.kind))}
              </div>
            </>
          ) : null}
          <div className="l">{character ? `${character.name}'s pictures` : "Her pictures"}</div>
          {!hers.length ? <div className="bp-note">{character ? "No pictures yet." : "Pick a character on the Reel tab."}</div> : null}
          <div className="bp-addg">{hers.map((p) => tile(p.url, p.label))}</div>
        </div>
      </div>
    </div>
  );
}
