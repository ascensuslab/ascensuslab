// Builds the local editor package from the app's OWN source, so it never drifts from the app:
//   node scripts/ops/edit-local/build.mjs            → dist/ascensus-editor/   (the folder)
//   node scripts/ops/edit-local/build.mjs --zip      → + dist/ascensus-editor.zip
// (npm run edit-local:build / edit-local:pack). The picture engine is src/components/lightbox/retouch/v2 (Edit v2), bundled
// with esbuild; the by-hand page is the Lightbox's real photo hook (usePhotoRetouch) in a small host.
import { build } from "esbuild";
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../..");
const OUT = join(ROOT, "dist", "ascensus-editor");
const PLAYWRIGHT_CORE = "1.63.0";
const zip = process.argv.includes("--zip");

const common = {
  bundle: true,
  platform: "browser",
  target: "es2022",
  tsconfig: join(ROOT, "tsconfig.json"),
  inject: [join(HERE, "src", "process-shim.js")],
  logLevel: "warning",
  legalComments: "none",
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

// 1) the headless picture engine (for cli/edit.mjs)
await build({ ...common, entryPoints: [join(HERE, "src", "engine.ts")], format: "iife", outfile: join(OUT, "engine.js"), minify: true });

// 2) the by-hand page: the Lightbox's real photo hook in a plain frame (editor.html), no server needed (double-click)
const stub = {
  name: "no-app-save",
  setup(b) {
    // "Save as new" belongs to the app; here the hook's save() has nowhere to go (the page offers Download)
    b.onResolve({ filter: /^@\/lib\/editedMedia$/ }, () => ({ path: join(HERE, "src", "stubs", "editedMedia.ts") }));
  },
};
await build({
  ...common,
  entryPoints: [join(HERE, "src", "app.tsx")],
  format: "iife",
  outfile: join(OUT, "editor.js"),
  minify: true,
  jsx: "automatic",
  plugins: [stub],
  define: { "process.env.NODE_ENV": '"production"' },
});
const tokens = readFileSync(join(ROOT, "src/app/hairline.css"), "utf8");
const lightbox = readFileSync(join(ROOT, "src/components/lightbox/lightbox.css"), "utf8");
const cut = (text, from, to, what) => {
  const a = text.indexOf(from);
  const z = to ? text.indexOf(to, a) : text.length;
  if (a < 0 || z < 0) throw new Error(`build: ${what} moved — look for "${from}"`);
  return text.slice(a, z);
};
const css = [
  "/* the app's design tokens (src/app/hairline.css §1) */",
  cut(tokens, ":root,html[data-theme=\"light\"]{", "/* ═══ 2 · the ground", "hairline tokens"),
  "/* the editor's panel and stage (src/components/lightbox/lightbox.css, \"Edit V2\") */",
  cut(lightbox, "/* ── Edit V2 (Photo + Video clean retouch UI) ── */", null, "lightbox.css Edit V2"),
  readFileSync(join(HERE, "src", "editor.css"), "utf8"),
].join("\n");
writeFileSync(join(OUT, "editor.css"), css);
writeFileSync(
  join(OUT, "editor.html"),
  '<!doctype html>\n<html data-theme="dark">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>Ascensus Lab — Editor</title>\n<link rel="stylesheet" href="editor.css">\n</head>\n<body>\n<div id="root"></div>\n<script src="editor.js"></script>\n</body>\n</html>\n',
);

// 3) the command line, the docs, the examples
cpSync(join(HERE, "cli", "edit.mjs"), join(OUT, "edit.mjs"));
for (const f of ["README.md", "CLAUDE.md"]) if (existsSync(join(HERE, f))) cpSync(join(HERE, f), join(OUT, f));
cpSync(join(HERE, "examples"), join(OUT, "examples"), { recursive: true });
for (const f of ["Open editor.command", "Open editor.bat"]) {
  cpSync(join(HERE, "launchers", f), join(OUT, f));
  chmodSync(join(OUT, f), 0o755);
}
const pkg = { name: "ascensus-editor", version: "1.0.0", private: true, type: "module", description: "Ascensus Lab local editor (the app's Edit v2, on your computer)", bin: { "ascensus-edit": "edit.mjs" }, dependencies: { "playwright-core": PLAYWRIGHT_CORE }, engines: { node: ">=18" } };
writeFileSync(join(OUT, "package.json"), JSON.stringify(pkg, null, 2) + "\n");

// 4) playwright-core travels inside the package (pure JavaScript, no browser download): `node edit.mjs` works after unzipping
execFileSync("npm", ["install", "--omit=dev", "--no-audit", "--no-fund", "--ignore-scripts", "--prefix", OUT], { stdio: "inherit", env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1" } });
rmSync(join(OUT, "package-lock.json"), { force: true });

console.log(`built ${OUT}`);
if (zip) {
  const z = join(ROOT, "dist", "ascensus-editor.zip");
  rmSync(z, { force: true });
  execFileSync("zip", ["-r", "-q", z, "ascensus-editor", "-x", "ascensus-editor/cache/*"], { cwd: join(ROOT, "dist") });
  console.log(`zipped ${z}`);
}
