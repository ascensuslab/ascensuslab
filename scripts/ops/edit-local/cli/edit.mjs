#!/usr/bin/env node
// Ascensus Lab — the local editor, for Claude (or a person at a terminal).
//
//   node edit.mjs <picture> <result.png|jpg> [--body waist=-30,hips=10] [--skin smooth=40,tone=5] [--settings file.json|'{…}']
//                 [--preview before-after.jpg] [--guides guides.jpg] [--lock-bg 0|1] [--ai-bg auto|on|quick|off]
//   node edit.mjs analyze <picture> [--guides guides.jpg]     what the editor sees: zones (fractions of the picture) + a grid picture
//   node edit.mjs batch jobs.json                             many pictures / settings in one go (one load per picture)
//   node edit.mjs doctor [--warm]                             is Chrome found, does WebGL2 work; --warm downloads the AI models once
//   node edit.mjs serve [--open]                              the by-hand editor page at http://127.0.0.1:4317 (the launcher runs this)
//   node edit.mjs help
//
// It runs the app's own picture editor (Edit v2) in a headless Chrome on this computer: nothing is uploaded, nothing is
// paid. The picture is never changed: the result is always a NEW file. Prints one JSON object on stdout; progress on stderr.

import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync, createWriteStream, statSync, readdirSync } from "node:fs";
import { dirname, join, resolve, extname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { once } from "node:events";

const HERE = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const CACHE = process.env.ASCENSUS_EDITOR_CACHE ? resolve(process.env.ASCENSUS_EDITOR_CACHE) : join(HERE, "cache");
const EXTERNAL = /^https:\/\/(cdn\.jsdelivr\.net|storage\.googleapis\.com|storage\.ascensuslab\.com|storage\.realstagram\.ai)\//;

const err = (...a) => console.error(...a);
const die = (msg, code = 1) => {
  console.error(`edit: ${msg}`);
  process.exit(code);
};
// print the result and exit once it is written: process.exit() right after a big write to a pipe cuts it at 64 KB
const emit = (obj, code = 0, pretty = true) =>
  new Promise(() => process.stdout.write(JSON.stringify(obj, null, pretty ? 2 : 0) + "\n", () => process.exit(code)));

// ---------------------------------------------------------------- arguments
function parseArgs(argv) {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      const key = (eq > 0 ? a.slice(2, eq) : a.slice(2));
      if (eq > 0) opt[key] = a.slice(eq + 1);
      else if (["json", "warm", "software", "verbose", "help", "open"].includes(key)) opt[key] = true;
      else {
        const v = argv[++i];
        if (v === undefined) die(`--${key} needs a value`);
        opt[key] = v;
      }
    } else pos.push(a);
  }
  return { pos, opt };
}

function pairs(text, what) {
  const out = {};
  for (const part of String(text).split(/[,\s]+/).filter(Boolean)) {
    const m = /^([A-Za-z]+)[=:](-?\d+(?:\.\d+)?)$/.exec(part);
    if (!m) die(`${what}: "${part}" should look like waist=-30`);
    out[m[1]] = Number(m[2]);
  }
  return out;
}

function settingsFrom(opt) {
  let s = {};
  if (opt.settings) {
    const t = String(opt.settings).trim();
    try {
      s = t.startsWith("{") ? JSON.parse(t) : JSON.parse(readFileSync(resolve(t), "utf8"));
    } catch (e) {
      die(`--settings: ${e.message}`);
    }
  }
  if (opt.body) s.body = { ...(s.body ?? {}), ...pairs(opt.body, "--body") };
  if (opt.skin) s.skin = { ...(s.skin ?? {}), ...pairs(opt.skin, "--skin") };
  if (opt["lock-bg"] !== undefined) s.lockBackground = !["0", "false", "off", "no"].includes(String(opt["lock-bg"]));
  return s;
}

const formatOf = (path, given) => {
  if (given) return given === "jpg" ? "jpeg" : given;
  return /\.jpe?g$/i.test(path) ? "jpeg" : "png";
};

// ---------------------------------------------------------------- Chrome
function findChrome() {
  const env = process.env.CHROME_PATH;
  if (env) return existsSync(env) ? env : die(`CHROME_PATH is set to ${env}, which does not exist`);
  const list = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/opt/pw-browsers/chromium",
    `${process.env.LOCALAPPDATA ?? ""}\\Google\\Chrome\\Application\\chrome.exe`,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  const found = list.find((p) => p && existsSync(p));
  if (found) return found;
  return null;
}

function loadPlaywright() {
  try {
    return require(join(HERE, "node_modules", "playwright-core"));
  } catch {
    try {
      return require("playwright-core");
    } catch {
      die("playwright-core is missing: run `npm install` in this folder (or unzip the whole package again)");
    }
  }
}

// ---------------------------------------------------------------- the local server (the page's only door to files)
async function startServer(files) {
  const engine = readFileSync(join(HERE, "engine.js"));
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    const m = /^\/(in|out)\/(\d+)$/.exec(url.pathname);
    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html" }).end('<!doctype html><meta charset="utf-8"><title>editor</title><script src="/engine.js"></script>');
    } else if (req.method === "GET" && url.pathname === "/engine.js") {
      res.writeHead(200, { "content-type": "text/javascript" }).end(engine);
    } else if (m && req.method === "GET" && m[1] === "in" && files.in[m[2]]) {
      res.writeHead(200, { "content-type": "application/octet-stream" }).end(readFileSync(files.in[m[2]]));
    } else if (m && req.method === "PUT" && m[1] === "out" && files.out[m[2]]) {
      const target = files.out[m[2]];
      mkdirSync(dirname(target), { recursive: true });
      const w = createWriteStream(target);
      req.pipe(w);
      w.on("finish", () => res.writeHead(204).end());
      w.on("error", (e) => res.writeHead(500).end(String(e)));
    } else res.writeHead(404).end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { server, port: server.address().port };
}

// ---------------------------------------------------------------- the browser
async function openPage({ port, software, verbose }) {
  const pw = loadPlaywright();
  const exe = findChrome();
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const launch = async (soft) => {
    const args = ["--no-sandbox", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required"];
    if (soft) args.push("--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist");
    const opts = { headless: true, args, ...(exe ? { executablePath: exe } : {}), ...(proxy ? { proxy: { server: proxy, bypass: "127.0.0.1,localhost" } } : {}) };
    try {
      return await pw.chromium.launch(opts);
    } catch (e) {
      if (!exe) die("No Chrome was found. Install Google Chrome, or set CHROME_PATH to a Chrome / Chromium / Edge program.");
      throw e;
    }
  };
  const start = async (soft) => {
    const browser = await launch(soft);
    const context = await browser.newContext({ viewport: { width: 1000, height: 800 }, acceptDownloads: false });
    mkdirSync(CACHE, { recursive: true });
    // the AI models and the MediaPipe / ONNX files come from the internet once, then from `cache/` (works offline after)
    await context.route(EXTERNAL, async (route) => {
      const url = route.request().url();
      const key = join(CACHE, createHash("sha1").update(url).digest("hex"));
      if (existsSync(`${key}.bin`)) {
        const meta = JSON.parse(readFileSync(`${key}.json`, "utf8"));
        return route.fulfill({ status: 200, headers: { "content-type": meta.type, "access-control-allow-origin": "*", "cache-control": "max-age=31536000" }, body: readFileSync(`${key}.bin`) });
      }
      try {
        const r = await route.fetch();
        const body = await r.body();
        const type = r.headers()["content-type"] ?? "application/octet-stream";
        if (r.status() === 200) {
          writeFileSync(`${key}.bin`, body);
          writeFileSync(`${key}.json`, JSON.stringify({ url, type }));
          if (verbose) err(`cached ${url} (${(body.length / 1048576).toFixed(1)} MB)`);
        }
        return route.fulfill({ status: r.status(), headers: { ...r.headers(), "access-control-allow-origin": "*" }, body });
      } catch (e) {
        err(`edit: could not download ${url}: ${e.message}`);
        return route.abort();
      }
    });
    const page = await context.newPage();
    page.on("console", (m) => {
      const t = m.type();
      if (verbose || t === "error") err(`[page ${t}] ${m.text()}`);
    });
    page.on("pageerror", (e) => err(`[page error] ${e.message}`));
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForFunction(() => window.AscEdit?.ready === true, null, { timeout: 30000 });
    // WebGL2 is the editor's renderer: a headless Chrome without a graphics card needs the software one
    const gl = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
    return { browser, page, gl };
  };
  let r = await start(Boolean(software));
  if (!r.gl && !software) {
    err("edit: no WebGL2 with the default settings; trying the software renderer (slower)");
    await r.browser.close();
    r = await start(true);
  }
  if (!r.gl) {
    await r.browser.close();
    die("WebGL2 is not available in this Chrome, so the editor cannot draw. Update Chrome, or run on a computer with a graphics card.");
  }
  return r;
}

// ---------------------------------------------------------------- jobs
async function runJobs(jobs, opt) {
  const files = { in: {}, out: {} };
  const inIds = new Map();
  let nOut = 0;
  const pageJobs = jobs.map((j) => {
    const inPath = resolve(j.in);
    if (!existsSync(inPath) || !statSync(inPath).isFile()) die(`the picture ${j.in} does not exist`);
    if (!inIds.has(inPath)) {
      const id = String(inIds.size);
      inIds.set(inPath, id);
      files.in[id] = inPath;
    }
    const outs = {};
    for (const [k, p] of [["out", j.out], ["preview", j.preview], ["guides", j.guides]]) {
      if (!p) continue;
      const abs = resolve(p);
      if (abs === inPath) die(`${k} would overwrite the picture itself (${j.in}); give another name — the editor never changes an original`);
      const id = String(nOut++);
      files.out[id] = abs;
      outs[k] = `/out/${id}`;
    }
    return {
      inUrl: `/in/${inIds.get(inPath)}`,
      outUrl: outs.out,
      previewUrl: outs.preview,
      guidesUrl: outs.guides,
      settings: j.settings ?? {},
      format: j.out ? formatOf(j.out, j.format) : undefined,
      aiBackground: j.aiBackground ?? "auto",
      previewMax: j.previewMax,
      guidesMax: j.guidesMax,
    };
  });
  const { server, port } = await startServer(files);
  let session;
  try {
    session = await openPage({ port, software: opt.software, verbose: opt.verbose });
    const results = [];
    for (let i = 0; i < pageJobs.length; i++) {
      const pj = pageJobs[i];
      // the page resolves the relative urls against its own origin
      const abs = { ...pj };
      for (const k of ["inUrl", "outUrl", "previewUrl", "guidesUrl"]) if (abs[k]) abs[k] = `http://127.0.0.1:${port}${abs[k]}`;
      err(`edit: ${jobs[i].in} …`);
      const t0 = Date.now();
      try {
        const result = await session.page.evaluate((job) => window.AscEdit.run(job), abs);
        results.push({ in: jobs[i].in, out: jobs[i].out ?? null, preview: jobs[i].preview ?? null, guides: jobs[i].guides ?? null, ok: true, seconds: (Date.now() - t0) / 1000, ...result });
        for (const w of result.warnings) err(`edit: note: ${w}`);
      } catch (e) {
        const msg = String(e.message ?? e).split("\n")[0].replace(/^page\.evaluate: (Error: )?/, "");
        results.push({ in: jobs[i].in, ok: false, error: msg });
        err(`edit: FAILED ${jobs[i].in}: ${msg}`);
      }
    }
    return results;
  } finally {
    await session?.browser.close().catch(() => {});
    server.close();
  }
}

// ---------------------------------------------------------------- the by-hand page (serve)
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8" };
const PAGE_FILES = { "/": "editor.html", "/editor.html": "editor.html", "/editor.css": "editor.css", "/editor.js": "editor.js" };

/** a file the page may need from the internet (the AI background model answers only the app's own pages), via cache/ */
async function cachedGet(url) {
  const key = join(CACHE, createHash("sha1").update(url).digest("hex"));
  if (existsSync(`${key}.bin`)) return { type: JSON.parse(readFileSync(`${key}.json`, "utf8")).type, body: readFileSync(`${key}.bin`) };
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const body = Buffer.from(await r.arrayBuffer());
  const type = r.headers.get("content-type") ?? "application/octet-stream";
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(`${key}.bin`, body);
  writeFileSync(`${key}.json`, JSON.stringify({ url, type }));
  return { type, body };
}

async function serve(opt) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    try {
      if (req.method === "GET" && PAGE_FILES[url.pathname]) {
        const file = PAGE_FILES[url.pathname];
        res.writeHead(200, { "content-type": TYPES[extname(file)], "cache-control": "no-store" }).end(readFileSync(join(HERE, file)));
      } else if (req.method === "GET" && url.pathname === "/ext") {
        const u = url.searchParams.get("u") ?? "";
        if (!EXTERNAL.test(u)) return res.writeHead(403).end("not allowed");
        const { type, body } = await cachedGet(u);
        res.writeHead(200, { "content-type": type, "cache-control": "max-age=31536000" }).end(body);
      } else res.writeHead(404).end();
    } catch (e) {
      res.writeHead(502).end(String(e.message ?? e));
    }
  });
  let port = Number(opt.port ?? 4317);
  for (let tries = 0; ; tries++) {
    try {
      server.listen(port, "127.0.0.1");
      await once(server, "listening");
      break;
    } catch (e) {
      if (e.code !== "EADDRINUSE" || tries > 20) throw e;
      port++;
    }
  }
  const url = `http://127.0.0.1:${port}/`;
  console.log(`\nAscensus Lab editor is open at ${url}\nThe pictures stay on this computer. Leave this window open while you work; close it (or press Ctrl+C) to stop.\n`);
  if (opt.open) {
    const cmd = process.platform === "darwin" ? (existsSync("/Applications/Google Chrome.app") ? ["open", ["-a", "Google Chrome", url]] : ["open", [url]]) : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
    spawn(cmd[0], cmd[1], { stdio: "ignore", detached: true }).on("error", () => console.log(`Open ${url} in Chrome.`)).unref();
  }
  await new Promise(() => {});
}

// ---------------------------------------------------------------- commands
const HELP = `Ascensus Lab local editor

  node edit.mjs <picture> <result.png|jpg> [options]     retouch / reshape one picture
  node edit.mjs analyze <picture> [--guides out.jpg]     what the editor sees (zones as fractions) + a grid picture to look at
  node edit.mjs batch jobs.json                          several jobs; [{ "in", "out", "settings", "preview", "guides", "format" }]
  node edit.mjs doctor [--warm]                          check Chrome + WebGL2; --warm downloads the AI models once
  node edit.mjs serve [--open] [--port 4317]             the by-hand editor page (what "Open editor" runs)

options for a retouch
  --body waist=-30,hips=10      body sliders -100..100 (head shoulders breasts waist buttHips arms thighs legs neck)
  --skin smooth=40,tone=5       skin: tone -100..100, warmth -100..100, smooth 0..100, glow 0..100
  --settings file.json|'{…}'    the full settings (adds mesh, pins, strokes, heals, zones) — see README.md
  --preview before-after.jpg    a before | after picture small enough to look at
  --guides guides.jpg           the picture with a 10 % grid, the zones and the mesh drawn on it
  --lock-bg 0|1                 keep the background still while the body moves (default 1)
  --ai-bg auto|on|quick|off     the AI background fill (default auto: used when something moves, sharpened where it shows;
                                quick = without the sharpening, for trying amounts out)
  --format png|jpeg             default: from the result's name (png = lossless)
  --software                    use Chrome's software renderer (no graphics card)
  --verbose                     show the page's messages

The picture is never changed: the result is always a new file. Needs Node 18+ and Google Chrome. Offline after the first run.`;

async function main() {
  const { pos, opt } = parseArgs(process.argv.slice(2));
  const cmd = pos[0];
  if (!cmd || cmd === "help" || opt.help) return console.log(HELP);

  if (cmd === "serve") return serve(opt);

  if (cmd === "doctor") {
    const exe = findChrome();
    const out = { node: process.version, chrome: exe, cache: CACHE, cached: existsSync(CACHE) ? readdirSync(CACHE).filter((f) => f.endsWith(".bin")).length : 0 };
    if (!exe) {
      out.problem = "no Chrome found: install Google Chrome or set CHROME_PATH";
      return emit(out, 1);
    }
    const { server, port } = await startServer({ in: {}, out: {} });
    const s = await openPage({ port, software: opt.software, verbose: opt.verbose });
    out.webgl2 = s.gl;
    out.chromeVersion = s.browser.version();
    if (opt.warm) {
      // a blank picture through the whole pipeline once: the AI files land in cache/
      err("edit: downloading the AI models once (about 230 MB) …");
      out.warm = await s.page.evaluate(async () => {
        const c = document.createElement("canvas");
        c.width = 256;
        c.height = 256;
        const g = c.getContext("2d");
        g.fillStyle = "#888";
        g.fillRect(0, 0, 256, 256);
        const blob = await new Promise((r) => c.toBlob(r, "image/png"));
        const url = URL.createObjectURL(blob);
        const r = await window.AscEdit.run({ inUrl: url, settings: { body: { waist: -10 } }, aiBackground: "on" });
        return { aiBackground: r.aiBackground, ms: r.ms };
      });
    }
    await s.browser.close();
    server.close();
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  if (cmd === "batch") {
    if (!pos[1]) die("batch needs a jobs file: node edit.mjs batch jobs.json");
    let spec;
    try {
      spec = JSON.parse(readFileSync(resolve(pos[1]), "utf8"));
    } catch (e) {
      die(`jobs file: ${e.message}`);
    }
    const jobs = Array.isArray(spec) ? spec : spec.jobs;
    if (!Array.isArray(jobs) || !jobs.length) die("the jobs file needs a list of jobs");
    const base = dirname(resolve(pos[1]));
    const fix = (p) => (p ? resolve(base, p) : p);
    // "settings" is the settings object, a path to a .json file, or JSON text — paths are relative to the jobs file
    const settingsOf = (v) => {
      if (typeof v !== "string") return v ?? {};
      try {
        return v.trim().startsWith("{") ? JSON.parse(v) : JSON.parse(readFileSync(fix(v), "utf8"));
      } catch (e) {
        return die(`jobs file: settings ${v}: ${e.message}`);
      }
    };
    const results = await runJobs(jobs.map((j) => ({ ...j, in: fix(j.in), out: fix(j.out), preview: fix(j.preview), guides: fix(j.guides), settings: settingsOf(j.settings) })), opt);
    return emit({ ok: results.every((r) => r.ok), jobs: results }, results.every((r) => r.ok) ? 0 : 1, !opt.json);
  }

  if (cmd === "analyze") {
    if (!pos[1]) die("analyze needs a picture: node edit.mjs analyze picture.jpg");
    const guides = opt.guides ?? join(dirname(resolve(pos[1])), `${basename(pos[1], extname(pos[1]))}-guides.jpg`);
    const results = await runJobs([{ in: pos[1], guides, settings: settingsFrom(opt), aiBackground: "off" }], opt);
    return emit({ ok: results[0].ok, ...results[0] }, results[0].ok ? 0 : 1, !opt.json);
  }

  // the default command: <picture> <result>
  const [inPath, outPath] = pos;
  if (!inPath || !outPath) die("usage: node edit.mjs <picture> <result.png|jpg> [options]   (node edit.mjs help)");
  const results = await runJobs(
    [{ in: inPath, out: outPath, preview: opt.preview, guides: opt.guides, settings: settingsFrom(opt), format: opt.format, aiBackground: opt["ai-bg"], previewMax: opt["preview-max"] ? Number(opt["preview-max"]) : undefined }],
    opt,
  );
  return emit({ ok: results[0].ok, ...results[0] }, results[0].ok ? 0 : 1, !opt.json);
}

main().catch((e) => {
  console.error(`edit: ${e.stack ?? e}`);
  process.exit(1);
});
