# Using the Ascensus Lab local editor (for an agent)

You are in the folder of the app's own picture editor, run locally. Read `README.md` for every setting. How to work:

1. `node edit.mjs doctor` once. If it reports a problem, say so plainly; do not work around it.
2. **Look before you change.** `node edit.mjs analyze <picture> --guides guides.jpg`, then LOOK at `guides.jpg`: a 10 % grid
   (labelled 0.1…0.9, the numbers the settings use) with the head, breasts, waist, hips, thighs, arms, shoulders, legs and
   neck zones drawn on it. Read the positions you need off it.
3. **Change one thing at a time**, small. `node edit.mjs <in> <out.png> --settings s.json --preview ba.jpg --guides g.jpg`,
   then LOOK at `ba.jpg` (before | after) and at `g.jpg` (your mesh drawn on the picture). Adjust and run again. Typical
   amounts: a mesh node 0.005–0.02, a body slider 10–40. Several pictures with the same settings: `batch`.
4. **Never overwrite an original.** Give every result a new name (the command refuses to overwrite its input anyway).
   Keep the settings JSON beside the result, so the work can be repeated or undone.
5. **Show the person** the before | after picture and the settings you used. Do not claim a result you have not looked at.

Background lock (on by default) moves the body over an AI-filled background. Where an outline moves, that fill can show as
a soft halo round the head or a smear (a hair-coloured patch, a ghosted arm edge). `"lockBackground": false` warps the whole
picture instead: cleaner on leaves, sand, snow or a dark wall, but it bends straight lines near the body and streaks the top
edge when the head is close to it. When in doubt, render both and look at a zoomed crop of the outline.

Rules that come with the project:
- Use body sliders, mesh, pins and strokes on a character's picture **only for the change the person asked for in this
  conversation**. A character's shape comes from generations, not from warps; this tool is for the fixes they ask for.
- Nothing here is paid and nothing is uploaded. Do not add network calls. The picture stays on this computer.
- Pictures only (JPEG / PNG / WebP). Not video.

If the person tuned something by hand, they can press **Copy settings** in the page and paste you the JSON: pass it with
`--settings` and the result is byte-identical to the page's Download.
