// OP10 follow-up (2026-12-08): the Library's first read starts with the page (the root layout's boot script) and with a
// click on a link to it (the shell's warmers). Pins: the boot script (runs on /library only, never throws or rejects),
// taken ONCE, the fallback on anything but a clean answer, ONE address constant, and the click rule.
// Run: npm run library-early:golden
import { readFileSync } from "node:fs";
import vm from "node:vm";
import * as E from "@/lib/early/libraryEarly";
import { warmOf, WARMERS, type Warmer } from "@/components/shell/warmers";

let ok = 0;
let bad = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) ok++;
  else {
    bad++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}

// ── the boot script, run as the browser would (a fake window / location / fetch)
async function boot(path: string, answer: "ok" | "401" | "offline" | "badjson" | "nofetch", win: Record<string, unknown> = {}) {
  const calls: unknown[][] = [];
  const ctx: Record<string, unknown> = {
    window: win,
    location: { pathname: path },
    fetch:
      answer === "nofetch"
        ? undefined
        : (...a: unknown[]) => {
            calls.push(a);
            if (answer === "offline") return Promise.reject(new TypeError("Failed to fetch"));
            const okr = answer !== "401";
            return Promise.resolve({
              ok: okr,
              json: () => (answer === "badjson" ? Promise.reject(new SyntaxError("bad")) : Promise.resolve({ items: [{ id: "a" }], folders: [] })),
            });
          },
  };
  let threw = false;
  try {
    // SP-W5 7: the layout runs it as an async MODULE — strict code (a sloppy-only assignment would throw there)
    vm.runInNewContext(`"use strict";${E.LIBRARY_EARLY_BOOT}`, ctx);
  } catch {
    threw = true;
  }
  const p = win[E.LIBRARY_EARLY_KEY] as Promise<unknown> | undefined;
  let value: unknown = "none";
  let rejected = false;
  if (p) await p.then((v) => (value = v), () => (rejected = true));
  return { threw, calls, value, rejected, has: !!p, at: win[E.LIBRARY_EARLY_AT_KEY] };
}
{
  const r = await boot("/library", "ok");
  check("boot: /library starts ONE read", r.calls.length, 1);
  check("boot: at the one address", r.calls[0]?.[0], E.LIBRARY_READ_URL);
  check("boot: no-store, same-origin", r.calls[0]?.[1], { cache: "no-store", credentials: "same-origin" });
  check("boot: keeps the answer", r.value, { items: [{ id: "a" }], folders: [] });
  check("boot: writes its start time", typeof r.at === "number" && Math.abs((r.at as number) - Date.now()) < 5000, true);
  for (const p of ["/characters", "/feed", "/", "/library/x", "/libraryx", "/studio"]) {
    const o = await boot(p, "ok");
    check(`boot: ${p} reads nothing`, [o.calls.length, o.has], [0, false]);
  }
  for (const a of ["401", "offline", "badjson"] as const) {
    const o = await boot("/library", a);
    check(`boot: ${a} → null, never a rejection or a throw`, [o.value, o.rejected, o.threw], [null, false, false]);
  }
  const n = await boot("/library", "nofetch");
  check("boot: no fetch → nothing, no throw", [n.has, n.threw], [false, false]);
  // SP-W5 7: an async module may run after the page's first read took (or dropped) it: then it reads nothing
  const tk = (E as Record<string, unknown>).LIBRARY_EARLY_TAKEN_KEY as string | undefined;
  const late = await boot("/library", "ok", tk ? { [tk]: true } : { __none: true });
  check("boot: after the take (its taken mark) → no read, no key written, no throw", [tk, late.calls.length, late.has, late.at, late.threw], ["__rsLibraryEarlyTaken", 0, false, undefined, false]);
}

// ── taken once, and only while young (the audit's hold on 281: an early read nobody took for a while is not current)
{
  const K = E.LIBRARY_EARLY_KEY, T = E.LIBRARY_EARLY_AT_KEY;
  const host: Record<string, unknown> = { [K]: Promise.resolve({ items: [] }), [T]: 1000 };
  check("take: the first take gets it", !!E.takeLibraryEarly(host, 1500), true);
  check("take: the second gets nothing", E.takeLibraryEarly(host, 1600), null);
  check("take: none there → null", E.takeLibraryEarly({}, 0), null);
  check("take: not a promise → null", E.takeLibraryEarly({ [K]: { items: [] }, [T]: 0 }, 0), null);
  check("age: at the bound it is taken", !!E.takeLibraryEarly({ [K]: Promise.resolve(1), [T]: 1000 }, 1000 + E.LIBRARY_EARLY_MAX_MS), true);
  const old: Record<string, unknown> = { [K]: Promise.resolve(1), [T]: 1000 };
  check("age: older → dropped", E.takeLibraryEarly(old, 1001 + E.LIBRARY_EARLY_MAX_MS), null);
  check("age: and cleared (a later take finds nothing)", [old[K], old[T], E.takeLibraryEarly(old, 1500)], [undefined, undefined, null]);
  check("age: no start time → dropped", E.takeLibraryEarly({ [K]: Promise.resolve(1) }, 5), null);
  check("age: a time in the future → dropped", E.takeLibraryEarly({ [K]: Promise.resolve(1), [T]: 9000 }, 5), null);
  check("age: the bound is 10 s", E.LIBRARY_EARLY_MAX_MS, 10_000);
  const tk = (E as Record<string, unknown>).LIBRARY_EARLY_TAKEN_KEY as string;
  const empty: Record<string, unknown> = {};
  const marked = [E.takeLibraryEarly(empty, 0), empty[tk], (() => { const h: Record<string, unknown> = { [K]: Promise.resolve(1), [T]: 1000 }; E.takeLibraryEarly(h, 1500); return h[tk]; })()];
  check("take (SP-W5 7): the taken mark is set first, whatever is there (nothing, or a read taken)", marked, [null, true, true]);
  // SP-W5 7: sign-out drops the read and marks it taken (a later boot of this document reads nothing, a later take gets none)
  const drop = (E as Record<string, unknown>).dropLibraryEarly as ((h?: Record<string, unknown>) => void) | undefined;
  const dh: Record<string, unknown> = { [K]: Promise.resolve({ items: [] }), [T]: 1000 };
  drop?.(dh);
  check("drop (SP-W5 7): sign-out's drop clears the read and sets the taken mark; a take after it gets nothing", [typeof drop, dh[K], dh[T], dh[tk], E.takeLibraryEarly(dh, 1500)], ["function", undefined, undefined, true, null]);
}

// ── the fallback: only a clean list is used
{
  let reads = 0;
  const read = async () => {
    reads++;
    return { items: ["fresh"] };
  };
  check("earlyOr: clean answer used, no read", [await E.earlyOr(Promise.resolve({ items: ["early"], folders: [] }), read), reads], [{ items: ["early"], folders: [] }, 0]);
  for (const [label, v] of [
    ["null (401/offline)", null],
    ["an error answer", { error: "Not signed in" }],
    ["items not a list", { items: "x" }],
    ["folders not a list", { items: [], folders: 3 }],
    ["an array", []],
  ] as const) {
    reads = 0;
    check(`earlyOr: ${label} → the normal read`, [await E.earlyOr(Promise.resolve(v), read), reads], [{ items: ["fresh"] }, 1]);
  }
  reads = 0;
  check("earlyOr: a rejecting promise → the normal read", [await E.earlyOr(Promise.reject(new Error("x")), read), reads], [{ items: ["fresh"] }, 1]);
  reads = 0;
  check("earlyOr: none → the normal read", [await E.earlyOr(null, read), reads], [{ items: ["fresh"] }, 1]);
}

// ── one address: the string lives only in libraryEarly.ts; wardrobe.ts reads it through the constant
{
  const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const w = src("src/lib/wardrobe.ts");
  check("wiring: wardrobe.ts has no literal library address", w.includes('"/api/wardrobe?library=1"'), false);
  check("wiring: fetchLibrary takes the early read, then the address constant", /earlyOr\(takeLibraryEarly\(\), \(\) => call<[^>]+>>?\("GET", LIBRARY_READ_URL\)\)/.test(w), true);
  check("wiring: both write paths drop the early read", (w.match(/invalidate\(WARDROBE_PREFIX\);\n\s+takeLibraryEarly\(\);/g) ?? []).length, 2);
  const l = src("src/app/layout.tsx");
  // SP-W5 7 REPIN: an async inline module, once, ahead of every plain inline script (a plain one waits for every
  // stylesheet ahead of it and holds the parser there)
  const modAt = l.indexOf('<script type="module" async dangerouslySetInnerHTML={{ __html: LIBRARY_EARLY_BOOT }} />');
  const plainAt = l.search(/<script dangerouslySetInnerHTML=/);
  check("wiring: the layout runs the boot as an async module, once, in the body ahead of every plain inline script", [
    modAt > l.indexOf("<body"), plainAt > modAt, (l.match(/__html: LIBRARY_EARLY_BOOT/g) ?? []).length, /\bthis\b/.test(E.LIBRARY_EARLY_BOOT),
  ], [true, true, 1, false]);
  const wsrc = src("src/components/shell/warmers.ts");
  check("wiring: the warmer is called with the keeper (who from useKeeper), inside a try", [
    /const who = useKeeper\(\);/.test(wsrc),
    /try \{\s*hit\.warm\(hit\.url, who\);\s*\} catch \{/.test(wsrc),
    /\}, \[who\]\);/.test(wsrc),
  ], [true, true, true]);
  // SP-W5 7: sign-out drops the Library's and the Trending view's early reads, right after the Supabase sign-out
  const menu = src("src/components/shell/AccountMenu.tsx");
  const so = menu.slice(menu.indexOf("async function signOut()"), menu.indexOf('router.push("/login")', menu.indexOf("async function signOut()")));
  check("wiring: sign-out drops the Library's early read and the Trending view's", [
    /await createClient\(\)\.auth\.signOut\(\);/.test(so), /\n\s*dropLibraryEarly\(\);/.test(so), /\n\s*dropTrendingEarly\(\);/.test(so),
  ], [true, true, true]);
  check("wiring: the shell installs the warmers", /useWarmers\(\);/.test(src("src/components/shell/AppShell.tsx")), true);
  check("wiring: the Library row reads through fetchLibrary (the client cache shares a read in flight)", /^\s*"\/library": \(\) => \{\s*void import\("@\/lib\/wardrobe"\)\.then\(\(m\) => m\.fetchLibrary\(\)\)\.catch\(\(\) => \{\}\);\s*\},/m.test(src("src/components/shell/warmers.ts")), true);
}

// ── the click rule (the shell's one listener; the Studio's row keeps its own pins in studio-open-golden)
{
  const O = "https://www.ascensuslab.com";
  const here = { origin: O, pathname: "/characters" };
  const K = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
  type Ev = Parameters<typeof warmOf>[0];
  const hit = (e: Partial<Ev>, href = "/library", extra: Partial<{ target: string; download: boolean }> = {}, at = here) =>
    !!warmOf({ type: "click", ...K, ...e }, { href: new URL(href, O).href, ...extra }, at);
  check("click: mouse pointerdown, primary", hit({ type: "pointerdown", pointerType: "mouse" }), true);
  check("click: mouse pointerdown, middle button", hit({ type: "pointerdown", pointerType: "mouse", button: 1 }), false);
  check("click: touch pointerdown (a scroll may start)", hit({ type: "pointerdown", pointerType: "touch" }), false);
  check("click: pen pointerdown", hit({ type: "pointerdown", pointerType: "pen" }), false);
  check("click: click (touch / keyboard)", hit({}), true);
  check("click: hover never", hit({ type: "pointerover", pointerType: "mouse" }), false);
  check("click: mouseenter never", hit({ type: "mouseenter" }), false);
  for (const k of ["metaKey", "ctrlKey", "shiftKey", "altKey"] as const) check(`click: ${k} (a new tab/window)`, hit({ [k]: true }), false);
  check("click: target _blank", hit({}, "/library", { target: "_blank" }), false);
  check("click: target _self", hit({}, "/library", { target: "_self" }), true);
  check("click: download", hit({}, "/library", { download: true }), false);
  check("click: another origin", hit({}, "https://evil.example/library"), false);
  check("click: a query is the same page", hit({}, "/library?folder=x"), true);
  check("click: already on the Library", hit({}, "/library", {}, { origin: O, pathname: "/library" }), false);
  check("click: a page under it is not it", hit({}, "/library/x"), false);
  check("click: a page with no warmer", hit({}, "/characters/abc"), false);
  check("click: a prototype name is no warmer", hit({}, "/constructor"), false);
  check("click: no link", warmOf({ type: "click", ...K }, null, here), null);
  check("click: from the Studio to the Library", hit({}, "/library", {}, { origin: O, pathname: "/studio" }), true);
  check("click: the Studio's row is there", hit({}, "/studio"), true);
  let got: unknown[] = [];
  const t: Record<string, Warmer> = { "/x": (u, who) => (got = [u.search, who]) };
  const w = warmOf({ type: "click", ...K }, { href: `${O}/x?a=1` }, here, t);
  w?.warm(w.url, "acc~me");
  check("click: the warmer gets the link's URL and who", got, ["?a=1", "acc~me"]);
  // REPIN W1 (2026-12-13): the Saved row joins (its pins: saved-early-golden "W1")
  check("table: exactly the Studio, the Library and Saved", Object.keys(WARMERS), ["/studio", "/library", "/saved"]);
}

console.log(`library-early golden: ${ok} ok, ${bad} failing`);
if (bad) process.exit(1);
