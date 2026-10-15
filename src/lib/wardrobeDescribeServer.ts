// The wardrobe's one-line descriptions — the SERVER part (slice H4 addendum, 2026-10-14; the pure rules, the words and the
// shape: src/lib/wardrobeDescribe.ts; migration supabase/phase-bb-wardrobe-descriptions.sql). SERVER-ONLY.
//   describeOutfit(admin, item, { force?, create? })
//     skipped   it has a description already (unless force)
//     derived   it has phase-al labels → the line from them, free (description_model "labels", cost 0)
//     described no labels → ONE Claude Haiku 5.5 call on the picture (haiku/sight.ts modelPictureUrl — ≤ IMAGE_EDGE: a resized sibling,
//               never a big original), strict JSON { labels (the MCP wardrobe_label shape), description }; writes
//               the labels + tags (readWardrobeLabels, mode set — tags lifted into their column) AND the four
//               description columns (cost = haiku/cost.ts's table, app spend)
//     failed    the picture could not be read / the call failed / no usable answer — one log line, nothing written
//   describeSoon(admin, item)  the upload hooks: waits up to 3 s for it, else finishes in after(); never throws
//   describeLater(admin, items) the pick: the undescribed candidates, in after() (derived ones all; model calls ≤ 8)
// Idempotent: a described item is skipped unless `force`.

import Anthropic from "@anthropic-ai/sdk";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { HAIKU_MODEL, haikuClient } from "@/lib/haiku/client";
import { usageCostUsd, type UsageLike } from "@/lib/haiku/cost";
import { modelPictureUrl } from "@/lib/haiku/sight";
import { readWardrobeLabels } from "@/lib/wardrobeServer";
import type { WardrobeItem } from "@/lib/wardrobe";
import { DERIVED_MODEL, DESCRIBE_INSTRUCTION, DESCRIBE_MAX_TOKENS, DESCRIBE_SCHEMA, descriptionOfLabels, hasLabels, needsDescription, readDescribeAnswer } from "@/lib/wardrobeDescribe";

export type DescribeCreate = (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Pick<Anthropic.Message, "content" | "usage" | "stop_reason">>;
export type DescribeResult =
  | { status: "skipped" | "derived"; description: string | null; cost_usd: 0 }
  | { status: "described"; description: string; cost_usd: number; labelled: boolean }
  | { status: "failed"; description: null; cost_usd: number; why: string };

/** the request (pure — the golden pins it): the picture, then the instruction; thinking off, the strict schema */
export function describeRequestOf(pictureUrl: string): Anthropic.MessageCreateParamsNonStreaming {
  return {
    model: HAIKU_MODEL,
    max_tokens: DESCRIBE_MAX_TOKENS,
    thinking: { type: "disabled" },
    output_config: { effort: "low", format: { type: "json_schema", schema: DESCRIBE_SCHEMA as unknown as Record<string, unknown> } },
    messages: [{ role: "user", content: [{ type: "image", source: { type: "url", url: pictureUrl } }, { type: "text", text: DESCRIBE_INSTRUCTION }] }],
  } as Anthropic.MessageCreateParamsNonStreaming;
}

type Item = Pick<WardrobeItem, "id" | "user_id" | "url" | "name" | "labels" | "tags"> & { description?: string | null };

async function writeLine(admin: SupabaseClient, item: Item, description: string, model: string, cost: number, labels?: { labels: Record<string, unknown>; tags: string[] }): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await admin
    .from("wardrobe_items")
    .update({ description, description_model: model, described_at: now, description_cost_usd: cost, ...(labels ? { labels: labels.labels, tags: labels.tags, labelled_at: now } : {}) })
    .eq("id", item.id)
    .eq("user_id", item.user_id);
  if (error) throw new Error(`the description was not written (${error.message})`);
}

/** `create` / `picture`: the client's messages.create and sight.ts modelPictureUrl (the golden passes stand-ins) */
export async function describeOutfit(admin: SupabaseClient, item: Item, opts: { force?: boolean; create?: DescribeCreate; picture?: (url: string) => Promise<string | null> } = {}): Promise<DescribeResult> {
  if (!needsDescription(item, opts.force)) return { status: "skipped", description: item.description ?? null, cost_usd: 0 };
  // labels first: free, instant
  if (hasLabels(item)) {
    const line = descriptionOfLabels(item.labels)!;
    await writeLine(admin, item, line, DERIVED_MODEL, 0);
    return { status: "derived", description: line, cost_usd: 0 };
  }
  const pic = await (opts.picture ?? modelPictureUrl)(item.url);
  if (!pic) return { status: "failed", description: null, cost_usd: 0, why: "the picture could not be read" };
  const create: DescribeCreate = opts.create ?? ((p) => haikuClient().messages.create(p));
  let res: Awaited<ReturnType<DescribeCreate>>;
  try {
    res = await create(describeRequestOf(pic));
  } catch (e) {
    const st = (e as { status?: unknown } | null)?.status;
    return { status: "failed", description: null, cost_usd: 0, why: `the model call failed (${typeof st === "number" ? st : "?"}): ${e instanceof Error ? e.message : String(e)}` };
  }
  const cost = usageCostUsd(res.usage as unknown as UsageLike);
  const text = res.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
  const answer = res.stop_reason === "refusal" ? null : readDescribeAnswer(text);
  if (!answer) return { status: "failed", description: null, cost_usd: cost, why: `no usable answer (${text.slice(0, 80)})` };
  // the labels in the wardrobe_label shape (mode set: they replace the empty ones; a tags list is lifted into tags)
  const next = Object.keys(answer.labels).length ? readWardrobeLabels({ labels: item.labels ?? {}, tags: item.tags ?? [] }, { labels: answer.labels, mode: "set" }) : null;
  const labels = next && !("error" in next) ? next : undefined;
  if (next && "error" in next) console.error(`wardrobe describe ${item.id}: the labels were refused (${next.error}) — the line only`);
  await writeLine(admin, item, answer.description, HAIKU_MODEL, cost, labels);
  return { status: "described", description: answer.description, cost_usd: cost, labelled: !!labels };
}

/** a describe that never throws (one log line) */
export async function describeQuietly(admin: SupabaseClient, item: Item, opts: { force?: boolean; create?: DescribeCreate } = {}): Promise<DescribeResult> {
  try {
    const r = await describeOutfit(admin, item, opts);
    if (r.status === "failed") console.error(`wardrobe describe ${item.id}: ${r.why}`);
    return r;
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    console.error(`wardrobe describe ${item.id}: ${why}`);
    return { status: "failed", description: null, cost_usd: 0, why };
  }
}

const runAfter = (f: () => Promise<unknown>): boolean => {
  try {
    after(f);
    return true;
  } catch {
    // outside a request (a script, a golden): not queued
    return false;
  }
};

/** The upload hooks: an outfit that just landed is described — awaited when it is done within 3 s (a derived line is
 *  instant), else finished in after(). Never fails the upload. → the description when it landed in time. */
export async function describeSoon(admin: SupabaseClient, item: Item & { kind?: string }, waitMs = 3000): Promise<string | null> {
  if (item.kind && item.kind !== "outfit") return null;
  const p = describeQuietly(admin, item);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const won = await Promise.race([p.then((r) => r), new Promise<null>((res) => (timer = setTimeout(() => res(null), waitMs)))]);
  clearTimeout(timer);
  if (won) return won.description;
  runAfter(() => p);
  return null;
}

/** at most this many MODEL describes queued by one pick (a derived line is free and always queued) */
export const PICK_DESCRIBE_LATER = 8;
/** The pick: its undescribed candidates, after the answer — the labelled ones derived (free), up to 8 others described. */
export function describeLater(admin: SupabaseClient, items: readonly Item[]): number {
  const todo = items.filter((w) => needsDescription(w));
  const free = todo.filter((w) => hasLabels(w));
  const paid = todo.filter((w) => !hasLabels(w)).slice(0, PICK_DESCRIBE_LATER);
  const all = [...free, ...paid];
  if (!all.length) return 0;
  return runAfter(async () => {
    for (const w of all) await describeQuietly(admin, w);
  })
    ? all.length
    : 0;
}
