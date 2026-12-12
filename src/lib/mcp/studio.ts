// The connector's tools (MC1, 2026-12-02 — the owner: "strip it and start making the MCP from scratch … claude must be
// able to see the inputs on the left … and make the prompt"). Two tools over the Studio the token's person has open
// (lib/studio/live.ts: the page sends its state; liveStore.ts keeps it):
//   get_studio   (read-only) — the engine and its settings, her (name + look), every ticked input with its tag (@img1,
//                @vid1) as pictures Claude can see (a video = a few frames), the prompt box. Free.
//   write_prompt — puts a prompt in the open Studio's prompt box (the page picks it up within seconds). Nothing is
//                generated: the owner presses Generate.
// A custom engine (Character swap, the Carousel, a tool) has its own steps: get_studio says which one is open, and
// write_prompt refuses for it.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { descriptionOf, readStoredLook } from "@/lib/characterSwap/look";
import { readKrea2Config } from "@/lib/krea2/loras";
import { LIVE_LIMITS, type LiveState } from "@/lib/studio/live";
import { putWrite, readLive } from "@/lib/studio/liveStore";
import { ownerSetOf } from "@/lib/storageOwners";
import { picturePreview, readable, videoFrames } from "@/lib/mcp/studioMedia";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };

const NOTHING_OPEN =
  "No Studio has been open since the connector was set up. Open the Image Studio or the Video Studio in the app (signed in as the token's person), then ask again.";
const studioName = (k: "image" | "video") => (k === "video" ? "Video Studio" : "Image Studio");
const ago = (at: number) => {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  return s < 90 ? `${s} s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};

async function herOf(ctx: McpCtx, id: string | null): Promise<{ name: string; look: Record<string, string> | null } | null> {
  if (!id) return null;
  const { data, error } = await ctx.admin.from("characters").select("name, settings").eq("id", id).eq("user_id", ctx.userId).maybeSingle();
  if (error || !data) return null;
  const row = data as { name: string; settings: { look?: unknown; krea2?: unknown } | null };
  // HD1: her one description (the old look boxes only seed it)
  const description = descriptionOf(readStoredLook(row.settings?.look), readKrea2Config(row.settings?.krea2)?.details);
  return { name: row.name, look: description ? { description } : null };
}

/** the state as words (the JSON Claude reads first), then each input's tag line and its picture(s) */
async function contentOf(ctx: McpCtx, s: LiveState): Promise<Content[]> {
  const her = await herOf(ctx, s.characterId);
  const summary = {
    studio: studioName(s.studio),
    updated: ago(s.at),
    engine: s.model ? { model: s.model.name, id: s.model.id } : { custom: s.custom, note: "A custom engine: it writes its own prompts. Ask the owner to pick a plain model to write one here." },
    settings: s.settings,
    character: her ? { name: her.name, ...(her.look ? { look: her.look } : {}) } : null,
    inputs: s.pics.map((p) => ({ tag: `@${p.tag}`, kind: p.kind, label: p.label, from: p.from })),
    ...(s.leftOut ? { leftOut: `${s.leftOut} more in the bar, unticked: the model does not get them` } : {}),
    template: s.template,
    prompt: s.prompt,
    tries: s.tries,
    howToRefer: "In a prompt, refer to the inputs by their tags (@img1, @img2, @vid1): the app writes each the model's way when it sends.",
  };
  const out: Content[] = [{ type: "text", text: JSON.stringify(summary, null, 2) }];
  const owners = ownerSetOf(ctx);
  // the inputs' pictures, read in parallel, answered in order
  const parts = await Promise.all(
    s.pics.map(async (p): Promise<Content[]> => {
      const head = `@${p.tag} — ${p.kind === "video" ? "video" : "picture"}${p.label ? `: ${p.label}` : ""}${p.from ? ` (from ${p.from})` : ""}`;
      if (!readable(p.url, owners)) return [{ type: "text", text: `${head}\n${p.url}\n(not on our storage: not shown)` }];
      try {
        if (p.kind === "image") {
          const pv = await picturePreview(p.url);
          return [{ type: "text", text: head }, { type: "image", data: pv.data, mimeType: pv.mimeType }];
        }
        const v = await videoFrames(p.url);
        return [
          { type: "text", text: `${head}${v.seconds ? `, ${Math.round(v.seconds * 10) / 10} s` : ""} — ${v.frames.length} frames at ${v.frames.map((f) => `${f.at} s`).join(", ")}` },
          ...v.frames.map((f): Content => ({ type: "image", data: f.data, mimeType: f.mimeType })),
        ];
      } catch (e) {
        return [{ type: "text", text: `${head}\n${p.url}\n(not read: ${e instanceof Error ? e.message : String(e)})` }];
      }
    }),
  );
  return out.concat(parts.flat());
}

const studioArg = z.enum(["image", "video"]).optional().describe('"image" = the Image Studio, "video" = the Video Studio; left out = the one used last');
const actorOf = (ctx: McpCtx) => ctx.actorId ?? ctx.userId;

export function registerStudio(server: McpServer, ctx: McpCtx): void {
  server.registerTool(
    "get_studio",
    {
      title: "See the Studio",
      description:
        "What the owner has open in the Image Studio or the Video Studio right now: the engine (model) and its settings, the character " +
        "(her name and look), every ticked input with its tag (@img1, @img2…, @vid1) shown as a picture (a video as a few frames), and " +
        "what is in the prompt box. Free.",
      inputSchema: { studio: studioArg },
      annotations: { readOnlyHint: true },
    },
    async ({ studio }) => {
      const s = await readLive(ctx.admin, ctx.userId, actorOf(ctx), studio);
      if (!s) throw new McpRefusal(studio ? `The ${studioName(studio)} has not been open since the connector was set up. Open it in the app, then ask again.` : NOTHING_OPEN);
      return { content: await contentOf(ctx, s) };
    },
  );

  server.registerTool(
    "write_prompt",
    {
      title: "Write the prompt",
      description:
        "Puts this prompt in the Studio's prompt box, replacing what is there (the open page takes it within a few seconds). Refer to " +
        "the inputs by their tags (@img1, @vid1). Nothing is generated or spent: the owner reads it and presses Generate.",
      inputSchema: {
        prompt: z.string().min(1).max(LIVE_LIMITS.prompt).describe("the whole prompt, as the box should read"),
        studio: studioArg,
      },
    },
    async ({ prompt, studio }) => {
      const s = await readLive(ctx.admin, ctx.userId, actorOf(ctx), studio);
      if (!s) throw new McpRefusal(NOTHING_OPEN);
      if (!s.model) throw new McpRefusal(`The ${studioName(s.studio)} has ${s.custom ?? "a custom engine"} open, which writes its own prompts. Ask the owner to pick a plain model, then write again.`);
      await putWrite(ctx.admin, ctx.userId, actorOf(ctx), s.studio, prompt.trim());
      return {
        content: [{ type: "text", text: `Sent to the ${studioName(s.studio)}'s prompt box (${s.model.name}). The open page puts it in within a few seconds; nothing was generated.` }],
      };
    },
  );
}
