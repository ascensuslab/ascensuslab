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
// TPR1 (2026-12-06, Adam): "Edit prompt" rewrites the picked template's text in place (sent with `rewrite: true`; the
// earlier texts are kept, so their tries still count). Its tries are only those that count for it (lib/studio/
// templatePrompts.ts: not edited from it, not removed by hand); "Show n edited" lists the edited ones too, marked.
// "Select" picks tries, "Remove n from template" (asked inline first) takes them out of it — History keeps them.
// TT1 (2026-12-15, the owner: "0 tries" under templates that made videos): the tries come from GET
// /api/studio/template-tries — every one the templates need, whatever its age (before: the newest 1,000 Studio runs
// only); a template shows its newest TRIES_PAGE, then "Show more"; the references are read for the shown tries.
// TN1 (2026-12-17, Adam: "a note section where we can add extra infos"): the picked template's note above its prompt,
// with Edit note (Add note beside Edit prompt when it has none); saved as values.note, never sent to a model.

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { studioHref } from "@/lib/studio/studioHref";
import { picNumbers, readStudioStamp, ratioOf, TEMPLATE_LIMITS, templateModelFor, templateTries, type StudioPic, type StudioTemplate, type StudioTemplateRef } from "@/lib/studio/play";
import { unpackRuns, type TemplateRun } from "@/lib/studio/templateTriesRead";
import { TEMPLATE_WORDS } from "@/lib/studio/templatePrompts";
import { modelLabel } from "@/lib/blueprints";
import { runShortId } from "@/lib/displayIds";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import VideoStill from "@/components/ui/VideoStill";
import { STUDIO_OPEN } from "@/components/studio/fromRow";
import { useTries } from "@/components/blueprints/useTries";
import { Icon } from "@/components/blueprints/bits";
import { toast } from "@/components/ui/feedback";
import Lightbox from "@/components/lightbox/Lightbox";
import type { LbItem, LbSource } from "@/components/lightbox/lightboxModel";
import { useTemplates } from "./useTemplates";
import { mediaReads, useMediaSize } from "./useMediaSize";
import { Media } from "./shared";
import { characterAvatar, fetchCharacters } from "@/lib/characters";
import { engineChoicesFor, KIND_LABEL, templateKindOf } from "@/lib/studio/templateKind";
import { EngineChips, EngineTags, ModelTag, noteIcon, pencil, tagsOf, TagAvatar, TagChips, TagList, type TagCharacter } from "./TemplatePicker";
import EnginePicker, { useEngineVersions, versionLabel } from "./EnginePicker";
import { useModelFavourites } from "@/components/playground/useFavourites";
import { usePushedStrip } from "@/components/shell/phoneSlots";
import { useIsPhone } from "@/lib/useIsPhone";

/** a Studio try: its template when one was picked, and its prompt (ST2c: a try with no template whose prompt is a
 *  template's word for word counts for that template too — templateTries); its references are read for the tries shown */
type StudioRun = TemplateRun & { pictures: StudioPic[] };
/** a try made from a template; `same` = no template was picked, the prompt is the template's word for word; `hidden` =
 *  edited from it (TPR1: it does not count for it — shown by "Show edited") */
type TplTry = StudioRun & { template: StudioTemplateRef; same: boolean; hidden: boolean };
/** TT1: the tries a template shows at first, and how many more each "Show more" adds (their files and references are
 *  read for those alone) */
const TRIES_PAGE = 120;

/** TT1 (2026-12-15): every try the templates need, whatever its age (GET /api/studio/template-tries — before, the newest
 *  1,000 Studio runs only, so past 1,000 an older template's tries fell out of it) */
async function readStudioRuns(): Promise<StudioRun[]> {
  const res = await fetch("/api/studio/template-tries", { cache: "no-store" });
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  if (!res.ok) throw new Error(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
  return unpackRuns(body).map((r) => ({ ...r, pictures: [] }));
}

/** the references each of these tries sent (its stamp's pictures), by run id — read under row security, as before */
async function readPictures(ids: readonly string[]): Promise<Record<string, StudioPic[]>> {
  const out: Record<string, StudioPic[]> = {};
  const db = createClient();
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100);
    const { data, error } = await db.from("workflow_runs").select("id, studio:params->studio").in("id", part);
    if (error) throw new Error(error.message);
    for (const id of part) out[id] = [];
    for (const r of (data ?? []) as { id: string; studio: unknown }[]) out[r.id] = readStudioStamp(r.studio)?.pictures ?? [];
  }
  return out;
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
  if (kind === "video")
    return (
      <span style={{ position: "relative", display: "block", width: "100%", height: "100%" }}>
        <VideoStill src={url} thumbWidth={400} hoverPlay={false} />
      </span>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(url, 400)} onError={thumbFallback} alt="" loading="lazy" decoding="async" />;
}

export default function TemplatesPage() {
  const router = useRouter();
  const templates = useTemplates();
  const [studioRuns, setRuns] = useState<StudioRun[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [ren, setRen] = useState<string | null>(null);
  /** TPR1: the prompt being edited (null = not editing), whether the edited tries show, the tries picked (null = not picking) */
  const [text, setText] = useState<string | null>(null);
  /** TN1: the note being edited (null = not editing) */
  const [noteText, setNoteText] = useState<string | null>(null);
  const [showEdited, setShowEdited] = useState(false);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [removing, setRemoving] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lb, setLb] = useState<string | null>(null);
  const [view, setView] = useState<View>("grid");
  /** TT1: how many of a template's tries show (by template id; TRIES_PAGE at first), and the references read so far */
  const [moreOf, setMoreOf] = useState<Record<string, number>>({});
  const [pics, setPics] = useState<Record<string, StudioPic[]>>({});
  const asked = useRef<Set<string>>(new Set());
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

  const all: TplTry[] | null = useMemo(() => (studioRuns ? templateTries(studioRuns, templates.list ?? []) : null), [studioRuns, templates.list]);
  // the rows: every saved template, then a deleted one whose tries are still here (its name as stamped)
  const rows = useMemo(() => {
    const n = new Map<string, number>();
    // TPR1: the count is the tries that count for it (not the edited ones)
    for (const t of all ?? []) if (!t.hidden) n.set(t.template.id, (n.get(t.template.id) ?? 0) + 1);
    const saved = (templates.list ?? []).map((t) => ({ id: t.id, name: t.name, prompt: t.prompt as string | null, characters: t.characters, engines: t.engines, model: t.model ?? null, kind: templateKindOf(t), n: n.get(t.id) ?? 0, gone: false }));
    const gone: typeof saved = [];
    for (const t of all ?? []) {
      if (saved.some((s) => s.id === t.template.id) || gone.some((g) => g.id === t.template.id)) continue;
      gone.push({ id: t.template.id, name: t.template.name, prompt: null, characters: [], engines: [] as string[], model: null, kind: null, n: n.get(t.template.id) ?? 0, gone: true });
    }
    return [...saved, ...gone];
  }, [templates.list, all]);
  // the filter keeps the ones tagged with her (a filter on a character no template has any more = all)
  const tagged = useMemo(() => chars.filter((c) => (templates.list ?? []).some((t) => t.characters.includes(c.id))), [chars, templates.list]);
  const shown = only && tagged.some((c) => c.id === only) ? rows.filter((r) => r.characters.includes(only)) : rows;
  const cur = shown.find((r) => r.id === pick) ?? shown[0] ?? null;
  const nEdited = useMemo(() => (cur ? (all ?? []).filter((t) => t.template.id === cur.id && t.hidden).length : 0), [all, cur]);
  const allTries = useMemo(() => (cur ? (all ?? []).filter((t) => t.template.id === cur.id && (showEdited || !t.hidden)) : []), [all, cur, showEdited]);
  // TT1: the first TRIES_PAGE (then "Show more"), each with its references once read
  const more = (cur && moreOf[cur.id]) || TRIES_PAGE;
  const tries = useMemo(() => allTries.slice(0, more).map((t) => (pics[t.id] ? { ...t, pictures: pics[t.id] } : t)), [allTries, more, pics]);
  const shownIds = useMemo(() => allTries.slice(0, more).map((t) => t.id), [allTries, more]);
  const views = useTries(shownIds);
  useEffect(() => {
    const want = shownIds.filter((id) => !asked.current.has(id));
    if (!want.length) return;
    for (const id of want) asked.current.add(id);
    readPictures(want)
      .then((got) => setPics((p) => ({ ...p, ...got })))
      .catch(() => {
        for (const id of want) asked.current.delete(id);
      });
  }, [shownIds]);
  const done = tries.filter((t) => views.byId[t.id]?.status === "done" && views.byId[t.id]?.url);
  const sizes = useMediaSize(useMemo(() => done.map((t) => ({ url: views.byId[t.id]!.url!, kind: views.byId[t.id]!.kind })), [done, views.byId]));

  const sizesRead = mediaReads();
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
          sub: `${t.template.name}${t.hidden ? " · edited" : t.same ? " · same prompt" : ""}`,
          seconds: s?.seconds ?? 0,
          sources: sourcesOf(t.pictures),
          info: [
            { label: "Template", value: `${t.template.name}${t.hidden ? " (prompt edited — doesn't count for it)" : t.same ? " (same prompt, no template picked)" : ""}` },
            { label: "Model", value: modelLabel(t.model) },
            { label: "Made", value: madeAt(t.at) },
          ],
          file: { type: fileTypeOf(v.url!, v.kind), bytes: null },
          link: null,
          studio: { href: `/studio?open=${t.id}`, hint: STUDIO_OPEN.hint, label: STUDIO_OPEN.label },
          thumb: v.url!,
          // LE4: a try's result (a Lab run's output) → Edit is offered
          generated: true,
        };
      }),
    // sizes: the shared map, read again on each render the reads cause
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [done, views.byId, sizesRead],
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
  // TM2: a template's model by name (both Studios' lists, cached with the pickers')
  const imageModels = useEngineVersions("image");
  const videoModels = useEngineVersions("video");
  const versionOf = (id: string) => imageModels?.get(id) ?? videoModels?.get(id) ?? null;
  const favs = useModelFavourites();
  const modelName = (id: string) => {
    const v = versionOf(id);
    return v ? versionLabel(v) : modelLabel(id);
  };
  const choose = (id: string) => {
    setPick(id);
    setRen(null);
    setSure(false);
    setText(null);
    setNoteText(null);
    setShowEdited(false);
    setPicked(null);
    setRemoving(false);
    setMoreOf((m) => (m[id] ? { ...m, [id]: TRIES_PAGE } : m));
    router.replace(`/studio/templates?t=${id}`, { scroll: false });
  };

  /** a try's tile: its picture or video (a tap opens it big), else Failed or a placeholder while it runs; `small` = a List row's */
  const tile = (t: TplTry, small = false) => {
    const v = views.byId[t.id];
    const state = v?.status === "done" && v.url ? "done" : v?.status === "failed" ? "failed" : "working";
    const on = !!picked?.has(t.id);
    return (
      <button
        key={t.id}
        type="button"
        className={`st-tplstile ${state}${small ? " sm" : ""}${t.hidden ? " hid" : ""}${on ? " picked" : ""}`}
        disabled={!picked && state !== "done"}
        aria-pressed={picked ? on : undefined}
        onClick={() =>
          picked
            ? setPicked((p) => {
                const n = new Set(p ?? []);
                if (n.has(t.id)) n.delete(t.id);
                else n.add(t.id);
                return n;
              })
            : setLb(t.id)
        }
        title={`${picked ? (on ? "Picked · tap to untick · " : "Tap to pick · ") : ""}${modelLabel(t.model)} · ${madeAt(t.at)}${t.hidden ? " · prompt edited (doesn't count for it)" : ""}`}
      >
        {state === "done" ? <Thumb url={v!.url!} kind={v!.kind} /> : state === "working" ? <span className="rs-skel" /> : <span className="x">Didn’t work</span>}
        {small ? null : (
          <span className="cap">
            {modelLabel(t.model)}
            {t.hidden ? <em>edited</em> : null}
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
            {shown.map((r) => (
              <button key={r.id} type="button" className={`st-tplsrow${cur?.id === r.id ? " on" : ""}${r.gone ? " gone" : ""}`} aria-current={cur?.id === r.id} onClick={() => choose(r.id)}>
                <span className="tx">
                  <span className="n">{r.name}</span>
                  <span className="s">
                    {r.gone ? null : (
                      <span className="st-tags st-kindtag" title={r.kind ? `${KIND_LABEL[r.kind]} Studio` : "Both Studios list it"}>
                        <span className="t">{r.kind ? KIND_LABEL[r.kind] : "Image + Video"}</span>
                      </span>
                    )}
                    {r.model ? <ModelTag name={modelName(r.model)} family={versionOf(r.model)?.family ?? null} /> : <EngineTags kind={r.kind ?? "video"} keys={r.engines} />}
                    <TagList tags={tagsOf(r.characters, chars)} />
                    {r.gone ? "deleted · its tries are kept" : firstLine(r.prompt ?? "")}
                  </span>
                </span>
                <span className="c">{r.n}</span>
              </button>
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
                    <button type="button" className="bp-hbtn" onClick={() => (setSure(false), setRen(saved.name))} title="Change its name">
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
                    <Link className="bp-hbtn st-use" href={savedKind ? studioHref(savedKind, `template=${saved.id}`) : `/studio?template=${saved.id}`}>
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
              {saved ? (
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
              {/* TM2: its model — picking the template in the Studio switches to it */}
              {saved && savedKind ? (
                <div className="st-tplstags">
                  <span className="l">Model</span>
                  {saved.model ? (
                    <span className="st-tplmodel in">
                      <EnginePicker kind={savedKind} value={saved.model} modelsOnly compact label="Model" onPick={(id) => void run(async () => void (await templates.save({ id: saved.id, name: saved.name, prompt: saved.prompt, model: id, kind: savedKind })))} />
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="lnk"
                        disabled={busy || !(savedKind === "image" ? imageModels : videoModels)?.size}
                        title="Give it a model: picking it in the Studio then switches to that model"
                        onClick={() => {
                          const id = templateModelFor(saved.engines, favs.ids, savedKind === "image" ? imageModels : videoModels);
                          if (id) void run(async () => void (await templates.save({ id: saved.id, name: saved.name, prompt: saved.prompt, model: id, kind: savedKind })));
                        }}
                      >
                        Set a model
                      </button>
                      <span className="m">none · the Studio keeps its model when it is picked</span>
                    </>
                  )}
                </div>
              ) : null}
              {saved && savedKind && !saved.model ? (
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
              {/* TN1: the note — the team's words about it, never sent to a model */}
              {saved && noteText !== null ? (
                <form
                  className="st-tplsedit st-tplsnoteedit"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (noteText.trim() === (saved.note ?? "")) return setNoteText(null);
                    void run(async () => {
                      await templates.save({ id: saved.id, name: saved.name, prompt: saved.prompt, note: noteText });
                      setNoteText(null);
                      toast({ kind: "ok", title: noteText.trim() ? "Note saved" : "Note removed" });
                    });
                  }}
                >
                  <textarea
                    autoFocus
                    value={noteText}
                    maxLength={TEMPLATE_LIMITS.noteMax}
                    placeholder="Extra info: the best model, sizes, what to drop in…"
                    aria-label={`Note of ${saved.name}`}
                    onChange={(e) => setNoteText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setNoteText(null);
                      else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                        e.preventDefault();
                        e.currentTarget.form?.requestSubmit();
                      }
                    }}
                  />
                  <span className="b">
                    <button type="submit" className="bp-hbtn ok" disabled={busy || noteText.trim() === (saved.note ?? "")}>
                      Save
                    </button>
                    <button type="button" className="bp-hbtn" onClick={() => setNoteText(null)}>
                      Cancel
                    </button>
                    <span className="m">For the team · never sent to the model.</span>
                  </span>
                </form>
              ) : saved?.note ? (
                <div className="st-tplsnote">
                  {noteIcon(12)}
                  <span className="tx">
                    <span className="l">Note · never sent to the model</span>
                    {saved.note}
                  </span>
                  <button type="button" className="bp-hbtn" onClick={() => (setSure(false), setNoteText(saved.note ?? ""))} title="Change this template's note">
                    {pencil(12)} Edit note
                  </button>
                </div>
              ) : null}
              {/* TPR1: the text, and Edit prompt — a rewrite on purpose (the earlier text is kept: its tries still count) */}
              {saved && text !== null ? (
                <form
                  className="st-tplsedit"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!text.trim() || text === saved.prompt) return;
                    void run(async () => {
                      const t = await templates.save({ id: saved.id, name: saved.name, prompt: text, rewrite: true });
                      setText(null);
                      // TT1: a try with no template whose prompt is the new text is now one of its tries — read them again
                      readStudioRuns()
                        .then(setRuns)
                        .catch(() => undefined);
                      toast({ kind: "ok", title: `“${t.name}” · ${TEMPLATE_WORDS.rewritten}`, detail: TEMPLATE_WORDS.rewrittenLine });
                    });
                  }}
                >
                  <textarea
                    autoFocus
                    value={text}
                    maxLength={20_000}
                    aria-label={`Prompt of ${saved.name}`}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setText(null);
                      else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                        e.preventDefault();
                        e.currentTarget.form?.requestSubmit();
                      }
                    }}
                  />
                  <span className="b">
                    <button type="submit" className="bp-hbtn ok" disabled={busy || !text.trim() || text === saved.prompt} title="Save the new prompt (tries made with the earlier one still count for it)">
                      Save
                    </button>
                    <button type="button" className="bp-hbtn" onClick={() => setText(null)} title="Keep the prompt as it is">
                      Cancel
                    </button>
                    <span className="m">The Studio fills the box with the new text from now on.</span>
                  </span>
                </form>
              ) : cur.prompt !== null ? (
                <>
                  <pre className="st-tplsprompt">{cur.prompt}</pre>
                  {saved ? (
                    <div className="st-tplsview">
                      <button type="button" className="bp-hbtn" onClick={() => (setSure(false), setText(saved.prompt))} title="Change this template's prompt (tries made with the earlier one still count for it)">
                        {pencil(12)} Edit prompt
                      </button>
                      {!saved.note && noteText === null ? (
                        <button type="button" className="bp-hbtn" onClick={() => (setSure(false), setNoteText(""))} title="Add the team's words about this template (never sent to the model)">
                          {noteIcon(12)} Add note
                        </button>
                      ) : null}
                      {saved.prompts?.length ? (
                        <span className="m" title="Tries made with an earlier prompt of this template still count for it">
                          {saved.prompts.length === 1 ? "1 earlier prompt kept" : `${saved.prompts.length} earlier prompts kept`}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </>
              ) : null}
              {!tries.length && !nEdited ? (
                <div className="st-tplsnone">
                  <b>Nothing made with it yet</b>
                  <span>Tries generated in the Studio with this template show here.</span>
                </div>
              ) : (
                <>
                  <div className="st-tplsview">
                    <span className="l">Tries</span>
                    {nEdited ? (
                      <button
                        type="button"
                        className={`bp-hbtn${showEdited ? " on" : ""}`}
                        aria-pressed={showEdited}
                        onClick={() => setShowEdited((x) => !x)}
                        title={showEdited ? "Only the tries that count for this template" : "Tries made from it with the prompt changed — they don't count for it; shown marked “edited”"}
                      >
                        {showEdited ? "Hide edited" : `Show ${nEdited} edited`}
                      </button>
                    ) : null}
                    {/* TPR1: Select + Remove from template (a saved template's; asked inline first) */}
                    {saved && tries.length ? (
                      picked ? (
                        removing && picked.size ? (
                          <span className="st-tplsure in" role="alertdialog" aria-label={TEMPLATE_WORDS.removeAsk(picked.size, saved.name)}>
                            <span className="v" title={TEMPLATE_WORDS.removeLine}>{TEMPLATE_WORDS.removeAsk(picked.size, saved.name)}</span>
                            <button
                              type="button"
                              className="bp-hbtn bad"
                              autoFocus
                              title="They no longer count for this template (History keeps them)"
                              onClick={() => {
                                templates.removeTries(saved.id, [...picked]);
                                setRemoving(false);
                                setPicked(null);
                              }}
                            >
                              Remove
                            </button>
                            <button type="button" className="bp-hbtn" onClick={() => setRemoving(false)} title="Keep them in this template">
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <>
                            <span className="m">{picked.size ? `${picked.size} picked` : "Tap tries to pick them"}</span>
                            <button
                              type="button"
                              className="bp-hbtn bad"
                              aria-disabled={!picked.size}
                              onClick={picked.size ? () => setRemoving(true) : undefined}
                              title={picked.size ? `The picked tries no longer count for “${saved.name}” (they stay in History and All generations)` : "Pick tries to take them out of this template"}
                            >
                              {`Remove ${picked.size} from template`}
                            </button>
                            <button type="button" className="bp-hbtn" onClick={() => (setPicked(null), setRemoving(false))} title="Stop picking (nothing is changed)">
                              Done
                            </button>
                          </>
                        )
                      ) : (
                        <button type="button" className="bp-hbtn" onClick={() => setPicked(new Set())} title="Pick tries to take them out of this template">
                          Select
                        </button>
                      )
                    ) : null}
                    <span className="bp-seg" role="group" aria-label="Show the tries as">
                      <button type="button" className={view === "grid" ? "on" : undefined} aria-pressed={view === "grid"} onClick={() => pickView("grid")}>
                        Grid
                      </button>
                      <button type="button" className={view === "list" ? "on" : undefined} aria-pressed={view === "list"} onClick={() => pickView("list")}>
                        List
                      </button>
                    </span>
                  </div>
                  {!tries.length ? <div className="st-tplsnone"><span>Only edited tries so far — “Show {nEdited} edited” lists them.</span></div> : view === "grid" ? (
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
                                  {t.hidden ? " · prompt edited (doesn't count)" : t.same ? " · same prompt" : ""}
                                </span>
                                {failed ? <span className="bad">Failed</span> : null}
                              </div>
                              <span className="l">References · {pics[t.id] ? t.pictures.length : "…"}</span>
                              {!pics[t.id] ? null : t.pictures.length ? (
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
                  {allTries.length > tries.length && cur ? (
                    <div className="st-tplsmore">
                      <button type="button" className="bp-hbtn" onClick={() => setMoreOf((m) => ({ ...m, [cur.id]: more + TRIES_PAGE }))} title="Show the older tries made with this template">
                        {`Show ${Math.min(TRIES_PAGE, allTries.length - tries.length)} more`}
                      </button>
                      <span className="m">{`${tries.length} of ${allTries.length} shown`}</span>
                    </div>
                  ) : null}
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
