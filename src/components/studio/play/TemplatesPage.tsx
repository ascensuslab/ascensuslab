"use client";

// The Studio's templates and what each one made (ST2b, 2026-11-26 — Bartolic: "need the option to rename templates, and
// also 'see the library' based on these prompts"). /studio/templates: the templates on the left (each with how many
// tries it made; a deleted one stays while its tries exist), the picked one on the right: its name (Rename, Delete,
// "Use in Studio"), its prompt word for word, and every try made from it, newest first, as a grid. A tap opens the try
// big in THE lightbox (← → through the grid), with Open in Studio. ?t=<id> picks one.
// ST2d (2026-11-27 — Bartolic: "it should be visible what kind of references were used for each of the images … I like
// both, just add a feature to switch between them"): the lightbox lists the try's references under "Made from", and a
// Grid / List switch (remembered in this browser) shows the tries as rows with their references beside each, failed
// tries too. A reference opens big in the lightbox, ← → through that try's references.
// TE1 (2026-11-29, Adam): each template shows the video engines it was written for (none = any engine), and the picked
// one's "Engine" chips change them.
// TE2 (2026-11-29, Adam): each template shows its Studio (Image / Video, templateKind.ts; a kind-less one = both) before
// its engines; the picked one's "Studio" chips set it, and its "Engine" chips are that Studio's families.
// CS1 (2026-11-30): the meta prompts (Image Studio's Character swap, step 3) are listed in their own "Meta prompts"
// section; a meta prompt's tries are the Character swap tries whose prompt Neon wrote with it (the stamp's combo), and it
// has no Studio or Engine chips (it is Image Studio's, for the combo).

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { STUDIO_PATH, picNumbers, readStudioStamp, readTemplateRef, ratioOf, stampSent, templateTries, type StampCombo, type StudioPic, type StudioTemplate, type StudioTemplateRef } from "@/lib/studio/play";
import { modelLabel } from "@/lib/blueprints";
import { runShortId } from "@/lib/displayIds";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { posterUrlOf } from "@/lib/poster";
import { STUDIO_OPEN } from "@/components/studio/fromRow";
import { useTries } from "@/components/blueprints/useTries";
import { Icon } from "@/components/blueprints/bits";
import { toast } from "@/components/ui/feedback";
import Lightbox from "@/components/lightbox/Lightbox";
import type { LbItem, LbSource } from "@/components/lightbox/lightboxModel";
import { useTemplates } from "./useTemplates";
import { useMediaSize } from "./useMediaSize";
import { Media } from "./shared";
import { characterAvatar, fetchCharacters } from "@/lib/characters";
import { engineChoicesFor, KIND_LABEL, templateKindOf } from "@/lib/studio/templateKind";
import { EngineChips, EngineTags, pencil, tagsOf, TagAvatar, TagChips, TagList, type TagCharacter } from "./TemplatePicker";
import { usePushedStrip } from "@/components/shell/phoneSlots";
import { useIsPhone } from "@/lib/useIsPhone";

/** a Studio try: its template when one was picked, and its prompt (ST2c: a try with no template whose prompt is a
 *  template's word for word counts for that template too — templateTries) */
type StudioRun = { id: string; at: number; model: string; template: StudioTemplateRef | null; prompt: string; edited: boolean; pictures: StudioPic[]; combo: StampCombo | null };
/** a try made from a template; `same` = no template was picked, the prompt is the template's word for word; `meta` = the
 *  template is the meta prompt Neon wrote the try's prompt with (CS1) */
type TplTry = StudioRun & { template: StudioTemplateRef; same: boolean; meta: boolean };
const MAX_TRIES = 1000;

type Row = { id: string; created_at: string; studio: { model?: unknown; template?: unknown; prompt?: unknown; edited?: unknown } | null };
async function readStudioRuns(): Promise<StudioRun[]> {
  const { data, error } = await createClient()
    .from("workflow_runs")
    .select("id, created_at, studio:params->studio")
    .eq("params->>source", "studio")
    .not("params->studio", "is", null)
    .is("parent_run_id", null)
    .order("created_at", { ascending: false })
    .limit(MAX_TRIES);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Row[]).map((r) => {
    const stamp = readStudioStamp(r.studio);
    return {
      id: r.id,
      at: Date.parse(r.created_at) || 0,
      model: typeof r.studio?.model === "string" ? r.studio.model : "",
      template: readTemplateRef(r.studio?.template),
      prompt: typeof r.studio?.prompt === "string" ? r.studio.prompt : "",
      edited: r.studio?.edited === true,
      // CS1: a Character swap try's references as its model got them (the depth map first)
      pictures: stamp ? stampSent(stamp).pictures : [],
      combo: stamp?.combo ?? null,
    };
  });
}

const firstLine = (s: string) => s.split("\n").find((l) => l.trim())?.trim() ?? "";
const madeAt = (at: number) => new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const fileTypeOf = (url: string, kind: "image" | "video") => (url.split("?")[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toUpperCase() || (kind === "video" ? "MP4" : "PNG");

/** Grid (the tiles) or List (a row per try, its references beside it) — this browser's choice */
type View = "grid" | "list";
const VIEW_KEY = "studio.templates.view";
function readView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

/** a try's references as the lightbox's "Made from" rows: its number as the Studio's tile shows it, then its name */
function sourcesOf(pics: readonly StudioPic[]): LbSource[] {
  const nums = picNumbers(pics);
  return pics.map((p, i) => ({ label: `${nums[i]} · ${p.label || p.from || "Reference"}`, meta: p.from, thumb: p.url, video: p.kind === "video", url: p.url }));
}

function Thumb({ url, kind }: { url: string; kind: "image" | "video" }) {
  if (kind === "video") return <video src={`${url}#t=0.1`} poster={posterUrlOf(url) ?? undefined} muted playsInline preload="metadata" tabIndex={-1} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(url, 400)} onError={thumbFallback} alt="" loading="lazy" />;
}

export default function TemplatesPage() {
  const router = useRouter();
  const templates = useTemplates();
  const [studioRuns, setRuns] = useState<StudioRun[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [ren, setRen] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lb, setLb] = useState<string | null>(null);
  const [view, setView] = useState<View>("grid");
  /** a reference opened big: the try it belongs to, and the reference */
  const [ref, setRef] = useState<{ run: string; url: string } | null>(null);
  /** ST2c: the characters templates can be tagged with, and the list's character filter (null = all) */
  const [chars, setChars] = useState<TagCharacter[]>([]);
  const [only, setOnly] = useState<string | null>(null);
  /** DS1: on the phone the strip is a pushed one (back to the Studio · Templates · how many) and the page's own title row
   *  hides (play.css), so the name shows once — not "Image Studio" over "Templates" */
  const phone = useIsPhone();
  const nSaved = templates.list === null ? null : templates.list.length;
  const pushed = useMemo(() => ({ title: "Templates", back: "/studio", meta: nSaved === null ? undefined : `${nSaved} saved`, tab: true }), [nSaved]);
  usePushedStrip(phone ? pushed : null);

  useEffect(() => {
    let live = true;
    readStudioRuns()
      .then((t) => live && setRuns(t))
      .catch(() => live && setRuns([]));
    queueMicrotask(() => setView(readView()));
    fetchCharacters()
      .then((l) => live && setChars(l.map((c) => ({ id: c.id, name: c.name, avatar: characterAvatar(c) }))))
      .catch(() => undefined);
    try {
      const t = new URLSearchParams(window.location.search).get("t");
      if (t && /^[0-9a-f-]{36}$/i.test(t)) queueMicrotask(() => setPick(t.toLowerCase()));
    } catch {
      /* no address */
    }
    return () => {
      live = false;
    };
  }, []);

  // the prompt templates' tries, then (CS1) the meta prompts' — a Character swap try under the meta prompt it was written with
  const all: TplTry[] | null = useMemo(() => {
    if (!studioRuns) return null;
    const list = templates.list ?? [];
    const prompts = templateTries(studioRuns, list.filter((t) => t.kind !== "meta")).map((t) => ({ ...t, meta: false }));
    const metaRuns = studioRuns.flatMap((r) => (r.combo ? [{ ...r, template: r.combo.metaTemplate, prompt: r.combo.meta, edited: false }] : []));
    const metas = templateTries(metaRuns, list.filter((t) => t.kind === "meta")).map((t) => ({ ...t, meta: true }));
    return [...prompts, ...metas];
  }, [studioRuns, templates.list]);
  // the rows: every saved template, then a deleted one whose tries are still here (its name as stamped)
  const rows = useMemo(() => {
    const n = new Map<string, number>();
    for (const t of all ?? []) n.set(t.template.id, (n.get(t.template.id) ?? 0) + 1);
    const saved = (templates.list ?? []).map((t) => ({ id: t.id, name: t.name, prompt: t.prompt as string | null, characters: t.characters, engines: t.engines, kind: templateKindOf(t), n: n.get(t.id) ?? 0, gone: false }));
    const gone: typeof saved = [];
    for (const t of all ?? []) {
      if (saved.some((s) => s.id === t.template.id) || gone.some((g) => g.id === t.template.id)) continue;
      gone.push({ id: t.template.id, name: t.template.name, prompt: null, characters: [], engines: [] as string[], kind: t.meta ? "meta" : null, n: n.get(t.template.id) ?? 0, gone: true });
    }
    // CS1: the prompt templates first, the meta prompts after them (their own section)
    const out = [...saved, ...gone];
    return [...out.filter((r) => r.kind !== "meta"), ...out.filter((r) => r.kind === "meta")];
  }, [templates.list, all]);
  // the filter keeps the ones tagged with her (a filter on a character no template has any more = all)
  const tagged = useMemo(() => chars.filter((c) => (templates.list ?? []).some((t) => t.characters.includes(c.id))), [chars, templates.list]);
  const shown = only && tagged.some((c) => c.id === only) ? rows.filter((r) => r.characters.includes(only)) : rows;
  const cur = shown.find((r) => r.id === pick) ?? shown[0] ?? null;
  const tries = useMemo(() => (cur ? (all ?? []).filter((t) => t.template.id === cur.id) : []), [all, cur]);
  const views = useTries(useMemo(() => tries.map((t) => t.id), [tries]));
  const done = tries.filter((t) => views.byId[t.id]?.status === "done" && views.byId[t.id]?.url);
  const sizes = useMediaSize(useMemo(() => done.map((t) => ({ url: views.byId[t.id]!.url!, kind: views.byId[t.id]!.kind })), [done, views.byId]));

  const lbItems = useMemo<LbItem[]>(
    () =>
      done.map((t) => {
        const v = views.byId[t.id]!;
        const s = sizes.get(v.url!);
        return {
          key: t.id,
          url: v.url!,
          video: v.kind === "video",
          ar: s ? s.w / s.h : v.kind === "video" ? 9 / 16 : 3 / 4,
          ratio: s ? ratioOf(s.w, s.h) : "",
          id: runShortId(t.id),
          name: modelLabel(t.model),
          sub: `${t.meta ? "Meta prompt · " : ""}${t.template.name}${t.edited ? " · edited" : t.same ? " · same prompt" : ""}`,
          seconds: s?.seconds ?? 0,
          sources: sourcesOf(t.pictures),
          info: [
            { label: t.meta ? "Meta prompt" : "Template", value: `${t.template.name}${t.edited ? " (edited)" : t.same ? ` (same ${t.meta ? "meta prompt" : "prompt"}, no template picked)` : ""}` },
            { label: "Model", value: modelLabel(t.model) },
            { label: "Made", value: madeAt(t.at) },
          ],
          file: { type: fileTypeOf(v.url!, v.kind), bytes: null },
          link: null,
          studio: { href: `/studio?open=${t.id}`, hint: STUDIO_OPEN.hint, label: STUDIO_OPEN.label },
          thumb: v.url!,
        };
      }),
    // sizes: the shared map, read again on each render the reads cause
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [done, views.byId, sizes.size],
  );

  // the open reference's try: its references, ← → through them in the order they were sent
  const refPics = useMemo(() => (ref ? (tries.find((t) => t.id === ref.run)?.pictures ?? []) : []), [ref, tries]);
  const refSizes = useMediaSize(refPics);
  const refItems = useMemo<LbItem[]>(() => {
    const nums = picNumbers(refPics);
    return refPics.map((p, i) => {
      const s = refSizes.get(p.url);
      return {
        key: p.url,
        url: p.url,
        video: p.kind === "video",
        ar: s ? s.w / s.h : p.kind === "video" ? 9 / 16 : 3 / 4,
        ratio: s ? ratioOf(s.w, s.h) : "",
        id: `Reference ${nums[i]}`,
        name: p.label || p.from,
        sub: p.from,
        seconds: s?.seconds ?? 0,
        sources: [],
        info: [{ label: "From", value: p.from || "—" }],
        file: { type: fileTypeOf(p.url, p.kind), bytes: null },
        link: null,
        thumb: p.url,
      };
    });
    // refSizes: the shared map, read again on each render the reads cause
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refPics, refSizes, refSizes.size]);
  const pickView = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* not kept */
    }
  };

  const run = async (f: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  const saved: StudioTemplate | undefined = cur && !cur.gone ? templates.list?.find((t) => t.id === cur.id) : undefined;
  const savedKind = saved ? templateKindOf(saved) : null;
  const choose = (id: string) => {
    setPick(id);
    setRen(null);
    setSure(false);
    router.replace(`/studio/templates?t=${id}`, { scroll: false });
  };

  /** a try's tile: its picture or video (a tap opens it big), else Failed or a placeholder while it runs; `small` = a List row's */
  const tile = (t: TplTry, small = false) => {
    const v = views.byId[t.id];
    const state = v?.status === "done" && v.url ? "done" : v?.status === "failed" ? "failed" : "working";
    return (
      <button
        key={t.id}
        type="button"
        className={`st-tplstile ${state}${small ? " sm" : ""}`}
        disabled={state !== "done"}
        onClick={() => setLb(t.id)}
        title={`${modelLabel(t.model)} · ${madeAt(t.at)}${t.edited ? " · prompt edited" : ""}`}
      >
        {state === "done" ? <Thumb url={v!.url!} kind={v!.kind} /> : state === "working" ? <span className="rs-skel" /> : <span className="x">Failed</span>}
        {small ? null : (
          <span className="cap">
            {modelLabel(t.model)}
            {t.edited ? <em>edited</em> : null}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="bp st st-tpls">
      <header className="st-tplshd">
        <Link href="/studio" className="lnk st-back">
          ← Studio
        </Link>
        <b>Templates</b>
        <span className="m">{templates.list === null ? "…" : `${templates.list.length} saved`}</span>
      </header>
      <div className="st-tplsbody">
        <nav className="st-tplslist" aria-label="Templates">
          {templates.list === null || all === null ? <div className="bp-mnone">Loading…</div> : null}
          {templates.list !== null && all !== null && !rows.length ? (
            <div className="st-tplsnone">
              <b>No templates yet</b>
              <span>In the Studio, write a prompt, open Template above it and tap “Save this prompt as a template”.</span>
            </div>
          ) : null}
          {tagged.length ? (
            <div className="st-tplsfilter" role="group" aria-label="Show the templates of">
              <button type="button" className={!only || !tagged.some((c) => c.id === only) ? "on" : undefined} onClick={() => setOnly(null)}>
                All
              </button>
              {tagged.map((c) => (
                <button key={c.id} type="button" className={only === c.id ? "on" : undefined} aria-pressed={only === c.id} onClick={() => setOnly(only === c.id ? null : c.id)}>
                  <TagAvatar c={c} />
                  {c.name}
                </button>
              ))}
            </div>
          ) : null}
          <div className="st-tplsrows">
            {shown.map((r, i) => (
              <Fragment key={r.id}>
              {/* CS1: the meta prompts' own section (headers only once there are some) */}
              {shown.some((x) => x.kind === "meta") && (i === 0 || (r.kind === "meta") !== (shown[i - 1].kind === "meta")) ? (
                <div className="st-tplsgrp">{r.kind === "meta" ? "Meta prompts" : "Prompt templates"}</div>
              ) : null}
              <button type="button" className={`st-tplsrow${cur?.id === r.id ? " on" : ""}${r.gone ? " gone" : ""}`} aria-current={cur?.id === r.id} onClick={() => choose(r.id)}>
                <span className="tx">
                  <span className="n">{r.name}</span>
                  <span className="s">
                    {r.gone ? null : (
                      <span className="st-tags st-kindtag" title={r.kind ? `${KIND_LABEL[r.kind]} Studio` : "Both Studios list it"}>
                        <span className="t">{r.kind ? KIND_LABEL[r.kind] : "Image + Video"}</span>
                      </span>
                    )}
                    <EngineTags kind={r.kind ?? "video"} keys={r.engines} />
                    <TagList tags={tagsOf(r.characters, chars)} />
                    {r.gone ? "deleted · its tries are kept" : firstLine(r.prompt ?? "")}
                  </span>
                </span>
                <span className="c">{r.n}</span>
              </button>
              </Fragment>
            ))}
          </div>
        </nav>
        <main className="st-tplsmain">
          {cur ? (
            <>
              <div className="st-tplstop">
                {ren !== null && saved ? (
                  <form
                    className="st-tplname"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run(async () => {
                        const t = await templates.save({ id: saved.id, name: ren, prompt: saved.prompt });
                        setRen(null);
                        toast({ kind: "ok", title: `Renamed “${t.name}”` });
                      });
                    }}
                  >
                    <input autoFocus value={ren} maxLength={80} onChange={(e) => setRen(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setRen(null)} aria-label="New name" />
                    <button type="submit" className="ok" disabled={busy || !ren.trim() || ren.trim() === saved.name}>
                      Rename
                    </button>
                    <button type="button" onClick={() => setRen(null)}>
                      Cancel
                    </button>
                  </form>
                ) : (
                  <h1>{cur.name}</h1>
                )}
                <span className="m">
                  {cur.n} {cur.n === 1 ? "try" : "tries"}
                  {cur.gone ? " · deleted" : ""}
                </span>
                <span className="sp" />
                {saved && ren === null ? (
                  <>
                    <button type="button" className="bp-hbtn" onClick={() => (setSure(false), setRen(saved.name))}>
                      {pencil(12)} Rename
                    </button>
                    {sure ? (
                      <span className="st-tplsure in">
                        <span className="v">Delete it?</span>
                        <button
                          type="button"
                          className="bp-hbtn bad"
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              await templates.remove(saved.id);
                              setSure(false);
                              toast({ kind: "ok", title: `Template “${saved.name}” deleted`, detail: "Its tries are kept here and in History." });
                            })
                          }
                        >
                          Delete
                        </button>
                        <button type="button" className="bp-hbtn" onClick={() => setSure(false)}>
                          Keep
                        </button>
                      </span>
                    ) : (
                      <button type="button" className="bp-hbtn" onClick={() => setSure(true)}>
                        {Icon.x(12)} Delete
                      </button>
                    )}
                    <Link className="bp-hbtn st-use" href={`${savedKind === "meta" ? STUDIO_PATH.image : savedKind ? STUDIO_PATH[savedKind] : "/studio"}?template=${saved.id}`}>
                      Use in Studio {Icon.arrow(12)}
                    </Link>
                  </>
                ) : null}
              </div>
              {saved && chars.length ? (
                <div className="st-tplstags">
                  <span className="l">For</span>
                  <TagChips
                    characters={chars}
                    value={saved.characters}
                    disabled={busy}
                    onChange={(v) =>
                      void run(async () => {
                        await templates.save({ id: saved.id, name: saved.name, prompt: saved.prompt, characters: v });
                      })
                    }
                  />
                  {!saved.characters.length ? <span className="m">any character · tap a name to tag it</span> : null}
                </div>
              ) : null}
              {saved && savedKind === "meta" ? (
                <div className="st-tplstags">
                  <span className="l">Studio</span>
                  <span className="m">Image Studio · Character swap, step 3 (Meta prompt): Neon reads the picture to reproduce with it</span>
                </div>
              ) : saved ? (
                <div className="st-tplstags">
                  <span className="l">Studio</span>
                  <div className="st-tplchips" role="group" aria-label="Studio">
                    {(["image", "video"] as const).map((k) => {
                      const on = savedKind === k;
                      return (
                        <button
                          key={k}
                          type="button"
                          className={on ? "on" : undefined}
                          aria-pressed={on}
                          disabled={busy}
                          // a new Studio = new families: its engine tags start empty
                          onClick={() =>
                            void run(async () => {
                              await templates.save({ id: saved.id, name: saved.name, prompt: saved.prompt, kind: on ? null : k, engines: [] });
                            })
                          }
                        >
                          {KIND_LABEL[k]}
                          {on ? Icon.check(10) : null}
                        </button>
                      );
                    })}
                  </div>
                  {!savedKind ? <span className="m">both Studios list it · tap one to keep it there</span> : null}
                </div>
              ) : null}
              {saved && savedKind && savedKind !== "meta" ? (
                <div className="st-tplstags">
                  <span className="l">Engine</span>
                  <EngineChips
                    kind={savedKind}
                    choices={engineChoicesFor(savedKind, ...saved.engines)}
                    value={saved.engines}
                    disabled={busy}
                    onChange={(v) =>
                      void run(async () => {
                        await templates.save({ id: saved.id, name: saved.name, prompt: saved.prompt, engines: v, kind: savedKind });
                      })
                    }
                  />
                  {!saved.engines.length ? <span className="m">any engine · {KIND_LABEL[savedKind]} Studio shows it with every engine</span> : null}
                </div>
              ) : null}
              {cur.prompt !== null ? <pre className="st-tplsprompt">{cur.prompt}</pre> : null}
              {!tries.length ? (
                <div className="st-tplsnone">
                  <b>Nothing made with it yet</b>
                  <span>{cur.kind === "meta" ? "Character swap tries whose prompt Neon wrote with this meta prompt show here." : "Tries generated in the Studio with this template show here."}</span>
                </div>
              ) : (
                <>
                  <div className="st-tplsview">
                    <span className="l">Tries</span>
                    <span className="bp-seg" role="group" aria-label="Show the tries as">
                      <button type="button" className={view === "grid" ? "on" : undefined} aria-pressed={view === "grid"} onClick={() => pickView("grid")}>
                        Grid
                      </button>
                      <button type="button" className={view === "list" ? "on" : undefined} aria-pressed={view === "list"} onClick={() => pickView("list")}>
                        List
                      </button>
                    </span>
                  </div>
                  {view === "grid" ? (
                    <div className="st-tplsgrid">{tries.map((t) => tile(t))}</div>
                  ) : (
                    <div className="st-tplslines">
                      {tries.map((t) => {
                        const nums = picNumbers(t.pictures);
                        const failed = views.byId[t.id]?.status === "failed";
                        return (
                          <div key={t.id} className="st-tplsline">
                            {tile(t, true)}
                            <div className="tx">
                              <div className="hd">
                                <b>{modelLabel(t.model)}</b>
                                <span className="m">
                                  {madeAt(t.at)}
                                  {t.edited ? " · prompt edited" : t.same ? " · same prompt" : ""}
                                </span>
                                {failed ? <span className="bad">Failed</span> : null}
                              </div>
                              <span className="l">References · {t.pictures.length}</span>
                              {t.pictures.length ? (
                                <div className="st-tplsrefs">
                                  {t.pictures.map((p, i) => (
                                    <div key={p.url} className="bp-pic st-pic" title={`${p.label} · ${p.from}`}>
                                      <button type="button" className="th st-big" onClick={() => setRef({ run: t.id, url: p.url })} aria-label={`See ${p.label || "it"} bigger`} title="See it bigger">
                                        <Media url={p.url} kind={p.kind} />
                                        <span className="n">{nums[i]}</span>
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="m">None sent with this try.</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </>
          ) : null}
        </main>
      </div>
      <Lightbox items={lbItems} openKey={lb} onOpen={setLb} />
      <Lightbox items={refItems} openKey={ref?.url ?? null} onOpen={(url) => setRef((r) => (r && url ? { run: r.run, url } : null))} />
    </div>
  );
}
