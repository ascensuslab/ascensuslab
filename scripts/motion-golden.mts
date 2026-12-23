// Motion golden (slice MO1, 2026-12-23 — docs/changes/2026-12-23-small-movements-mo1.md). Offline, no browser:
//   A  the promise: no movement of motion.css or lib/ui/motion.ts lasts more than MAX_MS; every entry sits under
//      prefers-reduced-motion: no-preference; `transform` is never animated; motion.css is imported last
//   B  what leaves and how (a hover tip never does; a window that is also glass is a window)
//   C  the pill: one chosen before, one chosen now, not the same — else nothing slides
//   D  where a menu grows from (under, over, beside the press; no press)
//   E  what gives under the pointer
//                                                                          npm run motion:golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { MAX_MS, MS, growFrom, leavingOf, pillMove, pressScale, pressable } from "../src/lib/ui/motion";

let ok = 0;
let bad = 0;
const is = (name: string, got: unknown, want: unknown) => {
  const same = JSON.stringify(got) === JSON.stringify(want);
  if (same) ok++;
  else {
    bad++;
    console.log(`✗ ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`);
  }
};

const css = readFileSync("src/app/motion.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const times = [...css.matchAll(/(\d+)ms/g)].map((m) => Number(m[1]));
is("A css: some movements", times.length > 10, true);
is("A css: none over the limit", times.filter((t) => t > MAX_MS), []);
is("A js: none over the limit", Object.entries(MS).filter(([, t]) => t > MAX_MS), []);
is("A never transform", /[{;]\s*transform\s*:/.test(css), false);
const calm = css.split(/@media \(prefers-reduced-motion:no-preference\)[^{]*\{/)[0] + css.slice(css.indexOf("[data-mo-ghost]"));
is("A no movement outside no-preference", [...calm.matchAll(/(animation|transition):(?!none)/g)].length, 0);
const imports = [...readFileSync("src/app/layout.tsx", "utf8").matchAll(/^import "\.\/(.+\.css)";/gm)].map((m) => m[1]);
is("A imported last", imports.at(-1), "motion.css");

const node = (...cls: string[]) => (sel: string) => sel.split(",").some((s) => s.split(".").filter(Boolean).every((c) => cls.includes(c)));
is("B menu", leavingOf(node("hl-pop", "tr-menu")), "menu");
is("B hover tip", leavingOf(node("hl-pop", "ui-tip")), "none");
is("B confirm", leavingOf(node("rs-modal-ov")), "window");
is("B the search palette", leavingOf(node("hl-pal", "hl-pop")), "window");
is("B phone sheet", leavingOf(node("hl-sheet")), "sheet");
is("B phone bar of a selection", leavingOf(node("hl-abar", "tr-abar")), "bar");
is("B another phone bar", leavingOf(node("hl-abar")), "none");
is("B message", leavingOf(node("rs-toast", "ok")), "toast");
is("B a picture", leavingOf(node("tr-tile")), "none");

is("C moves", pillMove(["a"], ["b"]), { from: "a", to: "b" });
is("C the same", pillMove(["a"], ["a"]), null);
is("C nothing chosen yet", pillMove(["a"], []), null);
is("C several may be chosen", pillMove(["a"], ["a", "b"]), null);
is("C none before", pillMove([], ["b"]), null);

const box = { left: 100, top: 100, width: 200, height: 300 };
is("D under its button", growFrom(box, { x: 150, y: 90 }), { ox: 25, oy: 0, dy: -6 });
is("D over its button", growFrom(box, { x: 300, y: 420 }), { ox: 100, oy: 100, dy: 6 });
is("D a press far to the side", growFrom(box, { x: 900, y: 90 }).ox, 100);
is("D no press", growFrom(box, null), { ox: 50, oy: 0, dy: -6 });
is("D not laid out", growFrom({ ...box, width: 0 }, { x: 1, y: 1 }), { ox: 50, oy: 0, dy: -6 });

const b = { width: 120, height: 34, opens: false, tab: false, disabled: false };
is("E a button", pressable(b), true);
is("E opens a menu", pressable({ ...b, opens: true }), false);
is("E a tab", pressable({ ...b, tab: true }), false);
is("E off", pressable({ ...b, disabled: true }), false);
is("E a picture", pressable({ ...b, width: 260, height: 460 }), false);
is("E a full-width row", pressable({ ...b, width: 900 }), false);
is("E an icon button gives 4 %", pressScale(34), 0.96);
is("E no edge moves more than 1 px, whatever the width", [34, 50, 120, 178, 232, 380].filter((w) => (w * (1 - pressScale(w))) / 2 > 1.0001), []);

console.log(`motion golden: ${ok}/${ok + bad} OK`);
process.exit(bad ? 1 : 0);
