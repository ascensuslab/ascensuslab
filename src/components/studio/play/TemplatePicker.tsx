"use client";

// The prompt's template (ST2, 2026-11-26 — Bartolic: "a way to add prompt templates … they can even be edited a little
// bit as long as that prompt template is selected and we can add and delete any amount of prompt templates"). A menu
// above the prompt: no template, the saved ones (a tap fills the prompt with its text, word for word), each with
// Rename and Delete; "Save this prompt as a template"; a link to every template with what it made (/studio/templates).
// With one picked, the prompt can still be edited for this try; an edited
// prompt shows "Save to template" and "Back to template". The box is what is sent — nothing is added behind it.
// ST2c: a template can be tagged with characters (the pencil edits its name and tags; a new one starts tagged with the
// character picked); with a character picked, hers come first ("For Anna"), the rest below.

import Link from "next/link";
import { useRef, useState } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { toast } from "@/components/ui/feedback";
import { Icon } from "@/components/blueprints/bits";
import { templatesFor, type StudioTemplate, type StudioTemplateRef } from "@/lib/studio/play";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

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

const firstLine = (s: string) => s.split("\n").find((l) => l.trim())?.trim() ?? "";
const sameTags = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));
/** a pencil (12 px stroke) */
export const pencil = (n = 12) => (
  <svg width={n} height={n} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M10.5 2.5l3 3L6 13H3v-3z" />
  </svg>
);

export default function TemplatePicker({ list, value, prompt, characters, characterId, onPick, onSave, onRemove }: {
  list: StudioTemplate[] | null;
  /** the characters a template can be tagged with */
  characters: readonly TagCharacter[];
  /** the character picked in the Studio: her templates come first, a new one starts tagged with her */
  characterId: string | null;
  value: StudioTemplateRef | null;
  prompt: string;
  /** a template picked (its text goes in the box), or none; `keepPrompt` = a rename: the name changes, the box stays */
  onPick: (t: StudioTemplate | null, keepPrompt?: boolean) => void;
  onSave: (t: { id?: string; name: string; prompt: string; characters?: string[] }) => Promise<StudioTemplate>;
  onRemove: (id: string) => Promise<void>;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const [newTags, setNewTags] = useState<string[]>([]);
  const [sure, setSure] = useState<string | null>(null);
  /** the template being edited: the name typed and its tags */
  const [ren, setRen] = useState<{ id: string; name: string; characters: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const cur = value ? (list?.find((t) => t.id === value.id) ?? null) : null;
  const gone = !!value && list !== null && !cur;
  const edited = !!cur && cur.prompt !== prompt;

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
      const t = await onSave({ name: naming ?? "", prompt, characters: newTags });
      setNaming(null);
      setOpen(false);
      onPick(t);
      toast({ kind: "ok", title: `Template “${t.name}” saved` });
    });
  const saveBack = () =>
    run(async () => {
      if (!cur) return;
      const t = await onSave({ id: cur.id, name: cur.name, prompt });
      onPick(t);
      toast({ kind: "ok", title: `“${t.name}” updated`, detail: "The template now holds this prompt." });
    });
  const rename = () =>
    run(async () => {
      const t = list?.find((x) => x.id === ren?.id);
      if (!t || !ren) return;
      const out = await onSave({ id: t.id, name: ren.name, prompt: t.prompt, characters: ren.characters });
      setRen(null);
      if (value?.id === t.id) onPick(out, true);
      toast({ kind: "ok", title: `“${out.name}” saved` });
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
  const groups = !list?.length ? [] : who ? [{ label: `For ${who.name}`, list: hers }, ...(rest.length ? [{ label: "Other templates", list: rest }] : [])] : [{ label: "Templates", list: rest }];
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
        <button type="submit" className="ok" disabled={busy || !ren?.name.trim() || (ren.name.trim() === t.name && sameTags(ren.characters, t.characters))}>
          Save
        </button>
      </form>
      <TagChips characters={characters} value={ren?.characters ?? []} onChange={(v) => setRen((r) => r && { ...r, characters: v })} disabled={busy} />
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
        <button type="button" className="bp-mrow" onClick={() => (onPick(t), setOpen(false))} title={t.prompt}>
          <span className="tx">
            <span className="n">{t.name}</span>
            <span className="s">
              <TagList tags={tags} />
              {firstLine(t.prompt)}
            </span>
          </span>
          <span className="ck">{value?.id === t.id ? Icon.check(13) : null}</span>
        </button>
        <button type="button" className="del" aria-label={`Edit the name and characters of ${t.name}`} title="Name and characters" onClick={() => (setSure(null), setRen({ id: t.id, name: t.name, characters: t.characters }))}>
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
        className={`bp-mbtn st-tplbtn${value ? " on" : ""}`}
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
        {Icon.chevron(10)}
      </button>
      {edited ? (
        <span className="st-tplst">
          <span className="m">edited</span>
          <button type="button" className="lnk" onClick={() => void saveBack()} disabled={busy}>
            Save to template
          </button>
          <button type="button" className="lnk" onClick={() => onPick(cur)}>
            Back to template
          </button>
        </span>
      ) : gone ? (
        <span className="st-tplst">
          <span className="m">deleted</span>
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
          ...(g.list.length ? [] : [<div key={`n:${g.label}`} className="bp-mnone">None tagged with her yet: the pencil tags one.</div>]),
          ...g.list.map((t) => row(t)),
        ])}
        {naming === null ? (
          <button type="button" className="st-tpladd" disabled={!prompt.trim()} onClick={() => (setNaming(""), setNewTags(who ? [who.id] : []))} title={prompt.trim() ? "Keep the prompt in the box as a template" : "Write a prompt first"}>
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
        {naming !== null ? <TagChips characters={characters} value={newTags} onChange={setNewTags} disabled={busy} /> : null}
        <Link className="st-tplall" href={value ? `/studio/templates?t=${value.id}` : "/studio/templates"} onClick={() => setOpen(false)}>
          <span className="v">All templates and what they made</span>
          {Icon.arrow(12)}
        </Link>
      </AnchoredPop>
    </div>
  );
}
