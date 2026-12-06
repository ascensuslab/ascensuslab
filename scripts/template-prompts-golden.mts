// TPR1 golden (2026-12-06, Adam): Studio prompt templates — see and edit the text (an explicit rewrite keeps the old
// texts), stamp a try with its template only when the box holds one of its texts (else basedOn), count a stamped try
// for its template only when not edited / its prompt is one of the template's texts / not removed by hand (`out`).
// Offline: the pure rules (lib/studio/templatePrompts.ts, play.ts) and the server's save / remove on a fake client.
//   npm run studio:template-prompts-golden

import { readFileSync } from "node:fs";
import { newDraft, openedDraft, readStudioStamp, stampOf, templateTries, triesByTemplate, type StudioDraft } from "@/lib/studio/play";
import {
  TEMPLATE_PAST, editedByTemplate, isTemplateText, promptKey, readPastPrompts, rewriteRefusal, templateGroupOf, templateStampOf, templateStanding, withPastPrompt, type TemplateTexts,
} from "@/lib/studio/templatePrompts";
import { SESSION_LIMITS, withOut } from "@/lib/studio/session";
import { TemplateRefusal, removeFromTemplate, saveTemplate } from "@/lib/studio/templates";
import { tryOfRun } from "@/components/studio/play/useStudioRuns";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}

const T1 = { id: "0b1f6a64-1d2e-4c3b-9a8b-7c6d5e4f3a21", name: "Anna swap" };
const T2 = { id: "1c2a7b75-2e3f-4d4c-8b9c-8d7e6f5a4b32", name: "Walk" };
const TPL1: TemplateTexts & { name: string } = { ...T1, prompt: "Swap her into @img1.", prompts: [{ prompt: "Swap her in image 1", until: "2026-12-01T00:00:00Z" }] };
const TPL2: TemplateTexts & { name: string } = { ...T2, prompt: "Walk.", out: ["r-out"] };
const LIST = [TPL1, TPL2];

// ── the text compared ──
check("A a prompt as compared: tags in the grammar's way, spaces folded, trimmed", [promptKey("  Swap her\n into  image 1. "), promptKey("")], ["Swap her into @img1.", ""]);
check("A the template's text: its current one, an earlier one, spaces and tags aside; an empty box never", [
  isTemplateText("Swap her into image 1.", TPL1), isTemplateText("Swap  her in @img1 ", TPL1), isTemplateText("Swap her into @img1. Smile.", TPL1), isTemplateText("  ", TPL1),
], [true, true, false, false]);

// ── the stamp at Generate ──
const d: StudioDraft = { ...newDraft(), prompt: "Swap her into @img1.", template: T1 };
check("B the box holds its text → the template, not edited", templateStampOf(d.prompt, T1, TPL1), { template: T1, edited: false });
check("B the box holds an earlier text → the template", templateStampOf("Swap her in image 1", T1, TPL1), { template: T1, edited: false });
check("B the box changed → basedOn it, edited, no template", templateStampOf("Swap her into @img1. Smile.", T1, TPL1), { template: null, edited: true, basedOn: T1 });
check("B a deleted template / the list not read → basedOn, not edited, no template", [templateStampOf(d.prompt, T1, null), templateStampOf(d.prompt, T1, undefined)], [
  { template: null, edited: false, basedOn: T1 }, { template: null, edited: false, basedOn: T1 },
]);
check("B no template picked → none", templateStampOf("x", null, TPL1), { template: null, edited: false });
check("B its text alone (older callers) still works", [templateStampOf("Walk.", T2, "Walk."), templateStampOf("Run.", T2, "Walk.").template], [{ template: T2, edited: false }, null]);
const sOk = stampOf(d, TPL1);
const sEd = stampOf({ ...d, prompt: "Something else" }, TPL1);
const sGone = stampOf(d, null);
check("B stampOf: template when it matches; basedOn (key last) when edited / not found; never both", [
  [sOk.template, sOk.edited, "basedOn" in sOk], [sEd.template, sEd.edited, sEd.basedOn], [sGone.template, sGone.edited, sGone.basedOn], Object.keys(sEd),
], [[T1, false, false], [null, true, T1], [null, false, T1], ["v", "model", "prompt", "pictures", "settings", "characterId", "template", "edited", "basedOn"]]);
check("B a stamp reads back as written (basedOn too); an old edited stamp keeps edited", [
  JSON.stringify(readStudioStamp(JSON.parse(JSON.stringify(sEd)))) === JSON.stringify(sEd),
  JSON.stringify(readStudioStamp(JSON.parse(JSON.stringify(sOk)))) === JSON.stringify(sOk),
  readStudioStamp({ ...sOk, edited: true })?.edited, readStudioStamp({ ...sOk, template: null, edited: true })?.edited,
], [true, true, true, false]);

// ── a try opened again ──
const old = { ...sOk, edited: true };
check("C Use again / ?open=: an edited try or a basedOn try brings no template; a counting one does (list read: still there, its text)", [
  openedDraft({ studio: old }, newDraft())?.template, openedDraft({ studio: sEd }, newDraft())?.template, openedDraft({ studio: sOk }, newDraft())?.template,
  openedDraft({ studio: sOk }, newDraft(), LIST)?.template, openedDraft({ studio: sOk }, newDraft(), [TPL2])?.template,
  openedDraft({ studio: sOk }, newDraft(), [{ ...TPL1, prompt: "New text", prompts: [] }])?.template,
], [null, null, T1, T1, null, null]);

// ── the earlier texts, the rewrite gate ──
check("D earlier texts read back: junk dropped, the last 20", [
  readPastPrompts([{ prompt: "a", until: "t" }, { prompt: " ", until: "t" }, { prompt: 3, until: "t" }, "x", { prompt: "b" }]), readPastPrompts("x"),
  readPastPrompts(Array.from({ length: 25 }, (_, i) => ({ prompt: `p${i}`, until: "t" }))).map((p) => p.prompt).slice(0, 2),
], [[{ prompt: "a", until: "t" }], [], ["p5", "p6"]]);
const many = Array.from({ length: TEMPLATE_PAST }, (_, i) => ({ prompt: `p${i}`, until: `t${i}` }));
check("D a rewrite keeps the old text: newest last, the same text once, at most 20 (the oldest go)", [
  withPastPrompt([{ prompt: "A b", until: "t1" }], "a", "t2"), withPastPrompt([{ prompt: "x", until: "t1" }], "x ", "t2"), withPastPrompt(many, "new", "tn").length, withPastPrompt(many, "new", "tn")[0].prompt,
  withPastPrompt([], " ", "t"), withPastPrompt([{ prompt: "b", until: "t1" }, { prompt: "c", until: "t2" }], "a", "t3", " b"),
], [[{ prompt: "A b", until: "t1" }, { prompt: "a", until: "t2" }], [{ prompt: "x ", until: "t2" }], 20, "p1", [], [{ prompt: "c", until: "t2" }, { prompt: "a", until: "t3" }]]);
check("D the text changes only with rewrite: true (TV1 stays for every other update)", [
  rewriteRefusal("a", "a", undefined), rewriteRefusal("a", "b", true), rewriteRefusal("a", "b", undefined) !== null, rewriteRefusal("a", "b", "true") !== null, rewriteRefusal(undefined, "b", false),
], [null, null, true, true, null]);

// ── reading: which tries count ──
const run = (id: string, o: Partial<{ template: typeof T1 | null; basedOn: typeof T1 | null; edited: boolean; prompt: string }>) => ({ id, template: null, prompt: "Swap her into @img1.", ...o });
const tries = [
  run("r1", { template: T1 }), // counts
  run("r2", { template: T1, edited: true, prompt: "Swap her into @img1. Smile." }), // old edited stamp, really edited → hidden
  run("r3", { template: T1, prompt: "Swap her in image 1" }), // an earlier text → counts
  run("r4", { template: T1, prompt: "Totally else" }), // stamped but its prompt is not the template's → hidden
  run("r5", { basedOn: T1, edited: true, prompt: "Swap more" }), // basedOn → never counted
  run("r-out", { template: T2, prompt: "Walk." }), // removed from T2 by hand → none
  run("r7", { template: { id: "2d3b8c86-3f40-4e5d-9cad-9e8f7a6b5c43", name: "Gone" }, prompt: "anything" }), // deleted template → counts
  run("r8", { template: { id: "2d3b8c86-3f40-4e5d-9cad-9e8f7a6b5c43", name: "Gone" }, edited: true }), // deleted + edited → hidden
  run("r9", {}), // none
];
check("E standing: counts / hidden (edited, other text, basedOn) / none (removed by hand); deleted template: hidden only if edited", tries.map((t) => {
  const s = templateStanding(t, LIST);
  return s ? `${s.ref.name}:${s.counts ? "counts" : "hidden"}` : "none";
}), ["Anna swap:counts", "Anna swap:hidden", "Anna swap:counts", "Anna swap:hidden", "Anna swap:hidden", "none", "Gone:counts", "Gone:hidden", "none"]);
check("E the list not read: only the stamp decides (edited / basedOn hidden)", tries.map((t) => templateStanding(t, null)?.counts ?? "none"), [true, false, true, true, false, true, true, false, "none"]);
check("E the strip's counts: only counting tries under a template, the rest under No template; Show edited lists them under it", [
  triesByTemplate(tries, LIST), triesByTemplate(tries, LIST, true).by.find((g) => g.id === T1.id)?.n,
], [{ none: 6, by: [{ ...T1, n: 2 }, { id: "2d3b8c86-3f40-4e5d-9cad-9e8f7a6b5c43", name: "Gone", n: 1 }] }, 5]);
check("E the strip filter's group of each try; the edited count per template", [tries.map((t) => templateGroupOf(t, LIST)?.name ?? null), editedByTemplate(tries, LIST)], [
  ["Anna swap", null, "Anna swap", null, null, null, "Gone", null, null], { [T1.id]: 3, "2d3b8c86-3f40-4e5d-9cad-9e8f7a6b5c43": 1 },
]);
// TPR1b (live, "Character swap MAGI" 42fa77da): a pre-TPR1 stamp said edited for an extra blank line alone (it compared
// tags, not spaces) — with the template read, the text decides: it counts again; a real edit stays hidden; a list not
// read / a deleted template: the stamp still decides; Use again brings its template back the same way
const blank = { id: "rb", template: T1, edited: true, prompt: "Swap her into\n\n\n@img1. " };
const realEd = { id: "re", template: T1, edited: true, prompt: "Swap her into @img1 at night." };
check("E an old edited stamp: whitespace alone → counts (template read); a real edit → hidden; not read / deleted → hidden", [
  templateStanding(blank, LIST)?.counts, templateStanding(realEd, LIST)?.counts, templateStanding(blank, null)?.counts,
  templateStanding({ ...blank, template: { id: "2d3b8c86-3f40-4e5d-9cad-9e8f7a6b5c43", name: "Gone" } }, LIST)?.counts,
  templateStanding({ ...blank, prompt: "Swap her in   image 1" }, LIST)?.counts, triesByTemplate([blank, realEd], LIST).by.find((g) => g.id === T1.id)?.n,
  templateTries([blank, realEd], LIST).map((t) => t.hidden), editedByTemplate([blank, realEd], LIST)[T1.id],
], [true, false, false, false, true, 1, [false, true], 1]);
check("C Use again: an old whitespace-only edited stamp brings its template back once the list is read; a real edit never", [
  openedDraft({ studio: { ...sOk, edited: true, prompt: blank.prompt } }, newDraft(), LIST)?.template,
  openedDraft({ studio: { ...sOk, edited: true, prompt: blank.prompt } }, newDraft())?.template,
  openedDraft({ studio: { ...sOk, edited: true, prompt: realEd.prompt } }, newDraft(), LIST)?.template,
], [T1, null, null]);
check("E a tile key (one take) removed by hand", templateStanding({ id: "r1", key: "r1#2", template: T1, prompt: "Swap her into @img1." }, [{ ...TPL1, out: ["r1#2"] }]), null);
check("E the Templates page: hidden marked, a removed try gone, a same-prompt try removed by hand gone too", templateTries([
  ...tries, { id: "s1", template: null, prompt: "Walk." }, { id: "r-out", template: null, prompt: "Walk." },
], LIST).map((t) => `${t.id}:${t.template.name}:${t.hidden ? "hidden" : t.same ? "same" : "counts"}`), [
  "r1:Anna swap:counts", "r2:Anna swap:hidden", "r3:Anna swap:counts", "r4:Anna swap:hidden", "r5:Anna swap:hidden", "r7:Gone:counts", "r8:Gone:hidden", "r9:Anna swap:same", "s1:Walk:same",
]);
check("E the strip reads a run's edited and basedOn (only with a template ref)", [
  tryOfRun("r1", "2026-12-06T10:00:00Z", { studio: { model: "m/x", basedOn: T1, edited: true, prompt: "p" } }),
  tryOfRun("r2", "2026-12-06T10:00:00Z", { studio: { model: "m/x", template: T1, edited: false } }),
  tryOfRun("r3", "2026-12-06T10:00:00Z", { studio: { model: "m/x", edited: true } }),
].map((t) => [t.template?.name ?? null, t.basedOn?.name ?? null, t.edited ?? null]), [[null, "Anna swap", true], ["Anna swap", null, null], [null, null, null]]);

// ── the out list ──
check("F out: deduped, the newest last, at most 1000 (the oldest go)", [
  withOut(["a", "b"], ["b", "c"]), withOut(Array.from({ length: 1000 }, (_, i) => `k${i}`), ["new"]).length, withOut(Array.from({ length: 1000 }, (_, i) => `k${i}`), ["new"])[0], SESSION_LIMITS.out,
], [["a", "b", "c"], 1000, "k1", 1000]);

// ── the server (a fake client: one row in workflow_presets) ──
type Rowish = { id: string; user_id: string; workflow_slug: string; name: string; values: Record<string, unknown>; updated_at: string };
function fake(rows: Rowish[]) {
  const writes: { op: string; patch: Record<string, unknown> }[] = [];
  const from = () => {
    let filters: Record<string, unknown> = {};
    let patch: Record<string, unknown> | null = null;
    const match = () => rows.filter((r) => Object.entries(filters).every(([k, v]) => (r as unknown as Record<string, unknown>)[k] === v));
    const done = () => {
      if (patch) {
        for (const r of match()) Object.assign(r, patch);
        writes.push({ op: "update", patch });
      }
      return { data: match().map((r) => ({ ...r, values: JSON.parse(JSON.stringify(r.values)) })), error: null };
    };
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => ((filters[k] = v), q),
      match: (m: Record<string, unknown>) => ((filters = { ...filters, ...m }), q),
      update: (p: Record<string, unknown>) => ((patch = p), q),
      maybeSingle: async () => ({ data: done().data[0] ?? null, error: null }),
      then: (res: (v: unknown) => unknown) => Promise.resolve(done()).then(res),
    };
    return q;
  };
  return { client: { from } as never, writes };
}
const ACC = "acc";
const row = (): Rowish => ({ id: T1.id, user_id: ACC, workflow_slug: "studio:prompt", name: T1.name, values: { prompt: "Swap her.", characters: [], engines: [], out: ["x1"] }, updated_at: "2026-12-01T00:00:00Z" });
{
  const r = row();
  const { client } = fake([r]);
  let status: number | null = null;
  try {
    await saveTemplate(client, ACC, { id: T1.id, name: "Anna swap", prompt: "Swap her again." });
  } catch (e) {
    status = e instanceof TemplateRefusal ? e.status : -1;
  }
  const renamed = await saveTemplate(client, ACC, { id: T1.id, name: "Anna swap 2", prompt: "Swap her." });
  check("G an update with another text and no rewrite → 409, nothing written; a rename keeps the text, out and no earlier texts", [status, renamed.prompt, renamed.name, renamed.out, renamed.prompts ?? null], [409, "Swap her.", "Anna swap 2", ["x1"], null]);
  const re = await saveTemplate(client, ACC, { id: T1.id, name: "Anna swap 2", prompt: "Swap her again.", rewrite: true });
  check("G rewrite: true changes the text and keeps the old one in prompts (with when), out kept", [re.prompt, re.prompts?.map((p) => p.prompt), typeof re.prompts?.[0].until, re.out], ["Swap her again.", ["Swap her."], "string", ["x1"]]);
  const re2 = await saveTemplate(client, ACC, { id: T1.id, name: "Anna swap 2", prompt: "Swap her.", rewrite: true });
  check("G back to an earlier text: each text once, the newest last", [re2.prompt, re2.prompts?.map((p) => p.prompt)], ["Swap her.", ["Swap her again."]]);
  const out = await removeFromTemplate(client, ACC, T1.id, ["x1", "r9", "r9"]);
  check("G Remove from template: merged into out (deduped, newest last); updated_at left as it was; the text untouched", [out?.out, r.values.prompt, r.updated_at === re2.updatedAt], [["x1", "r9"], "Swap her.", true]);
  let bad: number | null = null;
  try {
    await removeFromTemplate(client, ACC, T1.id, ["bad key!"]);
  } catch (e) {
    bad = e instanceof TemplateRefusal ? e.status : -1;
  }
  check("G bad keys → 400; no such template → null (404); none / too many → 400", [
    bad, await removeFromTemplate(client, ACC, T2.id, ["r1"]), await removeFromTemplate(client, ACC, "nope", ["r1"]),
    await removeFromTemplate(client, ACC, T1.id, []).catch((e) => (e as TemplateRefusal).status),
    await removeFromTemplate(client, ACC, T1.id, Array.from({ length: 501 }, (_, i) => `k${i}`)).catch((e) => (e as TemplateRefusal).status),
  ], [400, null, null, 400, 400]);
}

// ── the wiring (source) ──
{
  const play = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  const pick = readFileSync("src/components/studio/play/TemplatePicker.tsx", "utf8");
  const page = readFileSync("src/components/studio/play/TemplatesPage.tsx", "utf8");
  const route = readFileSync("src/app/api/studio/templates/route.ts", "utf8");
  const hook = readFileSync("src/components/studio/play/useTemplates.ts", "utf8");
  check("H wiring: the stamp gets the template as read; Claude's prompt and an emptied box drop the pick; Use again checks the list; the strip counts by the rules", [
    play.includes("stampOf(draft, draft.template ? (templates.list?.find((t) => t.id === draft.template!.id) ?? null) : null)"),
    play.includes("prompt: normalizeTags(prompt), template: null"), play.includes("template: x.trim() ? d.template : null"),
    play.includes("openedDraft({ ...shownRead.view, model: shownRead.model, characterId: null }, draft, templates.list)"),
    play.includes("triesByTemplate(list, tplRules, showEd)"), play.includes('of="template"') && play.includes("templates.removeTries(tplOpen.id, [...picked])"),
  ], [true, true, true, true, true, true]);
  check("H wiring: the picker's Prompt box rewrites on purpose; the Templates page's Edit prompt too; PATCH out; no native dialogs", [
    pick.includes("...(rewrite ? { rewrite: true } : {})") && pick.includes('className="st-tplprompt"'), pick.includes("!isTemplateText(prompt, cur)"),
    page.includes("rewrite: true") && page.includes("Edit prompt") && page.includes("templates.removeTries(saved.id, [...picked])"),
    route.includes("removeFromTemplate(createAdminClient(), user.id, body.id, body.out)") && route.includes("rewrite: body.rewrite"),
    hook.includes('method: "PATCH", body: JSON.stringify({ id, out: ks })'),
    ![play, pick, page].some((s) => /\bwindow\.(confirm|alert|prompt)\(/.test(s)) && !/[^.\w](confirm|alert)\(/.test(pick + page),
  ], [true, true, true, true, true, true]);
}

console.log(`template-prompts golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
