// RD5b (2026-12-07): goldens that render components import them under tsx, which cannot load a `.css` import (the
// components' `import "…/lightbox.css"` — Next bundles those; Node does not). Imported FIRST by such a golden: every
// `.css` specifier resolves to an empty module (module.registerHooks, Node ≥ 22.15 — covers import and require).
import * as nodeModule from "node:module";

type Resolved = { url: string } & Record<string, unknown>;
type ResolveHook = (specifier: string, context: unknown, next: (specifier: string, context: unknown) => Resolved) => Resolved;
const registerHooks = (nodeModule as unknown as { registerHooks?: (hooks: { resolve: ResolveHook }) => void }).registerHooks;
if (!registerHooks) throw new Error("css-stub: node:module registerHooks is missing — run on Node ≥ 22.15");
const EMPTY = new URL("./css-empty.cjs", import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (/\.css$/i.test(specifier.split("?")[0])) return { url: EMPTY, format: "commonjs", shortCircuit: true };
    return next(specifier, context);
  },
});
