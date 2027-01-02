# Ascensus Lab Editor (local)

The app's own picture editor (Edit v2: skin, body sliders, mesh, pins, brushes, AI background) running **on your
computer**. Nothing is uploaded, nothing costs anything, and your picture is **never changed**: every result is a new
file. Two ways to use it, and they give the **identical** result for the same settings:

| | what | for |
|---|---|---|
| **By hand** | a page in your browser, the same panel as the app's Edit | trying things yourself |
| **By Claude** | `node edit.mjs …` in a terminal | Claude (or you) applying settings to one picture or many, and looking at the result |

Pictures only (JPEG, PNG, WebP). Video retouch is not in this package yet.

## You need

- **Google Chrome** (Edge or Chromium work too).
- **Node.js 18 or newer** (https://nodejs.org, the LTS one). Nothing else to install: the one library it uses is inside this folder.
- The internet **the first time** (the AI files, about 230 MB, are saved in `cache/` and used offline after that).

## By hand

- **Mac:** double-click **Open editor.command**. (First time: right-click it → Open → Open, because Mac distrusts files from the internet.)
- **Windows:** double-click **Open editor.bat**.
- Or, in a terminal in this folder: `node edit.mjs serve --open`.

Your browser opens the editor. Drop a picture on it (or ⌘V, or **Open picture**), use **Body · Mesh · Skin · Steps**, then **Download**. Hold **Before** (or `\`) to see the original. **Copy settings** copies what you did as JSON so Claude can do the same on other pictures (see below). Leave the black window open while you work; close it to stop.

You can also just double-click **editor.html**: it works the same, except the AI background fill is off (it uses the fast fill).

## By Claude (or in a terminal)

```
node edit.mjs doctor                        # checks Chrome and the graphics; run it first
node edit.mjs doctor --warm                 # downloads the AI files once (optional, the first run does it anyway)

node edit.mjs analyze head.jpg              # what the editor sees: the zones + head-guides.jpg (a 10 % grid picture to look at)
node edit.mjs head.jpg out.png --body waist=-30,hips=10 --skin smooth=40 --preview before-after.jpg
node edit.mjs head.jpg out.png --settings jaw.json --guides guides.jpg
node edit.mjs batch jobs.json               # many pictures; one load per picture (see examples/batch.json)
```

It prints one JSON answer (the size, the zones found, how long each step took, any notes). `--preview` writes a
*before | after* picture small enough to look at; `--guides` writes the picture with a 10 % grid, the zones and the mesh
drawn on it, so a position like "the jaw is at x 0.42–0.58, y 0.17–0.24" can be read off it.

### Settings (JSON)

Every position is a **fraction of the picture**: `x` 0 = left … 1 = right, `y` 0 = top … 1 = bottom.

```json
{
  "body":  { "waist": -30, "hips": 10 },
  "skin":  { "tone": 6, "warmth": 4, "smooth": 35, "glow": 10 },
  "mesh":  [ { "box": [0.34, 0.06, 0.66, 0.26], "moves": [ { "col": 1, "row": 3, "dx": 0.014, "dy": -0.004 } ] } ],
  "pins":  [ { "x": 0.40, "y": 0.50, "tx": 0.39, "ty": 0.50 } ],
  "strokes": [ { "tool": "shrink", "radius": 0.06, "strength": 0.6, "points": [[0.50, 0.50], [0.52, 0.50]] } ],
  "heals": [ { "x": 0.5, "y": 0.4, "r": 0.02, "sx": 0.55, "sy": 0.4 } ],
  "zones": { },
  "lockBackground": true, "bgLockStrength": 100
}
```

- **body**: `head shoulders breasts waist buttHips arms thighs legs neck`, each −100…100 (negative = smaller / slimmer / shorter; `hips` = `buttHips`). Needs a body in the picture; the editor finds it (see `analyze`).
- **skin**: `tone` and `warmth` −100…100, `smooth` and `glow` 0…100 (on the skin only).
- **mesh**: a box with a 4 × 4 grid (change with `cols` / `rows`). `moves` shifts an inner node (`col` 1…3, `row` 1…3) by `dx` / `dy` (fractions of the width / height; +x right, +y down). The box's edge stays still, so the change blends in with no seam. The guides picture numbers the nodes `col,row`.
- **pins**: drag the point `x,y` to `tx,ty`; the picture follows smoothly (a pin with `"locked": true` holds still).
- **strokes**: the Mesh tab's brushes: `push` · `bloat` · `shrink` · `restore`; `radius` is a fraction of the long side, `strength` 0…1.
- **heals**: copy the clean patch at `sx,sy` over the spot at `x,y`.
- **zones**: replaces the detected body zones when the editor found them wrong (the shapes `analyze` prints).
- **lockBackground**: keep the background still while the body moves (on by default, with the AI fill).
- A key starting with `_` (like `"_comment"`) is a note and is ignored.

The editor's **Copy settings** writes the same format (with `cages` = its meshes); `--settings file.json` takes it as it is.

### Where the work happens

The picture is read, the body found (MediaPipe), the background plate built (a local fill, or the AI one when something
moves), and the result drawn by the graphics card at the picture's **full size** (up to 8192 px a side). `png` (lossless) is the default for a result
named `.png`; `.jpg` is JPEG at 96 %. Result and original are always different files: the command refuses to overwrite its input.

## If something goes wrong

- `doctor` says no Chrome → install Chrome, or set `CHROME_PATH` to its program.
- `doctor` says no WebGL2 → update Chrome; on a computer with no graphics card add `--software` (slower).
- Offline and the AI files are not in `cache/` yet → connect once and run `node edit.mjs doctor --warm`.
- "no body was found" → the body sliders have nothing to move; use mesh / pins / strokes, or fix `zones`.

## Where this comes from

It is built from the app's own source (`src/components/lightbox/retouch/v2` and the Lightbox's photo editor), so it
cannot drift: when the app's editor changes, rebuild with `npm run edit-local:pack` in the repo
(`scripts/ops/edit-local/`) and share the new zip.
