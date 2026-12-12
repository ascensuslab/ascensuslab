"use client";

// DB1 (2026-12-12, docs/changes/2026-12-12-dubbing.md): Dubbing — a video's speech in another language, in the speaker's
// own cloned voice (ElevenLabs Dubbing). For a login on the RealVoice preview gate only (the page 404s for anyone else).
//   - the title row: Dubbing · what it does
//   - New dub: Link | Upload (an upload goes straight to our storage — the presigned PUT, lib/uploadClient — as soon as
//     it is picked; ElevenLabs then reads it by its URL) · Dub into (the language menu, Common first) · Spoken in (Auto-
//     detect) · More options (folded: Speakers, Keep background sound, Highest resolution, Watermark, Only a part From /
//     To in seconds) · Dub (the black main action; ElevenLabs is paid by the agency's plan, so no price on it)
//   - Your dubs, newest first: working (a sweep bar, the time since it started — the polling survives a reload: the
//     list is the server's), done (the player — never autoplayed —, Download, Delete), failed (the reason, Delete).
//     Delete asks again in place (no native dialog).
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import Button from "@/components/ui/Button";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { toast } from "@/components/ui/feedback";
import { uploadFile } from "@/lib/uploadClient";
import { DEFAULT_DUB_TARGET, dubLanguageGroups, dubLanguageName } from "@/lib/dubbing/languages";
import { DUB_MAX_SPEAKERS, LINK_LABEL, linkKindOf } from "@/lib/dubbing/model";
import type { DubView } from "@/lib/dubbing/view";
import { startDub, useDubs, type DubBody } from "./useDubs";

export const DUB_COPY = {
  title: "Dubbing",
  sub: "Translate a video's speech into another language, in the speaker's own voice.",
  link: "Link",
  upload: "Upload",
  linkPh: "Paste a YouTube, TikTok, Instagram, X or video file link",
  dropHere: "Drop a video here, or choose one",
  choose: "Choose a video",
  into: "Dub into",
  from: "Spoken in",
  more: "More options",
  less: "Fewer options",
  speakers: "Speakers",
  keepBg: "Keep background sound",
  keepBgTip: "Keep the music and sounds under the new voices (off: only the voices)",
  hiRes: "Highest resolution",
  hiResTip: "Render the dubbed video at the highest resolution ElevenLabs can",
  watermark: "Watermark",
  watermarkTip: "ElevenLabs' watermark on the video (some plans require it)",
  part: "Only a part",
  partTip: "Dub only these seconds of the video (empty = from the start / to the end)",
  fromS: "From (s)",
  toS: "To (s)",
  dub: "Dub",
  dubbing: "Starting…",
  yours: "Your dubs",
  none: "No dubs yet.",
  working: "Dubbing",
  failed: "Failed",
  download: "Download",
  del: "Delete",
  delAsk: "Delete this dub?",
  delYes: "Delete",
  cancel: "Cancel",
  deleted: "Dub deleted",
  uploading: (pct: number) => `Uploading ${pct}%`,
} as const;

const Chevron = () => (
  <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9l6 6 6-6" />
  </svg>
);
const Tick = () => (
  <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/** "0:13", "1:02:05" */
export function clock(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec < 0) return "";
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

/** a menu of languages (Common first, then all A–Z), with Auto-detect on top when `auto` */
function LangMenu({ value, onPick, auto = false, label, disabled }: { value: string; onPick: (code: string) => void; auto?: boolean; label: string; disabled?: boolean }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const groups = useMemo(() => dubLanguageGroups(), []);
  const row = (code: string, name: string, key: string) => (
    <button
      key={key}
      type="button"
      role="menuitemradio"
      aria-checked={code === value}
      className={`rv-row${code === value ? " on" : ""}`}
      onClick={() => {
        onPick(code);
        setOpen(false);
      }}
    >
      <span className="ck">{code === value ? <Tick /> : null}</span>
      <span className="nm">{name}</span>
    </button>
  );
  return (
    <>
      <button ref={btn} type="button" className="rv-menu" aria-haspopup="menu" aria-expanded={open} aria-label={label} disabled={disabled} onClick={() => setOpen((o) => !o)} data-db-lang={value}>
        <span className="v">{dubLanguageName(value)}</span>
        <Chevron />
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} className="rv-pop" role="menu" label={label}>
        {auto && row("auto", "Auto-detect", "auto")}
        {groups.map((g) => (
          <div key={g.group} role="group" aria-label={g.group}>
            <div className="g">{g.group}</div>
            {g.items.map((l) => row(l.code, l.name, `${g.group}-${l.code}`))}
          </div>
        ))}
      </AnchoredPop>
    </>
  );
}

function SpeakersMenu({ value, onPick }: { value: number; onPick: (n: number) => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const opts = [0, ...Array.from({ length: DUB_MAX_SPEAKERS }, (_, i) => i + 1)];
  const name = (n: number) => (n === 0 ? "Auto" : String(n));
  return (
    <>
      <button ref={btn} type="button" className="rv-menu" aria-haspopup="menu" aria-expanded={open} aria-label={DUB_COPY.speakers} onClick={() => setOpen((o) => !o)} data-db-speakers={value}>
        <span className="v">{name(value)}</span>
        <Chevron />
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} className="rv-pop db-pop-s" role="menu" label={DUB_COPY.speakers}>
        {opts.map((n) => (
          <button
            key={n}
            type="button"
            role="menuitemradio"
            aria-checked={n === value}
            className={`rv-row${n === value ? " on" : ""}`}
            onClick={() => {
              onPick(n);
              setOpen(false);
            }}
          >
            <span className="ck">{n === value ? <Tick /> : null}</span>
            <span className="nm">{name(n)}</span>
          </button>
        ))}
      </AnchoredPop>
    </>
  );
}

function Toggle({ on, onChange, label, title, data }: { on: boolean; onChange: (v: boolean) => void; label: string; title: string; data: string }) {
  return (
    <label className="rv-opt rv-switch" title={title}>
      <button type="button" role="switch" aria-checked={on} aria-label={label} className={`rv-tog${on ? " on" : ""}`} onClick={() => onChange(!on)} data-db-opt={data} />
      <span className="l ink">{label}</span>
    </label>
  );
}

type Upload = { name: string; pct: number; url: string | null; error: string | null };

function NewDub({ onMade }: { onMade: (d: DubView) => void }) {
  const [kind, setKind] = useState<"link" | "upload">("link");
  const [link, setLink] = useState("");
  const [up, setUp] = useState<Upload | null>(null);
  const [target, setTarget] = useState(DEFAULT_DUB_TARGET);
  const [sourceLang, setSourceLang] = useState("auto");
  const [more, setMore] = useState(false);
  const [speakers, setSpeakers] = useState(0);
  const [keepBg, setKeepBg] = useState(true);
  const [hiRes, setHiRes] = useState(false);
  const [watermark, setWatermark] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const fileIn = useRef<HTMLInputElement>(null);
  const upSeq = useRef(0);

  const site = linkKindOf(link.trim());
  const linkBad = link.trim() !== "" && !site;
  const ready = kind === "link" ? !!site : !!up?.url;
  const canGo = ready && !busy;

  async function pick(file: File | null | undefined) {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("video/")) {
      setUp({ name: file.name, pct: 0, url: null, error: "Choose a video file (MP4, MOV or WebM)." });
      return;
    }
    const seq = ++upSeq.current;
    setUp({ name: file.name, pct: 0, url: null, error: null });
    try {
      const url = await uploadFile(file, { library: false, onProgress: (f) => upSeq.current === seq && setUp((u) => (u ? { ...u, pct: Math.round(f * 100) } : u)) });
      if (upSeq.current === seq) setUp({ name: file.name, pct: 100, url, error: null });
    } catch (e) {
      if (upSeq.current === seq) setUp({ name: file.name, pct: 0, url: null, error: e instanceof Error ? e.message : String(e) });
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    void pick(e.dataTransfer.files?.[0]);
  };

  async function go() {
    if (!canGo) return;
    setBusy(true);
    setError(null);
    const num = (s: string) => (s.trim() === "" ? null : Number(s));
    const body: DubBody = {
      source: kind === "link" ? { kind: "link", url: link.trim() } : { kind: "upload", url: up!.url!, filename: up!.name },
      target,
      sourceLang,
      speakers,
      keepBackground: keepBg,
      highestResolution: hiRes,
      watermark,
      start: num(from),
      end: num(to),
    };
    try {
      const d = await startDub(body);
      onMade(d);
      if (kind === "link") setLink("");
      else setUp(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="db-new rv-say" aria-label="New dub">
      <div className="hl-seg db-kind" role="radiogroup" aria-label="Source">
        {(["link", "upload"] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? "on" : undefined} onClick={() => setKind(k)} data-db-kind={k}>
            {k === "link" ? DUB_COPY.link : DUB_COPY.upload}
          </button>
        ))}
      </div>

      {kind === "link" ? (
        <div className="db-linkrow">
          <input
            className={`db-in db-link${linkBad ? " bad" : ""}`}
            type="url"
            inputMode="url"
            placeholder={DUB_COPY.linkPh}
            aria-label="Video link"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void go()}
            data-db-link
          />
          {site && <span className="db-tag" data-db-site={site}>{LINK_LABEL[site]}</span>}
        </div>
      ) : (
        <div
          className={`db-drop${drag ? " over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
          data-db-drop
        >
          <input ref={fileIn} type="file" accept="video/*" hidden onChange={(e) => void pick(e.target.files?.[0])} />
          {up ? (
            <div className="db-file">
              <span className="nm" title={up.name}>{up.name}</span>
              {up.error ? <span className="err">{up.error}</span> : up.url ? <span className="ok">Ready</span> : <span className="m">{DUB_COPY.uploading(up.pct)}</span>}
              <Button variant="ghost" size="sm" onClick={() => fileIn.current?.click()}>
                {DUB_COPY.choose}
              </Button>
            </div>
          ) : (
            <div className="db-file">
              <span className="m">{DUB_COPY.dropHere}</span>
              <Button variant="ghost" size="sm" onClick={() => fileIn.current?.click()}>
                {DUB_COPY.choose}
              </Button>
            </div>
          )}
          {up && !up.url && !up.error && <ProgressBar pct={up.pct} label="Upload" />}
        </div>
      )}

      <div className="rv-opts">
        <span className="rv-opt">
          <span className="l">{DUB_COPY.into}</span>
          <LangMenu value={target} onPick={setTarget} label={DUB_COPY.into} />
        </span>
        <span className="rv-opt">
          <span className="l">{DUB_COPY.from}</span>
          <LangMenu value={sourceLang} onPick={setSourceLang} auto label={DUB_COPY.from} />
        </span>
        <span className="hl-spacer" />
        <button type="button" className="db-more" aria-expanded={more} onClick={() => setMore((m) => !m)} data-db-more>
          {more ? DUB_COPY.less : DUB_COPY.more}
          <Chevron />
        </button>
      </div>

      {more && (
        <div className="rv-opts db-adv" data-db-adv>
          <span className="rv-opt">
            <span className="l">{DUB_COPY.speakers}</span>
            <SpeakersMenu value={speakers} onPick={setSpeakers} />
          </span>
          <Toggle on={keepBg} onChange={setKeepBg} label={DUB_COPY.keepBg} title={DUB_COPY.keepBgTip} data="keep-bg" />
          <Toggle on={hiRes} onChange={setHiRes} label={DUB_COPY.hiRes} title={DUB_COPY.hiResTip} data="hi-res" />
          <Toggle on={watermark} onChange={setWatermark} label={DUB_COPY.watermark} title={DUB_COPY.watermarkTip} data="watermark" />
          <span className="rv-opt" title={DUB_COPY.partTip}>
            <span className="l">{DUB_COPY.part}</span>
            <input className="db-in db-sec" type="number" min={0} step={1} inputMode="numeric" placeholder={DUB_COPY.fromS} aria-label={DUB_COPY.fromS} value={from} onChange={(e) => setFrom(e.target.value)} data-db-from />
            <input className="db-in db-sec" type="number" min={0} step={1} inputMode="numeric" placeholder={DUB_COPY.toS} aria-label={DUB_COPY.toS} value={to} onChange={(e) => setTo(e.target.value)} data-db-to />
          </span>
        </div>
      )}

      <div className="db-foot">
        {error ? (
          <p className="db-err" role="alert" data-db-error>
            {error}
          </p>
        ) : linkBad && kind === "link" ? (
          <p className="db-err">That isn&apos;t a link.</p>
        ) : (
          <span />
        )}
        <Button onClick={() => void go()} disabled={!canGo} data-db-go>
          {busy ? DUB_COPY.dubbing : DUB_COPY.dub}
        </Button>
      </div>
    </section>
  );
}

function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

function DubCard({ d, pollError, onDelete }: { d: DubView; pollError?: string; onDelete: (id: string) => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const now = useNow(d.state === "working");
  const from = d.detectedLang ?? d.sourceLang;
  const site = d.source.kind === "upload" ? LINK_LABEL.upload : LINK_LABEL[d.source.site];
  const part = d.options.start !== null || d.options.end !== null ? `${clock(d.options.start ?? 0)}–${d.options.end !== null ? clock(d.options.end) : "end"}` : null;
  const since = Math.max(0, (now - Date.parse(d.created_at)) / 1000);
  const meta = [site, part, d.state === "done" ? clock(d.durationSec) : null, d.options.watermark ? "Watermark" : null].filter(Boolean).join(" · ");

  async function del() {
    setDeleting(true);
    try {
      await onDelete(d.id);
      toast({ kind: "ok", title: DUB_COPY.deleted });
    } catch (e) {
      toast({ kind: "err", title: e instanceof Error ? e.message : String(e) });
      setDeleting(false);
      setAsking(false);
    }
  }

  return (
    <article className={`db-card is-${d.state}`} data-db-dub={d.id} data-db-state={d.state}>
      <div className="db-media">
        {d.state === "done" && d.fileUrl ? (
          d.ext === "mp3" ? (
            <audio className="db-audio" src={d.fileUrl} controls preload="metadata" />
          ) : (
            <video className="db-video" src={d.fileUrl} controls preload="metadata" playsInline />
          )
        ) : (
          <div className={`db-ph${d.state === "failed" ? " bad" : ""}`}>
            {d.state === "working" ? (
              <>
                <span className="t">{DUB_COPY.working}</span>
                <span className="m pg-n">{clock(since)}{d.expectedSec ? ` · about ${Math.max(1, Math.round(d.expectedSec / 60))} min` : ""}</span>
                <ProgressBar pct={null} sweep label="Dubbing" />
              </>
            ) : (
              <span className="t">{DUB_COPY.failed}</span>
            )}
          </div>
        )}
      </div>
      <div className="db-info">
        <b className="nm" title={d.name}>{d.name}</b>
        <span className="lang">
          {dubLanguageName(from)} → {dubLanguageName(d.target)}
        </span>
        {meta && <span className="m">{meta}</span>}
        {d.state === "failed" && d.error && <p className="db-err">{d.error}</p>}
        {d.state === "working" && pollError && <p className="db-err">{pollError}</p>}
        <div className="db-acts">
          {asking ? (
            <>
              <span className="m">{DUB_COPY.delAsk}</span>
              <Button variant="danger" size="sm" disabled={deleting} onClick={() => void del()} data-db-del-yes>
                {DUB_COPY.delYes}
              </Button>
              <Button variant="ghost" size="sm" disabled={deleting} onClick={() => setAsking(false)}>
                {DUB_COPY.cancel}
              </Button>
            </>
          ) : (
            <>
              {d.downloadUrl && (
                <a className="rs-btn ghost sm db-dl" href={d.downloadUrl} download data-db-download>
                  {DUB_COPY.download}
                </a>
              )}
              <Button variant="ghost" size="sm" onClick={() => setAsking(true)} data-db-del>
                {DUB_COPY.del}
              </Button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}

export default function DubbingPage() {
  const { dubs, error, pollErrors, add, remove } = useDubs();
  return (
    <div className="db-root" data-testid="dubbing-page">
      <div className="db-head">
        <h1 className="t">{DUB_COPY.title}</h1>
        <p className="s">{DUB_COPY.sub}</p>
      </div>
      <div className="db-body">
        <NewDub onMade={add} />
        <h2 className="db-h2">{DUB_COPY.yours}</h2>
        {error ? (
          <p className="db-err">{error}</p>
        ) : dubs === null ? (
          <ProgressBar pct={null} sweep label="Loading" />
        ) : dubs.length === 0 ? (
          <p className="db-none">{DUB_COPY.none}</p>
        ) : (
          <div className="db-list">
            {dubs.map((d) => (
              <DubCard key={d.id} d={d} pollError={pollErrors[d.id]} onDelete={remove} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
