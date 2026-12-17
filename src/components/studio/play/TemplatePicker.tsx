"use client";

// The prompt's template (ST2, 2026-11-26 — Bartolic: "a way to add prompt templates … they can even be edited a little
// bit as long as that prompt template is selected and we can add and delete any amount of prompt templates"). A menu
// above the prompt: no template, the saved ones (a tap fills the prompt with its text, word for word), each with
// Rename and Delete; "Save this prompt as a template"; a link to every template with what it made (/studio/templates).
// With one picked, the prompt can still be edited for this try; an edited
// prompt shows "Save to template" and "Back to template". The box is what is sent — nothing is added behind it.
// ST2c: a template can be tagged with characters (the pencil edits its name and tags; a new one starts tagged with the
// character picked); with a character picked, hers come first ("For Anna"), the rest below.
// TE1 (2026-11-29, Adam): in Video Studio (`engine` = the current engine family) a template can also be tagged with the
// engine families it was written for; the menu shows "For <engine>" (its own + the untagged, hers first), then a
// collapsed "Other engines" section (still pickable). Image Studio and Edit pass no `engine` and ignore the tags.
// TE2 (2026-11-29, Adam: "Image Studio still lists video templates — not logical"): a template knows its Studio
// (`kind`, templateKind.ts). With `kind` the menu lists only that Studio's templates (and the kind-less ones that fit it)
// and a new one is stamped with it; Image Studio passes its image family as `engine`, so it gets the same "For <engine>"
// / "Other engines" menu, the tags read in the image families. Edit passes kind "image" and no engine (grouping as before);
// Blueprints passes neither (everything, nothing stamped).
// TPR1 (2026-12-06, Adam): the pencil also shows the template's whole text in a "Prompt" box; Save with a changed text
// rewrites it (sent with `rewrite: true` — the server keeps the old text so its tries still count). With the box no
// longer holding the picked template's text, the line under the menu says so ("edited · won't count for it": a try made
// now goes under No template, based on it); "Back to template" puts its text back.
// TN1 (2026-12-17, Adam: "for template we should add a note section where we can add extra infos"): a Note box under the
// Prompt box (the pencil, the new-template form; "Save as new template" copies it). A template's note shows as one
// italic line in its row and in full under the Template button once picked. Only the prompt goes in the box: the note
// is never sent to a model.
// TM2 (2026-12-17, Bartolic: "we have the prompt … and we assign that prompt a model … when someone makes a template, it
// should also attach a model to it … obviously we should be able to change it"): with `model` (the exact model in use —
// Image and Video Studio), a template keeps its own model: a new one is saved with the Studio's model (its Model row, the
// Studio's own picker, can change it), the pencil changes it (or sets one on a template from before), and picking a
// template switches the Studio to its model (`onModel`; the Engine picker still changes it after). TM2b (Bartolic: "super
// confusing … put the model with an icon and the model title … template and model … in the same space"): the menu is
// ONE list, each row with its model's pill (`ModelTag`: mark + name + mode, this model's templates first); the Template
// button carries the picked one's pill; with another model in use the pill is dimmed and "Use model" sits beside it.

import Link from "next/link";
import { useRef, useState } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { toast } from "@/components/ui/feedback";
import { Icon } from "@/components/blueprints/bits";
import type { VideoFamily, VideoVersion } from "@/lib/models/videoPicker";
import { TEMPLATE_LIMITS, templateModelSwitch, templatesByEngine, templatesFor, type StudioTemplate, type StudioTemplateRef, type TemplateKind } from "@/lib/studio/play";
import { engineChoicesFor, engineFamily, fitsKind } from "@/lib/studio/templateKind";
import { isTemplateText, TEMPLATE_WORDS } from "@/lib/studio/templatePrompts";
import { tipAttrs } from "@/components/ui/HoverTips";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { modelLabel } from "@/lib/blueprints";
import EnginePicker, { useEngineVersions, versionLabel } from "./EnginePicker";

/** a character a template can be tagged with: her name and her face picture (ST2c — Bartolic: "the character icon
 *  should appear with tag so its clear") */
export type TagCharacter = { id: string; name: string; avatar: string | null };
/** the characters a template is tagged with, in the characters' own order */
export const tagsOf = (ids: readonly string[], characters: readonly TagCharacter[]) => characters.filter((c) => ids.includes(c.id));
/** her face, round (an empty circle when she has none) */
export const TagAvatar = ({ c, size = 18 }: { c: TagCharacter; size?: number }) => (
  <span className="st-tagav" style={{ width: size, height: size }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {c.avatar ? <img src={thumbUrl(c.avatar, 64)} onError={thumbFallback} alt="" /> : null}
  </span>
);
/** a template's tags in a row: face + name each */
export function TagList({ tags }: { tags: readonly TagCharacter[] }) {
  if (!tags.length) return null;
  return (
    <span className="st-tags">
      {tags.map((c) => (
        <span key={c.id} className="t">
          <TagAvatar c={c} size={16} />
          {c.name}
        </span>
      ))}
    </span>
  );
}

/** toggle chips: one per character, on = tagged */
export function TagChips({ characters, value, onChange, disabled }: { characters: readonly TagCharacter[]; value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  if (!characters.length) return null;
  return (
    <div className="st-tplchips" role="group" aria-label="Characters">
      {characters.map((c) => {
        const on = value.includes(c.id);
        return (
          <button key={c.id} type="button" className={on ? "on" : undefined} aria-pressed={on} disabled={disabled} onClick={() => onChange(on ? value.filter((x) => x !== c.id) : [...value, c.id])}>
            <TagAvatar c={c} />
            {c.name}
            {on ? Icon.check(10) : null}
          </button>
        );
      })}
    </div>
  );
}

/** an engine family's small mark (its logo, or nothing) */
const EngineMark = ({ f }: { f: VideoFamily }) =>
  f.mark ? (
    // eslint-disable-next-line @next/next/no-img-element -- a 12 px static mark
    <img className={`st-engmk${f.mono ? " mono" : ""}`} src={`/studio/marks/${f.mark}`} alt="" width={12} height={12} />
  ) : null;
const familiesOf = (kind: TemplateKind, keys: readonly string[]) => keys.map((k) => engineFamily(kind, k)).filter((f): f is VideoFamily => !!f);
/** a template's engine tags in a row: mark + name each (TE1), read in that kind's families (TE2) */
export function EngineTags({ keys, kind = "video" }: { keys: readonly string[]; kind?: TemplateKind }) {
  const fams = familiesOf(kind, keys);
  if (!fams.length) return null;
  return (
    <span className="st-tags st-engs">
      {fams.map((f) => (
        <span key={f.key} className="t">
          <EngineMark f={f} />
          {f.name}
        </span>
      ))}
    </span>
  );
}
/** TM2b (Bartolic: "put the model with an icon and the model title … it should be clear"): a template's model as a
 *  pill — its family's mark, its name and its mode badge, as the Engine picker writes them; `off` = not the one in use */
export function ModelTag({ id, v, off = false }: { id: string; v: Pick<VideoVersion, "name" | "mode" | "family"> | null | undefined; off?: boolean }) {
  return (
    <span className={`st-mpill${off ? " off" : ""}`}>
      {v?.family ? <EngineMark f={v.family} /> : null}
      <span className="nm">{v ? v.name : modelLabel(id)}</span>
      {v?.mode ? <span className="nt">{v.mode}</span> : null}
    </span>
  );
}
/** TM2: the Model row of the pencil and the new-template form — the Studio's own picker, its models only */
function ModelRow({ kind, value, onPick, onUnset }: { kind: TemplateKind; value: string | null; onPick: (id: string) => void; onUnset?: () => void }) {
  return (
    <div className="st-tplmodel">
      <span className="l">Model</span>
      {value ? <EnginePicker kind={kind} value={value} onPick={onPick} modelsOnly compact label="Model" /> : null}
      {!value && onUnset ? (
        <button type="button" className="lnk" onClick={onUnset} title="Give this template a model: picking it then switches the Studio to it">
          Set a model
        </button>
      ) : null}
    </div>
  );
}

/** toggle chips: one per engine family of that kind, on = tagged (none on = any engine) */
export function EngineChips({ kind = "video", choices, value, onChange, disabled }: { kind?: TemplateKind; choices: readonly string[]; value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const fams = familiesOf(kind, choices);
  if (!fams.length) return null;
  return (
    <div className="st-tplchips st-engchips" role="group" aria-label="Engines">
      {fams.map((f) => {
        const on = value.includes(f.key);
        return (
          <button key={f.key} type="button" className={on ? "on" : undefined} aria-pressed={on} disabled={disabled} onClick={() => onChange(on ? value.filter((x) => x !== f.key) : [...value, f.key])}>
            <EngineMark f={f} />
            {f.name}
            {on ? Icon.check(10) : null}
          </button>
        );
      })}
    </div>
  );
}

const firstLine = (s: string) => s.split("\n").find((l) => l.trim())?.trim() ?? "";
const sameTags = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));
/** TN1: a note's mark (a page with a folded corner) */
export const noteIcon = (n = 12) => (
  <svg className="st-nticon" width={n} height={n} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M5 4h14v10l-6 6H5z" />
    <path d="M13 20v-6h6" />
  </svg>
);
/** TN1: the Note box (the picker's pencil, its new-template form) — the team's words about the template, never sent */
export function NoteBox({ value, onChange, onEscape, onSubmit, label, disabled }: { value: string; onChange: (v: string) => void; onEscape?: () => void; onSubmit?: () => void; label: string; disabled?: boolean }) {
  return (
    <label className="st-tplprompt st-tplnotebox">
      <span className="l">
        Note <span className="h">· for the team, never sent to the model</span>
      </span>
      <textarea
        value={value}
        rows={3}
        maxLength={TEMPLATE_LIMITS.noteMax}
        placeholder="Extra info: the best model, sizes, what to drop in…"
        aria-label={label}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && onEscape) {
            e.stopPropagation();
            onEscape();
          } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && onSubmit) {
            e.preventDefault();
            onSubmit();
          }
        }}
      />
    </label>
  );
}

/** a pencil (12 px stroke) */
export const pencil = (n = 12) => (
  <svg width={n} height={n} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M10.5 2.5l3 3L6 13H3v-3z" />
  </svg>
);

export default function TemplatePicker({ list: all, value, prompt, characters, characterId, kind, engine, model, onModel, onPick, onSave, onRemove }: {
  list: StudioTemplate[] | null;
  /** the characters a template can be tagged with */
  characters: readonly TagCharacter[];
  /** the character picked in the Studio: her templates come first, a new one starts tagged with her */
  characterId: string | null;
  /** TE2: the Studio's kind — only its templates are listed (templateKind.ts `fitsKind`), a new one is stamped with it;
   *  left out (Blueprints) = every template, nothing stamped */
  kind?: TemplateKind;
  /** TE1/TE2, with `kind`: the current engine family's key (videoPicker.ts `familyOf` / imagePicker.ts `imageFamilyOf`)
   *  — its templates come first, a new one is tagged with it; left out (Edit, Blueprints) = engine tags ignored */
  engine?: string;
  /** TM2, with `kind` and `engine`: the exact model in use — a new template is saved with it, the menu puts its
   *  templates first; left out = no template models (Edit, Blueprints) */
  model?: string;
  /** TM2: switch the Studio to a model (a picked template's own, or Switch to it) */
  onModel?: (id: string) => void;
  value: StudioTemplateRef | null;
  prompt: string;
  /** a template picked (its text goes in the box), or none; `keepPrompt` = a rename: the name changes, the box stays */
  onPick: (t: StudioTemplate | null, keepPrompt?: boolean) => void;
  onSave: (t: { id?: string; name: string; prompt: string; characters?: string[]; engines?: string[]; kind?: TemplateKind; rewrite?: boolean; note?: string; model?: string | null }) => Promise<StudioTemplate>;
  onRemove: (id: string) => Promise<void>;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const [newTags, setNewTags] = useState<string[]>([]);
  const [newEngines, setNewEngines] = useState<string[]>([]);
  const [newNote, setNewNote] = useState("");
  const [newModel, setNewModel] = useState<string | null>(null);
  const [showOther, setShowOther] = useState(false);
  /** the engine tags are in play (TE1 Video Studio, TE2 Image Studio): a kind and its current engine family */
  const tagKind: TemplateKind | null = kind && typeof engine === "string" ? kind : null;
  const video = !!tagKind;
  const engFam = tagKind ? engineFamily(tagKind, engine as string) : null;
  /** TM2: template models in play — the Studio's kind, its engine family and the exact model in use */
  const modelKind: TemplateKind | null = tagKind && model ? tagKind : null;
  const versions = useEngineVersions(modelKind);
  const listed = versions ? new Set(versions.keys()) : null;
  const nameOf = (id: string) => {
    const v = versions?.get(id);
    return v ? versionLabel(v) : modelLabel(id);
  };
  // TE2: only this Studio's templates (the one picked stays findable through `cur` below even if it is another kind's)
  const list = all && kind ? all.filter((t) => fitsKind(t, kind)) : all;
  const [sure, setSure] = useState<string | null>(null);
  /** the template being edited: the name typed, its text (TPR1), its tags and its note (TN1) */
  const [ren, setRen] = useState<{ id: string; name: string; prompt: string; characters: string[]; engines: string[]; note: string; model: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const cur = value ? (all?.find((t) => t.id === value.id) ?? null) : null;
  const gone = !!value && all !== null && !cur;
  // TG1: the template's text as the box shows it (its "image 1" → @img1); TPR1: or one of its earlier texts — the
  // stamp's own rule (templatePrompts.ts): an edited box makes a try that won't count for the template
  const edited = !!cur && !isTemplateText(prompt, cur);
  /** TM2b: the picked template's own model, shown in the Template button */
  const pickedModel = modelKind && cur?.model ? cur.model : null;
  /** TV1 (Bartolic: "save to template needs to actually save to a new template instead of overriding"): an edited
   *  prompt is kept as a NEW template — the menu opens on the name field, the picked one's name and tags filled in.
   *  TPR1 (Adam, 2026-12-06): a template's text is replaced only on purpose — the pencil's Prompt box (`rewrite: true`). */
  const saveAsNew = () => {
    if (!cur) return;
    setNaming(`${cur.name} 2`.slice(0, 80));
    setNewTags(cur.characters);
    setNewEngines(video ? cur.engines : []);
    setNewNote(cur.note ?? "");
    setNewModel(modelKind ? (cur.model ?? model ?? null) : null);
    setOpen(true);
  };
  /** a template picked: its text in the box (onPick), and TM2 the Studio on its model when it has one listed here */
  const pick = (t: StudioTemplate) => {
    onPick(t);
    if (!modelKind || !onModel || !model) return;
    const sw = templateModelSwitch(t, model, listed);
    if (sw.to) onModel(sw.to);
    else if (sw.refused && t.model) toast({ kind: "err", title: "Its model is not listed here", detail: `“${t.name}” was made for ${nameOf(t.model)}. The Studio stays on ${nameOf(model)}.` });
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
  const saveNew = () =>
    run(async () => {
      // TM2: a new template keeps its model (the Studio's, or the one its Model row picked) in place of engine tags
      const withModel = !!modelKind && !!newModel;
      const t = await onSave({ name: naming ?? "", prompt, characters: newTags, ...(video ? { engines: withModel ? [] : newEngines } : {}), ...(kind ? { kind } : {}), ...(newNote.trim() ? { note: newNote } : {}), ...(withModel ? { model: newModel } : {}) });
      setNaming(null);
      setOpen(false);
      pick(t);
      toast({ kind: "ok", title: `Template “${t.name}” saved` });
    });
  const rename = () =>
    run(async () => {
      const t = list?.find((x) => x.id === ren?.id);
      if (!t || !ren) return;
      // TPR1: a changed text is a rewrite on purpose (the server refuses a changed text without it)
      const rewrite = ren.prompt !== t.prompt;
      // TE2: tags are this kind's families, so a kind-less template given some is stamped with this Studio's kind
      // TM2: a model set or changed in the pencil (null = it has none and none was set: left as it is)
      const reModel = modelKind && ren.model && ren.model !== (t.model ?? null) ? ren.model : null;
      const out = await onSave({ id: t.id, name: ren.name, prompt: rewrite ? ren.prompt : t.prompt, characters: ren.characters, ...(video ? { engines: ren.engines } : {}), ...(tagKind && !t.kind && (ren.engines.length || reModel) ? { kind: tagKind } : {}), ...(rewrite ? { rewrite: true } : {}), note: ren.note, ...(reModel ? { model: reModel } : {}) });
      setRen(null);
      // the picked one: its new text goes in the box when the box held its text; an edited box stays as it is; TM2 its
      // new model in the Studio
      if (value?.id === t.id) {
        onPick(out, !rewrite || !isTemplateText(prompt, t));
        if (reModel && onModel && reModel !== model) onModel(reModel);
      }
      toast(rewrite ? { kind: "ok", title: `“${out.name}” · ${TEMPLATE_WORDS.rewritten}`, detail: TEMPLATE_WORDS.rewrittenLine } : { kind: "ok", title: `“${out.name}” saved` });
    });
  const remove = (t: StudioTemplate) =>
    run(async () => {
      await onRemove(t.id);
      setSure(null);
      if (value?.id === t.id) onPick(null);
      toast({ kind: "ok", title: `Template “${t.name}” deleted`, detail: "Tries made with it keep its name." });
    });

  const who = characterId ? (characters.find((c) => c.id === characterId) ?? null) : null;
  const { hers, rest } = templatesFor(list ?? [], who?.id ?? null);
  const byEngine = video ? templatesByEngine(list ?? [], engine ?? null, who?.id ?? null, modelKind ? model : null) : null;
  const here = engFam?.name ?? "this engine";
  // TM2b ("this needs to be more simplified"): with a model in use, ONE list, each row with its model's pill — this
  // model's templates first, then the model-less ones that fit, then the rest (no "Other models" fold)
  const flat = modelKind && byEngine ? [...byEngine.here.filter((t) => t.model === model), ...byEngine.here.filter((t) => t.model !== model), ...byEngine.other] : null;
  const groups: { label: string; list: StudioTemplate[]; empty?: string }[] = !list?.length
    ? []
    : flat
      ? [{ label: "Templates", list: flat }]
      : byEngine
      ? [{ label: `For ${here}`, list: byEngine.here, empty: `None for ${here} yet: save one, or the pencil tags one.` }]
      : who
        ? [{ label: `For ${who.name}`, list: hers, empty: "None tagged with her yet: the pencil tags one." }, ...(rest.length ? [{ label: "Other templates", list: rest }] : [])]
        : [{ label: "Templates", list: rest }];
  const other = flat ? [] : (byEngine?.other ?? []);
  const edit = (t: StudioTemplate) => (
    <div key={t.id} className="st-tpledit">
      <form
        className="st-tplname"
        onSubmit={(e) => {
          e.preventDefault();
          void rename();
        }}
      >
        <input autoFocus value={ren?.name ?? ""} maxLength={80} onChange={(e) => setRen((r) => r && { ...r, name: e.target.value })} aria-label={`Name of ${t.name}`} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setRen(null))} />
        <button
          type="submit"
          className="ok"
          disabled={busy || !ren?.name.trim() || !ren.prompt.trim() || (ren.name.trim() === t.name && ren.prompt === t.prompt && ren.note.trim() === (t.note ?? "") && sameTags(ren.characters, t.characters) && (!video || sameTags(ren.engines, t.engines)) && (ren.model ?? null) === (t.model ?? null))}
          {...tipAttrs({ name: "Save", say: ren && ren.prompt !== t.prompt ? "Saves the new name, model, note, tags and prompt. Tries made with the earlier prompt still count for it." : "Saves the name, model, note and tags." })}
        >
          Save
        </button>
      </form>
      {modelKind ? <ModelRow kind={modelKind} value={ren?.model ?? null} onPick={(id) => setRen((r) => r && { ...r, model: id })} onUnset={() => setRen((r) => r && { ...r, model: model ?? null })} /> : null}
      {/* TPR1: the template's whole text, editable — a changed text is saved as a rewrite (the old one is kept) */}
      <label className="st-tplprompt">
        <span className="l">Prompt</span>
        <textarea
          value={ren?.prompt ?? ""}
          rows={5}
          maxLength={20_000}
          aria-label={`Prompt of ${t.name}`}
          onChange={(e) => setRen((r) => r && { ...r, prompt: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setRen(null);
            } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void rename();
            }
          }}
        />
      </label>
      <NoteBox value={ren?.note ?? ""} label={`Note of ${t.name}`} disabled={busy} onChange={(v) => setRen((r) => r && { ...r, note: v })} onEscape={() => setRen(null)} onSubmit={() => void rename()} />
      <TagChips characters={characters} value={ren?.characters ?? []} onChange={(v) => setRen((r) => r && { ...r, characters: v })} disabled={busy} />
      {tagKind && !(modelKind && ren?.model) ? <EngineChips kind={tagKind} choices={engineChoicesFor(tagKind, engine, ...t.engines)} value={ren?.engines ?? []} onChange={(v) => setRen((r) => r && { ...r, engines: v })} disabled={busy} /> : null}
    </div>
  );
  const row = (t: StudioTemplate) => {
    const tags = tagsOf(t.characters, characters);
    return ren?.id === t.id ? (
      edit(t)
    ) : sure === t.id ? (
      <div key={t.id} className="st-tplsure">
        <span className="v">Delete “{t.name}”?</span>
        <button type="button" className="bad" onClick={() => void remove(t)} disabled={busy}>
          Delete
        </button>
        <button type="button" onClick={() => setSure(null)}>
          Keep
        </button>
      </div>
    ) : (
      <div key={t.id} className={`st-tplrow${value?.id === t.id ? " on" : ""}`}>
        <button type="button" className="bp-mrow" onClick={() => (pick(t), setOpen(false))} title={t.prompt}>
          <span className="tx">
            <span className="n">{t.name}</span>
            <span className="s st-tplsub">
              {modelKind && t.model ? <ModelTag id={t.model} v={versions?.get(t.model)} /> : tagKind ? <EngineTags kind={tagKind} keys={t.engines} /> : null}
              <TagList tags={tags} />
              <span className="pv">{firstLine(t.prompt)}</span>
            </span>
            {t.note ? (
              <span className="nt2">
                {noteIcon(11)}
                <span>{firstLine(t.note)}</span>
              </span>
            ) : null}
          </span>
          <span className="ck">{value?.id === t.id ? Icon.check(13) : null}</span>
        </button>
        <button
          type="button"
          className="del"
          aria-label={`Edit the name, ${modelKind ? "model, " : ""}prompt, note, characters${video ? " and engines" : ""} of ${t.name}`}
          title={modelKind ? "Name, model, prompt, note and characters" : video ? "Name, prompt, note, characters and engines" : "Name, prompt, note and characters"}
          onClick={() => (setSure(null), setRen({ id: t.id, name: t.name, prompt: t.prompt, characters: t.characters, engines: t.engines, note: t.note ?? "", model: t.model ?? null }))}
        >
          {pencil(12)}
        </button>
        <button type="button" className="del" aria-label={`Delete the template ${t.name}`} title="Delete" onClick={() => (setRen(null), setSure(t.id))}>
          {Icon.x(12)}
        </button>
      </div>
    );
  };

  return (
    <div className="st-tpl">
      <button
        ref={btn}
        type="button"
        className={`bp-mbtn st-tplbtn${value && !edited && !gone ? " on" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
          setSure(null);
        }}
        title="Prompt templates"
      >
        <span className="l">Template</span>
        <span className="v">{value ? value.name : "None"}</span>
        {/* TM2b: the picked template's model, in the same row ("template and model … in the same space") */}
        {pickedModel ? <ModelTag id={pickedModel} v={versions?.get(pickedModel)} off={pickedModel !== model} /> : null}
        {Icon.chevron(10)}
      </button>
      {pickedModel && pickedModel !== model && onModel && (!listed || listed.has(pickedModel)) ? (
        <button type="button" className="bp-mbtn st-tpluse" onClick={() => onModel(pickedModel)} {...tipAttrs({ name: `Use ${nameOf(pickedModel)}`, say: `“${cur?.name ?? ""}” is made for ${nameOf(pickedModel)}. The Studio is on ${nameOf(model ?? "")} now: this puts it back.` })}>
          Use model
        </button>
      ) : null}
      {edited && cur ? (
        <span className="st-tplst ed">
          <span className="m" {...tipAttrs({ name: "Edited prompt", say: TEMPLATE_WORDS.notCountedTip(cur.name) })}>
            {TEMPLATE_WORDS.notCounted}
          </span>
          <button type="button" className="lnk" onClick={saveAsNew} disabled={busy} title="Keep this prompt as a new template (the picked one stays as it is)">
            Save as new template
          </button>
          <button type="button" className="lnk" onClick={() => onPick(cur)} title={`Put the text of “${cur.name}” back in the box (tries made then count for it)`}>
            Back to template
          </button>
        </span>
      ) : gone ? (
        <span className="st-tplst">
          <span className="m" {...tipAttrs({ name: "Deleted template", say: TEMPLATE_WORDS.goneTip })}>
            {TEMPLATE_WORDS.gone}
          </span>
        </span>
      ) : null}
      {/* TN1: the picked template's note, in full — for whoever writes with it; the box gets the prompt only */}
      {cur?.note ? (
        <span className="st-tplnote">
          {noteIcon(12)}
          <span className="tx" title={cur.note}>
            {cur.note}
          </span>
        </span>
      ) : null}
      <AnchoredPop anchor={btn} open={open} onClose={() => (setOpen(false), setNaming(null), setSure(null), setRen(null))} align="left" className="bp-menu st-tplmenu" label="Prompt templates">
        <button type="button" className={!value ? "on" : undefined} onClick={() => (onPick(null), setOpen(false))}>
          <span className="v">No template</span>
          <span className="ck">{!value ? Icon.check(12) : null}</span>
        </button>
        {list === null ? <div className="bp-mnone">Loading the templates…</div> : null}
        {groups.map((g) => [
          <div key={`g:${g.label}`} className="bp-mgrp">
            {g.label} · {g.list.length}
          </div>,
          ...(g.list.length || !g.empty ? [] : [<div key={`n:${g.label}`} className="bp-mnone">{g.empty}</div>]),
          ...g.list.map((t) => row(t)),
        ])}
        {other.length ? (
          <button type="button" className="st-tplmore" aria-expanded={showOther} onClick={() => setShowOther((o) => !o)} title={showOther ? "Hide the templates written for other engines" : "Templates written for other engines — still usable here"}>
            <span className="v">
              Other engines · {other.length}
            </span>
            {Icon.chevron(10)}
          </button>
        ) : null}
        {showOther ? other.map((t) => row(t)) : null}
        {naming === null ? (
          <button type="button" className="st-tpladd" disabled={!prompt.trim()} onClick={() => (setNaming(""), setNewTags(who ? [who.id] : []), setNewEngines(video && engine ? [engine] : []), setNewNote(""), setNewModel(modelKind ? (model ?? null) : null))} title={prompt.trim() ? "Keep the prompt in the box as a template" : "Write a prompt first"}>
            {Icon.plus(12)}
            <span className="v">Save this prompt as a template</span>
          </button>
        ) : (
          <form
            className="st-tplname"
            onSubmit={(e) => {
              e.preventDefault();
              void saveNew();
            }}
          >
            <input autoFocus value={naming} maxLength={80} placeholder="Template name" onChange={(e) => setNaming(e.target.value)} aria-label="Template name" />
            <button type="submit" className="ok" disabled={busy || !naming.trim()}>
              Save
            </button>
          </form>
        )}
        {naming !== null && modelKind && newModel ? <ModelRow kind={modelKind} value={newModel} onPick={setNewModel} /> : null}
        {naming !== null ? <NoteBox value={newNote} label="Note of the new template" disabled={busy} onChange={setNewNote} onSubmit={() => naming.trim() && void saveNew()} /> : null}
        {naming !== null ? <TagChips characters={characters} value={newTags} onChange={setNewTags} disabled={busy} /> : null}
        {naming !== null && tagKind && !(modelKind && newModel) ? <EngineChips kind={tagKind} choices={engineChoicesFor(tagKind, engine)} value={newEngines} onChange={setNewEngines} disabled={busy} /> : null}
        <Link className="st-tplall" href={value ? `/studio/templates?t=${value.id}` : "/studio/templates"} onClick={() => setOpen(false)}>
          <span className="v">All templates and what they made</span>
          {Icon.arrow(12)}
        </Link>
      </AnchoredPop>
    </div>
  );
}
