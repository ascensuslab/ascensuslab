// SB1 (2026-12-13, Adam — OWNER ONLY, local branch feat/sheet-builder): the Sheet builder on the server — SERVER ONLY.
// The gate (sheetAllowedFor), her stored state (characters.settings.sheet: the identity card + one candidate per step — no
// migration; settings writers keep the key, charactersServer.updateCharacter), and the four writes behind the panel:
//   prepare  a step's Generate as run-definition takes it (built here from her validated pictures + her card), and the
//            model inputs /api/models/estimate prices — nothing is run, nothing written
//   pending  the run the owner started (its id made before the run-definition call) → the step's candidate, "making"
//   settle   that run read back (its row) → the candidate made (its picture, in her folder) or failed
//   mirror   a step's free horizontal mirror of its validated twin → a new PNG in her refs/ folder → the candidate
//   accept   the candidate into her pictures through the app's own slot replace (addCharacterAsset with `replace`: the
//            old picture goes to the Trash); an extra (the three-quarter views) is added and the old one sent to the Trash
//   reject   the candidate dropped (its file stays: a run's output is in her generations anyway)
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { EXTRA_ROLE, type CharacterWithAssets } from "@/lib/characters";
import { slotIsDefault, slotRole } from "@/lib/characterSlots";
import {
  addCharacterAsset, characterFolderUrlError, characterPrefix, charactersDbError, deleteCharacterAsset, getCharacterForUser, readUuid,
} from "@/lib/charactersServer";
import { isOwnStorageUrl } from "@/lib/media";
import { putBytesToR2 } from "@/lib/r2";
import { MAX_PICTURE_BYTES, fetchOwnMedia } from "@/lib/wan/media";
import { checkLibraryPicture } from "@/lib/wardrobeServer";
import { getRun } from "@/lib/workflows/store";
import { viewingAsManager } from "@/lib/viewAsServer";
import { agencyOwner } from "@/lib/voice/ownerGate";
import { sheetListed } from "./gate";
import {
  SHEET_MODEL, editInputs, picturesOf, promptOf, readSheetState, runBodyOf, stepOf, stepViews,
  type SheetCandidate, type SheetCard, type SheetState, type StepKey,
} from "./plan";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** The whole gate for a signed-in person: listed (gate.ts), an owner seat on the agency's team account, not viewing
 *  the site as a manager. Fails closed (an unreadable seat = off). */
export async function sheetAllowedFor(email: string | null | undefined, personId: string | null | undefined): Promise<boolean> {
  if (await viewingAsManager()) return false;
  if (!sheetListed(email)) return false;
  return agencyOwner(personId ?? "");
}

/** a refusal the route answers in words */
export class SheetRefusal extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409 = 400) {
    super(message);
  }
}

// ── her stored state ────────────────────────────────────────────────────────────────────────────────────────────────
async function rawSettings(admin: SupabaseClient, accountId: string, characterId: string): Promise<Obj | null> {
  const { data, error } = await admin.from("characters").select("settings").eq("id", characterId).eq("user_id", accountId).maybeSingle();
  if (error) throw charactersDbError(error);
  if (!data) return null;
  const s = (data as { settings?: unknown }).settings;
  return isObj(s) ? s : {};
}

/** her sheet state; null = not the account's character */
export async function readSheet(admin: SupabaseClient, accountId: string, characterId: string): Promise<SheetState | null> {
  const s = await rawSettings(admin, accountId, characterId);
  return s === null ? null : readSheetState(s.sheet);
}

/** her sheet state changed by `change` and written back into settings.sheet (every other settings key as stored).
 *  → the state now */
async function writeSheet(admin: SupabaseClient, accountId: string, characterId: string, change: (s: SheetState) => SheetState): Promise<SheetState> {
  const s = await rawSettings(admin, accountId, characterId);
  if (s === null) throw new SheetRefusal("character not found", 404);
  const next = change(readSheetState(s.sheet));
  const { error } = await admin
    .from("characters")
    .update({ settings: { ...s, sheet: { v: 1, card: next.card, candidates: next.candidates } } })
    .eq("id", characterId)
    .eq("user_id", accountId);
  if (error) throw charactersDbError(error);
  return next;
}

export const saveCard = (admin: SupabaseClient, accountId: string, characterId: string, card: SheetCard) =>
  writeSheet(admin, accountId, characterId, (s) => ({ ...s, card }));

const withCandidate = (key: StepKey, c: SheetCandidate | null) => (s: SheetState): SheetState => {
  const candidates = { ...s.candidates };
  if (c) candidates[key] = c;
  else delete candidates[key];
  return { ...s, candidates };
};

async function herOrRefuse(admin: SupabaseClient, accountId: string, characterId: string): Promise<CharacterWithAssets> {
  const c = await getCharacterForUser(admin, accountId, characterId);
  if (!c) throw new SheetRefusal("character not found", 404);
  return c;
}
function stepOrRefuse(key: unknown) {
  const step = stepOf(key);
  if (!step || step.start) throw new SheetRefusal("Unknown step.");
  return step;
}

// ── prepare / pending / settle ──────────────────────────────────────────────────────────────────────────────────────
/** A step's Generate, built from her pictures and card as they are now: the run-definition body (its id made here), the
 *  model inputs to price. Nothing written. */
export async function prepareStep(admin: SupabaseClient, accountId: string, characterId: string, key: unknown) {
  const step = stepOrRefuse(key);
  if (!step.generate) throw new SheetRefusal(`${step.title} is the mirror of ${stepOf(step.mirrorOf)?.title ?? "its twin"}: use Mirror.`);
  const [c, state] = await Promise.all([herOrRefuse(admin, accountId, characterId), readSheet(admin, accountId, characterId)]);
  if (!state) throw new SheetRefusal("character not found", 404);
  const view = stepViews(c.assets, state).find((v) => v.step.key === step.key);
  if (!view || view.blocked || !view.images.length) throw new SheetRefusal(view?.blocked ?? "This step cannot be generated yet.", 409);
  if (view.candidate) throw new SheetRefusal(`${step.title} already has a candidate: accept or reject it first.`, 409);
  const urls = view.images.map((i) => i.picture.url);
  const prompt = promptOf(step, state.card, urls.length);
  const body = runBodyOf(step, c.id, crypto.randomUUID(), urls, prompt);
  return { body, estimate: { model: SHEET_MODEL, inputs: editInputs(urls, prompt) }, prompt, images: view.images.map((i) => ({ key: i.key, url: i.picture.url })) };
}

/** the owner's run for a step (its id, made by prepare) → the step's candidate, making */
export async function markPending(admin: SupabaseClient, accountId: string, characterId: string, key: unknown, runId: unknown): Promise<SheetState> {
  const step = stepOrRefuse(key);
  const id = readUuid(runId);
  if (!id || !step.source) throw new SheetRefusal("Send the run's id.");
  return writeSheet(admin, accountId, characterId, (s) => {
    if (s.candidates[step.key]) throw new SheetRefusal(`${step.title} already has a candidate: accept or reject it first.`, 409);
    return withCandidate(step.key, { kind: "run", runId: id, url: null, state: "making", from: step.source as string, at: new Date().toISOString() })(s);
  });
}

const ENDED = new Set(["done", "failed", "cancelled"]);
/** the step's run read back: done with a picture in her folder → made; ended otherwise → failed; still going → as is */
export async function settleStep(admin: SupabaseClient, accountId: string, ownerIds: readonly string[], characterId: string, key: unknown): Promise<SheetState> {
  const step = stepOrRefuse(key);
  const state = await readSheet(admin, accountId, characterId);
  if (!state) throw new SheetRefusal("character not found", 404);
  const cand = state.candidates[step.key];
  if (!cand || cand.kind !== "run" || cand.state !== "making" || !cand.runId) return state;
  const run = await getRun(admin, accountId, cand.runId);
  if (run && !ENDED.has(run.status)) return state;
  const url = run?.outputs && typeof run.outputs.image === "string" ? run.outputs.image : null;
  const inFolder = url !== null && characterFolderUrlError(ownerIds, characterId)(url) === null;
  const settled: SheetCandidate =
    run && run.status === "done" && inFolder
      ? { ...cand, url, state: "made" }
      : { ...cand, state: "failed", error: (run?.error ?? (run ? "The run made no picture." : "The run is not there.")).slice(0, 300) };
  return writeSheet(admin, accountId, characterId, (s) =>
    s.candidates[step.key]?.runId === cand.runId ? withCandidate(step.key, settled)(s) : s);
}

// ── mirror ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** A step's free mirror: its twin's validated picture flipped left ↔ right (sharp flop, PNG — the twin's file stays as
 *  it is), stored as a new file in her refs/ folder → the step's candidate */
export async function mirrorStep(admin: SupabaseClient, accountId: string, characterId: string, key: unknown): Promise<SheetState> {
  const step = stepOrRefuse(key);
  if (!step.mirrorOf) throw new SheetRefusal(`${step.title} has no mirror.`);
  const [c, state] = await Promise.all([herOrRefuse(admin, accountId, characterId), readSheet(admin, accountId, characterId)]);
  if (state?.candidates[step.key]) throw new SheetRefusal(`${step.title} already has a candidate: accept or reject it first.`, 409);
  const twin = picturesOf(c.assets).get(step.mirrorOf) ?? null;
  if (!twin || !isOwnStorageUrl(twin.url)) throw new SheetRefusal(`Validate ${stepOf(step.mirrorOf)?.title ?? step.mirrorOf} first.`, 409);
  const { bytes } = await fetchOwnMedia(twin.url, MAX_PICTURE_BYTES, "The picture to mirror");
  const flipped = await sharp(bytes, { limitInputPixels: 64_000_000 }).rotate().flop().png().toBuffer();
  const tag = crypto.randomUUID().slice(0, 8);
  const { url } = await putBytesToR2(`${characterPrefix(accountId, c.id)}/refs/sheet-mirror-${step.key}-${tag}.png`, flipped, "image/png");
  const cand: SheetCandidate = { kind: "mirror", url, state: "made", from: step.mirrorOf, at: new Date().toISOString() };
  return writeSheet(admin, accountId, characterId, (s) => {
    if (s.candidates[step.key]) throw new SheetRefusal(`${step.title} already has a candidate: accept or reject it first.`, 409);
    return withCandidate(step.key, cand)(s);
  });
}

// ── accept / reject ─────────────────────────────────────────────────────────────────────────────────────────────────
/** The candidate into her pictures. A slot: the app's slot replace — the new picture takes the slot, the picture the
 *  slot held goes to the Trash (charactersServer.addToSlot → replacedOut). An extra: added under the step's label, then
 *  the extra it replaces goes to the Trash (deleteCharacterAsset). → the state now, and what was replaced */
export async function acceptStep(
  admin: SupabaseClient, account: { id: string; ownerIds: readonly string[]; addedBy: string | null }, characterId: string, key: unknown,
): Promise<{ state: SheetState; replaced: string | null; placed: "slot" | "extras" | null }> {
  const step = stepOrRefuse(key);
  const [c, state] = await Promise.all([herOrRefuse(admin, account.id, characterId), readSheet(admin, account.id, characterId)]);
  const cand = state?.candidates[step.key];
  if (!cand || cand.state !== "made" || !cand.url) throw new SheetRefusal("There is no finished candidate to accept.", 409);
  const urlError = characterFolderUrlError([...account.ownerIds], c.id);
  if (urlError(cand.url)) throw new SheetRefusal("The candidate is not in her folder.", 409);
  const pic = await checkLibraryPicture(cand.url);
  if (!pic.ok) throw new SheetRefusal(pic.error);
  const old = picturesOf(c.assets).get(step.key) ?? null;
  let replaced: string | null = null;
  let placed: "slot" | "extras" | null = null;
  if (step.slot !== null) {
    const out = await addCharacterAsset(admin, account.id, {
      characterId: c.id, role: slotRole(step.slot), url: cand.url, name: null, width: pic.width, height: pic.height,
      makeDefault: slotIsDefault(step.slot), addedBy: account.addedBy, slot: step.slot, ...(old ? { replace: old.id } : {}),
    }, urlError);
    if (!out.ok) throw new SheetRefusal(out.error, out.status === 404 ? 404 : out.status === 409 ? 409 : 400);
    replaced = out.replaced ?? null;
    placed = out.placed ?? null;
  } else {
    const out = await addCharacterAsset(admin, account.id, {
      characterId: c.id, role: EXTRA_ROLE, url: cand.url, name: null, width: pic.width, height: pic.height, makeDefault: false,
      label: step.label, addedBy: account.addedBy,
    }, urlError);
    if (!out.ok) throw new SheetRefusal(out.error, out.status === 404 ? 404 : out.status === 409 ? 409 : 400);
    placed = "extras";
    if (old) {
      const gone = await deleteCharacterAsset(admin, account.id, old.id);
      replaced = gone ? old.id : null;
    }
  }
  const next = await writeSheet(admin, account.id, characterId, (s) => (s.candidates[step.key]?.url === cand.url ? withCandidate(step.key, null)(s) : s));
  return { state: next, replaced, placed };
}

export async function rejectStep(admin: SupabaseClient, accountId: string, characterId: string, key: unknown): Promise<SheetState> {
  const step = stepOrRefuse(key);
  return writeSheet(admin, accountId, characterId, withCandidate(step.key, null));
}
