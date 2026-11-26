"use client";

// The Studio (ST1, 2026-11-26 — Bartolic: "redesign studio to basically be playground but with easily selectable stuff
// from trending and our models"): the Playground's generator with the team's own things one tap away. The left side:
// the model, her (a character) and her reference pictures, the newest Trending reels, the pictures in order, one prompt
// sent exactly as typed (@ names a picture), the model's settings, the tries per press and Generate. The right side:
// the try on show and every Studio try below it. A Generate is the Playground's one-step run with the page stamped on
// it (src/lib/studio/play.ts), so its results show "Open in Studio" and open here again (?open=<run>).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { modelLabel } from "@/lib/blueprints";
import { buildInputs, characterPictures, shownSettings } from "@/lib/blueprints/model";
import { characterAvatar, fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { readModelInfo } from "@/lib/models/readInfo";
import type { FieldSpec, ModelInfoAnswer } from "@/lib/models/types";
import { posterUrlOf } from "@/lib/poster";
import { runShortId } from "@/lib/displayIds";
import {
  TRIES, kindOfUrl, newDraft, openedDraft, readDraft, stampOf, studioNoteOf, withPicture,
  type StudioDraft, type StudioPic, type StudioValue,
} from "@/lib/studio/play";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { WorkflowsApiError, getRun, runDefinition, type RunStartAnswer } from "@/lib/workflows/client";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { useAmbient } from "@/components/shell/Ambient";
import { openProviderKeyDialog } from "@/components/shell/KeyMeta";
import { toast } from "@/components/ui/feedback";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Icon, Menu, Seg, ago, clock, type MenuOption } from "@/components/blueprints/bits";
import ModelMenu from "@/components/blueprints/ModelMenu";
import PromptBox, { promptRefs } from "@/components/blueprints/PromptBox";
import { useTries } from "@/components/blueprints/useTries";
import PickSheet, { readTrendingReels, type PickTab, type ReelItem } from "./PickSheet";
import { useStudioRuns } from "./useStudioRuns";

const STORE_KEY = "studio-play:v1";
const WAN_PRIME = "alibaba/wan-3.0-prime/reference-to-video";
const TRENDING_ROW = 12;

function loadDraft(): StudioDraft {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    return raw ? readDraft(JSON.parse(raw)) : newDraft();
  } catch {
    return newDraft();
  }
}
function saveDraft(d: StudioDraft) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(d));
  } catch {
    // a private window or full storage: the page lives for this visit only
  }
}

/** a Wan 3.0 model → [its Prime id, its normal id] (the same task), else null */
const wanTwin = (id: string): [string, string] | null => {
  const m = /^alibaba\/wan-3\.0(?:-prime)?\/(.+)$/.exec(id);
  return m ? [`alibaba/wan-3.0-prime/${m[1]}`, `alibaba/wan-3.0/${m[1]}`] : null;
};

/** how many files the model takes and whether a video is one of them (its picture list, else its single file inputs) */
function takesOf(fields: readonly FieldSpec[]): { max: number | null; video: boolean; any: boolean } {
  const shown = fields.filter((f) => !f.hidden);
  const list = shown.find((f) => f.kind === "uploads" && f.accept !== "audio");
  if (list) return { max: list.maxItems ?? null, video: !!list.itemObject || list.accept === "video" || list.accept === "any", any: true };
  const singles = shown.filter((f) => f.kind === "upload" && f.accept !== "audio");
  return { max: singles.length, video: singles.some((f) => f.accept === "video" || f.accept === "any" || f.accept === undefined), any: singles.length > 0 };
}

const money = (usd: number) => `$${usd < 1 ? usd.toFixed(3).replace(/0$/, "") : usd.toFixed(2)}`;

function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

function Media({ url, kind, big }: { url: string; kind: "image" | "video"; big?: boolean }) {
  if (kind === "video")
    return big ? (
      <video key={url} src={url} poster={posterUrlOf(url) ?? undefined} loop playsInline autoPlay muted controls preload="auto" />
    ) : (
      <video src={`${url}#t=0.1`} poster={posterUrlOf(url) ?? undefined} muted playsInline preload="metadata" tabIndex={-1} />
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={big ? url : thumbUrl(url, 200)} onError={big ? undefined : thumbFallback} alt="" loading={big ? "eager" : "lazy"} />;
}

export default function StudioPlay() {
  const router = useRouter();
  const [draft, setDraftState] = useState<StudioDraft | null>(null);
  const setDraft = useCallback((f: (d: StudioDraft) => StudioDraft) => setDraftState((d) => (d ? f(d) : d)), []);
  const [characters, setCharacters] = useState<CharacterWithAssets[] | null>(null);
  const [info, setInfo] = useState<{ id: string; a: ModelInfoAnswer | null; err: string | null } | null>(null);
  const [estimate, setEstimate] = useState<number | null>(null);
  const [sending, setSending] = useState(0);
  const [sheet, setSheet] = useState<{ tab: PickTab; reel: ReelItem | null } | null>(null);
  const [trending, setTrending] = useState<{ key: string; reels: ReelItem[] } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const runs = useStudioRuns();
  const tries = useTries(useMemo(() => runs.tries.map((t) => t.id), [runs.tries]));

  // the page as left last time, or a try opened again (?open=<run>)
  useEffect(() => {
    const base = loadDraft();
    let open: string | null = null;
    let model: string | null = null;
    try {
      const q = new URLSearchParams(window.location.search);
      const id = (q.get("open") ?? "").trim();
      open = /^[0-9a-f-]{36}$/i.test(id) ? id.toLowerCase() : null;
      model = q.get("model");
    } catch {
      open = null;
    }
    queueMicrotask(() => setDraftState(base));
    if (!open) return;
    const runId = open;
    getRun(runId)
      .then((v) => {
        const d = openedDraft({ studio: v.studio, inputs: v.inputs, model, characterId: null }, base);
        if (!d) throw new Error("That try does not hold what was sent.");
        setDraftState(d);
        setSel(runId);
        toast({ kind: "ok", title: `Opened try ${runShortId(runId)}`, detail: "Its model, prompt, pictures and settings. Nothing is spent until you press Generate." });
      })
      .catch((e: unknown) => toast({ kind: "err", title: "Not opened", detail: e instanceof Error ? e.message : String(e) }))
      .finally(() => router.replace("/studio"));
  }, [router]);
  useEffect(() => {
    if (draft) saveDraft(draft);
  }, [draft]);

  useEffect(() => {
    fetchCharacters()
      .then(setCharacters)
      .catch(() => setCharacters([]));
  }, []);

  const modelId = draft?.model ?? null;
  useEffect(() => {
    if (!modelId) return;
    let live = true;
    readModelInfo(modelId)
      .then((a) => live && setInfo({ id: modelId, a, err: null }))
      .catch((e: unknown) => live && setInfo({ id: modelId, a: null, err: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [modelId]);
  const model = info && info.id === modelId ? info.a?.model ?? null : null;
  const infoErr = info && info.id === modelId ? info.err : null;

  const character = characters?.find((c) => c.id === draft?.characterId) ?? null;
  const agencyName = character?.agency_names?.[0] ?? null;
  const herPics = useMemo(() => characterPictures(character), [character]);

  // the Trending row: her reels when the agency gave her name to some, else the newest
  const trendKey = agencyName ?? "";
  useEffect(() => {
    let live = true;
    readTrendingReels(trendKey || null, TRENDING_ROW)
      .then(async (reels) => (reels.length || !trendKey ? reels : readTrendingReels(null, TRENDING_ROW)))
      .then((reels) => live && setTrending({ key: trendKey, reels }))
      .catch(() => live && setTrending({ key: trendKey, reels: [] }));
    return () => {
      live = false;
    };
  }, [trendKey]);
  const trendReels = trending && trending.key === trendKey ? trending.reels : null;

  const pics = useMemo(() => draft?.pictures ?? [], [draft?.pictures]);
  const settings = useMemo(() => (draft && model ? (draft.settings[model.id] ?? {}) : {}), [draft, model]);
  const takes = model ? takesOf(model.fields) : { max: null, video: false, any: true };
  const kind: "image" | "video" = model?.kind === "video" ? "video" : "image";
  const media = pics.map((p) => ({ url: p.url, kind: p.kind }));
  const built = model && draft ? buildInputs(model.fields, { prompt: draft.prompt, settings }, media, null) : null;

  // the price of one try, read again a moment after the inputs change (free)
  const builtKey = built?.ok && model ? JSON.stringify({ model: model.id, inputs: built.inputs }) : "";
  useEffect(() => {
    if (!builtKey) {
      queueMicrotask(() => setEstimate(null));
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/models/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: builtKey });
        const b = (await res.json().catch(() => null)) as { estimate?: { usd?: number } | null } | null;
        const usd = b?.estimate?.usd;
        setEstimate(typeof usd === "number" && usd > 0 ? usd : null);
      } catch {
        setEstimate(null);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [builtKey]);

  // ── pictures ──
  const has = useCallback((url: string) => pics.some((p) => p.url === url), [pics]);
  const full = (n = 1) => takes.max !== null && pics.length + n > takes.max;
  const togglePic = (pic: StudioPic) => {
    if (has(pic.url)) return setDraft((d) => ({ ...d, pictures: d.pictures.filter((p) => p.url !== pic.url) }));
    if (pic.kind === "video" && !takes.video) return toast({ kind: "err", title: `${model?.name ?? "This model"} takes pictures only` });
    setDraft((d) => {
      const next = withPicture(d.pictures, pic, takes.max);
      if (!next) {
        toast({ kind: "err", title: `${model?.name ?? "This model"} takes at most ${takes.max}` });
        return d;
      }
      return { ...d, pictures: next };
    });
  };
  const addFirst = (pic: StudioPic) =>
    setDraft((d) => {
      const next = withPicture(d.pictures, pic, takes.max, true);
      if (!next) {
        toast({ kind: "err", title: `${model?.name ?? "This model"} takes at most ${takes.max}`, detail: "Take a picture out first." });
        return d;
      }
      return { ...d, pictures: next };
    });
  const movePic = (i: number, by: -1 | 1) =>
    setDraft((d) => {
      const j = i + by;
      if (j < 0 || j >= d.pictures.length) return d;
      const p = [...d.pictures];
      [p[i], p[j]] = [p[j], p[i]];
      return { ...d, pictures: p };
    });

  const pickModel = (id: string) => setDraft((d) => ({ ...d, model: id }));
  const setSetting = (name: string, v: StudioValue) => setDraft((d) => ({ ...d, settings: { ...d.settings, [d.model]: { ...(d.settings[d.model] ?? {}), [name]: v } } }));

  // ── Generate: one run per try ──
  const generate = async () => {
    if (!draft || sending) return;
    if (!model) return toast({ kind: "err", title: infoErr ?? "The model is still loading." });
    const b = buildInputs(model.fields, { prompt: draft.prompt, settings }, media, null);
    if (!b.ok) return toast({ kind: "err", title: "Not sent", detail: b.error });
    const n = draft.tries;
    setSending(n);
    const stamp = stampOf(draft);
    for (let i = 0; i < n; i++) {
      const id = crypto.randomUUID();
      runs.add({ id, at: Date.now(), model: model.id });
      if (i === 0) setSel(id);
      try {
        const out = (await runDefinition({
          definition: modelDefinition(model, { advanced: true }),
          inputs: b.inputs,
          id,
          ...(draft.characterId ? { characterId: draft.characterId } : {}),
          note: studioNoteOf(model.name),
          stamp: { model: model.id, provider: "atlas" },
          studio: stamp as unknown as Record<string, unknown>,
        })) as RunStartAnswer;
        if (out.status === "failed" || out.status === "cancelled") {
          const e = (out.steps as { error?: string | null }[]).find((x) => typeof x.error === "string" && x.error)?.error;
          setErrs((m) => ({ ...m, [id]: e ?? "The run failed." }));
        }
      } catch (e) {
        if (e instanceof WorkflowsApiError && e.status === 428) openProviderKeyDialog("atlas");
        setErrs((m) => ({ ...m, [id]: e instanceof Error ? e.message : String(e) }));
        if (e instanceof WorkflowsApiError && e.status === 428) break;
      } finally {
        setSending((x) => Math.max(0, x - 1));
      }
    }
    setSending(0);
    tries.refresh();
  };
  // ⌘↵ generates from anywhere on the page
  const genRef = useRef(generate);
  useEffect(() => {
    genRef.current = generate;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        void genRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ── the try on show ──
  const list = runs.tries;
  const shown = list.find((t) => t.id === sel) ?? list[0] ?? null;
  const v = shown ? tries.byId[shown.id] : undefined;
  const shownErr = shown ? (errs[shown.id] ?? (v?.status === "failed" ? v.error : null)) : null;
  const working = list.some((t) => !errs[t.id] && tries.byId[t.id]?.status !== "done" && tries.byId[t.id]?.status !== "failed");
  const now = useNow(working);
  const shownNo = shown ? list.length - list.indexOf(shown) : 0;
  const shownUrl = v?.status === "done" ? v.url : null;
  useAmbient(shownUrl && v?.kind === "image" ? thumbUrl(shownUrl, 400) : pics[0] && pics[0].kind === "image" ? thumbUrl(pics[0].url, 400) : null);

  const useAsPicture = () => {
    if (!shownUrl || !shown) return;
    togglePic({ url: shownUrl, kind: kindOfUrl(shownUrl), label: `Try ${shownNo}`, from: modelLabel(shown.model) });
  };
  const makeVideo = () => {
    if (!shownUrl || !shown) return;
    setDraft((d) => ({ ...d, model: WAN_PRIME, pictures: [{ url: shownUrl, kind: "image" as const, label: `Try ${shownNo}`, from: modelLabel(shown.model) }, ...d.pictures.filter((p) => p.url !== shownUrl && p.kind === "image")].slice(0, 4) }));
    toast({ kind: "ok", title: "Wan 3.0 Prime, with this picture first", detail: "Write the video's prompt, then Generate." });
  };

  if (!draft) return <div className="bp st" />;

  const settingsShown = model ? shownSettings(model.fields) : [];
  const refs = promptRefs(pics, kind);
  const perTry = estimate;
  const total = perTry !== null ? perTry * draft.tries : null;
  const twin = wanTwin(draft.model);
  let imgN = 0;
  let vidN = 0;

  return (
    <div className="bp st">
      <header className="bp-bar st-bar">
        <span className="bp-glass" aria-hidden />
        <div className="bp-title">
          <span className="t">Studio</span>
        </div>
        <div className="st-model">
          <ModelMenu kind="any" value={draft.model} onPick={pickModel} />
        </div>
        <div className="bp-next">
          {twin ? (
            <Seg label="Wan 3.0 Prime or Wan 3.0" value={draft.model.includes("/wan-3.0-prime/") ? "prime" : "normal"} options={[{ value: "prime", label: "Prime" }, { value: "normal", label: "Normal" }]} onPick={(x) => pickModel(twin[x === "prime" ? 0 : 1])} />
          ) : null}
        </div>
      </header>
      <div className="bp-body">
        <aside className="bp-side">
          <span className="bp-glass side" aria-hidden />
          <div className="bp-scroll">
            {infoErr ? <div className="bp-err">{infoErr}</div> : null}
            {model?.unsupported ? <div className="bp-err">This model cannot run here: {model.unsupported}</div> : null}
            <section className="bp-sec">
              <div className="hd">
                <span className="l">Character</span>
                <span className="c">a tap adds her picture</span>
                {draft.characterId ? (
                  <button type="button" className="lnk" onClick={() => setDraft((d) => ({ ...d, characterId: null }))}>
                    Nobody
                  </button>
                ) : null}
              </div>
              {characters === null ? (
                <div className="bp-chars">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="bp-char skel">
                      <span className="rs-skel" />
                    </span>
                  ))}
                </div>
              ) : (
                <div className="bp-chars">
                  {characters.map((c) => {
                    const av = characterAvatar(c);
                    const on = draft.characterId === c.id;
                    return (
                      <button key={c.id} type="button" className={`bp-char${on ? " on" : ""}`} onClick={() => setDraft((d) => ({ ...d, characterId: on ? null : c.id }))} aria-pressed={on}>
                        <span className="av">{av ? <img src={thumbUrl(av, 64)} onError={thumbFallback} alt="" /> : null}</span>
                        <span className="nm">{c.name}</span>
                        {on ? <span className="ck">{Icon.check(11)}</span> : null}
                      </button>
                    );
                  })}
                </div>
              )}
              {character ? (
                herPics.length ? (
                  <div className="st-row">
                    {herPics.map((p) => {
                      const on = has(p.url);
                      return (
                        <button key={p.url} type="button" className={`st-qt${on ? " on" : ""}`} onClick={() => togglePic({ url: p.url, kind: kindOfUrl(p.url), label: p.label, from: character.name })} aria-pressed={on} title={`${p.label}${on ? " · in" : ""}`}>
                          <span className="m">
                            <Media url={p.url} kind={kindOfUrl(p.url)} />
                            <span className={`ck${on ? " on" : ""}`}>{on ? Icon.check(10) : Icon.plus(10)}</span>
                          </span>
                          <span className="nm">{p.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="bp-note">{character.name} has no reference pictures yet (Characters › {character.name}).</div>
                )
              ) : null}
            </section>
            <section className="bp-sec">
              <div className="hd">
                <span className="l">From Trending</span>
                <span className="c">{agencyName && trendReels?.length ? `for ${agencyName}` : "newest"}</span>
                <button type="button" className="lnk" onClick={() => setSheet({ tab: "trending", reel: null })}>
                  Browse all
                </button>
              </div>
              <div className="st-row">
                {trendReels === null
                  ? Array.from({ length: 6 }, (_, i) => (
                      <span key={i} className="st-qt reel">
                        <span className="m">
                          <span className="rs-skel" />
                        </span>
                      </span>
                    ))
                  : trendReels.map((r) => (
                      <button key={r.id} type="button" className="st-qt reel" onClick={() => setSheet({ tab: "trending", reel: r })} title={`@${r.handle} — pick a frame`}>
                        <span className="m">{r.poster ? <img src={r.poster} alt="" loading="lazy" /> : null}</span>
                        <span className="nm">@{r.handle}</span>
                      </button>
                    ))}
                {trendReels && !trendReels.length ? <div className="bp-note">No reels in Trending yet.</div> : null}
              </div>
            </section>
            <section className="bp-sec">
              <div className="hd">
                <span className="l">Pictures</span>
                <span className="c">
                  {pics.length}
                  {takes.max !== null ? ` of ${takes.max}` : ""} · sent in this order
                </span>
                {pics.length ? (
                  <button type="button" className="lnk" onClick={() => setDraft((d) => ({ ...d, pictures: [] }))}>
                    Clear
                  </button>
                ) : null}
              </div>
              <div className="bp-pics">
                {pics.map((p, i) => {
                  const vid = p.kind === "video";
                  const num = vid ? `Video ${++vidN}` : String(++imgN);
                  return (
                    <div key={p.url} className="bp-pic st-pic" title={`${p.label} · ${p.from}`}>
                      <span className="th">
                        <Media url={p.url} kind={p.kind} />
                        <span className="n">{num}</span>
                      </span>
                      <span className="nm">{p.label || p.from}</span>
                      <button type="button" className="rm" onClick={() => togglePic(p)} aria-label={`Remove ${p.label}`}>
                        {Icon.x(9)}
                      </button>
                      {pics.length > 1 ? (
                        <span className="mv">
                          <button type="button" onClick={() => movePic(i, -1)} disabled={i === 0} aria-label="Earlier">
                            ‹
                          </button>
                          <button type="button" onClick={() => movePic(i, 1)} disabled={i === pics.length - 1} aria-label="Later">
                            ›
                          </button>
                        </span>
                      ) : null}
                    </div>
                  );
                })}
                {!full() && takes.any ? (
                  <div className="bp-pic add">
                    <button type="button" className="th" onClick={() => setSheet({ tab: "trending", reel: null })} aria-label="Add a picture">
                      {Icon.plus(18)}
                    </button>
                    <span className="nm">Add</span>
                  </div>
                ) : null}
              </div>
              {!takes.any && model ? <div className="bp-note">{model.name} takes no pictures: the prompt only.</div> : null}
              {built && !built.ok && pics.length && draft.prompt.trim() ? <div className="bp-err">{built.error}</div> : null}
            </section>
            <section className="bp-sec">
              <div className="hd">
                <span className="l">Prompt</span>
                <span className="c">sent exactly as typed{refs.length ? " · @ names a picture" : ""}</span>
              </div>
              <PromptBox value={draft.prompt} onChange={(x) => setDraft((d) => ({ ...d, prompt: x }))} refs={refs} rows={8} />
            </section>
            {settingsShown.length ? (
              <section className="bp-sec">
                <div className="hd">
                  <span className="l">Settings</span>
                </div>
                <div className="bp-rows">
                  {settingsShown.map((f) => {
                    const cur = String(settings[f.name] ?? (f.default as string | number | undefined) ?? "");
                    const opts: MenuOption[] = (f.options ?? []).map((o) => ({ value: String(o.value), label: o.label }));
                    const label = f.label || f.name;
                    const set = (x: string) => setSetting(f.name, x);
                    return (
                      <div key={f.name} className="bp-row">
                        <span className="lb">
                          <span className="l">{label.charAt(0).toUpperCase() + label.slice(1)}</span>
                        </span>
                        {opts.length <= 3 && opts.every((o) => o.label.length <= 8) ? <Seg label={label} value={cur} options={opts} onPick={set} /> : <Menu label={label} value={cur} options={opts} onPick={set} />}
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </div>
          <div className="bp-foot st-foot">
            <span className="st-tries">
              <span className="l">Tries</span>
              <Seg label="Tries per press" value={String(draft.tries)} options={TRIES.map((n) => ({ value: String(n), label: String(n) }))} onPick={(x) => setDraft((d) => ({ ...d, tries: Number(x) }))} />
            </span>
            <span className="sp" />
            <button type="button" className="bp-gen" onClick={() => void generate()} disabled={!model || sending > 0} title={perTry !== null ? `≈ ${money(perTry)} a try, on your Atlas key` : "On your Atlas key"}>
              {Icon.spark(14)}
              {sending > 0 ? "Sending…" : "Generate"}
              {total !== null ? <span className="pr">{money(total)}</span> : null}
              <span className="k">⌘↵</span>
            </button>
          </div>
        </aside>
        <main className={`bp-main${list.length ? "" : " empty"}`}>
          <div className="bp-out">
            <div className="hd">
              {shown ? (
                <>
                  <b>Try {shownNo}</b>
                  <span className="st">
                    {modelLabel(shown.model)} · {shownErr ? "failed" : v?.status === "done" ? ago(shown.at, now) : `generating · ${clock(Math.max(0, now - shown.at) / 1000)}`}
                  </span>
                  <span className="sp" />
                  {shownUrl ? (
                    <a className="bp-hbtn" href={shownUrl} target="_blank" rel="noreferrer">
                      {Icon.open(12)} Original
                    </a>
                  ) : null}
                </>
              ) : (
                <>
                  <b>Output</b>
                  <span className="st">No tries yet</span>
                </>
              )}
            </div>
            <div className="stage">
              {!shown ? (
                <div className="bp-emptyout">
                  <span className="ic">{kind === "video" ? Icon.film(26) : Icon.image(26)}</span>
                  <b>Nothing generated yet</b>
                  <span>Pick a model, tap her pictures or a Trending reel, write the prompt, then Generate. Every try stays below.</span>
                </div>
              ) : shownUrl && v ? (
                <span className={`bp-media${v.kind === "video" ? " vid" : ""}`}>
                  <Media url={shownUrl} kind={v.kind} big />
                </span>
              ) : (
                <div className={`bp-media wait${shownErr ? " bad" : ""}`}>
                  {shownErr ? (
                    <span className="fail">
                      <b>Failed</b>
                      <span>{shownErr}</span>
                    </span>
                  ) : (
                    <>
                      <span className="rs-skel" />
                      <span className="word">
                        Generating <span className="num">{clock(Math.max(0, now - shown.at) / 1000)}</span>
                      </span>
                      <span className="bar">
                        <ProgressBar pct={null} sweep label="Generating" />
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
            {shownUrl && v ? (
              <div className="ft st-next">
                <span className="m">Next</span>
                <button type="button" className="bp-hbtn" onClick={useAsPicture}>
                  {has(shownUrl) ? (
                    <>
                      {Icon.check(12)} In the pictures
                    </>
                  ) : (
                    <>
                      {Icon.plus(12)} Use as a picture
                    </>
                  )}
                </button>
                {v.kind === "image" ? (
                  <button type="button" className="bp-hbtn" onClick={makeVideo}>
                    {Icon.film(13)} Make a video with Wan 3.0 Prime
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
          {list.length ? (
            <div className="bp-runs">
              <div className="hd">
                <b>Your tries</b>
                <span className="m">{list.length}</span>
                <span className="sp" />
                <Link className="lnk" href="/history">
                  All in History
                </Link>
              </div>
              <div className="bp-strip">
                {list.map((t, i) => {
                  const tv = tries.byId[t.id];
                  const err = errs[t.id] ?? (tv?.status === "failed" ? tv.error : null);
                  const state = err ? "failed" : tv?.status === "done" && tv.url ? "done" : "working";
                  return (
                    <button key={t.id} type="button" className={`bp-try ${state}${shown && t.id === shown.id ? " on" : ""}`} onClick={() => setSel(t.id)} title={`Try ${list.length - i} · ${modelLabel(t.model)}`}>
                      {state === "done" ? <Media url={tv!.url!} kind={tv!.kind} /> : state === "working" ? <span className="rs-skel" /> : <span className="x">Failed</span>}
                      <span className="no">{list.length - i}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </main>
      </div>
      {sheet ? (
        <PickSheet
          start={sheet.tab}
          reel={sheet.reel}
          characters={characters}
          characterId={draft.characterId}
          agencyName={agencyName}
          takesVideo={takes.video}
          has={has}
          onToggle={togglePic}
          onAdd={addFirst}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </div>
  );
}
