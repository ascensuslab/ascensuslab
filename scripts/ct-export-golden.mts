// Export to Content Tracker golden (CT1, 2026-12-05 — docs/changes/2026-12-05-ct1-export-rules.md) — offline: the pure
// rules (src/lib/ctExport/model.ts) and the server side (src/lib/ctExport/server.ts) over a memory database and a fake
// CRM (crm.ts ctCaller with a fake fetch). Nothing calls the real CRM.
//   (a) labId / filename / kind   (b) eligibility   (c) the character choice   (d) the model choice
//   (e) the CRM's answers → the per-item result   (f) exportOutputs end to end   (g) status   (h) setCtModel
//   (i) the bodies   (j) the gate   (k) CT2a: the dry check, the model question's character   (l) CT2a: the client's rules
//   (m) CT3: who and when on the status, the Ascensus mark's state and "2/4", the popover's rows
//   (n) CT4: the question before a send (what goes, to whom; already → no question), the dry pass's character, the hints
//   (o) CT7: the audit's fixes — the account gate, the character per file, the quiet log, no stuck sends, unique names,
//       the Lab's own error words, "Added by" without an e-mail, the gate's read kept only when it is an answer
//   (p) CT8: the relay's own key (CT_EXPORT_API_KEY, else TRENDING_API_KEY), relay_refused wherever a CRM answer is read,
//       the CT's https link (openUrl) kept, carried, dropped off `done`, and shown in the details
//   (r) CT9: `/o/<labId>` — the id (raw or %3A), where a row lives, the History path of the output
//   (s) CT10: Native Export applied to a file already in the CT — the status's nativeExport / replaceError, the replace
//       skip rule (server and client), the worker's re-export on a done card, the watch's verdict, the page's button, ?ne=1
//   (t) CT11: the card's file name in the CT on the status (name) — parsed, kept by the merge, the page's title
//   (u) NE3: every failed export reported once — the report's body, which sync errors are reported, the send (stops on
//       no answer), exportOutputs' onFailed, the Native Export sweep's windows (each failed run in exactly one), killed
//       runs' reasons, the scheduled task's wiring
import {
  characterChoiceOf,
  ctModelOnList,
  eligibilityOf,
  filenameOfUrl,
  importResultOf,
  kindOfUrl,
  labIdOf,
  modelChoiceOf,
  readExportBody,
  readLabId,
  readModelBody,
  readStatusBody,
  statusResultsOf,
  ctAtOf,
  type CtFolder,
  type CtOutputRow,
  type CtSaveRow,
} from "@/lib/ctExport/model";
import { ctCaller, ctConfigured, ctKeyOf, CT_PATH } from "@/lib/ctExport/crm";
import { ctOpenUrlOf, crmErrorOf } from "@/lib/ctExport/model";
import { CT_HINTS, ctConfirmOf, ctWhatOf, chunksOf, ctCountOf, ctDateOf, ctDetailsOf, ctMarkInfoOf, ctMarkOf, ctRowMarkOf, errorOfAnswer, fileIndexOf, nameOfCharacter, rowTargetsOf, sentToastOf, settledToastsOf, sharedCharacterOf, triageOf, uniqueTargets, unsavedAskOf } from "@/lib/ctExport/ui";
import { byOfPerson, ctModelsAnswer, ctPersonGate, exportOutputs, setCtModel, statusOfOutputs, type CtCharacter, type CtDb } from "@/lib/ctExport/server";
import { CT_ERROR_WORDS } from "@/lib/ctExport/model";
import { CT_POLL_MS, CT_SLOW_POLL_MS, CT_UI_COPY, ctPollDelayOf, mergeCtState } from "@/lib/ctExport/ui";
import { gateOfAnswer } from "@/components/ctExport/api";
import type { CtStatusItemResult as CtStatusItemResultT } from "@/lib/ctExport/model";
import { appEventOf, OP_HEADER } from "@/lib/accountEvents";
import { APP_WORDS } from "@/lib/activityWords";
import { nativeSkipOf } from "@/lib/ctExport/model";
import { nativePendingAsked, nativePendingOf } from "@/lib/ctExport/server";
import { CT_REPLACE_GRACE, ctApplyNameOf, ctApplyViewOf, ctNativeLineOf, ctReplaceable, ctReplaceAskOf, ctReplacing, replaceOutcomeOf } from "@/lib/ctExport/ui";
import { applyPathOf, openModeOf } from "@/lib/ctExport/open";
import { LAB_ORIGIN, barOutputPathOf, batchPathOf, fileOfRow, openPathOf, openWhereOf, readOpenLabId, runOutputPathOf, type OpenRow } from "@/lib/ctExport/open";
import { buildModel, type RunRowLite } from "@/components/runs/runModel";
import { CT_REPORTED_ERRORS, reportBodyOf, sendCtFailureReports, syncReportOf, type CtFailureReport } from "@/lib/ctExport/report";
import {
  CT_FAILURE_SWEEP_EVERY_MS,
  CT_FAILURE_SWEEP_LAG_MS,
  CT_NATIVE_FINAL_FAILED,
  failureSweepWindowOf,
  nativeFailureText,
  nativeRunReportOf,
  sweepCtNativeFailures,
  type CtSweepRun,
} from "@/lib/ctExport/nativeDispatch";
import fsU from "node:fs/promises";

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) console.log(`ok   ${name}`);
  else {
    fail++;
    console.log(`FAIL ${name}\n     got  ${g}\n     want ${w}`);
  }
};

const G1 = "11111111-1111-4111-8111-111111111111";
const G2 = "22222222-2222-4222-8222-222222222222";
const G3 = "33333333-3333-4333-8333-333333333333";
const G4 = "44444444-4444-4444-8444-444444444444";
const G5 = "55555555-5555-4555-8555-555555555555";
const ISA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ANNA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const GONE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ACC = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const S = "https://storage.ascensuslab.com/generations/acc";

// ── (a) labId, filename, kind ──
eq("a labId", labIdOf(G1.toUpperCase(), 2), `${G1}:2`);
eq("a readLabId", readLabId(`${G1}:3`), { generation_id: G1, media_index: 3 });
eq("a readLabId refuses", [readLabId("x:1"), readLabId(`${G1}`), readLabId(`${G1}:-1`)], [null, null, null]);
eq("a filename (CT7): lab-<day>-<gen 8>-<file from 1>.<the URL's ext>", filenameOfUrl(`${S}/run/output_0.PNG?v=2`, `${G1}:0`, "2026-12-04T23:30:00Z"), "lab-20261204-11111111-1.png");
eq("a filename (CT7): no date → left out; no ext → by kind", [filenameOfUrl("https://x.io/", `${G1}:0`), filenameOfUrl(`${S}/x/output_0.mp4`, `${G1}:2`, null), filenameOfUrl(`${S}/x/v%C3%A9deo`, `${G1}:1`, "nope")], ["lab-11111111-1.jpg", "lab-11111111-3.mp4", "lab-11111111-2.jpg"]);
eq("a kind", [kindOfUrl(`${S}/a.mp4`), kindOfUrl(`${S}/a.MOV?x=1`), kindOfUrl(`${S}/a.webp`)], ["video", "video", "image"]);

// ── (b) eligibility ──
// folders: Isa (her folder) › Generations › Best; Anna (hers); Loose (no character) › Sub; the Trash (system); Gone's (a deleted character)
const folders: CtFolder[] = [
  { id: "f-isa", parent_id: null, character_id: ISA },
  { id: "f-isa-gen", parent_id: "f-isa", character_id: null },
  { id: "f-isa-best", parent_id: "f-isa-gen", character_id: null },
  { id: "f-anna", parent_id: null, character_id: ANNA },
  { id: "f-loose", parent_id: null, character_id: null },
  { id: "f-loose-sub", parent_id: "f-loose", character_id: null },
  { id: "f-trash", parent_id: null, character_id: null, system: "trash" },
  { id: "f-gone", parent_id: null, character_id: GONE },
];
const live = new Set([ISA, ANNA]);
const row = (id: string, n = 1, trashed = false): CtOutputRow => ({ id, urls: Array.from({ length: n }, (_, i) => `${S}/${id.slice(0, 4)}/${i}.png`), trashed });
const save = (folder_id: string, generation_id: string | null, media_index = -1, item_id: string | null = null): CtSaveRow => ({ folder_id, generation_id, item_id, media_index });
const el = (t: { generation_id?: string; item_id?: string; media_index: number }, r: CtOutputRow | null, saves: CtSaveRow[]) => eligibilityOf({ target: t, row: r, saves, folders, liveCharacters: live });

eq("b saved in her Generations subfolder → ok", el({ generation_id: G1, media_index: 0 }, row(G1), [save("f-isa-gen", G1)]), { ok: true, characterIds: [ISA] });
eq("b saved two levels under her folder → ok", el({ generation_id: G1, media_index: 0 }, row(G1), [save("f-isa-best", G1)]), { ok: true, characterIds: [ISA] });
eq("b saved in a loose folder → saved_without_model", el({ generation_id: G1, media_index: 0 }, row(G1), [save("f-loose-sub", G1)]), { ok: false, reason: "saved_without_model" });
eq("b not saved → not_saved", el({ generation_id: G1, media_index: 0 }, row(G1), [save("f-isa-gen", G2)]), { ok: false, reason: "not_saved" });
eq("b whole-row save (-1) covers index 2", el({ generation_id: G1, media_index: 2 }, row(G1, 4), [save("f-isa-gen", G1, -1)]), { ok: true, characterIds: [ISA] });
eq("b an exact index covers itself only", [el({ generation_id: G1, media_index: 2 }, row(G1, 4), [save("f-isa-gen", G1, 2)]).ok, el({ generation_id: G1, media_index: 1 }, row(G1, 4), [save("f-isa-gen", G1, 2)])], [true, { ok: false, reason: "not_saved" }]);
eq("b trashed → trashed (even when saved for her)", el({ generation_id: G1, media_index: 0 }, row(G1, 1, true), [save("f-isa-gen", G1), save("f-trash", G1)]), { ok: false, reason: "trashed" });
eq("b a pointer only in the Trash folder → not_saved", el({ generation_id: G1, media_index: 0 }, row(G1), [save("f-trash", G1)]), { ok: false, reason: "not_saved" });
eq("b an agency reel (item_id) → not_an_output", el({ item_id: "profile:instagram:ABC", media_index: -1 }, null, [save("f-isa", null, -1, "profile:instagram:ABC")]), { ok: false, reason: "not_an_output" });
eq("b not the account's row → not_an_output", el({ generation_id: G1, media_index: 0 }, null, [save("f-isa", G1)]), { ok: false, reason: "not_an_output" });
eq("b index past the row's files → not_an_output", el({ generation_id: G1, media_index: 1 }, row(G1, 1), [save("f-isa", G1)]), { ok: false, reason: "not_an_output" });
eq("b two characters → both, first seen first", el({ generation_id: G1, media_index: 0 }, row(G1), [save("f-anna", G1), save("f-isa-gen", G1), save("f-loose", G1)]), { ok: true, characterIds: [ANNA, ISA] });
eq("b a deleted character's folder → saved_without_model", el({ generation_id: G1, media_index: 0 }, row(G1), [save("f-gone", G1)]), { ok: false, reason: "saved_without_model" });
eq("b a cyclic chain is never her folder", eligibilityOf({ target: { generation_id: G1, media_index: 0 }, row: row(G1), saves: [save("x1", G1)], folders: [{ id: "x1", parent_id: "x2", character_id: null }, { id: "x2", parent_id: "x1", character_id: ISA }] }), { ok: false, reason: "saved_without_model" });

// ── (c) the character choice ──
eq("c one → it", characterChoiceOf([ISA], null), { ok: true, characterId: ISA });
eq("c several, none asked → ambiguous", characterChoiceOf([ISA, ANNA], null), { ok: false, error: "character_ambiguous" });
eq("c several, one asked → it", characterChoiceOf([ISA, ANNA], ANNA), { ok: true, characterId: ANNA });
eq("c asked, not among, only one eligible → that one (CT7)", characterChoiceOf([ISA], ANNA), { ok: true, characterId: ISA });
eq("c asked, not among several → mismatch", characterChoiceOf([ISA, GONE], ANNA), { ok: false, error: "character_mismatch" });

// ── (d) the model choice ──
eq("d ct_model wins", modelChoiceOf({ settings: { ct_model: "Isa Rose", look: {} }, agency_names: ["Isa"] }), { model: "Isa Rose" });
eq("d else her names (trimmed, repeats dropped)", modelChoiceOf({ settings: {}, agency_names: [" Isa ", "isa", "Isabella"] }), { names: ["Isa", "Isabella"] });
eq("d a blank ct_model → names", modelChoiceOf({ settings: { ct_model: "  " }, agency_names: ["Isa"] }), { names: ["Isa"] });
eq("d neither → null", modelChoiceOf({ settings: null, agency_names: [] }), null);
eq("d ctModelOnList: the CT's spelling, case aside", [ctModelOnList("isa rose", ["Anna", "Isa Rose"]), ctModelOnList("Mia", ["Anna"])], ["Isa Rose", null]);

// ── (e) the CRM's answers → the per-item result ──
const L = `${G1}:0`;
eq("e 202 queued", importResultOf(L, 202, { ok: true, state: "queued", model: "Isa" }), { labId: L, ok: true, state: "queued", model: "Isa" });
eq("e 200 done + already + fileId", importResultOf(L, 200, { ok: true, state: "done", already: true, model: "Isa", fileId: "drv1" }), { labId: L, ok: true, state: "done", model: "Isa", already: true, fileId: "drv1" });
eq("e 404 model_not_found + models", importResultOf(L, 404, { ok: false, error: "model_not_found", models: ["Anna", "Isa Rose", 3] }), { labId: L, ok: false, error: "model_not_found", models: ["Anna", "Isa Rose"] });
eq("e 409 model_ambiguous + models", importResultOf(L, 409, { ok: false, error: "model_ambiguous", models: ["Isa", "Isa 2"] }), { labId: L, ok: false, error: "model_ambiguous", models: ["Isa", "Isa 2"] });
eq("e 400 bad_url / bad_request", [importResultOf(L, 400, { ok: false, error: "bad_url" }).error, importResultOf(L, 400, { ok: false, error: "bad_request" }).error], ["bad_url", "bad_request"]);
eq("e 502 ct_unreachable", importResultOf(L, 502, { ok: false, error: "ct_unreachable" }), { labId: L, ok: false, error: "ct_unreachable" });
eq("e no answer (0) → ct_unreachable", importResultOf(L, 0, null).error, "ct_unreachable");
eq("e 401 → ct_refused; 504 → ct_unreachable; 500 / 418 → ct_error", [401, 504, 500, 418].map((s) => importResultOf(L, s, null).error), ["ct_refused", "ct_unreachable", "ct_error", "ct_error"]);
eq("e 200 without a known state → ct_error", importResultOf(L, 200, { ok: true, state: "weird" }).error, "ct_error");

// ── a memory database + a fake CRM ──
type Call = { url: string; auth: string; body: Record<string, unknown> };
function fakeCrm(answer: (b: Record<string, unknown>) => { status: number; data: unknown } | "throw") {
  const calls: Call[] = [];
  const fetchImpl = async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ url, auth: String((init.headers as Record<string, string>).Authorization), body });
    const a = answer(body);
    if (a === "throw") throw Object.assign(new Error("boom"), { name: "TypeError" });
    return new Response(JSON.stringify(a.data), { status: a.status, headers: { "Content-Type": "application/json" } });
  };
  return { calls, call: ctCaller({ fetchImpl, base: "https://crm.test/", key: "test-key" }) };
}
function memDb(): CtDb & { chars: CtCharacter[]; written: Record<string, unknown>[] } {
  const rows: (CtOutputRow & { user: string })[] = [
    { ...row(G1, 3), createdAt: "2026-12-04T23:30:00Z", user: ACC },
    { ...row(G2), user: ACC },
    { ...row(G3), user: ACC },
    { ...row(G4), user: "someone-else" },
    { id: G5, urls: ["https://evil.example/x.png"], trashed: false, user: ACC },
  ];
  const saves: (CtSaveRow & { user: string })[] = [
    { ...save("f-isa-gen", G1), user: ACC },
    { ...save("f-loose", G2), user: ACC },
    { ...save("f-isa", G3), user: ACC },
    { ...save("f-anna", G3), user: ACC },
    { ...save("f-isa", G4), user: "someone-else" },
    { ...save("f-isa", G5), user: ACC },
  ];
  const chars: CtCharacter[] = [
    { id: ISA, settings: { look: { hair: "red" } }, agency_names: ["Isa"] },
    { id: ANNA, settings: { ct_model: "Anna Lush", retired: false }, agency_names: ["Anna"] },
  ];
  const written: Record<string, unknown>[] = [];
  return {
    chars,
    written,
    async outputs(a, ids) {
      return rows.filter((r) => r.user === a && ids.includes(r.id)).map((r) => ({ id: r.id, urls: r.urls, trashed: r.trashed, createdAt: r.createdAt ?? null }));
    },
    async saves(a, ids) {
      return saves.filter((s) => s.user === a && s.generation_id && ids.includes(s.generation_id)).map((s) => ({ folder_id: s.folder_id, generation_id: s.generation_id, item_id: s.item_id, media_index: s.media_index }));
    },
    async folders() {
      return folders;
    },
    async characters() {
      return chars;
    },
    async rawSettings(a, id) {
      const c = a === ACC ? chars.find((x) => x.id === id) : undefined;
      return c ? { ...(c.settings as Record<string, unknown>) } : null;
    },
    async writeSettings(_a, id, s) {
      written.push(s);
      chars.find((x) => x.id === id)!.settings = s;
    },
  };
}
const own = (u: string) => u.startsWith("https://storage.ascensuslab.com/");

// ── (f) exportOutputs end to end ──
{
  const db = memDb();
  const crm = fakeCrm((b) => (b.action === "import" ? { status: 202, data: { ok: true, state: "queued", model: "Isa" } } : { status: 200, data: { ok: true, models: ["Anna Lush", "Isa"] } }));
  const out = await exportOutputs(db, crm.call, ACC, [
    { generation_id: G1, media_index: 2 },
    { generation_id: G2, media_index: 0 },
    { generation_id: G3, media_index: 0 },
    { generation_id: G4, media_index: 0 },
    { generation_id: "", media_index: -1, item_id: "profile:instagram:ABC" },
    { generation_id: G5, media_index: 0 },
  ], { by: "Adam", ownUrl: own });
  eq("f per item, in order", out.map((r) => [r.labId, r.ok, r.state ?? r.error ?? r.reason]), [
    [`${G1}:2`, true, "queued"],
    [`${G2}:0`, false, "saved_without_model"],
    [`${G3}:0`, false, "character_ambiguous"],
    [`${G4}:0`, false, "not_an_output"],
    ["profile:instagram:ABC", false, "not_an_output"],
    [`${G5}:0`, false, "bad_url"],
  ]);
  eq("f two characters → their ids", out[2].characterIds, [ISA, ANNA]);
  eq("f one CRM call, the import's body", crm.calls.map((c) => c.body), [{ action: "import", labId: `${G1}:2`, url: `${S}/1111/2.png`, kind: "image", filename: "lab-20261204-11111111-3.png", names: ["Isa"], by: "Adam" }]);
  eq("f the URL and the bearer", [crm.calls[0].url, crm.calls[0].auth], [`https://crm.test${CT_PATH}`, "Bearer test-key"]);
  const again = await exportOutputs(db, crm.call, ACC, [{ generation_id: G3, media_index: 0 }], { characterId: ANNA, ownUrl: own });
  eq("f character_id picks Anna → her ct_model", [again[0].ok, crm.calls.at(-1)!.body.model, "names" in crm.calls.at(-1)!.body], [true, "Anna Lush", false]);
  const mism = await exportOutputs(db, crm.call, ACC, [{ generation_id: G3, media_index: 0 }], { characterId: GONE, ownUrl: own });
  eq("f character_id not among her several → mismatch", [mism[0].error, mism[0].characterIds], ["character_mismatch", [ISA, ANNA]]);
}
{
  const db = memDb();
  db.chars[0].agency_names = [];
  const crm = fakeCrm(() => ({ status: 200, data: { ok: true, models: ["Anna Lush", "Isa Rose"] } }));
  const out = await exportOutputs(db, crm.call, ACC, [{ generation_id: G1, media_index: 0 }, { generation_id: G1, media_index: 1 }], { ownUrl: own });
  eq("f no ct_model, no names → model_not_found + the CT's list (asked once)", [out.map((r) => [r.error, r.models]), crm.calls.map((c) => c.body.action)], [[["model_not_found", ["Anna Lush", "Isa Rose"]], ["model_not_found", ["Anna Lush", "Isa Rose"]]], ["models"]]);
}
for (const [name, ans, want] of [
  ["done + already", { status: 200, data: { ok: true, state: "done", already: true, model: "Isa", fileId: "f9" } }, { ok: true, state: "done", model: "Isa", already: true, fileId: "f9" }],
  ["404 with models", { status: 404, data: { ok: false, error: "model_not_found", models: ["Anna Lush"] } }, { ok: false, error: "model_not_found", models: ["Anna Lush"], characterId: ISA }],
  ["409", { status: 409, data: { ok: false, error: "model_ambiguous", models: ["Isa", "Isa B"] } }, { ok: false, error: "model_ambiguous", models: ["Isa", "Isa B"], characterId: ISA }],
  ["502", { status: 502, data: { ok: false, error: "ct_unreachable" } }, { ok: false, error: "ct_unreachable" }],
] as const) {
  const crm = fakeCrm(() => ans);
  const out = await exportOutputs(memDb(), crm.call, ACC, [{ generation_id: G1, media_index: 0 }], { ownUrl: own });
  eq(`f the CRM answers ${name}`, out[0], { labId: `${G1}:0`, ...want });
}
{
  const crm = fakeCrm(() => "throw");
  const out = await exportOutputs(memDb(), crm.call, ACC, [0, 1, 2].map((i) => ({ generation_id: G1, media_index: i })), { ownUrl: own });
  eq("f the CRM unreachable → ct_unreachable for all, no hammering", [out.map((r) => r.error), crm.calls.length <= 4], [["ct_unreachable", "ct_unreachable", "ct_unreachable"], true]);
}

// ── (g) status ──
eq("g statusResultsOf", statusResultsOf([`${G1}:0`, `${G1}:1`], { ok: true, items: { [`${G1}:0`]: { state: "done", model: "Isa", fileId: "f1", duplicate: true, at: "2026-12-05T10:00:00Z" } } }), [
  { labId: `${G1}:0`, ok: true, state: "done", model: "Isa", fileId: "f1", duplicate: true, at: "2026-12-05T10:00:00Z" },
  { labId: `${G1}:1`, ok: true },
]);
{
  const crm = fakeCrm(() => ({ status: 200, data: { ok: true, items: { [`${G1}:1`]: { state: "failed", model: "Isa", error: "drive full", at: "2026-12-05T10:42:00Z", by: " Daniel " } } } }));
  const r = await statusOfOutputs(memDb(), crm.call, ACC, [{ generation_id: G1, media_index: 1 }, { generation_id: G4, media_index: 0 }, { generation_id: G1, media_index: 9 }]);
  eq("g only the account's outputs are asked", crm.calls.map((c) => c.body), [{ action: "status", labIds: [`${G1}:1`] }]);
  eq("g the answer, in order", r, { ok: true, items: [{ labId: `${G1}:1`, ok: true, state: "failed", model: "Isa", error: "drive full", at: "2026-12-05T10:42:00Z", by: "Daniel" }, { labId: `${G4}:0`, ok: false, reason: "not_an_output" }, { labId: `${G1}:9`, ok: false, reason: "not_an_output" }] });
  const down = await statusOfOutputs(memDb(), fakeCrm(() => "throw").call, ACC, [{ generation_id: G1, media_index: 0 }]);
  eq("g the CRM down → ct_unreachable", down, { ok: false, error: "ct_unreachable" });
}

// ── (h) setCtModel ──
{
  const db = memDb();
  const crm = fakeCrm(() => ({ status: 200, data: { ok: true, models: ["Anna Lush", "Isa Rose"] } }));
  eq("h stored in the CT's spelling, the rest kept", [await setCtModel(db, crm.call, ACC, ISA, "isa rose"), db.written.at(-1)], [{ ok: true, ct_model: "Isa Rose" }, { look: { hair: "red" }, ct_model: "Isa Rose" }]);
  eq("h not on the list → 400 + models", await setCtModel(db, crm.call, ACC, ISA, "Mia"), { ok: false, status: 400, error: "model_not_found", models: ["Anna Lush", "Isa Rose"] });
  eq("h null clears it (no CRM call)", [await setCtModel(db, crm.call, ACC, ANNA, null), db.written.at(-1), crm.calls.length], [{ ok: true, ct_model: null }, { retired: false }, 2]);
  eq("h not the account's character → 404", (await setCtModel(db, crm.call, "other", ISA, "Isa Rose")).ok, false);
  eq("h the CRM down → 502", await setCtModel(db, fakeCrm(() => "throw").call, ACC, ISA, "Isa Rose"), { ok: false, status: 502, error: "ct_unreachable" });
}

// ── (i) the bodies ──
eq("i export body", readExportBody({ items: [{ generation_id: G1.toUpperCase(), media_index: 1 }, { generation_id: G2 }], character_id: ISA }), { ok: { items: [{ generation_id: G1, media_index: 1 }, { generation_id: G2, media_index: 0 }], character_id: ISA } });
eq("i export body: an agency item is answered, not refused", readExportBody({ items: [{ item_id: "profile:instagram:ABC" }] }), { ok: { items: [{ generation_id: "", media_index: -1, item_id: "profile:instagram:ABC" }], character_id: null } });
eq("i export body refusals", ["error" in readExportBody({}), "error" in readExportBody({ items: Array.from({ length: 51 }, () => ({ generation_id: G1, media_index: 0 })) }), "error" in readExportBody({ items: [{ generation_id: "x", media_index: 0 }] }), "error" in readExportBody({ items: [{ generation_id: G1, media_index: -1 }] }), "error" in readExportBody({ items: [{ generation_id: G1 }], character_id: "nope" })], [true, true, true, true, true]);
eq("i status body: ≤ 200", ["ok" in readStatusBody({ items: Array.from({ length: 200 }, () => ({ generation_id: G1, media_index: 0 })) }), "error" in readStatusBody({ items: Array.from({ length: 201 }, () => ({ generation_id: G1, media_index: 0 })) })], [true, true]);
eq("i model body", [readModelBody({ character_id: ISA, ct_model: " Isa Rose " }), readModelBody({ character_id: ISA, ct_model: null }), "error" in readModelBody({ character_id: ISA, ct_model: "" }), "error" in readModelBody({ ct_model: "Isa" })], [{ ok: { character_id: ISA, ct_model: "Isa Rose" } }, { ok: { character_id: ISA, ct_model: null } }, true, true]);

// ── (j) the gate — CT12 (2026-12-12): the agency's API on the deploy + the PERSON's Trend Hub connection ──
const env = { TRENDING_API_URL: "https://crm.test", TRENDING_API_KEY: "k" };
{
  const PERSON = "abababab-abab-4bab-8bab-abababababab";
  const asked: string[] = [];
  const hub = (ids: readonly string[]) => async (id: string) => (asked.push(id), ids.includes(id));
  eq("j a person connected in Settings › Trend Hub → allowed (asked by their own person id)", [await ctPersonGate({ actorId: PERSON }, hub([PERSON]), env), asked], [true, [PERSON]]);
  eq("j not connected (no row, expired, revoked) → refused", await ctPersonGate({ actorId: PERSON }, hub([]), env), false);
  eq("j the connection read failing → refused (fails closed)", await ctPersonGate({ actorId: PERSON }, async () => { throw new Error("db down"); }, env), false);
  eq("j a non-boolean answer → refused", await ctPersonGate({ actorId: PERSON }, (async () => "yes") as unknown as (id: string) => Promise<boolean>, env), false);
  asked.length = 0;
  eq("j the agency not configured → refused, the connection never read", [await ctPersonGate({ actorId: PERSON }, hub([PERSON]), {}), await ctPersonGate({ actorId: PERSON }, hub([PERSON]), { TRENDING_API_URL: "https://crm.test" }), asked.length], [false, false, 0]);
  eq("j CT12: CT_EXPORT_ACCOUNT_IDS no longer decides (a connected person passes with any list, an unconnected one never)", [await ctPersonGate({ actorId: PERSON }, hub([PERSON]), { ...env, CT_EXPORT_ACCOUNT_IDS: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" }), await ctPersonGate({ actorId: PERSON }, hub([]), { ...env, CT_EXPORT_ACCOUNT_IDS: "*" })], [true, false]);
}

// ── (k) CT2a: the server's dry check and the character a model question is about ──
{
  const db = memDb();
  const crm = fakeCrm((b) => (b.action === "import" ? { status: 202, data: { ok: true, state: "queued", model: "Isa" } } : { status: 200, data: { ok: true, models: ["Anna Lush", "Isa"] } }));
  const dry = await exportOutputs(db, crm.call, ACC, [{ generation_id: G1, media_index: 0 }, { generation_id: G2, media_index: 0 }], { ownUrl: own, dry: true });
  eq("k dry: the rules only, no import", [dry.map((r) => [r.ok, r.dry ?? r.reason]), crm.calls.filter((c) => c.body.action === "import").length], [[[true, true], [false, "saved_without_model"]], 0]);
  db.chars[0].agency_names = [];
  const nf = await exportOutputs(db, crm.call, ACC, [{ generation_id: G1, media_index: 0 }], { ownUrl: own });
  eq("k model_not_found names her (characterId)", [nf[0].error, nf[0].characterId, nf[0].models], ["model_not_found", ISA, ["Anna Lush", "Isa"]]);
  db.chars[0].agency_names = ["Isa"];
  const amb = await exportOutputs(db, fakeCrm(() => ({ status: 409, data: { ok: false, error: "model_ambiguous", models: ["Isa", "Isa 2"] } })).call, ACC, [{ generation_id: G1, media_index: 0 }], { ownUrl: own });
  eq("k model_ambiguous names her too", [amb[0].error, amb[0].characterId], ["model_ambiguous", ISA]);
  eq("k the body's dry", [readExportBody({ items: [{ generation_id: G1, media_index: 0 }], dry: true }), readExportBody({ items: [{ generation_id: G1, media_index: 0 }], dry: "yes" })], [{ ok: { items: [{ generation_id: G1, media_index: 0 }], character_id: null, dry: true } }, { ok: { items: [{ generation_id: G1, media_index: 0 }], character_id: null } }]);
}

// ── (l) CT2a: the client's pure rules (src/lib/ctExport/ui.ts) ──
const isa = { id: ISA, name: "Isa" };
eq("l chunks of 50 / 200", [chunksOf(Array.from({ length: 120 }, (_, i) => i)).map((c) => c.length), chunksOf(Array.from({ length: 401 }, (_, i) => i), 200).map((c) => c.length), chunksOf([])], [[50, 50, 20], [200, 200, 1], []]);
eq("l one target per file", uniqueTargets([{ generation_id: G1, media_index: 0 }, { generation_id: G1.toUpperCase(), media_index: 0 }, { generation_id: G1, media_index: 1 }]).length, 2);
eq("l fileIndexOf: the row's place, not the shown order", [fileIndexOf([`${S}/raw_0.png`, `${S}/output_0.png`], `${S}/output_0.png`), fileIndexOf([`${S}/a.png`], `${S}/b.png`), fileIndexOf(null, `${S}/a.png`)], [1, -1, -1]);
eq("l a saved row (pointer -1) = every file it shows", rowTargetsOf({ id: G1, image_urls: [`${S}/raw_0.png`, `${S}/output_0.png`, `${S}/output_1.png`] }, [`${S}/output_0.png`, `${S}/output_1.png`], isa).map((t) => [t.media_index, t.character?.name]), [[1, "Isa"], [2, "Isa"]]);
eq("l nothing shown → every file it holds", rowTargetsOf({ id: G1, image_urls: [`${S}/a.png`, null, `${S}/c.png`] }, null).map((t) => t.media_index), [0, 2]);
eq("l the marks", [ctMarkOf({ state: "done" }), ctMarkOf({ state: "queued" }), ctMarkOf({ state: "running" }), ctMarkOf({ state: "failed" }), ctMarkOf(undefined)], ["done", "sending", "sending", null, null]);
eq("l a row's mark", [ctRowMarkOf([{ state: "done" }, { state: "done" }]), ctRowMarkOf([{ state: "done" }, { state: "queued" }]), ctRowMarkOf([{ state: "done" }, undefined]), ctRowMarkOf([])], ["done", "sending", null, null]);
const L1 = `${G1}:0`, L2 = `${G2}:0`, L3 = `${G3}:0`, L4 = `${G4}:0`, L5 = `${G5}:0`;
const tri = triageOf([
  { labId: L1, ok: true, state: "queued", model: "Isa" },
  { labId: L2, ok: false, reason: "saved_without_model" },
  { labId: L3, ok: false, error: "character_ambiguous", characterIds: [ISA, ANNA] },
  { labId: L4, ok: false, reason: "trashed" },
  { labId: L5, ok: false, error: "model_not_found", models: ["Isa"], characterId: ISA },
  { labId: `${G5}:1`, ok: false, error: "model_ambiguous", models: ["Isa"], characterId: ISA },
  { labId: `${G5}:2`, ok: false, error: "ct_unreachable" },
]);
eq("l triage", [tri.sent.length, tri.unsaved, tri.character, tri.model, tri.skipped, tri.failed], [1, { labIds: [L2], reason: "saved_without_model" }, { labIds: [L3], characterIds: [ISA, ANNA] }, [{ characterId: ISA, models: ["Isa"], labIds: [L5, `${G5}:1`] }], [{ reason: "trashed", labIds: [L4] }], [{ error: "ct_unreachable", labIds: [`${G5}:2`] }]]);
eq("l triage: any truly unsaved → not_saved; a dry pass → ready", [triageOf([{ labId: L1, ok: false, reason: "not_saved" }, { labId: L2, ok: false, reason: "saved_without_model" }]).unsaved.reason, triageOf([{ labId: L1, ok: true, dry: true }]).ready], ["not_saved", [L1]]);
eq("l the shared character", [sharedCharacterOf([{ generation_id: G1, media_index: 0, character: isa }, { generation_id: G2, media_index: 0, character: isa }])?.name, sharedCharacterOf([{ generation_id: G1, media_index: 0, character: isa }, { generation_id: G2, media_index: 0, character: null }])], ["Isa", null]);
eq("l the unsaved dialog: one, her known", unsavedAskOf({ n: 1, total: 1, reason: "not_saved", character: isa, canSendSaved: false }), { title: "Not saved for a model yet", body: "Only content saved in a model's folder goes to the Content Tracker.", saveFor: "Save for Isa and send", chooseFolder: "Choose a folder…", savedOnly: null });
eq("l the unsaved dialog: several, her unknown, some would go", unsavedAskOf({ n: 3, total: 5, reason: "not_saved", character: null, canSendSaved: true }), { title: "3 of 5 are not saved for a model yet", body: "Only content saved in a model's folder goes to the Content Tracker. Pick the model's folder to save it in.", saveFor: null, chooseFolder: "Choose a folder…", savedOnly: "Send the saved ones only" });
eq("l the unsaved dialog: saved without a model", unsavedAskOf({ n: 1, total: 1, reason: "saved_without_model", character: isa, canSendSaved: false }).title, "Saved, but not in a model's folder");
eq("l toast: one queued / already / failed", [sentToastOf({ sent: [{ labId: L1, ok: true, state: "queued", model: "Isa" }], failed: [], skipped: [] }), sentToastOf({ sent: [{ labId: L1, ok: true, state: "done", already: true }], failed: [], skipped: [] }), sentToastOf({ sent: [], failed: [{ error: "ct_unreachable", labIds: [L1] }], skipped: [] })], [{ kind: "ok", title: "Sending to the Content Tracker · Isa" }, { kind: "ok", title: "Already in the Content Tracker" }, { kind: "err", title: "Not sent", detail: "The Content Tracker didn't answer: try again." }]);
eq("l toast: the bulk summary", sentToastOf({ sent: [...Array.from({ length: 12 }, (_, i) => ({ labId: `${G1}:${i}`, ok: true, state: "queued" as const, model: "Isa" })), { labId: L2, ok: true, already: true, model: "Isa" }, { labId: L3, ok: true, already: true, model: "Isa" }], failed: [{ error: "ct_error", labIds: [L4] }], skipped: [] }), { kind: "ok", title: "12 sent · 2 already there · 1 failed", detail: "The Content Tracker failed: try again." });
eq("l toast: nothing → none", sentToastOf({ sent: [], failed: [], skipped: [] }), null);
eq("l settled toasts", settledToastsOf([{ labId: L1, ok: true, state: "done", model: "Isa" }, { labId: L2, ok: true, state: "failed" }, { labId: L3, ok: true, state: "failed" }]), { done: { kind: "ok", title: "In the Content Tracker · Isa" }, failed: { kind: "err", title: "Content Tracker: couldn't copy 2 files", labIds: [L2, L3] } });
eq("l settled: one failed", settledToastsOf([{ labId: L2, ok: true, state: "failed" }]).failed?.title, "Content Tracker: couldn't copy the file");
eq("l a refused call → its error", [errorOfAnswer(403, { error: "not_connected" }), errorOfAnswer(502, { error: "ct_unreachable" }), errorOfAnswer(0, null), errorOfAnswer(400, { error: "model_not_found" }), errorOfAnswer(400, { error: "x" }), errorOfAnswer(500, null)], ["lab_refused", "ct_unreachable", "lab_error", "model_not_found", "bad_request", "lab_error"]);
eq("l a character's name", [nameOfCharacter(ISA, [isa]), nameOfCharacter(ANNA, [isa]), nameOfCharacter(null, [isa])], ["Isa", null, null]);

// ── (m) CT3: who and when, the mark, its details ──
{
  const M0 = `${G1}:0`, M1 = `${G1}:1`, M2 = `${G1}:2`, M3 = `${G1}:3`;
  const ms = Date.UTC(2026, 11, 5, 11, 42);
  eq("m status carries by (trimmed, ≤ 120) and at (ISO kept, ms → ISO, junk dropped)", statusResultsOf([M0, M1, M2], { ok: true, items: {
    [M0]: { state: "done", model: "Isa", by: "  Daniel Bartolic ", at: "2026-12-05T11:42:00Z" },
    [M1]: { state: "done", model: "Isa", by: "x".repeat(200), at: ms },
    [M2]: { state: "done", by: "   ", at: "yesterday" },
  } }), [
    { labId: M0, ok: true, state: "done", model: "Isa", at: "2026-12-05T11:42:00Z", by: "Daniel Bartolic" },
    { labId: M1, ok: true, state: "done", model: "Isa", at: "2026-12-05T11:42:00.000Z", by: "x".repeat(120) },
    { labId: M2, ok: true, state: "done" },
  ]);
  eq("m ctAtOf", [ctAtOf(ms), ctAtOf(" 2026-12-05T11:42:00Z "), ctAtOf(0), ctAtOf(NaN), ctAtOf("t"), ctAtOf(null)], ["2026-12-05T11:42:00.000Z", "2026-12-05T11:42:00Z", undefined, undefined, undefined, undefined]);
  const d = (labId: string, x: object = {}) => ({ labId, ok: true, state: "done" as const, model: "Isa", by: "Daniel", at: "2026-12-05T11:42:00Z", ...x });
  const info = (l: Parameters<typeof ctMarkInfoOf>[0]) => { const m = ctMarkInfoOf(l); return m && [m.state, m.inCt, m.total, m.failed, ctCountOf(m)]; };
  eq("m the mark: one file in / moving / failed / never sent", [info([d(M0)]), info([d(M0, { state: "running" })]), info([d(M0, { state: "failed" })]), info([null]), info([])], [["done", 1, 1, 0, null], ["sending", 0, 1, 0, null], ["failed", 0, 1, 1, null], null, null]);
  eq("m a post of 4: 2 in → the mark + 2/4; all in → no count; one moving → sending; 1 in + 1 failed → done with the dot", [
    info([d(M0), d(M1), null, null]), info([d(M0), d(M1), d(M2), d(M3)]), info([d(M0), d(M1, { state: "queued" }), null, null]), info([d(M0), d(M1, { state: "failed" }), null, null]),
  ], [["done", 2, 4, 0, "2/4"], ["done", 4, 4, 0, null], ["sending", 1, 4, 0, "1/4"], ["done", 1, 4, 1, "1/4"]]);
  const fmt = (at: string | undefined) => ctDateOf(at, "en-GB", "UTC");
  eq("m the date in the viewer's words (en-GB, UTC)", [fmt("2026-12-05T11:42:00Z"), fmt(undefined), fmt("nope")], ["5 Dec 2026, 11:42", "", ""]);
  eq("m details: one file", ctDetailsOf(ctMarkInfoOf([d(M0)])!, fmt), { title: "In the Content Tracker", files: null, blocks: [{ head: null, rows: [{ label: "Model", value: "Isa" }, { label: "Added by", value: "Daniel" }, { label: "Added", value: "5 Dec 2026, 11:42" }] }], reason: null, reasonDetail: null, retry: false });
  eq("m details: no by / no at → —", ctDetailsOf(ctMarkInfoOf([{ labId: M0, ok: true, state: "done" }])!, fmt).blocks[0].rows.map((r) => r.value), ["—", "—", "—"]);
  eq("m details: 4 files, the same details (same minute) → one block + 4 files", (() => { const x = ctDetailsOf(ctMarkInfoOf([d(M0), d(M1, { at: "2026-12-05T11:42:30Z" }), d(M2), d(M3)])!, fmt); return [x.files, x.blocks.length, x.blocks[0].head]; })(), ["4 files", 1, null]);
  eq("m details: they differ → one block per file", ctDetailsOf(ctMarkInfoOf([d(M0), d(M1, { by: "Adam" }), null, null])!, fmt).blocks.map((b) => [b.head, b.rows.map((r) => r.value).join(" · ")]), [
    ["File 1 of 4", "Isa · Daniel · 5 Dec 2026, 11:42"], ["File 2 of 4", "Isa · Adam · 5 Dec 2026, 11:42"], ["File 3 of 4", "Not in the Content Tracker"], ["File 4 of 4", "Not in the Content Tracker"],
  ]);
  eq("m details: sending", (() => { const x = ctDetailsOf(ctMarkInfoOf([d(M0, { state: "queued", at: undefined })])!, fmt); return [x.title, x.blocks[0].rows]; })(), ["Sending to the Content Tracker…", [{ label: "Model", value: "Isa" }, { label: "Status", value: "Sending…" }, { label: "Added by", value: "Daniel" }]]);
  eq("m details: failed — plain words, the CT's own words under them, Try again", (() => { const x = ctDetailsOf(ctMarkInfoOf([d(M0, { state: "failed", error: "drive full" })])!, fmt); return [x.title, x.reason, x.reasonDetail, x.retry]; })(), ["Couldn't copy to the Content Tracker", "The Content Tracker couldn't copy the file.", "drive full", true]);
  eq("m details: failed with one of our codes → its words", ctDetailsOf(ctMarkInfoOf([d(M0, { state: "failed", error: "ct_unreachable" })])!, fmt).reason, "The Content Tracker didn't answer: try again.");
  eq("m the mark's failed ids (Try again sends these)", ctMarkInfoOf([d(M0), d(M1, { state: "failed" }), null])?.failedIds, [M1]);
}

// ── (n) CT4: ask before sending ──
{
  const body = (f: Parameters<typeof ctConfirmOf>[0]) => { const q = ctConfirmOf(f); return q?.kind === "ask" ? q.ask.body : q?.kind ?? null; };
  eq("n the words of what goes", [ctWhatOf(["image"]), ctWhatOf(["image", "image", "video", "image"]), ctWhatOf(["video", "video"]), ctWhatOf(["image", null]), ctWhatOf(["image", "video", undefined]), ctWhatOf([])], ["1 picture", "3 pictures and 1 video", "2 videos", "1 picture and 1 file", "1 picture, 1 video and 1 file", ""]);
  eq("n one picture for Isa", ctConfirmOf([{ kind: "image", name: "Isa" }]), { kind: "ask", ask: { title: "Send to the Content Tracker?", body: "1 picture will be added to Isa's Content Tracker.", send: "Send" } });
  eq("n several models → named after", body([{ kind: "image", name: "Isa" }, { kind: "image", name: "Anna" }, { kind: "image", name: "Isa" }, { kind: "video", name: "Anna" }]), "3 pictures and 1 video will be added to the Content Tracker (Isa · Anna).");
  eq("n no model known → the Content Tracker", body([{ kind: "video" }, { kind: "video", name: " " }]), "2 videos will be added to the Content Tracker.");
  eq("n one known, one not → named after, not hers", body([{ kind: "image", name: "Isa" }, { kind: "image" }]), "2 pictures will be added to the Content Tracker (Isa).");
  eq("n those in the CT are left out of the count", body([{ kind: "image", name: "Isa", inCt: true }, { kind: "video", name: "Isa" }]), "1 video will be added to Isa's Content Tracker.");
  eq("n all in the CT → already (no question); nothing → null", [ctConfirmOf([{ kind: "image", inCt: true }, { inCt: true }]), ctConfirmOf([])], [{ kind: "already" }, null]);
  const db = memDb();
  const crm = fakeCrm(() => ({ status: 200, data: { ok: true, models: ["Isa"] } }));
  const dry = await exportOutputs(db, crm.call, ACC, [{ generation_id: G1, media_index: 0 }], { ownUrl: own, dry: true });
  eq("n the dry pass names the character it would go for", dry.map((r) => [r.ok, r.dry, r.characterId]), [[true, true, ISA]]);
  eq("n the hints: the set bar's tool, the lightbox's", [CT_HINTS.sendSet.name, CT_HINTS.sendSet.say, CT_HINTS.markDone.name], ["Send to Content Tracker", "Adds the selected content to the model's Content Tracker. Only content saved in a model's folder can go.", "In Content Tracker"]);
}

// ── (o) CT7: the audit's fixes ──
{
  const MGR = "ffffffff-ffff-4fff-8fff-ffffffffffff";
  // 1. CT7c / OP5b's account allow-list (CT_EXPORT_ACCOUNT_IDS) is gone: CT12's person gate is pinned in (j)
  try {
    const R = await import("@/lib/ctExport/route");
    const r = R.notConnected();
    eq("o1 the route's refusal: 403 not_connected", [r.status, await r.json()], [403, { error: "not_connected" }]);
  } catch (e) {
    console.log(`skip o1 the route's refusal (the route module did not load offline: ${e instanceof Error ? e.message.slice(0, 80) : "error"})`);
  }

  // 2. one character answer for a batch: a file saved for one character only goes to hers; several → asked per file
  const db = memDb();
  const crm = fakeCrm((b) => (b.action === "import" ? { status: 202, data: { ok: true, state: "queued" } } : { status: 200, data: { ok: true, models: ["Anna Lush", "Isa"] } }));
  const out = await exportOutputs(db, crm.call, ACC, [{ generation_id: G3, media_index: 0 }, { generation_id: G1, media_index: 0 }], { characterId: ANNA, ownUrl: own, by: "Adam" });
  eq("o2 'Anna' for the batch: G3 (Isa+Anna) → Anna, G1 (Isa only) → Isa", [out.map((r) => r.ok), crm.calls.filter((c) => c.body.action === "import").map((c) => c.body.model ?? c.body.names)], [[true, true], ["Anna Lush", ["Isa"]]]);
  const per = await exportOutputs(db, crm.call, ACC, [{ generation_id: G3, media_index: 0, character_id: ISA }], { characterId: ANNA, ownUrl: own, dry: true });
  eq("o2 a file's own character_id wins over the call's", per.map((r) => r.characterId), [ISA]);
  eq("o2 the body carries a file's character_id", readExportBody({ items: [{ generation_id: G3, media_index: 0, character_id: ISA.toUpperCase() }] }), { ok: { items: [{ generation_id: G3, media_index: 0, character_id: ISA }], character_id: null } });
  const tri = triageOf([{ labId: "a", ok: false, error: "character_mismatch", characterIds: [ISA, GONE] }, { labId: "b", ok: false, error: "character_mismatch", characterIds: [ISA] }]);
  eq("o2 a mismatch among several is asked again (per file); among one stays a failure", [tri.character, tri.failed], [{ labIds: ["a"], characterIds: [ISA, GONE] }, [{ error: "character_mismatch", labIds: ["b"] }]]);

  // 3. the log: one real send = one row; the poll and the dry check write none
  const op = (path: string) => appEventOf(`POST ${path}`, ACC, MGR);
  eq("o3 status / check not logged; the send logged with its words", [op("/api/ct-export/status"), op("/api/ct-export/check"), op("/api/ct-export")?.action, APP_WORDS["POST /api/ct-export"], typeof OP_HEADER], [null, null, "POST /api/ct-export", "Sent to the Content Tracker", "string"]);

  // 4. no stuck "Sending…": only done is "already there"; queued / running are "being sent"; the slow poll after the fast
  eq("o4 the question: done → already; on its way → sending (never already); a fresh one → asked", [ctConfirmOf([{ inCt: true }]), ctConfirmOf([{ moving: true }, { inCt: true }]), ctConfirmOf([{ moving: true }, { kind: "image", name: "Isa" }])?.kind], [{ kind: "already" }, { kind: "sending" }, "ask"]);
  eq("o4 the words", CT_UI_COPY.beingSent, "Already being sent to the Content Tracker");
  const delays = Array.from({ length: 95 }, (_, i) => ctPollDelayOf(i));
  const slowMs = delays.filter((d) => d === CT_SLOW_POLL_MS).length * CT_SLOW_POLL_MS;
  eq("o4 the pace: 30 × 4 s, then 20 s for 20 min, then none", [delays[0], delays[29], delays[30], delays[89], delays[90], CT_POLL_MS, slowMs / 60_000], [4000, 4000, 20000, 20000, null, 4000, 20]);

  // 7. a poll that answers no state drops the mark
  eq("o7 no state → the entry is the answer (no mark); same state → merged; a new state → it alone", [
    mergeCtState({ labId: "x", ok: true, state: "done", model: "Isa", by: "Adam" }, { labId: "x", ok: true }),
    mergeCtState({ labId: "x", ok: true, state: "done", by: "Adam" }, { labId: "x", ok: true, state: "done", model: "Isa" }),
    mergeCtState({ labId: "x", ok: true, state: "failed", error: "drive full" }, { labId: "x", ok: true, state: "queued" }),
  ], [{ labId: "x", ok: true }, { labId: "x", ok: true, state: "done", by: "Adam", model: "Isa" }, { labId: "x", ok: true, state: "queued" }]);

  // 6. the gate's read: only an answer is kept
  eq("o6 OP5b the gate route: 200 { connected } either way is final, no models", [gateOfAnswer({ status: 200, data: { connected: true } }), gateOfAnswer({ status: 200, data: { connected: false } }), gateOfAnswer({ status: 401, data: { error: "not signed in" } }).final], [{ ready: true, connected: true, models: [], final: true }, { ready: true, connected: false, models: [], final: true }, false]);
  eq("o6 connected / 403 not_connected are final; a 500, a 502, no answer, a bare 403 are not", [
    gateOfAnswer({ status: 200, data: { models: ["Isa"] } }),
    gateOfAnswer({ status: 403, data: { error: "not_connected" } }).final,
    gateOfAnswer({ status: 500, data: { error: "db" } }).final,
    gateOfAnswer({ status: 502, data: { error: "ct_unreachable" } }).final,
    gateOfAnswer({ status: 0, data: null }).final,
    gateOfAnswer({ status: 403, data: { error: "account deactivated" } }).final,
  ], [{ ready: true, connected: true, models: ["Isa"], final: true }, true, false, false, false, false]);

  // 9. the Lab's own errors in the Lab's words; the CT's in the CT's
  eq("o9 401 → session ended; 500 → the Lab; 502 → the CT didn't answer", [errorOfAnswer(401, { error: "Unauthorized" }), errorOfAnswer(500, { error: "boom" }), errorOfAnswer(503, { error: "lab_error" }), errorOfAnswer(502, null)], ["lab_session", "lab_error", "lab_error", "ct_unreachable"]);
  eq("o9 the words", [CT_ERROR_WORDS.lab_session, CT_ERROR_WORDS.ct_refused], ["Your session ended: sign in again.", "The agency's CRM refused the Lab's key."]);
  const dbNo = memDb();
  dbNo.chars[0].agency_names = [];
  const unread = await exportOutputs(dbNo, fakeCrm(() => "throw").call, ACC, [{ generation_id: G1, media_index: 0 }], { ownUrl: own });
  eq("o9 no model by her names and the CT's list unreadable → ct_unreachable (not model_not_found with [])", [unread[0].error, unread[0].models], ["ct_unreachable", undefined]);

  // 11. "Added by": never a full e-mail
  eq("o11 the name; else the e-mail's local part", [byOfPerson(" Mia ", "mia@x.com"), byOfPerson(null, "bob.k@gmail.com"), byOfPerson("", "bob@x.com"), byOfPerson(null, null)], ["Mia", "bob.k", "bob", null]);
}

// ── (p) CT8: the relay's own key, relay_refused, the CT's link ──
{
  // 1. the key
  eq("p1 CT_EXPORT_API_KEY wins (trimmed); empty / blank → TRENDING_API_KEY; neither → none", [
    ctKeyOf({ CT_EXPORT_API_KEY: " own ", TRENDING_API_KEY: "trend" }),
    ctKeyOf({ CT_EXPORT_API_KEY: "", TRENDING_API_KEY: "trend" }),
    ctKeyOf({ CT_EXPORT_API_KEY: "   ", TRENDING_API_KEY: "trend" }),
    ctKeyOf({}),
  ], ["own", "trend", "trend", ""]);
  eq("p1 configured: the URL and either key", [
    ctConfigured({ TRENDING_API_URL: "https://crm.test", CT_EXPORT_API_KEY: "own" }),
    ctConfigured({ TRENDING_API_URL: "https://crm.test", TRENDING_API_KEY: "trend" }),
    ctConfigured({ TRENDING_API_URL: "https://crm.test", CT_EXPORT_API_KEY: " " }),
    ctConfigured({ CT_EXPORT_API_KEY: "own" }),
  ], [true, true, false, false]);
  const saved = { a: process.env.CT_EXPORT_API_KEY, b: process.env.TRENDING_API_KEY };
  const seen: string[] = [];
  const fetchImpl = async (_u: string, init: RequestInit) => {
    seen.push(String((init.headers as Record<string, string>).Authorization));
    return new Response(JSON.stringify({ ok: true, models: [] }), { status: 200 });
  };
  try {
    process.env.TRENDING_API_KEY = "trend";
    process.env.CT_EXPORT_API_KEY = "own";
    await ctCaller({ fetchImpl, base: "https://crm.test" })({ action: "models" });
    process.env.CT_EXPORT_API_KEY = "";
    await ctCaller({ fetchImpl, base: "https://crm.test" })({ action: "models" });
  } finally {
    for (const [k, v] of [["CT_EXPORT_API_KEY", saved.a], ["TRENDING_API_KEY", saved.b]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
  eq("p1 the caller's bearer: the relay's key, else the feed's", seen, ["Bearer own", "Bearer trend"]);

  // 2. relay_refused, wherever a CRM answer is read
  const RR = { status: 502, data: { ok: false, error: "relay_refused" } };
  eq("p2 the words", [CT_ERROR_WORDS.relay_refused, CT_ERROR_WORDS.ct_refused], ["The agency's relay was refused by the Content Tracker: the agency has to fix it.", "The agency's CRM refused the Lab's key."]);
  eq("p2 import: 502 relay_refused → relay_refused; another 502 / 401 stay", [
    importResultOf("x", 502, { ok: false, error: "relay_refused" }).error,
    importResultOf("x", 502, { ok: false, error: "bad_gateway" }).error,
    importResultOf("x", 502, null).error,
    importResultOf("x", 401, { error: "relay_refused" }).error,
  ], ["relay_refused", "ct_unreachable", "ct_unreachable", "ct_refused"]);
  eq("p2 crmErrorOf", [crmErrorOf(502, { error: "relay_refused" }), crmErrorOf(502, {}), crmErrorOf(0, null), crmErrorOf(403, {}), crmErrorOf(418, {})], ["relay_refused", "ct_unreachable", "ct_unreachable", "ct_refused", "ct_error"]);
  {
    const crm = fakeCrm(() => RR);
    const out = await exportOutputs(memDb(), crm.call, ACC, [0, 1, 2].map((i) => ({ generation_id: G1, media_index: i })), { ownUrl: own });
    eq("p2 export: relay_refused for all, the rest not sent", [out.map((r) => r.error), crm.calls.length <= 4], [["relay_refused", "relay_refused", "relay_refused"], true]);
  }
  eq("p2 status: relay_refused", await statusOfOutputs(memDb(), fakeCrm(() => RR).call, ACC, [{ generation_id: G1, media_index: 0 }]), { ok: false, error: "relay_refused" });
  eq("p2 status: another 502 stays ct_unreachable; 401 → ct_refused", [
    await statusOfOutputs(memDb(), fakeCrm(() => ({ status: 502, data: { ok: false, error: "x" } })).call, ACC, [{ generation_id: G1, media_index: 0 }]),
    await statusOfOutputs(memDb(), fakeCrm(() => ({ status: 401, data: null })).call, ACC, [{ generation_id: G1, media_index: 0 }]),
  ], [{ ok: false, error: "ct_unreachable" }, { ok: false, error: "ct_refused" }]);
  eq("p2 models: relay_refused; unreadable → ct_unreachable", [await ctModelsAnswer(fakeCrm(() => RR).call), await ctModelsAnswer(fakeCrm(() => "throw").call)], [{ ok: false, error: "relay_refused" }, { ok: false, error: "ct_unreachable" }]);
  eq("p2 setCtModel: relay_refused → 502", await setCtModel(memDb(), fakeCrm(() => RR).call, ACC, ISA, "Isa Rose"), { ok: false, status: 502, error: "relay_refused" });
  {
    const db = memDb();
    db.chars[0].agency_names = [];
    const out = await exportOutputs(db, fakeCrm(() => RR).call, ACC, [{ generation_id: G1, media_index: 0 }], { ownUrl: own });
    eq("p2 export: her model list refused by the relay → relay_refused (not model_not_found)", [out[0].error, out[0].models], ["relay_refused", undefined]);
  }
  eq("p2 the client reads the route's word", errorOfAnswer(502, { error: "relay_refused" }), "relay_refused");

  // 3. the CT's link
  const U = "https://ct.example.com/files/f1";
  eq("p3 ctOpenUrlOf: https only", [ctOpenUrlOf(U), ctOpenUrlOf(" " + U + " "), ctOpenUrlOf("http://ct.example.com/f"), ctOpenUrlOf("javascript:alert(1)"), ctOpenUrlOf("/files/f1"), ctOpenUrlOf("not a url"), ctOpenUrlOf(42), ctOpenUrlOf("https://" + "a".repeat(2000))], [U, U, undefined, undefined, undefined, undefined, undefined, undefined]);
  eq("p3 status: openUrl kept on done only, https only", statusResultsOf(["a", "b", "c"], { ok: true, items: { a: { state: "done", openUrl: U }, b: { state: "queued", openUrl: U }, c: { state: "done", openUrl: "data:text/html,x" } } }), [
    { labId: "a", ok: true, state: "done", openUrl: U },
    { labId: "b", ok: true, state: "queued" },
    { labId: "c", ok: true, state: "done" },
  ]);
  eq("p3 import: openUrl on an already done answer only", [
    importResultOf("x", 200, { ok: true, state: "done", already: true, openUrl: U }),
    importResultOf("x", 202, { ok: true, state: "queued", openUrl: U }),
    importResultOf("x", 200, { ok: true, state: "done", already: true, openUrl: "ftp://x/y" }),
  ], [{ labId: "x", ok: true, state: "done", already: true, openUrl: U }, { labId: "x", ok: true, state: "queued" }, { labId: "x", ok: true, state: "done", already: true }]);
  eq("p3 the bus: kept while done, gone once no longer done", [
    mergeCtState({ labId: "x", ok: true, state: "done", openUrl: U }, { labId: "x", ok: true, state: "done", model: "Isa" }),
    mergeCtState({ labId: "x", ok: true, state: "done", openUrl: U }, { labId: "x", ok: true, state: "queued" }),
    mergeCtState({ labId: "x", ok: true, state: "queued", openUrl: U }, { labId: "x", ok: true, state: "queued" }),
    mergeCtState({ labId: "x", ok: true, state: "done", openUrl: U }, { labId: "x", ok: true }),
  ], [{ labId: "x", ok: true, state: "done", openUrl: U, model: "Isa" }, { labId: "x", ok: true, state: "queued" }, { labId: "x", ok: true, state: "queued" }, { labId: "x", ok: true }]);
  const one = ctDetailsOf(ctMarkInfoOf([{ labId: "a", ok: true, state: "done", model: "Isa", by: "Adam", at: "2026-12-05T10:00:00Z", openUrl: U }])!, () => "5 Dec");
  eq("p3 the details: one done file with a link → the action", one.blocks.map((b) => b.openUrl), [U]);
  const old = ctDetailsOf(ctMarkInfoOf([{ labId: "a", ok: true, state: "done", model: "Isa", by: "Adam" }])!, () => "5 Dec");
  eq("p3 the details: no link (an older CT) → nothing new", old.blocks.map((b) => "openUrl" in b), [false]);
  const two = ctDetailsOf(ctMarkInfoOf([{ labId: "a", ok: true, state: "done", model: "Isa", openUrl: U }, { labId: "b", ok: true, state: "done", model: "Isa", openUrl: U + "2" }])!, () => "");
  eq("p3 the details: two files, two links → one block each, never folded", [two.files, two.blocks.map((b) => [b.head, b.openUrl])], [null, [["File 1 of 2", U], ["File 2 of 2", U + "2"]]]);
  eq("p3 the hint", [CT_UI_COPY.openInCt, CT_HINTS.openInCt.say], ["Open in the Content Tracker", "Opens this file in the agency's Content Tracker, in a new tab."]);
}

// ── (q) NE1 · Native Export before Content Tracker import ────────────────────────────────────────────────────
{
  // body validation
  const okNe = readExportBody({
    items: [{ generation_id: G1, media_index: 0 }],
    native_export: { enabled: true, country: "fr", city: "paris", device: "iphone17promax", platform: "original", advanced: false, selfOverlay: true, removeAudio: false },
  });
  eq("q1 readExportBody accepts valid native_export", "ok" in okNe && okNe.ok.native_export?.enabled === true && okNe.ok.native_export?.country === "fr" && okNe.ok.native_export?.city === "paris", true);
  const badCountry = readExportBody({ items: [{ generation_id: G1, media_index: 0 }], native_export: { enabled: true, country: "mars" } });
  eq("q1 unknown country rejected", "error" in badCountry, true);
  const badCity = readExportBody({ items: [{ generation_id: G1, media_index: 0 }], native_export: { enabled: true, country: "fr", city: "new-york" } });
  eq("q1 mismatched city for country rejected", "error" in badCity, true);

  // enqueue + persist per-character settings + skip items already in CT
  const db = memDb();
  const enqueued: { labId: string; country: string; city: string | null; modelChoice: unknown }[] = [];
  const crm = fakeCrm((b) => {
    if (b.action === "models") return { status: 200, data: { ok: true, models: ["Anna Lush", "Isa"] } };
    if (b.action === "status") return { status: 200, data: { ok: true, items: { [labIdOf(G3, 0)]: { state: "done", model: "Anna Lush" } } } };
    return { status: 202, data: { ok: true, state: "queued" } };
  });
  const neReq = { enabled: true, country: "fr" as const, city: "paris", device: "iphone17pro" as const, platform: "instagram-reel" as const, advanced: true, selfOverlay: false, removeAudio: false };
  const res = await exportOutputs(db, crm.call, ACC, [{ generation_id: G1, media_index: 0 }, { generation_id: G3, media_index: 0, character_id: ANNA }], {
    ownUrl: own,
    by: "Daniel",
    nativeExport: neReq,
    enqueueNativeExport: async (p) => {
      enqueued.push({ labId: p.labId, country: p.settings.country, city: p.settings.city, modelChoice: p.modelChoice });
      return { ok: true, runId: "run_test_1" };
    },
  });
  eq("q2 G1 enqueued for native export, G3 already done (not re-encoded)", [res[0].ok, res[0].state, res[0].model, res[1].already, res[1].state], [true, "queued", "Isa", true, "done"]);
  eq("q2 enqueue payload has resolved model & settings", enqueued, [{ labId: labIdOf(G1, 0), country: "fr", city: "paris", modelChoice: { model: "Isa" } }]);
  eq("q2 CRM import was NOT called directly when native export is on", crm.calls.filter((c) => c.body.action === "import").length, 0);

  // dry check returns saved per-character settings
  const dryRes = await exportOutputs(db, crm.call, ACC, [{ generation_id: G1, media_index: 0 }], { ownUrl: own, dry: true });
  eq("q3 dry check returns character's remembered native_export settings", [dryRes[0].nativeExport?.country, dryRes[0].nativeExport?.city, dryRes[0].nativeExport?.device, dryRes[0].nativeExport?.advanced], ["fr", "paris", "iphone17pro", true]);

  // statusOfOutputs merges pending Native Export state only for unseen labIds
  const pendingMap = new Map([
    [labIdOf(G1, 0), { labId: labIdOf(G1, 0), ok: true, state: "running" as const, model: "Isa" }],
    [labIdOf(G3, 0), { labId: labIdOf(G3, 0), ok: true, state: "failed" as const, error: "stale" }],
  ]);
  const st = await statusOfOutputs(db, crm.call, ACC, [{ generation_id: G1, media_index: 0 }, { generation_id: G3, media_index: 0 }], {
    pendingNativeStatus: async () => pendingMap,
  });
  eq("q4 status merges pending native state for unseen G1, keeps CRM done for G3", st.ok && st.items[0].state === "running" && st.items[1].state === "done", true);
}

// ── (r) CT9 · /o/<labId> opens one output from its Content Tracker card ──────────────────────────────────────────
{
  const RUN = "dd81aaaa-0000-4000-8000-000000000001";
  eq("r1 the link", `${LAB_ORIGIN}${openPathOf(labIdOf(G1, 2))}`, `https://www.ascensuslab.com/o/${G1}:2`);
  eq("r1 the id: raw, %3A, %3a, upper case", [readOpenLabId(`${G1}:2`), readOpenLabId(`${G1}%3A2`), readOpenLabId(`${G1.toUpperCase()}%3a0`)], [
    { generation_id: G1, media_index: 2 },
    { generation_id: G1, media_index: 2 },
    { generation_id: G1, media_index: 0 },
  ]);
  eq("r1 not an id → null (the standard not-found)", [readOpenLabId("b753"), readOpenLabId(`${G1}`), readOpenLabId(`${G1}:-1`), readOpenLabId(`${G1}%ZZ1`), readOpenLabId(`${G1}#0`), readOpenLabId(null), readOpenLabId(`${G1}:12345`)], [null, null, null, null, null, null, null]);
  eq("r2 the file: image_urls[index], none past the end or empty", [fileOfRow({ image_urls: [`${S}/a.png`, `${S}/b.png`] }, 1), fileOfRow({ image_urls: [`${S}/a.png`] }, 1), fileOfRow({ image_urls: null }, 0), fileOfRow({ image_urls: [""] }, 0)], [`${S}/b.png`, null, null, null]);
  const stamp = { workflow: { runId: RUN.toUpperCase(), stepId: "s1", key: "k" } };
  const slide = (idx: number) => ({ carousel: { id: "car-1", idx, of: 3, style: "now" } });
  eq("r3 where a row lives: its run (the runner's stamp), its Bulk batch, its carousel, else itself", [
    openWhereOf({ params: stamp, batch_id: null }),
    openWhereOf({ params: { workflow: { runId: RUN } }, batch_id: null }),
    openWhereOf({ params: {}, batch_id: G5 }),
    openWhereOf({ params: slide(2), batch_id: null }),
    openWhereOf({ params: { carousel: { id: "car-1" } }, batch_id: null }),
    openWhereOf({ params: null }),
  ], [{ kind: "run", runId: RUN }, { kind: "row" }, { kind: "batch", batchId: G5 }, { kind: "carousel", key: "car-1" }, { kind: "row" }, { kind: "row" }]);
  const runRow = (outputs: Record<string, unknown> | null, items: unknown = null): RunRowLite =>
    ({ id: RUN, status: "done", workflow_id: null, workflow_slug: "carousel", definition: { steps: [], outputs: [] }, inputs: {}, items, concurrency: 1, outputs, error: null, cost: null, params: {}, created_at: "2026-12-05T10:00:00Z", started_at: null, finished_at: null }) as unknown as RunRowLite;
  const set3 = buildModel(runRow({ images: [`${S}/p1.png`, `${S}/p2.png`, `${S}/p3.png`] }), [], []);
  eq("r4 a single run's picture set: the item page of the file (dd81/p-003 → /history/<run>/p-003)", [runOutputPathOf(set3, `${S}/p3.png`), runOutputPathOf(set3, `${S}/p1.png`)], [`/history/${RUN}/p-003`, `/history/${RUN}/p-001`]);
  eq("r4 clips → c-NNN", runOutputPathOf(buildModel(runRow({ clips: [`${S}/c1.mp4`, `${S}/c2.mp4`] }), [], []), `${S}/c2.mp4`), `/history/${RUN}/c-002`);
  eq("r4 one file, a file not among the outputs, a batch → the run page", [
    runOutputPathOf(buildModel(runRow({ video: `${S}/v.mp4` }), [], []), `${S}/v.mp4`),
    runOutputPathOf(set3, `${S}/elsewhere.png`),
    runOutputPathOf(buildModel(runRow(null, [{}, {}]), [], []), `${S}/p1.png`),
  ], [`/history/${RUN}`, `/history/${RUN}`, `/history/${RUN}`]);
  const bar = (id: string, at: string, urls: string[], params: Record<string, unknown> = {}, mode = "photo-editor"): OpenRow => ({ id, status: "completed", mode, model: "photo-editor", params, image_urls: urls, error: null, created_at: at });
  eq("r5 a single bar output (Photo retouch b753): the row opened in History's list", barOutputPathOf([bar(G2, "2026-12-05T10:00:00Z", [`${S}/r.png`])], `${S}/r.png`), `/history?run=${G2}`);
  const slides = [bar(G3, "2026-12-05T10:00:03Z", [`${S}/s2.png`], slide(2), "carousel"), bar(G4, "2026-12-05T10:00:05Z", [`${S}/s3.png`], slide(3), "carousel"), bar(G1, "2026-12-05T10:00:01Z", [`${S}/s1.png`], slide(1), "carousel")];
  eq("r5 a Studio carousel's slide: the entry (its first slide's id) + the lightbox on p-NNN", [barOutputPathOf(slides, `${S}/s3.png`), barOutputPathOf(slides, `${S}/s1.png`)], [`/history?run=${G1}&item=p-003`, `/history?run=${G1}&item=p-001`]);
  eq("r5 a file History does not show → the entry; nothing → null", [barOutputPathOf(slides, `${S}/gone.png`), barOutputPathOf([], `${S}/s1.png`)], [`/history?run=${G1}`, null]);
  eq("r6 an old Bulk batch's row → the batch in History's list", batchPathOf(G5), `/history?run=${G5}`);
}

// ── (s) CT10 · Native Export applied to a file already in the Content Tracker ──────────────────────────────────────
{
  const L1 = labIdOf(G1, 0);
  const L3 = labIdOf(G3, 0);
  // the parser: nativeExport (a boolean only) and replaceError kept
  eq("s1 status keeps nativeExport true / false, drops a non-boolean, keeps replaceError", statusResultsOf([L1, L3, "x:0", "y:0"], {
    ok: true,
    items: { [L1]: { state: "done", nativeExport: true }, [L3]: { state: "done", nativeExport: false, replaceError: "native_import_failed" }, "x:0": { state: "done", nativeExport: null }, "y:0": { state: "done", nativeExport: "yes" } },
  }), [
    { labId: L1, ok: true, state: "done", nativeExport: true },
    { labId: L3, ok: true, state: "done", nativeExport: false, replaceError: "native_import_failed" },
    { labId: "x:0", ok: true, state: "done" },
    { labId: "y:0", ok: true, state: "done" },
  ]);
  // the server's skip rule (the native path's pre-check)
  const st = (state: "queued" | "running" | "done" | "failed", nativeExport?: boolean | null) => ({ state, nativeExport });
  eq("s2 without replace: done / queued / running skipped, failed not (as before)", [st("done"), st("done", false), st("done", true), st("queued"), st("running"), st("failed")].map((r) => nativeSkipOf(r)), [true, true, true, true, true, false]);
  eq("s2 with replace: a done card not Native Export (false / unknown) goes; Native Export / moving still skipped", [st("done"), st("done", false), st("done", null), st("done", true), st("queued", false), st("running"), st("failed")].map((r) => nativeSkipOf(r, true)), [false, false, false, true, true, true, false]);
  // the body: replace only with Native Export on (a dry check ignores it)
  const NE = { enabled: true, country: "fr", city: "paris", device: "iphone17pro", platform: "original", advanced: false, selfOverlay: false, removeAudio: false };
  const it = [{ generation_id: G1, media_index: 0 }];
  const b1 = readExportBody({ items: it, native_export: NE, replace: true });
  const b2 = readExportBody({ items: it, replace: true });
  const b3 = readExportBody({ items: it, native_export: { ...NE, enabled: false }, replace: true });
  const b4 = readExportBody({ items: it, replace: true, dry: true });
  const b5 = readExportBody({ items: it, native_export: NE });
  eq("s3 body: replace with Native Export on → kept; without it → refused; a dry check → ignored; absent → absent", [
    "ok" in b1 && b1.ok.replace === true,
    "error" in b2,
    "error" in b3,
    "ok" in b4 && b4.ok.replace === undefined,
    "ok" in b5 && !("replace" in b5.ok),
  ], [true, true, true, true, true]);
  // exportOutputs: a done card not Native Export is enqueued only on a replace send
  const run = async (replace: boolean | undefined, items: Record<string, unknown>) => {
    const db = memDb();
    const enq: string[] = [];
    const crm = fakeCrm((b) => (b.action === "status" ? { status: 200, data: { ok: true, items } } : b.action === "models" ? { status: 200, data: { ok: true, models: ["Anna Lush", "Isa"] } } : { status: 202, data: { ok: true, state: "queued" } }));
    const res = await exportOutputs(db, crm.call, ACC, [{ generation_id: G1, media_index: 0 }, { generation_id: G3, media_index: 0, character_id: ANNA }], {
      ownUrl: own,
      nativeExport: { ...NE, country: "fr" as const, device: "iphone17pro" as const, platform: "original" as const },
      ...(replace !== undefined ? { replace } : {}),
      enqueueNativeExport: async (p) => {
        enq.push(p.labId);
        return { ok: true, runId: "run_s" };
      },
    });
    return { res: res.map((r) => [r.ok, r.state, !!r.already]), enq, imports: crm.calls.filter((c) => c.body.action === "import").length, body: crm.calls.find((c) => c.body.action === "status")?.body };
  };
  const doneNot = { [L1]: { state: "done", model: "Isa", nativeExport: false }, [L3]: { state: "done", model: "Anna Lush", nativeExport: true } };
  const r0 = await run(undefined, doneNot);
  eq("s4 no replace: both done → already, nothing enqueued (as before)", [r0.res, r0.enq], [[[true, "done", true], [true, "done", true]], []]);
  const r1 = await run(true, doneNot);
  eq("s4 replace: the card not Native Export enqueued (queued), the Native Export one already; no import from the Lab", [r1.res, r1.enq, r1.imports], [[[true, "queued", false], [true, "done", true]], [L1], 0]);
  eq("s4 replace: the status call's body is the same as without (nothing new sent to the CT)", JSON.stringify(r1.body) === JSON.stringify(r0.body), true);
  const r2 = await run(true, { [L1]: { state: "running", nativeExport: false }, [L3]: { state: "done" } });
  eq("s4 replace: running still skipped, an unknown (older) card goes", [r2.res, r2.enq], [[[true, "running", true], [true, "queued", false]], [L3]]);
  // statusOfOutputs: the worker's run on a done card not Native Export → nativePending (its state stays done)
  {
    const db = memDb();
    const crm = fakeCrm(() => ({ status: 200, data: { ok: true, items: { [L1]: { state: "done", model: "Isa", nativeExport: false }, [L3]: { state: "done", nativeExport: true } } } }));
    let asked: readonly string[] = [];
    const s = await statusOfOutputs(db, crm.call, ACC, [{ generation_id: G1, media_index: 0 }, { generation_id: G3, media_index: 0 }], {
      pendingNativeStatus: async (_a, ids) => {
        asked = ids;
        return new Map([
          [L1, { labId: L1, ok: true, state: "running" as const }],
          [L3, { labId: L3, ok: true, state: "queued" as const }],
        ]);
      },
    });
    eq("s5 status: only the done card not Native Export is looked up; it gets nativePending, its state stays done", [asked, s.ok && s.items.map((x) => [x.state, x.nativePending ?? null])], [[L1], [["done", "running"], ["done", null]]]);
  }
  eq("s5 nativePendingOf: queued / running / failed added; a card with replaceError or Native Export, or no run state → nothing", [
    nativePendingOf({ labId: L1, ok: true, state: "done" }, { state: "failed" })?.nativePending,
    nativePendingOf({ labId: L1, ok: true, state: "done", replaceError: "x" }, { state: "running" }),
    nativePendingOf({ labId: L1, ok: true, state: "done", nativeExport: true }, { state: "running" }),
    nativePendingOf({ labId: L1, ok: true, state: "queued" }, { state: "running" }),
    nativePendingOf({ labId: L1, ok: true, state: "done" }, { state: "done" }),
    nativePendingAsked(undefined),
  ], ["failed", null, null, null, null, false]);
  // the client: what a replace send counts
  eq("s6 ctReplaceable / ctReplacing", [
    ctReplaceable({ state: "done" }), ctReplaceable({ state: "done", nativeExport: false }), ctReplaceable({ state: "done", nativeExport: true }), ctReplaceable({ state: "queued" }), ctReplaceable(null),
    ctReplacing({ nativePending: "queued" }), ctReplacing({ nativePending: "running" }), ctReplacing({ nativePending: "failed" }), ctReplacing(undefined),
  ], [true, true, false, false, false, true, true, false, false]);
  eq("s6 the replace question: one card (its CT model), several, already Native Export, on its way", [
    ctReplaceAskOf([{ inCt: true, replaceable: true, name: "Isa" }]),
    ctReplaceAskOf([{ inCt: true, replaceable: true, name: "Isa" }, { inCt: true, replaceable: true }]),
    ctReplaceAskOf([{ inCt: true, replaceable: false }]),
    ctReplaceAskOf([{ inCt: true, replaceable: true, moving: true }, { inCt: true }]),
    ctReplaceAskOf([]),
  ], [
    { kind: "ask", ask: { title: "Apply Native Export?", body: "The file of this card in Isa's Content Tracker is replaced by the Native Export version. The card keeps its place and its marks.", send: "Apply Native Export" } },
    { kind: "ask", ask: { title: "Apply Native Export?", body: "The files of these 2 cards in the Content Tracker are replaced by their Native Export versions. The cards keep their place and their marks.", send: "Apply Native Export" } },
    { kind: "already" },
    { kind: "sending" },
    null,
  ]);
  eq("s6 without replace the question is CT4's: a done card is already there", ctConfirmOf([{ inCt: true }]), { kind: "already" });
  eq("s6 merge: a replace's progress / error are the newest answer's only; nothing else changes", [
    mergeCtState({ labId: L1, ok: true, state: "done", by: "Adam", nativePending: "running" }, { labId: L1, ok: true, state: "done", nativeExport: true }),
    mergeCtState({ labId: L1, ok: true, state: "done", replaceError: "x", nativeExport: false }, { labId: L1, ok: true, state: "done", nativePending: "queued" }),
    mergeCtState({ labId: L1, ok: true, state: "done", by: "Adam", nativeExport: false }, { labId: L1, ok: true, state: "done", model: "Isa" }),
  ], [
    { labId: L1, ok: true, state: "done", by: "Adam", nativeExport: true },
    { labId: L1, ok: true, state: "done", nativeExport: false, nativePending: "queued" },
    { labId: L1, ok: true, state: "done", by: "Adam", nativeExport: false, model: "Isa" },
  ]);
  // the watch's verdict on a replace
  const R = (x: Partial<CtStatusItemResultT>) => ({ labId: L1, ok: true, ...x });
  eq("s7 replace verdict: moving / re-exporting wait; Native Export → ok; replaceError / worker failed / gone / failed → failed; nothing moving → failed after the grace", [
    replaceOutcomeOf(R({ state: "queued" }), 5),
    replaceOutcomeOf(R({ state: "running" }), 5),
    replaceOutcomeOf(R({ state: "done", nativePending: "running" }), 5),
    replaceOutcomeOf(R({ state: "done", nativeExport: true }), 0),
    replaceOutcomeOf(R({ state: "done", nativeExport: false, replaceError: "x" }), 0),
    replaceOutcomeOf(R({ state: "done", nativePending: "failed" }), 0),
    replaceOutcomeOf(R({}), 0),
    replaceOutcomeOf(R({ state: "failed" }), 0),
    replaceOutcomeOf(R({ state: "done", nativeExport: false }), CT_REPLACE_GRACE - 1),
    replaceOutcomeOf(R({ state: "done", nativeExport: false }), CT_REPLACE_GRACE),
  ], ["wait", "wait", "wait", "ok", "failed", "failed", "failed", "failed", "wait", "failed"]);
  eq("s7 the toasts' words", [CT_UI_COPY.applied, CT_UI_COPY.applyFailed], ["Native Export applied — the Content Tracker card now has the new file.", "Couldn't apply Native Export. The card is unchanged."]);
  // the page's button
  const V = (status: Partial<CtStatusItemResultT> | null, o: { ready?: boolean; connected?: boolean; loaded?: boolean; busy?: boolean } = {}) => {
    const v = ctApplyViewOf({ ready: o.ready ?? true, connected: o.connected ?? true, loaded: o.loaded ?? true, busy: o.busy ?? false, status: status ? R(status) : null });
    return [v.kind, v.label, v.disabled, v.hint?.say ?? null];
  };
  eq("s8 the page's button by state", [
    V(null, { ready: false }),
    V(null, { connected: false }),
    V(null, { loaded: false }),
    V(null),
    V({ state: "failed" }),
    V({ state: "done", nativeExport: false }),
    V({ state: "done" }),
    V({ state: "done", nativeExport: true }),
    V({ state: "queued" }),
    V({ state: "done", nativePending: "running" }),
    V({ state: "done" }, { busy: true }),
  ], [
    ["loading", "Checking the Content Tracker…", true, null],
    ["offline", "Connect your CRM account in Settings › Trend Hub to use the Content Tracker.", true, null],
    ["loading", "Checking the Content Tracker…", true, null],
    ["send", "Send to Content Tracker", false, CT_HINTS.sendOne.say],
    ["send", "Send to Content Tracker", false, CT_HINTS.sendOne.say],
    ["apply", "Apply Native Export", false, "Re-exports this file with Native Export and replaces the file of its Content Tracker card."],
    ["apply", "Apply Native Export", false, "Re-exports this file with Native Export and replaces the file of its Content Tracker card."],
    ["applied", "Already exported with Native Export.", true, null],
    ["moving", "Working…", true, null],
    ["moving", "Working…", true, null],
    ["moving", "Working…", true, null],
  ]);
  eq("s8 the Native Export line", [ctNativeLineOf({ state: "done", nativeExport: true }), ctNativeLineOf({ state: "done", nativeExport: false }), ctNativeLineOf({ state: "done" }), ctNativeLineOf({ state: "queued" }), ctNativeLineOf(null)], ["Applied", "Not applied", "Unknown", null, null]);
  // the route's query switch
  eq("s9 ?ne=1 → the page; anything else → the redirect (CT9)", [openModeOf({ ne: "1" }), openModeOf({ ne: ["1", "0"] }), openModeOf({ ne: "0" }), openModeOf({ ne: "true" }), openModeOf({}), openModeOf(undefined), openModeOf({ other: "1" })], ["apply", "apply", "open", "open", "open", "open", "open"]);
  eq("s9 the CT card's link", `${LAB_ORIGIN}${applyPathOf(L1)}`, `https://www.ascensuslab.com/o/${G1}:0?ne=1`);
}

// ── (t) CT11 · the card's file name in the Content Tracker ─────────────────────────────────────────────────────────
{
  const L1 = labIdOf(G1, 0);
  const long = "IMG_" + "9".repeat(200);
  eq("t1 status keeps the CT's name (trimmed, ≤ 180), drops it absent / empty / non-string", statusResultsOf([L1, "a:0", "b:0", "c:0", "d:0", "e:0"], {
    ok: true,
    items: { [L1]: { state: "done", name: "  IMG_4821.jpeg " }, "a:0": { state: "done" }, "b:0": { state: "done", name: "   " }, "c:0": { state: "done", name: 42 }, "d:0": { state: "done", name: { x: 1 } }, "e:0": { state: "done", name: long } },
  }), [
    { labId: L1, ok: true, state: "done", name: "IMG_4821.jpeg" },
    { labId: "a:0", ok: true, state: "done" },
    { labId: "b:0", ok: true, state: "done" },
    { labId: "c:0", ok: true, state: "done" },
    { labId: "d:0", ok: true, state: "done" },
    { labId: "e:0", ok: true, state: "done", name: long.slice(0, 180) },
  ]);
  eq("t2 the merge keeps the newer name (and an older one when the newer answer has none)", [
    mergeCtState({ labId: L1, ok: true, state: "done", name: "lab-20261204-a.jpg" }, { labId: L1, ok: true, state: "done", name: "IMG_4821.jpeg" }).name,
    mergeCtState({ labId: L1, ok: true, state: "done", name: "IMG_4821.jpeg" }, { labId: L1, ok: true, state: "done" }).name,
    mergeCtState(undefined, { labId: L1, ok: true, state: "done", name: "IMG_4821.jpeg" }).name,
  ], ["IMG_4821.jpeg", "IMG_4821.jpeg", "IMG_4821.jpeg"]);
  eq("t3 the page's title: the CT's name when given, else the Lab's", [
    ctApplyNameOf({ name: "IMG_4821.jpeg" }, "lab-20261204-a.jpg"),
    ctApplyNameOf({}, "lab-20261204-a.jpg"),
    ctApplyNameOf(null, "lab-20261204-a.jpg"),
    ctApplyNameOf(undefined, "lab-20261204-a.jpg"),
  ], ["IMG_4821.jpeg", "lab-20261204-a.jpg", "lab-20261204-a.jpg", "lab-20261204-a.jpg"]);
}

// ── (u) NE3 · every failed export reported once ─────────────────────────────────────────────────────────────────
{
  const long = "x".repeat(400);
  eq("u1 the report's body: action/event, reason ≤ 300, empty optionals left out", [
    reportBodyOf({ labId: "a:0", reason: long, runId: "run_1", kind: "video", model: "Isa", by: "Adam" }),
    reportBodyOf({ labId: "a:0", reason: "  boom  ", model: "" }),
  ], [
    { action: "report", event: "export_failed", labId: "a:0", reason: "x".repeat(300), runId: "run_1", kind: "video", model: "Isa", by: "Adam" },
    { action: "report", event: "export_failed", labId: "a:0", reason: "boom" },
  ]);
  eq("u2 reported sync errors = the real failures only", [...CT_REPORTED_ERRORS].sort(), ["bad_request", "bad_url", "ct_error", "ct_refused", "ct_unreachable", "lab_error", "relay_refused"]);
  eq("u2 a user-side refusal, a question or a success is never reported", [
    syncReportOf({ labId: "a:0", ok: false }),
    syncReportOf({ labId: "a:0", ok: false, error: "model_not_found" }),
    syncReportOf({ labId: "a:0", ok: false, error: "character_ambiguous" }),
    syncReportOf({ labId: "a:0", ok: true }),
  ], [null, null, null, null]);
  eq("u2 a real failure → the Lab's words as the reason", syncReportOf({ labId: "a:0", ok: false, error: "ct_unreachable" }, { kind: "image", model: "Isa", by: "Adam" }), { labId: "a:0", reason: CT_ERROR_WORDS.ct_unreachable, kind: "image", model: "Isa", by: "Adam" });

  // the send: counts, a refusal (the CRM before it ships the action: 400) goes on, no answer stops
  const rs: CtFailureReport[] = ["a:0", "b:0", "c:0"].map((labId) => ({ labId, reason: "r" }));
  const okCrm = fakeCrm((b) => (b.labId === "b:0" ? { status: 200, data: { ok: true, alerted: false } } : { status: 200, data: { ok: true, alerted: true } }));
  eq("u3 sent + alerted counted, one call per report", [await sendCtFailureReports(okCrm.call, rs), okCrm.calls.map((c) => c.body.labId)], [{ sent: 3, alerted: 2, refused: 0, unreachable: 0 }, ["a:0", "b:0", "c:0"]]);
  const oldCrm = fakeCrm(() => ({ status: 400, data: { ok: false, error: "bad_request" } }));
  eq("u3 the CRM without the action (400): refused, never thrown", await sendCtFailureReports(oldCrm.call, rs), { sent: 0, alerted: 0, refused: 3, unreachable: 0 });
  const downCrm = fakeCrm(() => "throw");
  eq("u3 no answer: the rest are not tried", [await sendCtFailureReports(downCrm.call, rs), downCrm.calls.length], [{ sent: 0, alerted: 0, refused: 0, unreachable: 3 }, 1]);
  eq("u3 a caller that throws is no answer either", await sendCtFailureReports(async () => { throw new Error("x"); }, rs.slice(0, 1)), { sent: 0, alerted: 0, refused: 0, unreachable: 1 });

  // exportOutputs → onFailed: the real failures with their kind/model, once, never on a dry check
  const got: CtFailureReport[][] = [];
  const crm = fakeCrm((b) => (b.action === "import" ? { status: 502, data: { ok: false, error: "ct_unreachable" } } : { status: 200, data: { ok: true, models: ["Anna Lush", "Isa"] } }));
  const out = await exportOutputs(memDb(), crm.call, ACC, [
    { generation_id: G1, media_index: 0 },
    { generation_id: G2, media_index: 0 },
    { generation_id: G3, media_index: 0, character_id: ANNA },
    { generation_id: G5, media_index: 0 },
  ], { by: "Adam", ownUrl: own, onFailed: (r) => got.push(r) });
  eq("u4 the send's answer is unchanged", out.map((r) => r.error ?? r.reason), ["ct_unreachable", "saved_without_model", "ct_unreachable", "bad_url"]);
  eq("u4 one onFailed call: the real failures (not the unsaved one), the Lab's words, kind, her model when chosen", got, [[
    { labId: `${G1}:0`, reason: CT_ERROR_WORDS.ct_unreachable, kind: "image", by: "Adam" },
    { labId: `${G3}:0`, reason: CT_ERROR_WORDS.ct_unreachable, kind: "image", model: "Anna Lush", by: "Adam" },
    { labId: `${G5}:0`, reason: CT_ERROR_WORDS.bad_url, kind: "image", by: "Adam" },
  ]]);
  const dryGot: unknown[] = [];
  await exportOutputs(memDb(), crm.call, ACC, [{ generation_id: G5, media_index: 0 }], { ownUrl: own, dry: true, onFailed: (r) => dryGot.push(r) });
  const fineGot: unknown[] = [];
  const fine = fakeCrm(() => ({ status: 202, data: { ok: true, state: "queued", model: "Isa" } }));
  await exportOutputs(memDb(), fine.call, ACC, [{ generation_id: G1, media_index: 0 }, { generation_id: G2, media_index: 0 }], { ownUrl: own, onFailed: (r) => fineGot.push(r) });
  eq("u4 a dry check never reports; nothing failed → no call", [dryGot.length, fineGot.length], [0, 0]);
  const thrower = await exportOutputs(memDb(), crm.call, ACC, [{ generation_id: G5, media_index: 0 }], { ownUrl: own, onFailed: () => { throw new Error("x"); } });
  eq("u4 an onFailed that throws changes nothing", thrower[0].error, "bad_url");
  const neGot: CtFailureReport[][] = [];
  const neCrm = fakeCrm((b) => (b.action === "status" ? { status: 200, data: { ok: true, items: {} } } : { status: 200, data: { ok: true, models: ["Anna Lush", "Isa"] } }));
  await exportOutputs(memDb(), neCrm.call, ACC, [{ generation_id: G1, media_index: 0 }], {
    ownUrl: own,
    by: "Adam",
    nativeExport: { enabled: true, country: "fr", city: "paris", device: "iphone17pro", platform: "original", advanced: false, selfOverlay: false, removeAudio: false },
    enqueueNativeExport: async () => ({ ok: false, error: "worker_not_configured" }),
    onFailed: (r) => neGot.push(r),
  });
  eq("u4 a Native Export that could not be enqueued (lab_error) is reported, with her resolved model", neGot, [[{ labId: `${G1}:0`, reason: CT_ERROR_WORDS.lab_error, kind: "image", model: "Isa", by: "Adam" }]]);

  // the sweep's windows: consecutive schedule runs → windows that follow one another, lagged
  const t0 = new Date("2026-12-06T10:00:00Z");
  const t1 = new Date(t0.getTime() + CT_FAILURE_SWEEP_EVERY_MS);
  const t2 = new Date(t1.getTime() + CT_FAILURE_SWEEP_EVERY_MS);
  const w1 = failureSweepWindowOf(t1, t0);
  const w2 = failureSweepWindowOf(t2, t1);
  eq("u5 windows follow one another (w1.to = w2.from), lagged by 2 min", [w1.to.getTime() === w2.from.getTime(), t1.getTime() - w1.to.getTime(), CT_FAILURE_SWEEP_LAG_MS], [true, 120_000, 120_000]);
  eq("u5 the first run (no lastTimestamp) looks back one period; a paused schedule never more than 24 h", [
    failureSweepWindowOf(t1).from.getTime() === w1.from.getTime(),
    failureSweepWindowOf(t1, new Date(t1.getTime() - 7 * 86_400_000)).from.getTime() === w1.to.getTime() - 86_400_000,
  ], [true, true]);
  eq("u5 final failed statuses (an OOM attempt retried is not one)", [...CT_NATIVE_FINAL_FAILED], ["FAILED", "CRASHED", "SYSTEM_FAILURE", "TIMED_OUT"]);

  const at = (base: Date, s: number) => new Date(base.getTime() - CT_FAILURE_SWEEP_LAG_MS - s * 1000).toISOString();
  const runs: CtSweepRun[] = [
    // inside w2 (finished 60 s before w2.to)
    { id: "run_oom", status: "CRASHED", tags: ["ct_ne_acc", `ct_lab:${G1}:0`], metadata: { labId: `${G1}:0`, model: "Isa", kind: "video", by: "Adam" }, finishedAt: at(t2, 60) },
    { id: "run_meta", status: "FAILED", tags: [`ct_lab:${G2}:0`], metadata: { error: "Content Tracker refused import (ct_error).", kind: "image" }, finishedAt: at(t2, 200) },
    { id: "run_slow", status: "TIMED_OUT", tags: [], metadata: { labId: `${G3}:0` }, finishedAt: at(t2, 10) },
    // inside w1 only
    { id: "run_old", status: "FAILED", tags: [`ct_lab:${G4}:0`], metadata: {}, finishedAt: at(t1, 30) },
    // finished after w2.to (the next window's), not final, no labId
    { id: "run_late", status: "FAILED", tags: [`ct_lab:${G5}:0`], metadata: {}, finishedAt: new Date(t2.getTime() - 30_000).toISOString() },
    { id: "run_ok", status: "COMPLETED", tags: [`ct_lab:${G5}:1`], metadata: {}, finishedAt: at(t2, 5) },
    { id: "run_nolab", status: "FAILED", tags: [], metadata: {}, finishedAt: at(t2, 5) },
  ];
  const runErrors: Record<string, { name?: string; message?: string }> = {
    run_oom: { name: "TASK_PROCESS_OOM_KILLED", message: "Your run was terminated due to exceeding the machine's memory limit." },
    run_slow: { message: "Run exceeded maximum compute time (maxDuration) of 1800 seconds" },
  };
  const asked: string[] = [];
  const sent: CtFailureReport[][] = [];
  const lists: { from: Date; to: Date }[] = [];
  const deps = {
    list: (q: { from: Date; to: Date; statuses: readonly string[] }) => {
      lists.push({ from: q.from, to: q.to });
      // a page may repeat a run: the sweep reports it once
      return (async function* () {
        for (const r of [...runs, runs[0]]) yield r;
      })();
    },
    runError: async (id: string) => {
      asked.push(id);
      return runErrors[id] ?? null;
    },
    send: async (r: readonly CtFailureReport[]) => {
      sent.push([...r]);
      return { sent: r.length, alerted: r.length, refused: 0, unreachable: 0 };
    },
  };
  const s2 = await sweepCtNativeFailures(w2, deps);
  eq("u6 w2: the failed runs that finished inside it, once each (a repeated page, a later one, a success, no labId: left out)", s2.reports.map((r) => r.runId), ["run_oom", "run_meta", "run_slow"]);
  eq("u6 the reasons are the Lab's own (killed for memory, the task's error, too long)", s2.reports.map((r) => r.reason), [
    nativeFailureText("CRASHED", undefined, runErrors.run_oom),
    "Content Tracker refused import (ct_error).",
    nativeFailureText("TIMED_OUT", undefined, runErrors.run_slow),
  ]);
  eq("u6 an OOM-killed run's report", s2.reports[0], { labId: `${G1}:0`, reason: "Native export ran out of memory on the worker. Try again; if it keeps failing, the video may be too long or too large.", runId: "run_oom", kind: "video", model: "Isa", by: "Adam" });
  eq("u6 the run's own error is read only when the task wrote none; one send per sweep", [asked.includes("run_meta"), asked.includes("run_oom"), sent.length], [false, true, 1]);
  eq("u6 runs listed from 4 h before the window (created long before they failed)", lists[0].to.getTime() === w2.to.getTime() && w2.from.getTime() - lists[0].from.getTime() === 4 * 3_600_000, true);
  const s1 = await sweepCtNativeFailures(w1, deps);
  const s3 = await sweepCtNativeFailures(failureSweepWindowOf(new Date(t2.getTime() + CT_FAILURE_SWEEP_EVERY_MS), t2), deps);
  const all = [...s1.reports, ...s2.reports, ...s3.reports].map((r) => r.runId);
  eq("u6 three consecutive sweeps: every failed run reported exactly once", [all.sort(), new Set(all).size === all.length], [["run_late", "run_meta", "run_old", "run_oom", "run_slow"], true]);
  const broken = await sweepCtNativeFailures(w2, { ...deps, list: () => (async function* () { throw new Error("503"); })() });
  eq("u6 a list that fails: no throw, nothing read (the task retries that attempt)", [broken.read, broken.reports.length, broken.error], [0, 0, "503"]);
  eq("u6 nativeRunReportOf: labId from metadata when there is no ct_lab tag", nativeRunReportOf({ id: "r", status: "FAILED", metadata: { labId: "ABC:0", error: "x" } }, null)?.labId, "abc:0");

  // the wiring: the scheduled task, the route's after(), the enqueue's metadata
  const taskSrc = await fsU.readFile(new URL("../src/trigger/ctNativeExportFailures.ts", import.meta.url), "utf8");
  // OP5b (NE-4): the schedule is paused — the task stays exported with its 5-minute cron kept as a constant, but declares none
  eq("u7 the sweep is a scheduled task, exported, that reads lastTimestamp; OP5b: no declared cron (paused), the 5-minute cron kept as CT_FAILURE_SWEEP_CRON", [/export const ctNativeExportFailures = schedules\.task\(/.test(taskSrc), /^\s*cron:/m.test(taskSrc), /export const CT_FAILURE_SWEEP_CRON = "\*\/5 \* \* \* \*"/.test(taskSrc), taskSrc.includes("payload.lastTimestamp")], [true, false, true, true]);
  const routeSrc = await fsU.readFile(new URL("../src/lib/ctExport/route.ts", import.meta.url), "utf8");
  eq("u7 the send reports after its answer (after()), never on the dry check", [routeSrc.includes("after(() => sendCtFailureReports("), routeSrc.includes("onFailed: report"), routeSrc.includes("!isDry")], [true, true, true]);
  const dispSrc = await fsU.readFile(new URL("../src/lib/ctExport/nativeDispatch.ts", import.meta.url), "utf8");
  eq("u7 a run's metadata carries the report's kind and by", [dispSrc.includes("kind: payload.kind,"), dispSrc.includes("...(payload.by ? { by: payload.by } : {}),")], [true, true]);
}

// ── (v) OP5b (NE-1 / CT-3): a Native Export send is idempotent — the trigger stubbed as Trigger.dev v4 behaves ──
{
  const { makeEnqueueCtNativeExport, nativeExportKeyOf, CT_NATIVE_IDEMPOTENCY_TTL } = await import("@/lib/ctExport/nativeDispatch");
  const NOW = Date.parse("2026-12-07T20:00:00Z");
  // a fake Trigger.dev: one run per key; a FAILED run frees its key (the docs); CANCELED / COMPLETED keep it until reset
  const fakeTrigger = () => {
    const keys = new Map<string, string>();
    const status = new Map<string, string>();
    const finished = new Map<string, number>();
    const calls: { key: string; ttl: unknown; cached: boolean }[] = [];
    let n = 0;
    let statusThrows = false;
    const deps = {
      ready: () => true,
      trigger: async (_t: string, _p: unknown, o: Record<string, unknown> & { key: string }) => {
        const held = keys.get(o.key);
        if (held && status.get(held) !== "FAILED") {
          calls.push({ key: o.key, ttl: o.idempotencyKeyTTL, cached: true });
          return { id: held, isCached: true };
        }
        const id = `run_${++n}`;
        keys.set(o.key, id);
        status.set(id, "QUEUED");
        calls.push({ key: o.key, ttl: o.idempotencyKeyTTL, cached: false });
        return { id, isCached: false };
      },
      status: async (id: string) => {
        if (statusThrows) throw new Error("api down");
        return { status: status.get(id) ?? "", finishedAt: finished.get(id) ?? null };
      },
      now: () => NOW,
      reset: async (_t: string, key: string) => void keys.delete(key),
    };
    return { deps, calls, status, finished, runs: () => n, setStatusThrows: (v: boolean) => void (statusThrows = v) };
  };
  const settings = { country: "fr" as const, city: "paris", device: "iphone17pro" as const, platform: "instagram-reel" as const, advanced: false, selfOverlay: true, removeAudio: false };
  const payload = { accountId: ACC, labId: `${G1}:0`, sourceUrl: "https://storage.test/a.mp4", kind: "video" as const, modelChoice: { model: "Isa" }, by: "Adam", settings };

  const f = fakeTrigger();
  const enq = makeEnqueueCtNativeExport(f.deps);
  const a = await enq(payload);
  const b = await enq(payload);
  eq("v1 same file + same settings twice → ONE run; the second answered as that run (reused), never an error", [a, b, f.runs(), f.calls.map((c) => c.ttl)], [{ ok: true, runId: "run_1" }, { ok: true, runId: "run_1", reused: true }, 1, [CT_NATIVE_IDEMPOTENCY_TTL, CT_NATIVE_IDEMPOTENCY_TTL]]);
  const c = await enq({ ...payload, settings: { ...settings, city: "lyon" } });
  const d = await enq({ ...payload, by: "Mia", modelChoice: { model: "Isa" } });
  eq("v2 other settings → a new run; another person sending the same file + settings → the same run", [c.ok && c.runId, d.ok && d.runId, f.runs()], ["run_2", "run_1", 2]);
  const e = await enq(payload, { replace: true });
  eq("v3 a replace (CT10) → a new run", [e.ok && e.runId, f.runs()], ["run_3", 3]);
  f.status.set("run_1", "FAILED");
  const g = await enq(payload);
  eq("v4 after a FAILED run, Retry makes a new run (Trigger.dev frees the key)", [g, f.runs()], [{ ok: true, runId: "run_4" }, 4]);
  f.status.set("run_4", "CANCELED");
  const h = await enq(payload);
  f.status.set("run_5", "CRASHED");
  const i = await enq(payload);
  eq("v5 after a CANCELED or CRASHED run (key kept), the key is reset and ONE new run made", [h, i, f.runs()], [{ ok: true, runId: "run_5" }, { ok: true, runId: "run_6" }, 6]);
  f.status.set("run_6", "EXECUTING");
  f.setStatusThrows(true);
  const j = await enq(payload);
  f.setStatusThrows(false);
  eq("v6a a hit whose status cannot be read is reused (fails toward not spending)", [j, f.runs()], [{ ok: true, runId: "run_6", reused: true }, 6]);
  f.status.set("run_6", "COMPLETED");
  f.finished.set("run_6", NOW - 20_000);
  const k1 = await enq(payload, { crmAnswered: true });
  eq("v6b a COMPLETED run that finished under a minute ago (the CRM read just before its import) → reused", [k1, f.runs()], [{ ok: true, runId: "run_6", reused: true }, 6]);
  f.finished.set("run_6", NOW - 10 * 60_000);
  const k2 = await enq(payload, { crmAnswered: false });
  eq("v6c a COMPLETED run when the CRM pre-check got no answer → reused (never re-encode what the CRM may hold)", [k2, f.runs()], [{ ok: true, runId: "run_6", reused: true }, 6]);
  const k3 = await enq(payload, { crmAnswered: true });
  eq("v6d a COMPLETED run older than a minute, the CRM asked and holding no live copy (Retry after a CRM failure) → key reset, ONE new run, never a false « queued »", [k3, f.runs()], [{ ok: true, runId: "run_7" }, 7]);
  eq("v7 the key: labId (any case) + the file's settings + replace; the model and the person are not in it", [nativeExportKeyOf(payload) === nativeExportKeyOf({ ...payload, labId: payload.labId.toUpperCase() }), nativeExportKeyOf(payload) === nativeExportKeyOf({ ...payload, settings: { ...settings, removeAudio: true } }), nativeExportKeyOf(payload) === nativeExportKeyOf(payload, true), nativeExportKeyOf(payload).startsWith(`ct-ne:${G1}:0:`)], [true, false, false, true]);
  const off = makeEnqueueCtNativeExport({ ...f.deps, ready: () => false });
  const throwing = makeEnqueueCtNativeExport({ ...f.deps, trigger: async () => { throw new Error("429"); } });
  eq("v8 no worker → worker_not_configured; a trigger that throws → { ok: false } (never throws)", [await off(payload), await throwing(payload)], [{ ok: false, error: "worker_not_configured" }, { ok: false, error: "429" }]);

  // the send passes its replace flag to the enqueue, and a reused run is answered `queued`
  const db = memDb();
  const crm = fakeCrm((x) => (x.action === "status" ? { status: 200, data: { ok: true, items: {} } } : { status: 200, data: { ok: true, models: ["Isa"] } }));
  const seen: unknown[] = [];
  const f2 = fakeTrigger();
  const enq2 = makeEnqueueCtNativeExport(f2.deps);
  const neReq = { enabled: true, ...settings };
  const send = (replace: boolean) => exportOutputs(db, crm.call, ACC, [{ generation_id: G1, media_index: 0 }], { ownUrl: own, by: "Adam", nativeExport: neReq, ...(replace ? { replace: true } : {}), enqueueNativeExport: async (p, o) => (seen.push(o ?? null), enq2(p, o)) });
  const s1 = await send(false);
  const s2 = await send(false);
  await send(true);
  eq("v9 two sends of one file → one run, both answered queued; the replace flag and whether the CRM answered reach the enqueue", [s1.map((r) => [r.ok, r.state]), s2.map((r) => [r.ok, r.state]), f2.runs(), seen], [[[true, "queued"]], [[true, "queued"]], 2, [{ crmAnswered: true }, { crmAnswered: true }, { replace: true, crmAnswered: true }]]);
}

// ── (w) OP5b (CT-2, the browser half): one poller, nothing in a hidden tab, the same map when nothing changed ──
{
  const { mergedCtStates, watchSent, watchQuiet, spendCtWatchForTest } = await import("@/components/ctExport/useCtStatus");
  const { setCtTransport } = await import("@/components/ctExport/api");
  type St = Parameters<typeof mergedCtStates>[1][number];
  const st = (x: object) => x as St;
  const m0: ReadonlyMap<string, St> = new Map([["a:0", st({ labId: "a:0", ok: true, state: "done", model: "Isa" })]]);
  const same = mergedCtStates(m0, [st({ labId: "a:0", ok: true, state: "done", model: "Isa" })]);
  const moved = mergedCtStates(m0, [st({ labId: "a:0", ok: true, state: "failed", error: "x" })]);
  const skipped = mergedCtStates(m0, [st({ labId: "b:0", ok: true, state: "queued" })], () => false);
  eq("w1 the same answer → the SAME map (no tile re-renders); a change → a new map; a file the map does not take → the same map", [same === m0, moved === m0, moved.get("a:0")?.state, skipped === m0], [true, false, "failed", true]);

  // the module watch under a fake browser: a hidden tab polls nothing until it comes back; a quiet file is never toasted
  const listeners: Record<string, (() => void)[]> = {};
  const toasts: unknown[] = [];
  const g = globalThis as unknown as Record<string, unknown>;
  const doc = { visibilityState: "hidden", addEventListener: (k: string, f: () => void) => void (listeners[k] ??= []).push(f), removeEventListener: (k: string, f: () => void) => void (listeners[k] = (listeners[k] ?? []).filter((x) => x !== f)) };
  const win = { addEventListener: (k: string, f: () => void) => void (listeners["w:" + k] ??= []).push(f), removeEventListener: () => {}, dispatchEvent: (e: { detail: unknown }) => void toasts.push(e.detail) };
  const had = { document: g.document, window: g.window, CustomEvent: g.CustomEvent };
  g.document = doc;
  g.window = win;
  g.CustomEvent = class { detail: unknown; constructor(_t: string, o: { detail: unknown }) { this.detail = o.detail; } };
  const asked: string[][] = [];
  let answer: (ids: string[]) => unknown[] = (ids) => ids.map((labId) => ({ labId, ok: true, state: "queued" }));
  setCtTransport(async (_p, init) => {
    const ids = ((init.body as { items: { generation_id: string; media_index: number }[] }).items ?? []).map((t) => `${t.generation_id}:${t.media_index}`);
    asked.push(ids);
    return { status: 200, data: { items: answer(ids) } };
  });
  const T = (n: number) => ({ generation_id: `g${n}`, media_index: 0 });
  try {
    watchSent([T(1)], () => {});
    await new Promise((r) => setTimeout(r, 4400));
    const whileHidden = asked.length;
    doc.visibilityState = "visible";
    for (const f of listeners.visibilitychange ?? []) f();
    await new Promise((r) => setTimeout(r, 50));
    eq("w2 a hidden tab: no poll in 4.4 s (main polled at 4 s); the tab back → one poll at once", [whileHidden, asked.length], [0, 1]);
    answer = (ids) => ids.map((labId) => ({ labId, ok: true, state: labId === "g2:0" ? "done" : "queued", model: "Isa" }));
    watchQuiet([T(2), T(1)]);
    await new Promise((r) => setTimeout(r, 4400));
    eq("w3 one poller: the quiet file rides the same poll as the sent one; it settles with NO toast; the sent one stays watched", [asked.at(-1)?.slice().sort(), toasts.length], [["g1:0", "g2:0"], 0]);
    answer = (ids) => ids.map((labId) => ({ labId, ok: true, state: "done", model: "Isa" }));
    await new Promise((r) => setTimeout(r, 4400));
    eq("w4 the sent file settles → its toast (one), and the next poll asks only what is left", [toasts.length, asked.at(-1)], [1, ["g1:0"]]);
    // the budget spent (≈ 22 min): the watch ends; a tab return hands the still-moving file over again → one poll at once
    answer = (ids) => ids.map((labId) => ({ labId, ok: true, state: "queued" }));
    watchQuiet([T(3)]);
    spendCtWatchForTest();
    const atEnd = asked.length;
    await new Promise((r) => setTimeout(r, 4400));
    const afterEnd = asked.length;
    watchQuiet([T(3)], { now: true });
    await new Promise((r) => setTimeout(r, 50));
    watchQuiet([T(3)], { now: true }); // the same return's second event (focus + visible): already watched, no poll
    await new Promise((r) => setTimeout(r, 50));
    eq("w6 budget spent → no poll; the tab back → the moving file handed over again, ONE poll at once", [afterEnd - atEnd, asked.length - afterEnd, asked.at(-1)], [0, 1, ["g3:0"]]);
  } finally {
    setCtTransport(null);
    doc.visibilityState = "hidden"; // the watch stops scheduling
    g.document = had.document;
    g.window = had.window;
    g.CustomEvent = had.CustomEvent;
  }
  const hookSrc = await fsU.readFile(new URL("../src/components/ctExport/useCtStatus.ts", import.meta.url), "utf8");
  const hook = hookSrc.slice(hookSrc.indexOf("export function useCtStatus("), hookSrc.indexOf("// ── the send's watch"));
  eq("w5 useCtStatus has no timer of its own (it hands moving files to the watch and listens; a tab return hands them again)", [/setTimeout|setInterval/.test(hook), /watchQuiet\(/.test(hook), /onBack\(\(\) => hand\(true\)\)/.test(hook)], [false, true, true]);
}

// ── (x) CTM2: the lightbox's button wears the set bar's mark ──
{
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { CtSendButton } = await import("@/components/ctExport/CtMark");
  const { MARK_PATH } = await import("@/components/shell/BrandMark");
  const draw = (p: Partial<Parameters<typeof CtSendButton>[0]>) => renderToStaticMarkup(h(CtSendButton, { onSend: () => {}, ...p }));
  const markOf = (html: string) => [...html.matchAll(/<svg width="(\d+)"[^>]*>(?:(?!<\/svg>).)*<\/svg>/g)].map((m) => [Number(m[1]), m[0].includes(MARK_PATH)]);
  const st = (state: "done" | "sending" | "failed") => ({ state, inCt: 1, total: 1, failed: state === "failed" ? 1 : 0 }) as unknown as Parameters<typeof CtSendButton>[0]["state"];
  const bar = draw({ variant: "tool", pill: true });
  const quiet = [draw({}), draw({ busy: true }), draw({ disabled: true }), draw({ state: st("done") }), draw({ state: st("sending") }), draw({ state: st("failed") })];
  eq("x1 one svg, the Ascensus mark at the set bar's 16, in every state (send, busy, disabled, done, sending, failed)", quiet.map(markOf), quiet.map(() => markOf(bar)));
  eq("x1 …and the bar's is the mark at 16", markOf(bar), [[16, true]]);
  eq("x2 the same words; its own class in every state", [quiet[0].includes("Send to Content Tracker"), bar.includes("Send to Content Tracker"), quiet[3].includes("In Content Tracker"), quiet.every((q) => q.includes('class="ct-lbbtn ct-send'))], [true, true, true, true]);
  const css = await fsU.readFile(new URL("../src/components/ctExport/ctExport.css", import.meta.url), "utf8");
  const src = await fsU.readFile(new URL("../src/components/ctExport/CtMark.tsx", import.meta.url), "utf8");
  eq("x3 the bar's 12.5 / 600 on it only: the popover's Try again and Open keep the quiet button's 500", [css.includes(".ct-lbbtn.ct-send{font-size:12.5px;font-weight:600}"), /\.ct-lbbtn\{[^}]*font-weight:500/.test(css), src.includes('className="ct-lbbtn ct-pop-retry"'), src.includes('className="ct-lbbtn ct-pop-open"')], [true, true, true, true]);
}

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);
