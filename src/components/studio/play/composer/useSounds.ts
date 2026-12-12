"use client";

// AU1 (2026-12-12, docs/changes/2026-12-12-studio-sounds.md): the sounds of a plain model in the Studio's bar
// (lib/studio/sounds.ts). While the model has an audio input:
//   - the bar takes audio files (useBarSounds: dropped on the bar → uploaded → here), each once, up to SOUNDS_MAX; one past
//     the model's room is added left out, as a picture is (UR1);
//   - her agency voices (the Character page's voice tiles — the listing read once, GET /api/trending/voices) can be added
//     with one pick: POST /api/studio/voice-sample copies the voice's sample to our storage (free, once), then it is a sound.
// The sounds the try sends (`sent`) go into the model's audio input (buildStudioInputs); on a model without one they stay on
// the page, greyed, and are not sent.
import { useCallback, useMemo, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { useBarSounds } from "../source/useBar";
import { useAgencyVoicesWhen } from "../herVoice/useHerVoice";
import { voicesForNames, type AgencyVoice } from "@/lib/trending/agencyVoices";
import type { FieldSpec } from "@/lib/models/types";
import type { StudioDraft } from "@/lib/studio/play";
import { SOUNDS_MAX, soundRoomOf, soundTagsOf, soundUsed, soundsLine, usedSounds, type StudioSound } from "@/lib/studio/sounds";

type CopiedSample = { url?: unknown; label?: unknown; voiceId?: unknown; error?: unknown };

/** the list with `more` added: each once (a voice once), up to SOUNDS_MAX; past the model's room → left out */
function withSounds(cur: readonly StudioSound[], more: readonly StudioSound[], room: number): { next: StudioSound[]; out: number } {
  const next = [...cur];
  let out = 0;
  for (const s of more) {
    if (next.length >= SOUNDS_MAX) break;
    if (next.some((x) => x.url === s.url || (s.voiceId && x.voiceId === s.voiceId))) continue;
    const full = usedSounds(next).length >= room;
    if (full) out++;
    next.push(soundUsed(s, !full));
  }
  return { next, out };
}

export function useSounds(opts: {
  /** a plain model is in the bar (not an engine) */
  on: boolean;
  fields: readonly FieldSpec[] | null;
  modelName: string;
  draft: StudioDraft | null;
  setDraft: (f: (d: StudioDraft) => StudioDraft) => void;
  characterId: string | null;
  agencyNames: readonly string[] | null;
}) {
  const { setDraft, modelName } = opts;
  const list = useMemo(() => opts.draft?.sounds ?? [], [opts.draft?.sounds]);
  const room = opts.on && opts.fields ? soundRoomOf(opts.fields) : 0;
  const takes = room > 0;
  const sent = useMemo(() => (takes ? usedSounds(list) : []), [takes, list]);
  const tags = useMemo(() => soundTagsOf(list), [list]);

  const add = useCallback(
    (more: StudioSound[]) => {
      if (!more.length) return;
      // the toast from the list as shown; the list itself from the newest draft (uploads land one after the other)
      const r = withSounds(list, more, room);
      if (r.out) toast({ kind: "ok", title: r.out > 1 ? `${r.out} added, left out` : "Added, left out", detail: `${modelName} takes at most ${room} sound${room === 1 ? "" : "s"}. Tick one to use it.` });
      setDraft((d) => ({ ...d, sounds: withSounds(d.sounds ?? [], more, room).next }));
    },
    [setDraft, room, modelName, list],
  );
  useBarSounds(takes ? add : null);

  const toggle = (url: string) => {
    const s = list.find((x) => x.url === url);
    if (!s) return;
    const on = !!s.off;
    if (on && usedSounds(list).length >= room) return toast({ kind: "err", title: `${modelName}: not used`, detail: `It takes at most ${room} sound${room === 1 ? "" : "s"}. Leave another one out first.` });
    setDraft((d) => ({ ...d, sounds: (d.sounds ?? []).map((x) => (x.url === url ? soundUsed(x, on) : x)) }));
  };
  const remove = (url: string) => setDraft((d) => ({ ...d, sounds: (d.sounds ?? []).filter((x) => x.url !== url) }));
  const clear = () => setDraft((d) => ({ ...d, sounds: [] }));

  // her voices: the agency's listing (once a page load), hers by her agency names
  const listing = useAgencyVoicesWhen(takes && !!opts.characterId);
  const hers = useMemo<AgencyVoice[]>(() => (listing ? voicesForNames(listing, opts.agencyNames ?? []) : []), [listing, opts.agencyNames]);
  const [bringing, setBringing] = useState<string | null>(null);
  const addHer = async (voiceId: string) => {
    if (bringing) return;
    const v = hers.find((x) => x.voice_id === voiceId);
    if (!v) return;
    setBringing(voiceId);
    try {
      const res = await fetch("/api/studio/voice-sample", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voiceId }) });
      const b = (await res.json().catch(() => null)) as CopiedSample | null;
      if (!res.ok || typeof b?.url !== "string") throw new Error(typeof b?.error === "string" ? b.error : `HTTP ${res.status}`);
      add([{ url: b.url, label: typeof b.label === "string" && b.label ? b.label : v.voice_name, from: "Her voice", voiceId }]);
    } catch (e) {
      toast({ kind: "err", title: "Her voice was not added", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBringing(null);
    }
  };
  /** her voices not in the bar yet */
  const toAdd = useMemo(() => hers.filter((v) => !list.some((s) => s.voiceId === v.voice_id)), [hers, list]);

  return {
    list,
    takes,
    sent,
    tags,
    /** the count line's part ("Sounds 1 of 10"; "" when the model takes none) */
    line: takes && opts.fields ? soundsLine(opts.fields, sent.length) : "",
    /** why a sound is greyed (the model takes none), else null */
    refused: takes ? null : `${modelName} takes no audio: not sent`,
    toggle,
    remove,
    clear,
    hers: toAdd,
    addHer,
    bringing,
  };
}
export type SoundsApi = ReturnType<typeof useSounds>;
