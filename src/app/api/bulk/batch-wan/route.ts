import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { getActiveAtlasKey } from "@/lib/atlasKeyStore";
import { MAX_WAN_CLIPS } from "@/lib/bulk-handoff";
import {
  BULK_WAN_MIGRATION, WAN_LENGTH_ERROR, WAN_TEXT_MAX, clipLookIds, isMissingColumn, readClipLooks, readWanLength,
  resolveClipLooks, wanItemJob, type WanBatchParams, type WanItemParams,
} from "@/lib/bulkWan";
import { CHARACTER_ROLES, characterToWan } from "@/lib/characters";
import { getCharacterForUser } from "@/lib/charactersServer";
import { isOwnStorageUrl } from "@/lib/media";
import { checkJob } from "@/lib/wan/compose";
import { clipIsTooLong, clipTooLong, readWanProps, type WanFile } from "@/lib/wan/request";
import { WAN_RATIOS, WAN_RESOLUTIONS, wanSettings } from "@/lib/wan/settings";
import { WanJobError, type WanRatio, type WanResolution } from "@/lib/wan/types";
import type { WardrobeItem } from "@/lib/wardrobe";
import { getWardrobeItemForUser, listWardrobeItemsByIds } from "@/lib/wardrobeServer";

// Bulk · Wan 3.0 — POST /api/bulk/batch-wan creates a clips batch: every clip becomes one Wan 3.0
// video of ONE character, on the user's own Atlas key (docs/CHARACTERS_BULK_WAN.md §8.3 +
// "Wardrobe (2026-09-25b)"). No long work here — the clips are already on our R2 (Bulk uploaded
// them). The checks run before anything is written: signed in (401) · an Atlas key saved (428
// no_atlas_key) · the character is the user's (404) · the outfit: `outfitId` absent = the
// character's default outfit, null = none, an id = that wardrobe outfit of the user's (400 "That
// outfit is not in your wardrobe." otherwise) · the background: `backgroundId` absent / null =
// none, an id = that wardrobe background (400 "That background is not in your wardrobe.") · the
// character has a face (400, characterToWan's words) · 1–50 clips · every clip one of our storage
// files · a clip the client measured over 14 s refused by name · the settings (resolution, ratio,
// length auto or 2–30; `audio` = Sound, an optional boolean, absent = on) · a clip's own length (the same rule) · a known clip length plus the
// video's length within Wan's 30 s · notes / extra ≤ 10 000 · `props` (the labelled references,
// 2026-09-25d: [{url, name?, label}], readWanProps — ≤ 6, our files, a label of 1–120 characters
// on one line with no @; absent / null = none) · a clip's own outfit / background (R8:
// `clips[i].overrides = {outfitId?, backgroundId?}` — absent = the batch's, null = none, an id =
// the user's wardrobe item of that kind, all ids read in ONE query; else 400 "Clip n: That outfit
// is not in your wardrobe.") · a clip's own Misc (2026-09-30: `clips[i].overrides.props` — absent =
// the batch's `props`, a list, possibly empty, = THIS clip's references instead; readWanProps' rules,
// its words prefixed with the clip; not a list → 400) · every clip's job as a whole (checkJob: ≤ 10
// pictures, with its own outfit / background / Misc).
// `refAssets` (refpick 2026-09-30): {face?, body?, expressions?: asset id} — a version of the
// character's role picked in Bulk instead of its ★ default; absent / null (a role, or the field) =
// the ★ default. Each id must be one of THIS character's pictures of that role (400 otherwise); its
// {url, name} replaces that role in the snapshot — the only place the pick lives (older batches and
// every reader of params.character are unchanged).
// Then the batch row (status "preparing", params = WanBatchParams: the character is turned into
// its WanCharacter NOW — a snapshot, so editing or deleting the character or the wardrobe
// pictures later never changes this batch; outfitId / backgroundId = the items in it) and one
// bulk_items row per clip (status "captioned", prompt null, params = WanItemParams). No items → no
// batch: an items insert failure deletes the batch; a missing bulk_items.params column → 500 "run
// supabase/phase-ac-bulk-wan.sql". Nothing is spent here: the engine then drives
// /api/bulk/analyze-wan (Gemini, app spend) and /api/bulk/generate-wan (Atlas, the user's key)
// per item.

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const MAX_NAME = 200; // a clip's display name (= readWanJob's file-name cap)
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

/** A clip's optional text override: absent / null → undefined; text ≤ 10 000; anything else → an error. */
function readText(v: unknown): { ok: true; value?: string } | { ok: false } {
  if (v === undefined || v === null) return { ok: true };
  return typeof v === "string" && v.length <= WAN_TEXT_MAX ? { ok: true, value: v } : { ok: false };
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();

    const raw = await req.json().catch(() => null);
    const body: Obj = isObj(raw) ? raw : {};

    const admin = createAdminClient();
    // the ACTIVE key (several per account since 2026-09-26) — none → 428 as before
    const active = await getActiveAtlasKey(admin, user.id);
    if (!active) return NextResponse.json({ error: "no_atlas_key" }, { status: 428 });

    // ── the character: the user's own, turned into the batch's snapshot ─────
    const character = await getCharacterForUser(admin, user.id, typeof body.characterId === "string" ? body.characterId : "");
    if (!character) return NextResponse.json({ error: "character not found" }, { status: 404 });
    // the outfit: absent = the character's default outfit, null = none, an id = that wardrobe
    // outfit (the user's, of kind outfit — else 400); the background: an id = that wardrobe
    // background (else 400), absent / null = none. The items are resolved HERE; characterToWan
    // only puts them in the snapshot.
    let outfit: WardrobeItem | null;
    if (body.outfitId === undefined) outfit = character.default_outfit;
    else if (body.outfitId === null) outfit = null;
    else {
      outfit = await getWardrobeItemForUser(admin, user.id, body.outfitId, "outfit");
      if (!outfit) return bad("That outfit is not in your wardrobe.");
    }
    let background: WardrobeItem | null = null;
    if (body.backgroundId !== undefined && body.backgroundId !== null) {
      background = await getWardrobeItemForUser(admin, user.id, body.backgroundId, "background");
      if (!background) return bad("That background is not in your wardrobe.");
    }
    let snapshot: ReturnType<typeof characterToWan>;
    try {
      snapshot = characterToWan(character, { outfit, background });
    } catch (e) {
      if (e instanceof WanJobError) return bad(e.message);
      throw e;
    }
    // the versions picked in Bulk (refpick): each must be this character's picture of that role
    if (body.refAssets !== undefined && body.refAssets !== null && !isObj(body.refAssets)) {
      return bad("refAssets must be {face?, body?, expressions?} picture ids.");
    }
    const refAssets: Obj = isObj(body.refAssets) ? body.refAssets : {};
    for (const role of CHARACTER_ROLES) {
      const id = refAssets[role];
      if (id === undefined || id === null) continue;
      const a = typeof id === "string" ? (character.assets?.[role] ?? []).find((x) => x.id === id.toLowerCase()) : undefined;
      if (!a) return bad(`That ${role === "expressions" ? "expression sheet" : `${role} picture`} is not one of ${character.name}’s — pick it again.`);
      snapshot.character[role] = a.name ? { url: a.url, name: a.name } : { url: a.url };
    }

    // ── the clips ──────────────────────────────────────────────────────────
    const clips: Obj[] = Array.isArray(body.clips) ? body.clips.map((c) => (isObj(c) ? c : {})) : [];
    if (!clips.length) return bad("A Wan batch needs at least one clip.");
    if (clips.length > MAX_WAN_CLIPS) return bad(`Wan batches take at most ${MAX_WAN_CLIPS} clips.`);
    const names = clips.map((c) => (typeof c.name === "string" && c.name.trim() ? c.name.slice(0, MAX_NAME) : undefined));
    const label = (i: number) => (names[i] ? `"${names[i]}"` : `Clip ${i + 1}`);
    for (const [i, c] of clips.entries()) {
      if (!isOwnStorageUrl(c.url)) return bad(`${label(i)} must be one of your uploaded files.`);
    }
    // the client's measurement; the server measures again at analyze / submit
    const seconds = clips.map((c) => (typeof c.seconds === "number" && Number.isFinite(c.seconds) && c.seconds > 0 ? c.seconds : undefined));
    for (const [i, s] of seconds.entries()) {
      if (s !== undefined && clipIsTooLong(s)) return bad(clipTooLong(s).replace(/^The clip/, label(i)));
    }

    // ── the settings ───────────────────────────────────────────────────────
    const settings = isObj(body.settings) ? body.settings : {};
    if (!(WAN_RESOLUTIONS as readonly unknown[]).includes(settings.resolution)) {
      return bad(`The resolution must be one of ${WAN_RESOLUTIONS.join(", ")}.`);
    }
    if (!(WAN_RATIOS as readonly unknown[]).includes(settings.ratio)) return bad(`The ratio must be one of ${WAN_RATIOS.join(", ")}.`);
    const duration = readWanLength(settings.duration);
    if (duration === null) return bad(WAN_LENGTH_ERROR);
    // Sound (2026-09-26): batch-wide, absent = on, anything but a boolean refused
    if (settings.audio !== undefined && typeof settings.audio !== "boolean") return bad("Sound must be on or off.");
    const audio = settings.audio !== false;
    const lengths: (number | "auto" | undefined)[] = [];
    for (const [i, c] of clips.entries()) {
      if (c.duration === undefined || c.duration === null) {
        lengths.push(undefined);
        continue;
      }
      const own = readWanLength(c.duration);
      if (own === null) return bad(`${label(i)}: ${WAN_LENGTH_ERROR.charAt(0).toLowerCase()}${WAN_LENGTH_ERROR.slice(1)}`);
      lengths.push(own);
    }
    // Wan takes 30 s in and out together: a clip whose length is known and a fixed video length
    // that cannot fit would only fail at submit, after its analysis was paid for
    for (const [i, s] of seconds.entries()) {
      const d = lengths[i] ?? duration;
      if (s === undefined || d === "auto") continue;
      try {
        wanSettings({ duration: d }, s);
      } catch (e) {
        if (e instanceof WanJobError) return bad(e.message.replace(/^The clip/, label(i)));
        throw e;
      }
    }

    // ── the texts ──────────────────────────────────────────────────────────
    const notes = readText(body.notes);
    if (!notes.ok) return bad(`The notes must be text of at most ${WAN_TEXT_MAX.toLocaleString("en-US")} characters.`);
    const extra = readText(body.extra);
    if (!extra.ok) return bad(`The extra instruction must be text of at most ${WAN_TEXT_MAX.toLocaleString("en-US")} characters.`);
    // ── the labelled references (props): readWanJob's rules, a snapshot like the background ─
    const props = readWanProps(body.props);
    if (!props.ok) return bad(props.error);

    // ── a clip's own outfit / background: one read of every id named, snapshotted per item; its own
    // Misc (`overrides.props`) is read here too and snapshotted as is (our files, no wardrobe read) ──
    const looksRead = readClipLooks(clips, label);
    if (!looksRead.ok) return bad(looksRead.error);
    const lookIds = clipLookIds(looksRead.looks);
    const lookItems = lookIds.length ? await listWardrobeItemsByIds(admin, user.id, lookIds) : [];
    const looks = resolveClipLooks(looksRead.looks, lookItems, label);
    if (!looks.ok) return bad(looks.error);

    const itemParams: WanItemParams[] = [];
    for (const [i, c] of clips.entries()) {
      const ownNotes = readText(c.notes);
      if (!ownNotes.ok) return bad(`${label(i)}: the notes must be text of at most ${WAN_TEXT_MAX.toLocaleString("en-US")} characters.`);
      const ownExtra = readText(c.extra);
      if (!ownExtra.ok) return bad(`${label(i)}: the extra instruction must be text of at most ${WAN_TEXT_MAX.toLocaleString("en-US")} characters.`);
      const p: WanItemParams = {};
      if (names[i] !== undefined) p.name = names[i];
      if (seconds[i] !== undefined) p.seconds = seconds[i];
      if (ownNotes.value !== undefined) p.notes = ownNotes.value;
      if (ownExtra.value !== undefined) p.extra = ownExtra.value;
      if (lengths[i] !== undefined) p.duration = lengths[i];
      Object.assign(p, looks.params[i]);
      itemParams.push(p);
    }

    // ── write: the batch, then its items (no items → no batch) ─────────────
    const n = clips.length;
    const params: WanBatchParams = {
      kind: "wan",
      characterId: character.id,
      characterName: character.name,
      character: snapshot.character,
      outfitId: outfit?.id ?? null,
      background: snapshot.background ? (snapshot.background as WanFile) : null,
      backgroundId: background?.id ?? null,
      props: props.props,
      notes: notes.value ?? "",
      extra: extra.value ?? "",
      describe: body.describe === true,
      analyze: body.analyze === true,
      settings: { resolution: settings.resolution as WanResolution, ratio: settings.ratio as WanRatio, duration, audio },
      costPerItem: 0,
      clips: n,
    };
    // every clip's job (the snapshot + its own outfit / background + its references — its own Misc or
    // the batch's): one that Wan cannot take (more than 10 pictures …) would fail at submit, after its
    // analysis was paid for
    for (const [i, c] of clips.entries()) {
      try {
        checkJob(wanItemJob({ source_url: c.url as string, params: itemParams[i] }, params));
      } catch (e) {
        if (e instanceof WanJobError) return bad(clips.length > 1 ? `${label(i)}: ${e.message}` : e.message);
        throw e;
      }
    }
    const { data: batch, error: batchErr } = await admin
      .from("bulk_batches")
      .insert({
        user_id: user.id,
        name: `${character.name} · ${n} clip${n === 1 ? "" : "s"}`,
        total: n,
        status: "preparing",
        params,
      })
      .select("id")
      .single();
    if (batchErr || !batch) throw new Error(`bulk_batches insert: ${batchErr?.message ?? "no row"}`);

    const size = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : null);
    const { error: itemsErr } = await admin.from("bulk_items").insert(
      clips.map((c, i) => ({
        batch_id: batch.id,
        user_id: user.id,
        idx: i,
        source_url: c.url as string,
        width: size(c.width),
        height: size(c.height),
        status: "captioned",
        prompt: null,
        params: itemParams[i],
      })),
    );
    if (itemsErr) {
      await admin.from("bulk_batches").delete().eq("id", batch.id);
      if (isMissingColumn(itemsErr.code)) return NextResponse.json({ error: BULK_WAN_MIGRATION }, { status: 500 });
      throw new Error(`bulk_items insert: ${itemsErr.message}`);
    }

    return NextResponse.json({ batchId: batch.id, total: n });
  } catch (err) {
    // a CharactersDbError / WardrobeDbError lands here too: its message is "run
    // supabase/phase-ab-characters.sql" when the characters tables are missing, "run
    // supabase/phase-ad-wardrobe.sql" when the wardrobe is
    return failed(err);
  }
}
