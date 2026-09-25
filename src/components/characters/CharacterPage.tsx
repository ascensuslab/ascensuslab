"use client";

// /characters/[id] — one character (docs/CHARACTERS_BULK_WAN.md §7). The inspector holds the
// character itself: its name and gender (and Delete), References (face / body / expression sheet
// — the default of each is what a job uses), Default outfit (one picture of the wardrobe library,
// "Wardrobe (2026-09-25b)" — chosen in the WardrobeFinder, saved as default_outfit_id) and Defaults
// (notes for Gemini, extra instruction, video settings — Studio › Video fills them in when its own
// fields are still empty). The main column shows the videos made with it, newest first; a click
// reuses one in the Studio. Every file goes to our R2 first (uploadFile with the refs scope), then
// the asset is recorded (/api/characters/assets); the list is then read again, so the defaults
// shown are the server's.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { Group } from "@/components/studio/Inspector";
import { WanSlot } from "@/components/studio/WanSlot";
import Button from "@/components/ui/Button";
import { confirm as confirmDialog } from "@/components/ui/Dialog";
import { WardrobePickRow } from "@/components/ui/WardrobeFinder";
import GridTile from "@/components/ui/GridTile";
import LazyVideo from "@/components/ui/LazyVideo";
import { Check, Hint, Input, Label, Seg, Select, Textarea } from "@/components/ui/fields";
import { toast, ToastHost } from "@/components/ui/feedback";
import {
  CHARACTER_NAME_MAX,
  addCharacterAsset,
  defaultAsset,
  deleteCharacter,
  fetchCharacters,
  removeAsset,
  setDefaultAsset,
  updateCharacter,
  type CharacterAsset,
  type CharacterPatch,
  type CharacterRole,
  type CharacterWithAssets,
} from "@/lib/characters";
import { parallel } from "@/lib/parallel";
import { fmtUsd } from "@/lib/pricing";
import { createClient } from "@/lib/supabase/client";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { uploadFile } from "@/lib/uploadClient";
import { isVideoRow, wanAtlasUsd } from "@/lib/useSpend";
import { WAN_RATIOS, WAN_RESOLUTIONS } from "@/lib/wan/settings";
import type { WanRatio, WanResolution } from "@/lib/wan/types";
import type { WardrobeItem } from "@/lib/wardrobe";
import { GENDERS, errText, imageSize, isMigrationError, plural } from "./characterUi";

const cls = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");

type RefRole = "face" | "body" | "expressions";
const REFS: { role: RefRole; title: string; hint: string }[] = [
  { role: "face", title: "Face", hint: "face, hair and complexion · needed for a video" },
  { role: "body", title: "Body", hint: "body and proportions · optional" },
  { role: "expressions", title: "Expression sheet", hint: "four panels of expressions · optional" },
];

/** A file on its way to R2 (shown with its local preview until the asset is recorded). */
type Pending = { uid: number; role: CharacterRole; name: string; preview: string };

type Defaults = { notes: string; extra: string; resolution: WanResolution; ratio: WanRatio; describe: boolean };
/** The saved defaults as the form shows them (unset settings = the Studio's own defaults). */
const toDefaults = (c: CharacterWithAssets): Defaults => ({
  notes: c.notes ?? "",
  extra: c.extra ?? "",
  resolution: c.settings?.resolution ?? "480p",
  ratio: c.settings?.ratio ?? "adaptive",
  describe: c.settings?.describe === true,
});
const sameDefaults = (a: Defaults, b: Defaults) =>
  a.notes === b.notes && a.extra === b.extra && a.resolution === b.resolution && a.ratio === b.ratio && a.describe === b.describe;

/** The generations columns the Videos grid reads (the user's own rows, RLS). */
type VideoRow = {
  id: string;
  status: string;
  prompt: string | null;
  mode: string | null;
  params: Record<string, unknown> | null;
  image_urls: string[] | null;
  error: string | null;
  created_at: string;
};
const VIDEO_COLS = "id, status, prompt, mode, params, image_urls, error, created_at";
const VIDEO_LIMIT = 200;
const isLive = (r: VideoRow) => r.status !== "completed" && r.status !== "failed";
/** "[video] wan3 · 10s · 480p — notes…" → "wan3 · 10s · 480p — notes…" */
const rowLabel = (r: VideoRow) => (r.prompt ?? "").replace(/^\[video\]\s*/, "") || "video";

type Load = "loading" | "ok" | "missing" | "notfound" | "error";

export default function CharacterPage({ id }: { id: string }) {
  const router = useRouter();
  const cid = id.toLowerCase();
  const [c, setC] = useState<CharacterWithAssets | null>(null);
  const [load, setLoad] = useState<Load>("loading");
  const [loadError, setLoadError] = useState("");
  const seq = useRef(0); // the newest read wins; a write's answer beats any read still under way
  const uidRef = useRef(0);
  const [pending, setPending] = useState<Pending[]>([]);
  const [working, setWorking] = useState<ReadonlySet<string>>(new Set()); // asset ids being changed
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [draft, setDraft] = useState<Defaults | null>(null); // null = the saved values, untouched
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState<VideoRow[] | null>(null);
  const [rowsError, setRowsError] = useState<string | null>(null);

  /** Read the character again (the list route; there is no one-character GET). `quiet`: a
   *  failure after the first load only toasts and keeps what is shown. */
  const reload = useCallback(
    async (quiet = false) => {
      const my = ++seq.current;
      try {
        const found = (await fetchCharacters()).find((x) => x.id === cid) ?? null;
        if (my !== seq.current) return;
        setC(found);
        setLoad(found ? "ok" : "notfound");
      } catch (e) {
        if (my !== seq.current) return;
        const msg = errText(e);
        if (quiet) {
          toast({ title: "The character could not be read again", detail: msg });
          return;
        }
        setLoadError(msg);
        setLoad(isMigrationError(msg) ? "missing" : "error");
      }
    },
    [cid],
  );
  /** A write answered with the whole character: show it (and drop older reads in flight). */
  const settle = (next: CharacterWithAssets) => {
    seq.current++;
    setC(next);
  };

  useEffect(() => {
    queueMicrotask(() => void reload());
  }, [reload]);

  const loadVideos = useCallback(async () => {
    const { data, error } = await createClient()
      .from("generations")
      .select(VIDEO_COLS)
      .eq("character_id", cid)
      .order("created_at", { ascending: false })
      .limit(VIDEO_LIMIT);
    if (error) {
      setRowsError(error.message);
      setRows((r) => r ?? []);
      return;
    }
    setRowsError(null);
    setRows((data ?? []) as VideoRow[]);
  }, [cid]);

  useEffect(() => {
    if (load !== "ok") return;
    queueMicrotask(() => void loadVideos());
  }, [load, loadVideos]);

  // no Realtime here: read again every 15 s while a video is still being made
  const live = (rows ?? []).some(isLive);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => void loadVideos(), 15_000);
    return () => clearInterval(t);
  }, [live, loadVideos]);

  // ── the character's fields ──
  async function patch(p: CharacterPatch, what: string): Promise<boolean> {
    if (!c) return false;
    try {
      settle(await updateCharacter(c.id, p));
      return true;
    } catch (e) {
      toast({ title: `The ${what} could not be saved`, detail: errText(e) });
      return false;
    }
  }

  /** The default outfit: a wardrobe outfit, or none (null). The answer is the whole character;
   *  it is then read again (the finder may have changed the library meanwhile). */
  async function pickDefaultOutfit(item: WardrobeItem | null) {
    if (!c || (c.default_outfit?.id ?? null) === (item?.id ?? null)) return;
    if (await patch({ default_outfit_id: item?.id ?? null }, "default outfit")) await reload(true);
  }

  async function saveName() {
    if (!c || nameDraft === null) return;
    const name = nameDraft.trim();
    setNameDraft(null);
    if (!name || name === c.name) return; // empty → back to the saved name
    await patch({ name }, "name");
  }

  async function saveDefaults() {
    if (!c || !draft || saving) return;
    setSaving(true);
    const ok = await patch(
      {
        notes: draft.notes,
        extra: draft.extra,
        settings: { resolution: draft.resolution, ratio: draft.ratio, describe: draft.describe },
      },
      "defaults",
    );
    setSaving(false);
    if (ok) {
      setDraft(null);
      toast({ kind: "ok", title: "Defaults saved" });
    }
  }

  async function remove() {
    if (!c) return;
    const ok = await confirmDialog({
      title: `Delete ${c.name}?`,
      body: "Its pictures leave this list (the files stay in storage) and its videos stay in History, no longer linked to it. This can't be undone.",
      confirmLabel: "Delete character",
    });
    if (!ok) return;
    try {
      await deleteCharacter(c.id);
      router.push("/characters");
    } catch (e) {
      toast({ title: "The character could not be deleted", detail: errText(e) });
    }
  }

  // ── pictures ──
  /** Upload files for a role (R2 first, under the character's folder), record each as an
   *  asset, then read the character again. `makeDefault`: the new picture becomes the role's
   *  default (the references); otherwise only a role's first picture does (server rule). */
  async function addFiles(role: CharacterRole, files: File[], makeDefault = false) {
    if (!c) return;
    const pics = files.filter((f) => f.type.startsWith("image/"));
    if (pics.length < files.length) {
      toast({ title: "Pictures only", detail: `${plural(files.length - pics.length, "file")} skipped` });
    }
    if (!pics.length) return;
    const characterId = c.id;
    const items = pics.map((file) => ({ file, uid: ++uidRef.current, preview: URL.createObjectURL(file) }));
    setPending((p) => [...p, ...items.map(({ file, uid, preview }) => ({ uid, role, name: file.name, preview }))]);
    await parallel(items, 3, async ({ file, preview }) => {
      try {
        const size = await imageSize(preview);
        const url = await uploadFile(file, { scope: { kind: "refs", characterId } });
        await addCharacterAsset({
          characterId,
          role,
          url,
          name: file.name,
          width: size?.w ?? null,
          height: size?.h ?? null,
          makeDefault,
        });
      } catch (e) {
        toast({ title: "Upload failed", detail: `${file.name}: ${errText(e)}` });
      }
    });
    await reload(true);
    setPending((p) => p.filter((x) => !items.some((it) => it.uid === x.uid)));
    for (const it of items) URL.revokeObjectURL(it.preview);
  }

  /** Make an asset its role's default, or remove it (a removed default passes to the next). */
  async function changeAsset(a: CharacterAsset, how: "default" | "remove") {
    if (working.has(a.id)) return;
    setWorking((w) => new Set(w).add(a.id));
    try {
      if (how === "default") await setDefaultAsset(a.id);
      else await removeAsset(a.id);
      await reload(true);
    } catch (e) {
      toast({ title: how === "default" ? "The default could not be changed" : "The picture could not be removed", detail: errText(e) });
    } finally {
      setWorking((w) => {
        const next = new Set(w);
        next.delete(a.id);
        return next;
      });
    }
  }
  const makeDefault = (a: CharacterAsset) => void changeAsset(a, "default");
  const dropAsset = (a: CharacterAsset) => void changeAsset(a, "remove");

  // ── render ──
  const done = (rows ?? []).filter((r) => r.status === "completed");
  const atlasTotal = done.reduce((s, r) => s + wanAtlasUsd(r), 0);
  const shown = c ? (draft ?? toDefaults(c)) : null;
  const dirty = !!c && !!draft && !sameDefaults(draft, toDefaults(c));
  const edit = (p: Partial<Defaults>) => c && setDraft((d) => ({ ...(d ?? toDefaults(c)), ...p }));

  let body: React.ReactNode;
  if (load !== "ok" || !c) {
    body = (
      <div className="rs-hempty">
        {load === "loading" ? (
          <div className="t">Loading…</div>
        ) : load === "missing" ? (
          <>
            <div className="t">Characters needs its database tables</div>
            <div className="d">{loadError} in the Supabase SQL editor</div>
          </>
        ) : load === "notfound" ? (
          <>
            <div className="t">Character not found (or it isn&apos;t yours).</div>
            <div className="d">
              <Link href="/characters">Back to Characters</Link>
            </div>
          </>
        ) : (
          <>
            <div className="t">The character could not be loaded</div>
            <div className="d">{loadError}</div>
          </>
        )}
      </div>
    );
  } else if (rows === null) {
    body = (
      <div className="rs-hempty">
        <div className="t">Loading the videos…</div>
      </div>
    );
  } else if (rows.length === 0) {
    body = (
      <div className="rs-hempty">
        <div className="t">{rowsError ? "The videos could not be loaded" : `No videos with ${c.name} yet`}</div>
        <div className="d">
          {rowsError ?? `pick ${c.name} as Subject 1 in Studio › Video and generate — the video lands here`}
        </div>
      </div>
    );
  } else {
    body = (
      <div className="rs-hgrid">
        {rows.map((r) => {
          const url = r.image_urls?.[0];
          const label = rowLabel(r);
          const reuse = `/?reuse=${r.id}`;
          return (
            <div key={r.id} className="rs-chartile">
              <GridTile
                url={url}
                skel={!url && r.status !== "failed"}
                fail={r.status === "failed" ? { word: "failed", reason: r.error ?? undefined } : null}
                renderMedia={url && isVideoRow(r) ? () => <LazyVideo src={url} /> : undefined}
                meta={isLive(r) ? "rendering…" : new Date(r.created_at).toLocaleString()}
                title="Reuse these inputs in the Studio"
                onOpen={() => router.push(reuse)}
              />
              <Link href={reuse} className="rs-charcap" title={label}>
                <span className="lbl">{label}</span>
                <span className="rs-mono">≈ {fmtUsd(wanAtlasUsd(r))} on your Atlas key</span>
              </Link>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <>
      <main className="rs-main">
        <div className="rs-topbar">
          <span className="rs-crumb">
            <Link href="/characters">Characters</Link>
            {c && (
              <>
                {" / "}
                <b>{c.name}</b>
              </>
            )}
          </span>
          <span className="rs-spacer" />
        </div>
        {c && load === "ok" && (
          <div className="rs-secthead">
            <h2 className="rs-sectionhead">Videos</h2>
            <span className="n rs-mono">
              {rows === null
                ? "…"
                : `${plural(rows.length, "video")}${rows.length >= VIDEO_LIMIT ? " (the newest)" : ""} · ≈ ${fmtUsd(atlasTotal)} on your Atlas key`}
            </span>
          </div>
        )}
        <div className="rs-hlist">{body}</div>
      </main>

      <aside className="rs-inspector">
        {c && load === "ok" && shown ? (
          <>
            <div className="rs-insp-body">
              <Group title="Character">
                <div className="rs-charhead">
                  <Input
                    aria-label="name"
                    value={nameDraft ?? c.name}
                    maxLength={CHARACTER_NAME_MAX}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onBlur={() => void saveName()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") setNameDraft(null);
                    }}
                  />
                  <Seg options={GENDERS} value={c.gender} onChange={(gender) => void patch({ gender }, "gender")} />
                </div>
                <Hint>Pick {c.name} for a person in Studio › Video (or in Bulk) to fill that person from here.</Hint>
              </Group>

              <Group title="References">
                <div className="rs-wslots">
                  {REFS.map((r) => {
                    const def = defaultAsset(c, r.role);
                    const all = c.assets[r.role];
                    const up = pending.filter((p) => p.role === r.role).pop();
                    return (
                      <div key={r.role} className="rs-charref" data-role={r.role}>
                        <WanSlot
                          title={r.title}
                          hint={r.hint}
                          slot={
                            up
                              ? { url: "", name: up.name, preview: up.preview, uploading: true }
                              : def
                                ? { url: def.url, name: def.name ?? undefined }
                                : null
                          }
                          meta={def ? `${def.name ?? "picture"} · ${all.length > 1 ? `default of ${all.length}` : "default"}` : undefined}
                          onFile={(f) => void addFiles(r.role, [f], true)}
                          onClear={def && !up ? () => dropAsset(def) : undefined}
                        />
                        {all.length > 1 && (
                          <AssetList assets={all} working={working} onDefault={makeDefault} onRemove={dropAsset} />
                        )}
                      </div>
                    );
                  })}
                </div>
                <Hint>
                  A job uses the default of each (★). A new picture becomes the default; the earlier ones stay listed
                  under it. Drop a file on a slot or click it.
                </Hint>
              </Group>

              <Group title="Default outfit">
                <WardrobePickRow
                  label="Outfit"
                  kind="outfit"
                  item={c.default_outfit ?? null}
                  noneLabel="none"
                  onPick={(item) => void pickDefaultOutfit(item)}
                  onChange={() => void reload(true)}
                />
                <Hint>
                  Worn when {c.name} is picked in Studio › Video or Bulk; a job can choose another outfit from the
                  wardrobe, or none.
                </Hint>
              </Group>

              <Group title="Defaults" tag={dirty ? "not saved" : undefined} tagBad={dirty}>
                <Label>Notes for Gemini</Label>
                <Textarea
                  className="rs-wtext"
                  value={shown.notes}
                  placeholder="e.g. She has no tattoos and wears no jewellery."
                  onChange={(e) => edit({ notes: e.target.value })}
                />
                <div className="rs-wgap">
                  <Label>Extra instruction</Label>
                </div>
                <Textarea
                  className="rs-wtext"
                  value={shown.extra}
                  placeholder="e.g. change from day to night"
                  onChange={(e) => edit({ extra: e.target.value })}
                />
                <div className="rs-wgap">
                  <Label>Resolution</Label>
                </div>
                <Seg
                  options={WAN_RESOLUTIONS.map((r) => ({ value: r, label: r }))}
                  value={shown.resolution}
                  onChange={(resolution) => edit({ resolution })}
                />
                <div className="rs-wgen">
                  <div>
                    <Label>Ratio</Label>
                    <Select value={shown.ratio} onChange={(e) => edit({ ratio: e.target.value as WanRatio })}>
                      {WAN_RATIOS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
                <div className="rs-wgap">
                  <Check on={shown.describe} onChange={(describe) => edit({ describe })}>
                    Add Gemini&apos;s description of the clip to the prompt
                  </Check>
                </div>
                <Hint>
                  Studio › Video fills these in when you pick {c.name} and its own fields are still empty (or at their
                  defaults).
                </Hint>
                <div className="rs-wbar">
                  <Button size="sm" disabled={!dirty || saving} onClick={() => void saveDefaults()}>
                    {saving ? "Saving…" : dirty ? "Save defaults" : "Saved"}
                  </Button>
                  {dirty && (
                    <Button size="sm" variant="quiet" disabled={saving} onClick={() => setDraft(null)}>
                      Undo changes
                    </Button>
                  )}
                </div>
              </Group>
            </div>
            <div className="rs-insp-foot">
              <Button block variant="ghost" onClick={() => void remove()}>
                Delete character…
              </Button>
            </div>
          </>
        ) : (
          <div className="rs-insp-body" />
        )}
      </aside>
      <ToastHost />
    </>
  );
}

/** A role's pictures as rows (thumb · name · ★ default · × remove) — under a reference slot
 *  when the role has more than one. */
function AssetList({
  assets,
  working,
  onDefault,
  onRemove,
}: {
  assets: readonly CharacterAsset[];
  working: ReadonlySet<string>;
  onDefault: (a: CharacterAsset) => void;
  onRemove: (a: CharacterAsset) => void;
}) {
  return (
    <ul className="rs-charlist">
      {assets.map((a) => {
        const name = a.name ?? "picture";
        return (
          <li key={a.id} className={a.is_default ? "on" : undefined}>
            <span className="rs-cover c22">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(a.url, 64)} alt="" loading="lazy" onError={thumbFallback} />
            </span>
            <span className="nm" title={name}>
              {name}
            </span>
            <button
              type="button"
              className={cls("rs-charstar", a.is_default && "on")}
              title={a.is_default ? "the default" : "make it the default"}
              aria-label={a.is_default ? `${name} is the default` : `make ${name} the default`}
              disabled={a.is_default || working.has(a.id)}
              onClick={() => onDefault(a)}
            >
              <Star size={12} strokeWidth={2} fill={a.is_default ? "currentColor" : "none"} />
            </button>
            <button
              type="button"
              className="rs-x"
              title="remove"
              aria-label={`remove ${name}`}
              disabled={working.has(a.id)}
              onClick={() => onRemove(a)}
            >
              ×
            </button>
          </li>
        );
      })}
    </ul>
  );
}
