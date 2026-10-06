// Job notes and the "sent" mark (2026-10-06, opus5-changes/2026-10-07-models/g-sent-notes) — pure, client-safe.
// Daniel: "we can have like a 'what got sent' tag so we can track good generations always" — the posting hand-off is
// tracked ON the generation (no Review page; parked), and the designer's round 4 "Job notes" fold says why a job was
// made. Both live in the row's params (no migration):
//   params.sent   = { at: ISO, by: "agent" | "user", name } — set on a DONE row only (the History panel's "Mark sent",
//                   the MCP's mark_sent); the key removed = not sent. `name` = the connector token's name for the agent,
//                   the account's display name (profiles.username, else the email's local part) for the user.
//   params.note   = why it was made, ≤ 2,000 characters: passed at creation (`note` on generate_video, upscale_video,
//                   generate_carousel, run_model — next to the guard's stamp) or set later (set_job_note, the note
//                   route); "" clears it. params.noteBy = { by, name, at } when it was written after the creation;
//                   without it the note is the creator's (params.via → the agent, else the user). A model run also
//                   keeps it in params.run.note (run.ts; the note writers keep the two in step) — read as the fallback.
// jobNotes(params) is what the "Why" fold (RailBits.WhyFold — History's side panel and lightbox rail) and the MCP's
// jobView read: the note with its author, then the Wan job's Notes · Extra instruction · Outfit (params.job: goal,
// user, characters[0].outfit.name — the designer's copy), and a carousel slide's pose sentence ("Pose"). A model
// run's prompt input is NOT repeated (the rail shows it). null = nothing to show (the fold is absent).

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** the longest note (the MCP inputs and the note route cap it here) */
export const NOTE_MAX = 2000;

export type SentBy = "agent" | "user";
/** params.sent */
export type SentMark = { at: string; by: SentBy; name: string };

/** params.sent as a SentMark, or null (not sent, or a shape we do not trust: `at` must be a date). */
export function readSent(params: unknown): SentMark | null {
  const s = isObj(params) && isObj(params.sent) ? params.sent : null;
  if (!s || typeof s.at !== "string" || !Number.isFinite(Date.parse(s.at))) return null;
  return { at: s.at, by: s.by === "agent" ? "agent" : "user", name: typeof s.name === "string" ? s.name.trim() : "" };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "26 Sep 18:52" in the viewer's own time (the designer's form) */
export function fmtSentAt(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** who, as the History chip and panel say it: "agent · mac" / "you" */
export const sentWho = (s: Pick<SentMark, "by" | "name">): string => (s.by === "agent" ? (s.name ? `agent · ${s.name}` : "agent") : "you");

/** The History tile's "sent" chip title: "sent · agent · mac · 26 Sep 18:52" / "sent · you · 6 Oct 09:14". */
export function sentTitle(s: SentMark): string {
  return ["sent", sentWho(s), fmtSentAt(s.at)].filter(Boolean).join(" · ");
}

/** The mark a writer puts in params.sent (now, unless `at` is given). */
export function sentMark(by: SentBy, name: string, at = new Date().toISOString()): SentMark {
  return { at, by, name: name.trim().slice(0, 200) };
}

/** params with the mark set (a copy; nothing else touched) — `mark` null = the key removed. */
export function withSent(params: unknown, mark: SentMark | null): Obj {
  const p: Obj = isObj(params) ? { ...params } : {};
  if (mark) p.sent = { at: mark.at, by: mark.by, name: mark.name };
  else delete p.sent;
  return p;
}

/** A note as it is stored: trimmed, at most NOTE_MAX characters; "" / blank / not a string = none (null). */
export function cleanNote(note: unknown): string | null {
  const t = text(note);
  return t ? t.slice(0, NOTE_MAX) : null;
}

/** The note a creating tool spreads into params beside the guard's stamp ({} when there is none). */
export function noteParams(note: unknown): { note?: string } {
  const n = cleanNote(note);
  return n ? { note: n } : {};
}

/** params.noteBy — who wrote the note after the job was made */
export type NoteBy = { by: SentBy; name: string; at: string };

/** params with the note set or cleared (a copy): params.note + params.noteBy; a model run's params.run.note kept in
 *  step (so the fallback never brings a cleared note back). Nothing else touched. */
export function withNote(params: unknown, note: string | null, by: NoteBy): Obj {
  const p: Obj = isObj(params) ? { ...params } : {};
  const n = cleanNote(note);
  if (n) {
    p.note = n;
    p.noteBy = { by: by.by, name: by.name.trim().slice(0, 200), at: by.at };
  } else {
    delete p.note;
    delete p.noteBy;
  }
  if (isObj(p.run)) p.run = { ...p.run, note: n };
  return p;
}

export type NotePair = { label: "Notes" | "Extra instruction" | "Outfit" | "Pose"; value: string };
export type JobNotes = {
  /** why it was made (params.note, else a model run's params.run.note); null = no note, only pairs */
  note: string | null;
  /** who: the note's author (params.noteBy), else the job's maker (params.via → the agent, else the user) */
  by: SentBy;
  /** the agent's token name / the user's display name when known; null = not recorded */
  name: string | null;
  /** the fold's author line: "agent · mac" / "you" */
  author: string;
  /** the Wan job's Notes · Extra instruction · Outfit, a slide's Pose — in that order, only those with words */
  pairs: NotePair[];
};

/** What the "Why" fold shows (see the header) — null when there is nothing. `pose: false` leaves a carousel slide's
 *  sentence out (History's carousel panel and lightbox: the carousel rail already shows each slide's pose). */
export function jobNotes(params: unknown, opts: { pose?: boolean } = {}): JobNotes | null {
  if (!isObj(params)) return null;
  const run = isObj(params.run) ? params.run : null;
  const note = text(params.note) ?? text(run?.note);
  const pairs: NotePair[] = [];
  const job = isObj(params.job) ? params.job : null;
  if (job) {
    const goal = text(job.goal);
    const extra = text(job.user);
    const ch0 = Array.isArray(job.characters) && isObj(job.characters[0]) ? job.characters[0] : null;
    const outfit = ch0 && isObj(ch0.outfit) ? text(ch0.outfit.name) : null;
    if (goal) pairs.push({ label: "Notes", value: goal });
    if (extra) pairs.push({ label: "Extra instruction", value: extra });
    if (outfit) pairs.push({ label: "Outfit", value: outfit });
  }
  const sentence = opts.pose !== false && isObj(params.carousel) ? text(params.carousel.sentence) : null;
  if (sentence) pairs.push({ label: "Pose", value: sentence });
  if (!note && !pairs.length) return null;
  const noteBy = note && isObj(params.noteBy) ? params.noteBy : null;
  const via = isObj(params.via) ? params.via : null;
  const by: SentBy = noteBy ? (noteBy.by === "agent" ? "agent" : "user") : via ? "agent" : "user";
  const name = noteBy ? text(noteBy.name) : via ? text(via.tokenName) : null;
  return { note, by, name, author: sentWho({ by, name: name ?? "" }), pairs };
}

/** The fold's closed line, after "Why:": "<name>: <note>" (the designer's "Daniel: redo c-014 …"), the note alone
 *  when no name is recorded; with no note, the pairs ("Notes: … · Outfit: …"). */
export function whyLine(n: JobNotes): string {
  if (n.note) return n.name ? `${n.name}: ${n.note}` : n.note;
  return n.pairs.map((p) => `${p.label}: ${p.value}`).join(" · ");
}
