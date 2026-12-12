// MU1 (2026-12-11, Bartolic: "a button that checks all the new models … and then add new models to the web") — Settings ›
// Models. Server only. Nothing here is paid: the providers' two PUBLIC model lists (no key) and GitHub's API.
//   checkModels()  the live lists vs the catalogs bundled in this deploy → per provider: the new ids (name, kind), the gone
//                  ones, the bundle's syncedAt. The keep rules are the syncs' own (scripts/models-catalog-sync.mts: a
//                  Video / Image / Audio record; scripts/llm-catalog-sync.mts: no `:batch`, no negative price, not the
//                  router's own ids) — `isMediaRecord` / `isLlmRecord`, so "new" here = what the next sync adds.
//   syncState()    the last run of .github/workflows/models-sync.yml (status, result, when, link)
//   startSync()    a workflow_dispatch of it: the Action re-reads both lists, writes both snapshots + the curated schemas,
//                  runs the gates, commits on main and dispatches deploy.yml — the new models are live with that deploy
//                  (≈ 5–8 min). Each model's settings come from its own schema as before (catalog.ts `getModel`).
// The Action needs GITHUB_SYNC_TOKEN (server-only): a fine-grained token on ascensuslab/ascensuslab, Actions read + write.
// Without it the check still works; the add is refused with words that say so.
import { ATLAS_UA } from "@/lib/atlas";
import { scrubProviderName } from "@/lib/models/schema";
import catalogJson from "@/lib/models/catalog.snapshot.json";
import llmJson from "@/lib/workflows/llm.snapshot.json";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

const ATLAS_LIST = "https://api.atlascloud.ai/api/v1/models";
const LLM_LIST = "https://openrouter.ai/api/v1/models";
const REPO = "ascensuslab/ascensuslab";
const WORKFLOW = "models-sync.yml";
const GH = `https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}`;

export type ProviderKey = "atlas" | "openrouter";
export type NewModel = { id: string; name: string; kind: string };
export type ProviderCheck = {
  provider: ProviderKey;
  /** null = the list could not be read just now */
  error: string | null;
  added: NewModel[];
  gone: string[];
  /** the bundled snapshot's sync time (what this deploy holds) */
  syncedAt: string;
  /** how many models this deploy holds for the provider */
  held: number;
};
export type SyncRun = { status: string; conclusion: string | null; at: string; url: string };
export type SyncState = { canStart: boolean; last: SyncRun | null; error: string | null };
export type ModelsCheck = { checkedAt: string; providers: ProviderCheck[]; sync: SyncState };

export const UPDATES_WORDS = {
  noToken: "The add button needs a GitHub key on the server (GITHUB_SYNC_TOKEN). The check works without it.",
  ownerOnly: "Only the agency's owners add models.",
  running: "A sync is already running.",
} as const;

const MEDIA_TYPES: Record<string, string> = { Video: "video", Image: "image", Audio: "audio" };

/** a record of the media provider's list that the catalog keeps (models-catalog-sync.mts §2) */
export const isMediaRecord = (c: Obj): boolean => !!str(c.model) && str(c.type) in MEDIA_TYPES;

/** a record of the LLM provider's list that the LLM catalog keeps (llm-catalog-sync.mts §2) */
export function isLlmRecord(m: Obj): boolean {
  const id = str(m.id);
  if (!id || id.endsWith(":batch") || id.toLowerCase().startsWith("openrouter/")) return false;
  const pr = isObj(m.pricing) ? m.pricing : {};
  return !Object.values(pr).some((v) => Number(v) < 0);
}

/** the live ids vs the held ones → new (in the list's order) and gone (sorted). Pure. */
export function diffIds<T extends { id: string }>(live: T[], held: ReadonlySet<string>): { added: T[]; gone: string[] } {
  const liveIds = new Set(live.map((m) => m.id));
  return { added: live.filter((m) => !held.has(m.id)), gone: [...held].filter((id) => !liveIds.has(id)).sort() };
}

async function listOf(url: string, ua: string): Promise<Obj[]> {
  const res = await fetch(url, { headers: { "User-Agent": ua, Accept: "application/json" }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json: unknown = await res.json();
  if (!isObj(json) || !Array.isArray(json.data)) throw new Error("no model list in the answer");
  return json.data.filter(isObj);
}

const why = (e: unknown) => `The list could not be read just now (${e instanceof Error ? e.message : String(e)}).`;

async function checkAtlas(): Promise<ProviderCheck> {
  const snap = catalogJson as unknown as { syncedAt: string; models: { id: string }[] };
  const held = new Set(snap.models.map((m) => m.id));
  const base = { provider: "atlas" as const, syncedAt: snap.syncedAt, held: held.size };
  try {
    const live = (await listOf(ATLAS_LIST, ATLAS_UA)).filter(isMediaRecord).map((c) => ({
      id: str(c.model),
      name: scrubProviderName(str(c.displayName) || str(c.model)),
      kind: MEDIA_TYPES[str(c.type)],
    }));
    return { ...base, error: null, ...diffIds(live, held) };
  } catch (e) {
    return { ...base, error: why(e), added: [], gone: [] };
  }
}

async function checkLlm(): Promise<ProviderCheck> {
  const snap = llmJson as unknown as { syncedAt: string; models: { id: string }[] };
  const held = new Set(snap.models.map((m) => m.id));
  const base = { provider: "openrouter" as const, syncedAt: snap.syncedAt, held: held.size };
  try {
    const live = (await listOf(LLM_LIST, "ascensuslab-models-check/1.0")).filter(isLlmRecord).map((m) => {
      const full = str(m.name) || str(m.id);
      const i = full.indexOf(": ");
      return { id: str(m.id), name: i > 0 ? full.slice(i + 2) : full, kind: "llm" };
    });
    return { ...base, error: null, ...diffIds(live, held) };
  } catch (e) {
    return { ...base, error: why(e), added: [], gone: [] };
  }
}

const token = () => process.env.GITHUB_SYNC_TOKEN?.trim() || null;
const ghHeaders = (t: string) => ({ Authorization: `Bearer ${t}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "ascensuslab-models" });

export async function syncState(): Promise<SyncState> {
  const t = token();
  if (!t) return { canStart: false, last: null, error: UPDATES_WORDS.noToken };
  try {
    const res = await fetch(`${GH}/runs?per_page=1`, { headers: ghHeaders(t), signal: AbortSignal.timeout(10_000), cache: "no-store" });
    if (!res.ok) return { canStart: false, last: null, error: `GitHub answered HTTP ${res.status} — the key may lack Actions access.` };
    const j = (await res.json()) as { workflow_runs?: Obj[] };
    const r = j.workflow_runs?.[0];
    const last = r ? { status: str(r.status), conclusion: str(r.conclusion) || null, at: str(r.created_at), url: str(r.html_url) } : null;
    return { canStart: true, last, error: null };
  } catch (e) {
    return { canStart: false, last: null, error: `GitHub could not be reached (${e instanceof Error ? e.message : String(e)}).` };
  }
}

export async function checkModels(): Promise<ModelsCheck> {
  const [atlas, llm, sync] = await Promise.all([checkAtlas(), checkLlm(), syncState()]);
  return { checkedAt: new Date().toISOString(), providers: [atlas, llm], sync };
}

/** dispatch the sync Action on main; a run already queued or running → refused (it will pick the same models up);
 *  the last run unreadable (GitHub refused or unreachable) → refused too: whether one runs is unknown (wave 4 A2 — it
 *  used to answer last null and start one) */
export async function startSync(): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const t = token();
  if (!t) return { ok: false, error: UPDATES_WORDS.noToken, status: 503 };
  const state = await syncState();
  if (!state.canStart) return { ok: false, error: state.error ?? UPDATES_WORDS.noToken, status: 503 };
  if (state.last && state.last.status !== "completed") return { ok: false, error: UPDATES_WORDS.running, status: 409 };
  const res = await fetch(`${GH}/dispatches`, {
    method: "POST",
    headers: { ...ghHeaders(t), "Content-Type": "application/json" },
    body: JSON.stringify({ ref: "main" }),
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status !== 204) return { ok: false, error: `GitHub refused the start (HTTP ${res.status}).`, status: 502 };
  return { ok: true };
}
