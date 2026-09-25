"use client";

// Video — Wan 3.0 character replacement (docs/WAN30_PORT.md "Slice C"; the
// behaviour of the WAN3.0 handoff's page, §8, in Realstagram's own design).
// Replaces one to three people in a clip with the user's characters: the clip,
// a face (+ optional body, expression sheet, outfit) per person, an optional
// background, notes for Gemini, an optional extra instruction — then the live
// prompt (read-only, tokens highlighted; hovering a slot lights its token), the
// upload order and the video settings. The Atlas key gates only Generate: the
// whole job can be prepared, and analysed, before a key is saved.
// State: useWanVideo (via the studio store); the footer holds the CTA.
// Shared with other pages: the upload slot is WanSlot (its own file);
// AnalysisBox and PromptGroup are exported here and take plain props.
// Above each Subject: the saved character it is filled from (the Characters
// pages, docs/CHARACTERS_BULK_WAN.md §6); the slots below stay editable for
// this job. Outfits and backgrounds come from the wardrobe library ("Wardrobe
// (2026-09-25b)"): the Outfit and Background slots carry a browse control that
// opens the one WardrobeFinder of this tab — the Studio's only way in.

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useStudio } from "@/components/studio/useStudioState";
import { Group } from "@/components/studio/Inspector";
import { personLabel, secs, type WanPreview, type WanVideoState } from "@/components/studio/useWanVideo";
import { WanSlot } from "@/components/studio/WanSlot";
import AtlasKeyPanel from "@/components/ui/AtlasKeyPanel";
import Button from "@/components/ui/Button";
import { confirm as confirmDialog } from "@/components/ui/Dialog";
import { WardrobeFinder } from "@/components/ui/WardrobeFinder";
import { Check, Hint, Input, Label, Seg, Select, Textarea } from "@/components/ui/fields";
import { fmtUsd } from "@/lib/pricing";
import { CLIP_MAX_SECONDS, MAX_IMAGES, MAX_PROMPT_CHARS, normalizeUser, wanLabel } from "@/lib/wan/compose";
import { WAN_RATIOS, WAN_RESOLUTIONS } from "@/lib/wan/settings";
import type { WanAnalyzeResult, WanPictureRole, WanUpload } from "@/lib/wan/types";
import type { WardrobeKind } from "@/lib/wardrobe";

const PICS: { role: WanPictureRole; title: string; hint: (woman: boolean) => string; used?: string }[] = [
  { role: "face", title: "Face", hint: () => "face, hair and complexion · required" },
  {
    role: "body",
    title: "Body",
    hint: (woman) => `body and proportions${woman ? ", breast size" : ", build"} · optional`,
  },
  { role: "expressions", title: "Expression sheet", hint: () => "four panels of expressions · optional" },
  {
    role: "outfit",
    title: "Outfit",
    hint: () => "optional · without it the clip's clothes stay",
    used: "replaces the clip's clothes",
  },
];
const ROLE_WORD: Record<WanUpload["role"], string> = {
  video: "clip",
  face: "face",
  body: "body",
  expressions: "expression sheet",
  outfit: "outfit",
  background: "background",
  prop: "reference",
};
const NAME_EXAMPLES = ["Anna", "Jake", "Mia"];

const cls = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");

/** Split text at its @ImageN / @Video1 tokens; tokens become <mark>s. */
function marks(text: string, hot: string | null): ReactNode[] {
  return text.split(/(@(?:Image|Video)\d+)/g).map((part, i) =>
    i % 2 ? (
      <mark key={i} className={part === hot ? "hot" : undefined}>
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

export default function VideoTab() {
  const s = useStudio();
  const v = s.video;
  // the token of the slot under the pointer — lights up in the prompt
  const [hot, setHot] = useState<string | null>(null);
  const tokenOf = (char: number | null, role: WanUpload["role"]) =>
    v.order.find((u) => u.char === char && u.role === role)?.token ?? null;
  const heat = (token: string | null) => (on: boolean) => setHot(on && token ? token : null);
  // the wardrobe finder: which slot it fills (an outfit: person i; the background: i = -1)
  const [finder, setFinder] = useState<{ kind: WardrobeKind; i: number } | null>(null);
  const people = v.job.characters;
  const many = people.length > 1;
  const finderUrl = finder
    ? ((finder.kind === "outfit" ? people[finder.i]?.outfit : v.job.background)?.url ?? null)
    : null;
  const somethingSet =
    !!v.job.clip || !!v.job.background || !!v.notes || !!v.extra || !!v.analysis || people.some((c) => c.face || c.name);

  async function startOver() {
    const ok = await confirmDialog({
      title: "Start over?",
      body: "The clip, the people, the notes, the analysis and the settings are cleared from this form. Files already uploaded stay in storage, and videos you generated stay in the gallery.",
      confirmLabel: "Clear the form",
      danger: false,
    });
    if (ok) v.reset();
  }

  return (
    <>
      <KeySection v={v} />

      <div className="rs-wintro">
        <Hint>
          Replace one to three people in a clip with your own characters. Wan 3.0 keeps the clip&apos;s
          movement, camera and sound.
        </Hint>
        {somethingSet && (
          <Button variant="quiet" size="sm" onClick={startOver}>
            Start over
          </Button>
        )}
      </div>

      <Group
        title="Clip"
        tag={v.job.clip && v.clipSeconds ? (v.clipTooLong ? `over ${CLIP_MAX_SECONDS} s` : secs(v.clipSeconds)) : undefined}
        tagBad={v.clipTooLong}
      >
        <div className="rs-wslots">
          <WanSlot
            title="Clip"
            video
            token="@Video1"
            slot={v.job.clip}
            hint={`the video to change · ${CLIP_MAX_SECONDS} s max`}
            meta={
              v.job.clip
                ? [v.job.clip.name, v.clipSeconds ? secs(v.clipSeconds) : "length unknown"].filter(Boolean).join(" · ")
                : undefined
            }
            bad={v.clipTooLong}
            onFile={v.setClip}
            onUrl={v.setClipUrl}
            onClear={() => v.setClip(null)}
            onHot={heat("@Video1")}
          />
        </div>
        {v.clipTooLong && (
          <Hint bad>
            The clip is {secs(v.clipSeconds)}. Wan takes at most {CLIP_MAX_SECONDS} s of reference video, so trim it
            before uploading.
          </Hint>
        )}
      </Group>

      {people.map((c, i) => (
        <Group key={c.key} title={wanLabel(i)}>
          <CharacterPicker v={v} i={i} />
          <div className="rs-wperson">
            <Seg
              options={[
                { value: "woman", label: "Woman" },
                { value: "man", label: "Man" },
              ] as const}
              value={c.gender}
              onChange={(gender) => v.setPerson(i, { gender })}
            />
            <Input
              value={c.name ?? ""}
              placeholder={`name, e.g. ${NAME_EXAMPLES[i] ?? "Sam"} (optional)`}
              aria-label={`${wanLabel(i)} name`}
              onChange={(e) => v.setPerson(i, { name: e.target.value })}
            />
            {many && (
              <button
                type="button"
                className="rs-x"
                title={`remove ${wanLabel(i)}`}
                aria-label={`remove ${wanLabel(i)}`}
                onClick={() => v.removePerson(i)}
              >
                ×
              </button>
            )}
          </div>
          <div className="rs-wslots">
            {PICS.map((p) => {
              const token = tokenOf(i, p.role);
              const slot = c[p.role];
              return (
                <WanSlot
                  key={p.role}
                  title={p.title}
                  token={token}
                  slot={slot}
                  hint={p.hint(c.gender === "woman")}
                  meta={slot ? [slot.name, p.used].filter(Boolean).join(" · ") : undefined}
                  onFile={(f) => v.setPic(i, p.role, f)}
                  onUrl={(u) => v.setPicUrl(i, p.role, u)}
                  onClear={() => v.setPic(i, p.role, null)}
                  onHot={heat(token)}
                  onBrowse={p.role === "outfit" ? () => setFinder({ kind: "outfit", i }) : undefined}
                />
              );
            })}
          </div>
        </Group>
      ))}
      {people.length < v.maxPeople && (
        <button type="button" className="rs-wadd" onClick={v.addPerson}>
          + Add a person
        </button>
      )}
      {people.length === 1 && (
        <Hint>Add a person only when the clip has more than one person to replace; Gemini then works out who is who.</Hint>
      )}

      <Group title="Background">
        <div className="rs-wslots">
          <WanSlot
            title="Background"
            token={tokenOf(null, "background")}
            slot={v.job.background}
            hint="optional · without it the clip's background stays"
            meta={v.job.background ? [v.job.background.name, "replaces the clip's background"].filter(Boolean).join(" · ") : undefined}
            onFile={v.setBackground}
            onUrl={v.setBackgroundUrl}
            onClear={() => v.setBackground(null)}
            onHot={heat(tokenOf(null, "background"))}
            onBrowse={() => setFinder({ kind: "background", i: -1 })}
          />
        </div>
      </Group>
      <WardrobeFinder
        kind={finder?.kind ?? "outfit"}
        open={!!finder}
        selectedUrl={finderUrl}
        noneLabel={finder?.kind === "background" ? "Clip's background" : "No outfit"}
        onPick={(item) => {
          if (!finder) return;
          if (finder.kind === "outfit") v.pickOutfit(finder.i, item);
          else v.pickBackground(item);
        }}
        // a removed picture may have been a character's default outfit: read the characters again
        onChange={() => void v.refreshCharacters()}
        onClose={() => setFinder(null)}
      />

      <Group
        title="Notes for Gemini"
        tag={v.analysis ? (v.analysisStale ? "out of date" : "analyzed") : undefined}
        tagBad={v.analysisStale}
      >
        <Textarea
          className="rs-wtext"
          value={v.notes}
          placeholder="e.g. Replace the woman on the left with Anna and the man at the bar with Jake. Remove her necklace and the poster behind her."
          onChange={(e) => v.setNotes(e.target.value)}
        />
        <Hint>
          Who is who, and anything to change, add or remove. Gemini watches the clip, works out who is who and writes
          your changes into the prompt, pinned to what it sees. It gets the clip, the faces, any outfits and
          background, and each woman&apos;s body picture for her size words.
        </Hint>
        <div className="rs-wbar">
          <Button variant="ghost" size="sm" disabled={v.analyzing || !!v.analyzeBlocker} onClick={() => void v.analyze()}>
            {v.analyzing ? "Watching the clip…" : v.analysis ? "Analyze again" : "Analyze with Gemini"}
          </Button>
          <span className="rs-wmuted">
            {v.analyzing ? "this takes up to a minute" : (v.analyzeBlocker ?? "Gemini · about a cent a run")}
          </span>
        </div>
        {v.analyzing && <div className="rs-wire rs-wgap" />}
        {v.analyzeError && <div className="rs-note err rs-wgap">Gemini failed: {v.analyzeError}</div>}
        <AnalysisBox
          analysis={v.analysis}
          characters={v.job.characters}
          stale={v.analysisStale}
          describe={v.describe}
          hot={hot}
          onClear={v.clearAnalysis}
        />
        <div className="rs-wgap">
          <Check on={v.describe} onChange={v.setDescribe}>
            Add Gemini&apos;s description of the clip to the prompt
          </Check>
        </div>
      </Group>

      <Group title="Extra instruction">
        <Textarea
          className="rs-wtext"
          value={v.extra}
          placeholder="e.g. change from day to night"
          onChange={(e) => v.setExtra(e.target.value)}
        />
        <Hint>
          Optional. Goes at the very end of the prompt word for word, without Gemini, and wins over anything it
          contradicts. Words inside {"{ }"} are spoken aloud by Wan.
        </Hint>
      </Group>

      <PromptGroup
        preview={v.preview}
        promptIssue={v.promptIssue}
        extra={v.extra}
        characters={v.job.characters}
        order={v.order}
        pictureCount={v.pictureCount}
        maxPictures={v.maxPictures}
        hot={hot}
      />

      <Group title="Video" tag={`${v.duration} s · ${v.resolution}`}>
        <Label>Resolution</Label>
        <Seg
          options={WAN_RESOLUTIONS.map((r) => ({ value: r, label: r }))}
          value={v.resolution}
          onChange={(resolution) => v.setSettings({ resolution })}
        />
        <Hint>Per second of video: {WAN_RESOLUTIONS.map((r) => `${r} ${fmtUsd(v.rates[r])}`).join(" · ")}</Hint>
        <div className="rs-wgen">
          <div>
            <Label>Length, s</Label>
            <Input
              className="rs-mono"
              inputMode="numeric"
              value={typeof v.settings.duration === "number" ? String(v.settings.duration) : ""}
              placeholder={`auto (${v.autoLength})`}
              onChange={(e) => {
                const d = e.target.value.replace(/\D/g, "");
                v.setSettings({ duration: d ? Number(d) : "auto" });
              }}
            />
          </div>
          <div>
            <Label>Ratio</Label>
            <Select value={v.ratio} onChange={(e) => v.setSettings({ ratio: e.target.value as (typeof WAN_RATIOS)[number] })}>
              {WAN_RATIOS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Seed</Label>
            <Input
              className="rs-mono"
              inputMode="numeric"
              value={v.settings.seed != null ? String(v.settings.seed) : ""}
              placeholder="random"
              onChange={(e) => {
                const d = e.target.value.replace(/\D/g, "");
                v.setSettings({ seed: d ? Number(d) : null });
              }}
            />
          </div>
        </div>
        <Hint>
          Auto length = the clip&apos;s length, capped so the clip and the video stay within 30 s together. Adaptive
          ratio follows the clip. Atlas bills {fmtUsd(v.usdPerSecond)} per second of {v.resolution} video to your
          own key; the sound always comes from the clip.
        </Hint>
      </Group>
    </>
  );
}

/** The Atlas key: the full form until a key is saved, then one quiet line. */
function KeySection({ v }: { v: WanVideoState }) {
  const ref = useRef<HTMLDivElement>(null);
  // a 428 from Generate (or anything else) asks to show the form: bring it into view
  useEffect(() => {
    if (v.keyFocus) ref.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [v.keyFocus]);
  if (v.keyMeta === null) return <div ref={ref} />;
  const open = !v.keyMeta.set || v.keyPanelOpen;
  return (
    <div ref={ref} className={cls("rs-group", "rs-wkeysec", open && !v.keyMeta.set && "need")}>
      {open ? (
        <>
          <AtlasKeyPanel meta={v.keyMeta} onChange={v.setKeyMeta} product="video" />
          {v.keyMeta.set ? (
            <div className="rs-wgap">
              <Button variant="quiet" size="sm" onClick={() => v.setKeyPanelOpen(false)}>
                Done
              </Button>
            </div>
          ) : (
            <Hint>Only Generate needs the key: you can prepare and analyse the whole job first.</Hint>
          )}
        </>
      ) : (
        <div className="rs-wkey">
          <span className="rs-cap sm">Atlas key</span>
          <span className="rs-mono">••••{v.keyMeta.last4 ?? "????"}</span>
          <span className="rs-spacer" />
          <Button variant="quiet" size="sm" onClick={() => v.setKeyPanelOpen(true)}>
            Manage
          </Button>
        </div>
      )}
    </div>
  );
}

/** The select's "Manage characters…" entry (never a character id). */
const MANAGE = "manage";

/** Above a Subject: the saved character it is filled from. "— none —" keeps
 *  the pictures and forgets the character. */
function CharacterPicker({ v, i }: { v: WanVideoState; i: number }) {
  const router = useRouter();
  const id = v.characterIds[i] ?? null;
  return (
    <div className="rs-wchar">
      <Label>Character</Label>
      <Select
        value={id ?? ""}
        aria-label={`${wanLabel(i)} character`}
        onChange={(e) => {
          const next = e.target.value;
          if (next === MANAGE) router.push("/characters");
          else if (!next) v.clearCharacter(i);
          else {
            const c = v.characters.find((x) => x.id === next);
            if (c) v.applyCharacter(i, c);
          }
        }}
      >
        <option value="">— none —</option>
        {v.characters.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
        <option value={MANAGE}>Manage characters…</option>
      </Select>
    </div>
  );
}

/** What Gemini found — who replaces whom, sizes, who stays, changes, notes,
 *  description, problems, everyone it saw. `characters` gives the people's
 *  names (Subject N = characters[N - 1]); without `onClear` there is no ×. */
export function AnalysisBox({
  analysis,
  characters,
  stale,
  describe,
  hot = null,
  onClear,
}: {
  analysis: WanAnalyzeResult | null;
  characters: readonly { name?: string }[];
  /** the inputs changed after Gemini looked */
  stale?: boolean;
  /** the description goes into the prompt */
  describe: boolean;
  /** the token under the pointer, lit in the text */
  hot?: string | null;
  /** drop the analysis */
  onClear?: () => void;
}) {
  const a = analysis;
  if (!a) return null;
  const d = a.analysis;
  const problems = [...(d.problems ?? []), ...(a.checks ?? [])];
  const nameOf = (label: string) => {
    const i = Number(label.replace(/\D/g, "")) - 1;
    return characters[i]?.name?.trim() || "";
  };
  const items = (xs: string[]) => xs.map((x, i) => <li key={i}>{marks(x, hot)}</li>);
  return (
    <div className="rs-wbox">
      <div className="hd">
        <span className="rs-cap sm">What Gemini found</span>
        <span className="rs-spacer" />
        {onClear && (
          <button type="button" className="rs-x" title="drop the analysis" aria-label="drop the analysis" onClick={onClear}>
            ×
          </button>
        )}
      </div>
      <div className="mt">{a.model ? `${fmtUsd(a.usd)} · ${a.model}` : "rebuilt from the reused video"}</div>
      {stale && (
        <div className="rs-note err">
          The analysis is out of date: the inputs changed after Gemini looked. Press Analyze again; until then these
          results stay in the prompt.
        </div>
      )}
      {(d.assignments ?? []).length > 0 && (
        <>
          <div className="sub">Who replaces whom</div>
          <ul>
            {d.assignments.map((x) => (
              <li key={x.label}>
                <b>
                  {x.label}
                  {nameOf(x.label) ? ` (${nameOf(x.label)})` : ""}
                </b>{" "}
                replaces {marks(x.target || "", hot)}
              </li>
            ))}
          </ul>
        </>
      )}
      {(a.bodies ?? []).length > 0 && (
        <>
          <div className="sub">Body sizes · their fixed words go into the prompt</div>
          <ul>
            {a.bodies.map((b) => (
              <li key={b.label}>
                <b>{b.label}</b> {b.bust} bust · {b.waist} waist · {b.hips} hips · {b.butt} butt
              </li>
            ))}
          </ul>
        </>
      )}
      {(d.keep ?? []).length > 0 && (
        <>
          <div className="sub">Stays as is</div>
          <ul>{items(d.keep)}</ul>
        </>
      )}
      {(d.changes ?? []).length > 0 && (
        <>
          <div className="sub">Your changes, as written into the prompt</div>
          <ul>{items(d.changes)}</ul>
        </>
      )}
      {(d.notes ?? []).length > 0 && (
        <>
          <div className="sub">Notes it adds to the prompt</div>
          <ul>{items(d.notes)}</ul>
        </>
      )}
      {d.description && (
        <>
          <div className="sub">What happens · {describe ? "in the prompt" : "not in the prompt"}</div>
          <p className="desc">{marks(d.description, hot)}</p>
        </>
      )}
      {problems.length > 0 && (
        <>
          <div className="sub">Problems</div>
          <ul className="bad">
            {problems.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </>
      )}
      {(d.people ?? []).length > 0 && (
        <details>
          <summary>Everyone Gemini saw ({d.people.length})</summary>
          <ul>
            {d.people.map((x) => (
              <li key={x.id}>
                <b>{x.id}</b> {x.description} <span className="mt">{x.on_screen}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** The prompt exactly as it will be sent (read-only), its length against Wan's
 *  cap, Copy, and the order the files are uploaded in. `characters` gives the
 *  people's names for the upload order; `extra` (the extra instruction) is
 *  marked where it lands in the prompt. */
export function PromptGroup({
  preview,
  promptIssue = null,
  extra,
  characters,
  order,
  pictureCount = order.length - 1,
  maxPictures = MAX_IMAGES,
  hot = null,
}: {
  preview: WanPreview;
  /** shown in the box while there is no prompt */
  promptIssue?: string | null;
  extra: string;
  characters: readonly { name?: string }[];
  order: WanUpload[];
  /** the pictures in the upload order (default: all but the clip) */
  pictureCount?: number;
  maxPictures?: number;
  /** the token under the pointer, lit in the text */
  hot?: string | null;
}) {
  const [copyLabel, setCopyLabel] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const prompt = "prompt" in preview ? preview.prompt : "";
  const shown = prompt.replace(/\s+$/, "");
  const over = prompt.length > MAX_PROMPT_CHARS;
  const user = normalizeUser(extra);
  const at = user && shown ? shown.lastIndexOf(user) : -1;
  const single = characters.length === 1 && !characters[0]?.name?.trim();

  function copy() {
    const say = (label: string) => {
      setCopyLabel(label);
      setTimeout(() => setCopyLabel(null), 1800);
    };
    // no clipboard access (permissions, http): select the text for ⌘C instead
    const select = () => {
      const el = box.current;
      const sel = window.getSelection();
      if (!el || !sel) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
      say(/Mac|iPhone|iPad/.test(navigator.userAgent) ? "Press ⌘C" : "Press Ctrl+C");
    };
    try {
      navigator.clipboard.writeText(shown).then(() => say("Copied"), select);
    } catch {
      select();
    }
  }

  const orderWord = (u: WanUpload) => {
    const who = u.char === null || single ? "" : personLabel(characters[u.char] ?? {}, u.char);
    return who ? `${who} ${ROLE_WORD[u.role]}` : ROLE_WORD[u.role];
  };

  return (
    <Group title="Prompt" tag={over ? "over the limit" : undefined} tagBad={over}>
      <div
        ref={box}
        className={cls("rs-wprompt", !shown && "empty")}
        tabIndex={0}
        aria-label="the prompt Wan 3.0 gets"
      >
        {shown
          ? at < 0
            ? marks(shown, hot)
            : [
                <Fragment key="a">{marks(shown.slice(0, at), hot)}</Fragment>,
                <span key="b" className="ins" title="your extra instruction, word for word">
                  {marks(user, hot)}
                </span>,
                <Fragment key="c">{marks(shown.slice(at + user.length), hot)}</Fragment>,
              ]
          : (promptIssue ?? "")}
      </div>
      <div className="rs-wbar">
        <Button variant="ghost" size="sm" disabled={!shown} onClick={copy}>
          {copyLabel ?? "Copy prompt"}
        </Button>
        <span className={cls("rs-wmuted", "rs-mono", over && "bad")}>
          {prompt.length.toLocaleString("en-US")} / {MAX_PROMPT_CHARS.toLocaleString("en-US")}
        </span>
      </div>
      <div className={cls("rs-cap", "sm", "rs-wgap", pictureCount > maxPictures && "rs-wover")}>
        Upload order · {pictureCount} of {maxPictures} pictures
      </div>
      <ol className="rs-worder">
        {order.map((u) => (
          <li key={u.token}>
            <code className={u.token === hot ? "hot" : undefined}>{u.token}</code> {orderWord(u)}
          </li>
        ))}
      </ol>
      <Hint>
        Generate uploads the files to Atlas in this order and sends the prompt above unchanged; the server builds it
        again from the same inputs.
      </Hint>
    </Group>
  );
}
