// OT1 (2026-12-08): the outfit tagger's calls and writes (the rules and the prompt: src/lib/outfitTags.ts).
//   tagOutfits(admin, accountId, ids)   one reader call per untagged outfit of the account (TAG_PARALLEL at once) on the
//                                       account's OpenRouter key; each answer written to its row at once (tags, + labels /
//                                       description where it has none). An outfit already tagged is skipped (no call).
//   tagOutfitsLater(admin, accountId, ids)   the same after the answer (next/server after()) — the new Clean outfits of
//                                       Save to Library and the Clean outfits auto-save; outside a request it does nothing
//                                       (the Library's « Write tags » catches anything missed).
// Service role, scoped by the account.

import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { MODELS } from "@/lib/llm-models";
import { chatText } from "@/lib/openrouter";
import { getActiveProviderKey } from "@/lib/providerKeyStore";
import { prepImageForLlm } from "@/lib/wan/media";
import { TAG_ASK, TAG_BATCH_MAX, TAG_PARALLEL, TAG_SYSTEM, labelsOfAnswer, needsTags, parseAnswer, tagColumnsOf } from "@/lib/outfitTags";

type Obj = Record<string, unknown>;
type Row = { id: string; kind: string; url: string; tags: string[] | null; labels: Obj | null; description: string | null };

export type TagOutcome = { tagged: string[]; skipped: string[]; failed: { id: string; error: string }[]; usd: number; noKey?: true };

/** the picture sent: a ≤ 1024 px preview of the outfit (the original is never touched) */
const PICTURE_EDGE = 1024;

async function tagOne(admin: SupabaseClient, accountId: string, key: string, row: Row): Promise<{ usd: number }> {
  const picture = await prepImageForLlm(row.url, { what: "The outfit", edge: PICTURE_EDGE });
  const call = async () =>
    chatText({
      key,
      model: MODELS.pictureReader,
      messages: [
        { role: "system", content: TAG_SYSTEM },
        { role: "user", content: [{ type: "text", text: TAG_ASK }, { type: "image_url", image_url: { url: picture } }] },
      ],
      temperature: 0.2,
      maxTokens: 1200,
      timeoutMs: 120_000,
    });
  let r = await call();
  if (!r.ok && r.transient) r = await call();
  if (!r.ok) throw new Error(r.error);
  const labels = labelsOfAnswer(parseAnswer(r.content));
  if (!labels) throw new Error("the reader named no garment");
  const cols = tagColumnsOf(row, labels, new Date().toISOString(), MODELS.pictureReader, r.usage.usd);
  const { error } = await admin.from("wardrobe_items").update(cols).eq("user_id", accountId).eq("id", row.id);
  if (error) throw new Error(`wardrobe_items write: ${error.message}`);
  return { usd: r.usage.usd };
}

/** Tag the account's untagged outfits among `ids` (≤ TAG_BATCH_MAX; more are cut). Never throws for one outfit's failure. */
export async function tagOutfits(admin: SupabaseClient, accountId: string, ids: readonly string[]): Promise<TagOutcome> {
  const want = [...new Set(ids.map((x) => String(x).toLowerCase()))].slice(0, TAG_BATCH_MAX);
  const out: TagOutcome = { tagged: [], skipped: [], failed: [], usd: 0 };
  if (!want.length) return out;
  const { data, error } = await admin.from("wardrobe_items").select("id, kind, url, tags, labels, description").eq("user_id", accountId).in("id", want);
  if (error) throw new Error(`wardrobe_items read: ${error.message}`);
  const rows = ((data ?? []) as Row[]).filter((r) => {
    const go = needsTags(r);
    if (!go) out.skipped.push(String(r.id));
    return go;
  });
  if (!rows.length) return out;
  const k = await getActiveProviderKey(admin, accountId, "openrouter");
  if (!k) return { ...out, noKey: true, failed: rows.map((r) => ({ id: String(r.id), error: "no OpenRouter key" })) };
  let next = 0;
  const worker = async () => {
    while (next < rows.length) {
      const row = rows[next++];
      try {
        const { usd } = await tagOne(admin, accountId, k.key, row);
        out.tagged.push(String(row.id));
        out.usd += usd;
      } catch (e) {
        out.failed.push({ id: String(row.id), error: e instanceof Error ? e.message : String(e) });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(TAG_PARALLEL, rows.length) }, worker));
  return out;
}

/** Tag these outfits after the answer is sent (in parts of TAG_BATCH_MAX). Outside a request scope: nothing. */
export function tagOutfitsLater(admin: SupabaseClient, accountId: string, ids: readonly string[]): void {
  if (!ids.length) return;
  try {
    after(async () => {
      for (let i = 0; i < ids.length; i += TAG_BATCH_MAX) {
        const r = await tagOutfits(admin, accountId, ids.slice(i, i + TAG_BATCH_MAX)).catch((e) => {
          console.error("[outfit tags]", e instanceof Error ? e.message : e);
          return null;
        });
        if (r?.failed.length) console.error("[outfit tags] failed", r.failed.length, r.failed[0]?.error);
      }
    });
  } catch {
    /* not inside a request (a script, a golden): the Library's « Write tags » catches it */
  }
}
