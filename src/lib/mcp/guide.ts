// AO3 (2026-12-18 — the owner: "ig we can have a file that gives sufficient context on everything without giving away
// ascensuslab source files?"): what a Claude that has never seen the app needs to work in it — the app, the tools in
// order, her pictures, each custom engine as a recipe, the money, the agency's rules. No code, no paths, no keys: the
// same words are the connector's `guide` tool (a blank chat gets them without a file) and the file a manager hands their
// Claude (docs/changes/2026-12-18-ao3-connector-recipes.md says where it was written). Pure.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BRAND } from "@/lib/brand";

/** the guide, in the brand's name */
export function guideText(app: string = BRAND.name): string {
  return `# ${app} — the guide for Claude

You are connected to ${app}, the agency's app for Instagram-style pictures and videos of its AI characters. You see what
the people of the agency see and make what the app's Studio makes, on the account's own provider keys. This guide is
everything you need to start; the tools give the live details (the models, her pictures, the recipes, the prices).

## The app in one minute
- **Characters**: the agency's AI women. Each has a description and reference pictures in slots (her face from the
  front, her face from other angles, expressions, a bust-up, a full or knee-up body, often grey "swap" pictures).
- **Trending Hub**: the agency's feed of real creators' posts and reels. These are the ORIGINALS: content is made by
  remaking an original with one of our characters in it.
- **Saved**: folders of picked originals and of outputs (for example "Elena / Biker girl").
- **Studio** (Image and Video): every model of the catalog, plus the custom engines (fixed recipes, below).
- **All generations** and **History**: everything made, by everyone on the account, with how it was made.

## The tools, in the order you use them
1. **Find the original and her pictures.** \`find_media\` (source trending, saved, generations, or library = the
   Library's outfits, backgrounds and props; with \`character\`, her own outfits, her Clean folder first),
   \`characters\` (one character: her description and every picture with its slot), \`view_media\` to look at any
   file.
2. **Pick how to make it.** \`find_engines\` lists the models and the custom engines; \`engine_info\` gives a model's
   settings and price, or a custom engine's recipe.
3. **Price it and ask.** \`run\` with \`dry_run: true\`: the exact price on the account's key and what the model would
   get. Nothing is spent. Show the person its \`show_the_person\`: the model, the files (as pictures, with
   \`view_media\`), the prompt, the settings, the price and the original. Then wait for their yes in the chat.
   Always pass \`source\` = the original you worked from (the reel or picture from Trending or Saved that you remake),
   so Side by side shows it beside the result; \`source: "none"\` only for something made from scratch. Without
   one the dry run gives no confirm code.
4. **Run it, only after that yes.** \`run\` again with the same request and \`confirm\` = the dry run's code (the
   connector refuses a run without it, and a changed request needs a new dry run and a new yes). Never start a run
   on your own, not to test and not to compare versions: dry runs price them. Then \`get_run\` with
   \`wait_seconds\` (a picture takes about a minute, a video two to four). If it says \`stalled\`, tell the person and
   stop waiting. The result shows in the Studio, History and All generations.
5. **Show it.** Show every result with the references you used and the exact prompt, at once, without judging it
   first: the people of the agency judge.

A character is named by her name ("Elena") or her id, in every tool that takes one.

In a prompt, name the input files by their tags: \`@img1\` is the first picture you pass, \`@img2\` the second, \`@vid1\`
the first video. The app writes each tag the model's own way when it sends (Image 1, @Image1, <image1> …).

Something made outside the app (a model called straight on the provider, your own pipeline): bring it in with
\`add_generation\` (and \`upload_file\` first for a file on your own machine), so it shows in History and All
generations with its model and its request.

## Saving
\`save_to_folder\` puts the account's own generations (a run's results, an upscale) into a Saved folder, as the app's Save
does: \`folder_name\` (e.g. "Isa / real uni girl") or \`folder\` = its id, and \`files\` = their URLs or ids. It is free and
copies nothing. The folder must be there already. If something was made for another character than the folder's, the
tool gives you the question to ask the person first.

## Sending to the Content Tracker
Finished pictures and videos go to the agency's Content Tracker with \`send_to_content_tracker\`, as the app's "Send to the
Content Tracker" does. Name a Saved folder (\`folder_name\`, e.g. "Elena / outdoor carousel picks", or \`folder\` = its id)
or the files. Only files saved in a character's Saved folder go (\`save_to_folder\` first if they are not). **Native Export is on** by default: each file is
re-encoded on a copy with an iPhone's look and metadata (her saved settings: the phone, the country or city, the size);
the original stays as it is. First \`dry_run: true\` (free, nothing sent): show the person the files, the character, her
Content Tracker model and the Native Export settings, and wait for their yes. Then call it again with the same request
and \`confirm\` = the dry run's code. Files already in the Content Tracker are not sent twice. \`content_tracker_status\`
with the same folder or files says where they are (Native Export takes about a minute a picture).

## Her pictures: what each is for
- The **face from the front** is her identity: always pass it, usually as @img1.
- The **bust-up** and the **body** pictures give her body shape and size. Some are grey "swap" pictures (a grey bikini
  and a white circle): they are for her body only. Say in the prompt that her clothes come from the outfit, or the grey
  can leak in as grey clothes.
- An **outfit** picture gives the clothes. A **prop** picture gives an object (a bike, a helmet).
- Write her body in words too (her bust, waist, hips, thighs, as \`characters\` describes her). The words are what
  keep her shape when the original's woman is built differently.

## The custom engines are recipes
The Studio's custom engines are fixed recipes of several steps. The connector does not run them. You remake one with
plain models:
1. \`engine_info { engine: "custom:…" }\` gives its steps (who does each), and its last run on the account: the
   ORIGINAL it was made from and the FINAL model call (\`made\`: the model, the prompt as sent, the files by field, the
   settings). For a run someone liked, \`get_run\` gives the same for that run, and \`detail: true\` shows every step's
   exact inputs and outputs (the LLM prompts and answers, the files each step made).
2. Run the final model with that prompt (changed only where the new content needs it), the files in the same order and
   the same settings. Pass \`source\` = the original (the reel or picture you remake, never a control video such as a
   depth map) and \`recipe\` = the engine's name. The app then shows the original in Side by side and names the try
   "<engine> · MCP".
3. A step marked \`you\` is an LLM step: do it yourself (read the original, write the prompt). A step marked \`app\` is
   the app's own (cutting the reel, depth maps, face marks, its GPU workers): you cannot make it here, but you can
   reuse the file an earlier app run made (\`get_run\` with \`detail\`), or start that engine in the Studio.

The engines:
- **Motion control** (video): her, moving exactly like the reel. The reel's first seconds (up to 15) → a control video:
  **Depth map + face** (the default; a grey depth map with her lip and eye lines), Skeleton, Depth map, 3D previs, or
  None (the reel itself) → an LLM describes the scene and sorts her pictures → **HappyWan Reference-to-video** (or
  HappyWan Prime) with her pictures and the control video, the reel's sound kept. To remake one: reuse its control
  video and its prompt, or send the reel itself as @vid1 (control None).
- **Pose control** (picture): her, in the original picture's pose and place. A control map of the picture (depth,
  skeleton, previs or a blurred depth map) → an LLM writes the swap prompt → **Seedream 5.5 Edit** (or the model picked)
  with her references and the map.
- **Describe & generate** (picture): a new picture of her from the original. An LLM describes the original →
  **Seedream 5.5 Edit** (or the model picked) makes her from her references. Easy to remake: describe the original
  yourself after \`view_media\`.
- **Carousel** (picture): one picture of her → the slides of a carousel, one **Nano Banana** call per slide, each from
  its position's template. Every slide is a final call of its own.
- **Seedance creative** (video): an LLM watches a clip and writes the prompt → **Seedance 2.5 Reference-to-video** with
  her references.
- **Qwen 2.1** (picture): the agency's own head swap on its GPU (RunPod). The connector runs it as one call:
  \`run { engine: "custom:qwen21", pictures: [the photo], character: her }\`, with \`inputs.outfit\` for clothes she
  wears instead of the photo's. Gemini writes the swap prompt from the photo and her pictures, as in the Studio.
  Each try makes TWO pictures: \`output_0.png\` with the LUT (its colours matched to the photo) and \`raw_0.png\`, the same
  picture before the LUT. \`get_run\` names each file's \`version\` ("with LUT 0.3" / "no LUT"); show the person both.
- **Krea 2** (picture): the agency's own GPU worker with her LoRAs. Only the app runs it: start it in the Studio.
- **Dubbing + Lip-sync** (video): her voice on a reel. Only the app runs it.

## Money
- Every run spends the account's money on its own key. Nothing runs before the person has seen the dry run and said
  yes. Trust the dry run's quote. Run exactly what was confirmed: one run, unless more were asked for.
- Tests are made at 480p. Make 720p when it is asked for.
- For scale: a Seedream 5.5 Edit picture is a few cents, a GPT Image picture at high quality is about $0.20, and a 14 s
  Motion control video at 480p is about $1.30.
- The connector token can have a daily cap and a jobs-at-a-time limit (Settings › Connections). A refusal says which
  one, and nothing is spent.

## The agency's rules
- Show every result with its references and its exact prompt. Show finished videos straight away.
- Every change is a real generation: never warp or liquify a character's picture (a plain crop or compositing is fine
  when asked).
- Her attractiveness and her body come first in the visuals (framing, light, outfit, the camera on her figure). In a
  talking reel, the spoken words stay the original's, plain and neutral.
- Keep the original's place and moment. Change the background only as much as asked.
- Ask before anything that costs more than what was asked for.
`;
}

/** the guide as a tool: free, read-only (a blank chat reads it first) */
export function registerGuide(server: McpServer): void {
  server.registerTool(
    "guide",
    {
      title: `How ${BRAND.name} works`,
      description:
        `The guide to ${BRAND.name} for a Claude that is new to it: the app, the tools in order, what each of her pictures is for, ` +
        "the custom engines as recipes (remade with plain models), the money and the agency's rules. Read it first. Free.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => ({ content: [{ type: "text" as const, text: guideText() }] }),
  );
}
