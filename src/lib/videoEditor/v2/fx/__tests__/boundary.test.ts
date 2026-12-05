// Frontières du module fx/ (spec §2, règles d'import strictes) :
//   1. un fichier de fx/** n'importe que des chemins relatifs RESTANT dans fx/, ou
//      « mediabunny » (types compris : fx/ doit se copier tel quel ailleurs) ;
//   2. MediaPipe n'est chargé que par import(/* webpackIgnore: true */
//      /* turbopackIgnore: true */ url) dans fx/ml/mediapipe.ts — aucun autre import
//      calculé ;
//   3. la fermeture des imports (valeurs) de fx/index.ts (cœur, embarqué dans
//      l'aperçu Claude en IIFE) exclut ml/, analysis/, analyze.ts, worker/,
//      masks/live.ts, full.ts et mediabunny ;
//   4. aucun accès au DOM, au GPU ni aux Workers au chargement : chaque module
//      (hors fx-worker.ts et demo/) s'importe sous Node sans erreur.
// Les fichiers d'autres paquets pas encore arrivés sont ignorés. Analyse par l'AST de
// TypeScript (commentaires et chaînes ne trompent pas le contrôle).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const FX_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

type EdgeKind = "value" | "type" | "dynamic" | "url";
interface Edge { spec: string; kind: EdgeKind; line: number }
interface FileInfo { edges: Edge[]; computedImports: { line: number; text: string }[] }

/** Imports d'un source : statiques (valeur / type), dynamiques littéraux, new URL(…, import.meta.url), require. */
export function scanSource(fileName: string, src: string): FileInfo {
  const sf = ts.createSourceFile(fileName, src, ts.ScriptTarget.Latest, true, fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edges: Edge[] = [];
  const computedImports: FileInfo["computedImports"] = [];
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
      const c = n.importClause;
      const named = c?.namedBindings && ts.isNamedImports(c.namedBindings) ? c.namedBindings : undefined;
      const typeOnly = !!c && (c.isTypeOnly || (!c.name && !!named && named.elements.length > 0 && named.elements.every((e) => e.isTypeOnly)));
      edges.push({ spec: n.moduleSpecifier.text, kind: typeOnly ? "type" : "value", line: lineOf(n) });
    } else if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
      const ec = n.exportClause;
      const typeOnly = n.isTypeOnly || (!!ec && ts.isNamedExports(ec) && ec.elements.length > 0 && ec.elements.every((e) => e.isTypeOnly));
      edges.push({ spec: n.moduleSpecifier.text, kind: typeOnly ? "type" : "value", line: lineOf(n) });
    } else if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference) && ts.isStringLiteral(n.moduleReference.expression)) {
      edges.push({ spec: n.moduleReference.expression.text, kind: n.isTypeOnly ? "type" : "value", line: lineOf(n) });
    } else if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument) && ts.isStringLiteral(n.argument.literal)) {
      edges.push({ spec: n.argument.literal.text, kind: "type", line: lineOf(n) });
    } else if (ts.isCallExpression(n)) {
      const arg = n.arguments[0];
      if (n.expression.kind === ts.SyntaxKind.ImportKeyword) {
        if (arg && ts.isStringLiteralLike(arg)) edges.push({ spec: arg.text, kind: "dynamic", line: lineOf(n) });
        else computedImports.push({ line: lineOf(n), text: n.getText(sf) });
      } else if (ts.isIdentifier(n.expression) && n.expression.text === "require" && arg) {
        if (ts.isStringLiteralLike(arg)) edges.push({ spec: arg.text, kind: "dynamic", line: lineOf(n) });
        else computedImports.push({ line: lineOf(n), text: n.getText(sf) });
      }
    } else if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "URL" && n.arguments && n.arguments.length >= 2) {
      const [a0, a1] = n.arguments;
      const metaUrl = ts.isPropertyAccessExpression(a1) && ts.isMetaProperty(a1.expression) && a1.name.text === "url";
      if (metaUrl && ts.isStringLiteralLike(a0)) edges.push({ spec: a0.text, kind: "url", line: lineOf(n) });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return { edges, computedImports };
}

const isRelative = (s: string) => s === "." || s === ".." || s.startsWith("./") || s.startsWith("../");

/** Chemin relatif à fx/ visé par un import relatif (sans extension résolue) ; null s'il sort de fx/. */
function target(fromRel: string, spec: string): string | null {
  const joined = posix.normalize(posix.join(posix.dirname(fromRel), spec));
  if (joined === ".." || joined.startsWith("../") || posix.isAbsolute(joined)) return null;
  return joined;
}
/** Fichier existant pour un chemin d'import (extensions TS, index). */
function resolveIn(files: ReadonlyMap<string, string>, base: string): string | null {
  const noJs = base.replace(/\.(m?js)$/, "");
  for (const c of [base, `${noJs}.ts`, `${noJs}.tsx`, `${noJs}.mts`, `${noJs}/index.ts`, `${noJs}/index.tsx`]) if (files.has(c)) return c;
  return null;
}

const MEDIAPIPE_FILE = "ml/mediapipe.ts";
const CORE_BANNED = (rel: string) =>
  rel.startsWith("ml/") || rel.startsWith("analysis/") || rel.startsWith("worker/") || rel === "analyze.ts" || rel === "masks/live.ts" || rel === "full.ts";

/** Règles 1 et 2 sur un arbre { chemin relatif à fx/ → source }. */
export function importViolations(files: ReadonlyMap<string, string>): string[] {
  const out: string[] = [];
  for (const [rel, src] of files) {
    const info = scanSource(rel, src);
    for (const e of info.edges) {
      if (e.spec === "mediabunny") continue;
      if (!isRelative(e.spec)) { out.push(`${rel}:${e.line} imports "${e.spec}" (only relative fx/ paths or mediabunny)`); continue; }
      if (target(rel, e.spec) === null) out.push(`${rel}:${e.line} imports "${e.spec}", outside fx/`);
    }
    for (const c of info.computedImports) {
      const ok = rel === MEDIAPIPE_FILE && /^import\s*\(/.test(c.text) && /webpackIgnore:\s*true/.test(c.text) && /turbopackIgnore:\s*true/.test(c.text);
      if (!ok) out.push(`${rel}:${c.line} computed import (only ${MEDIAPIPE_FILE}, with webpackIgnore and turbopackIgnore)`);
    }
  }
  return out;
}

/** Fermeture des imports de VALEUR (statiques, dynamiques, URL) depuis `entry` ; les fichiers absents sont ignorés. */
export function valueClosure(files: ReadonlyMap<string, string>, entry: string): { files: Set<string>; bare: Set<string>; missing: Set<string> } {
  const seen = new Set<string>();
  const bare = new Set<string>();
  const missing = new Set<string>();
  const stack = [entry];
  while (stack.length) {
    const rel = stack.pop()!;
    if (seen.has(rel)) continue;
    seen.add(rel);
    for (const e of scanSource(rel, files.get(rel)!).edges) {
      if (e.kind === "type") continue;
      if (!isRelative(e.spec)) { bare.add(e.spec); continue; }
      const t = target(rel, e.spec);
      if (t === null) continue; // signalé par importViolations
      const f = resolveIn(files, t);
      if (f) stack.push(f);
      else missing.add(t);
    }
  }
  return { files: seen, bare, missing };
}

/** Règle 3 : violations de la fermeture du cœur. */
export function coreViolations(files: ReadonlyMap<string, string>, entry = "index.ts"): string[] {
  if (!files.has(entry)) return [];
  const c = valueClosure(files, entry);
  const out = [...c.files].filter(CORE_BANNED).map((f) => `${entry} pulls ${f} into the core bundle`);
  if (c.bare.has("mediabunny")) out.push(`${entry} pulls mediabunny into the core bundle`);
  return out;
}

/** Sources de fx/** sur le disque (hors __tests__). */
function diskTree(): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string, rel: string) => {
    for (const name of readdirSync(dir)) {
      const abs = join(dir, name);
      const r = rel ? `${rel}/${name}` : name;
      if (statSync(abs).isDirectory()) {
        if (name === "__tests__" || name === "node_modules") continue;
        walk(abs, r);
      } else if (/\.(ts|tsx|mts)$/.test(name)) {
        out.set(r, readFileSync(abs, "utf8"));
      }
    }
  };
  walk(FX_DIR, "");
  return out;
}

describe("fx/ boundary — the checker itself", () => {
  const tree = (o: Record<string, string>) => new Map(Object.entries(o));

  it("flags imports leaving fx/, bare packages and computed imports", () => {
    const v = importViolations(tree({
      "a.ts": `import { x } from "../model";\nimport React from "react";\nimport { t } from "@/lib/i18n";\nimport type { P } from "../../model";\nexport * from "./b";`,
      "b.ts": `import { Input } from "mediabunny";\nimport { c } from "./sub/c";\nconst u = "https://x/y"; // import("../nope") dans un commentaire\nexport const k = 1;`,
      "sub/c.ts": `import { a } from "../a";\nexport async function f(u: string) { return import(u); }\nconst r = require("fs");`,
      "ml/mediapipe.ts": `export async function load(url: string) { return import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url); }`,
      "ml/other.ts": `export async function load(url: string) { return import(/* webpackIgnore: true */ url); }`,
    }));
    assert.deepEqual(v, [
      `a.ts:1 imports "../model", outside fx/`,
      `a.ts:2 imports "react" (only relative fx/ paths or mediabunny)`,
      `a.ts:3 imports "@/lib/i18n" (only relative fx/ paths or mediabunny)`,
      `a.ts:4 imports "../../model", outside fx/`,
      `sub/c.ts:3 imports "fs" (only relative fx/ paths or mediabunny)`,
      `sub/c.ts:2 computed import (only ml/mediapipe.ts, with webpackIgnore and turbopackIgnore)`,
      `ml/other.ts:1 computed import (only ml/mediapipe.ts, with webpackIgnore and turbopackIgnore)`,
    ]);
  });

  it("follows value imports (static, export *, dynamic, worker URL) but not type-only ones", () => {
    const files = tree({
      "index.ts": `export * from "./engine";\nexport type { FxAnalyzer } from "./analyze";\nimport type { X } from "./full";\nimport { type Y } from "./worker/client";\nexport { createSidecarCache } from "./cache/store";`,
      "engine.ts": `import { a } from "./gpu/context.js";\nexport const e = () => import("./masks/live");`,
      "gpu/context.ts": `export const a = 1;`,
      "masks/live.ts": `export const live = 1;`,
      "cache/store.ts": `import { decodeSidecar } from "../sidecar/format";`,
      "full.ts": `const w = () => new Worker(new URL("./worker/fx-worker.ts", import.meta.url), { type: "module" });\nimport "mediabunny";`,
    });
    const c = valueClosure(files, "index.ts");
    assert.deepEqual([...c.files].sort(), ["cache/store.ts", "engine.ts", "gpu/context.ts", "index.ts", "masks/live.ts"]);
    assert.deepEqual([...c.missing], ["sidecar/format"], "files not landed yet are skipped");
    assert.deepEqual(coreViolations(files), ["index.ts pulls masks/live.ts into the core bundle"]);
    assert.deepEqual(coreViolations(files, "full.ts"), ["full.ts pulls full.ts into the core bundle", "full.ts pulls mediabunny into the core bundle"]);
    const fullClosure = valueClosure(files, "full.ts");
    assert.ok(fullClosure.missing.has("worker/fx-worker.ts"), "new URL(…, import.meta.url) is an edge");
    assert.deepEqual(coreViolations(tree({ "engine.ts": "" })), [], "no index.ts yet: nothing to check");
  });
});

describe("fx/ boundary — the real module", () => {
  const files = diskTree();

  it("fx/** imports only relative fx/ paths or mediabunny; MediaPipe only by URL in ml/mediapipe.ts", () => {
    assert.ok(files.has("types.ts"), "the contract exists");
    assert.ok(files.size >= 7, `scanned ${files.size} files`);
    assert.deepEqual(importViolations(files), []);
  });

  it("the core barrel (fx/index.ts) stays free of ML, analysis, workers and mediabunny", (t) => {
    if (!files.has("index.ts")) {
      t.skip("fx/index.ts has not landed yet (WP4)");
      return;
    }
    assert.deepEqual(coreViolations(files), []);
  });

  it("the schema and the contract are self-contained (no value import outside them)", () => {
    const c = valueClosure(files, "schema/index.ts");
    assert.deepEqual([...c.missing], []);
    assert.deepEqual([...c.bare], []);
    for (const f of c.files) assert.ok(f.startsWith("schema/") || f === "types.ts", f);
  });

  it("every module loads under Node without DOM, GPU or Worker access at import", { timeout: 120_000 }, async () => {
    const failures: string[] = [];
    for (const rel of [...files.keys()].sort()) {
      if (rel === "worker/fx-worker.ts" || rel.startsWith("demo/") || rel.endsWith(".d.ts")) continue;
      // Un fichier qui dépend d'un autre paquet pas encore arrivé est ignoré.
      if (valueClosure(files, rel).missing.size) continue;
      const abs = join(FX_DIR, rel);
      if (!existsSync(abs)) continue;
      try {
        await import(pathToFileURL(abs).href);
      } catch (e) {
        failures.push(`${rel}: ${(e as Error).message.split("\n")[0]}`);
      }
    }
    assert.deepEqual(failures, []);
  });
});
