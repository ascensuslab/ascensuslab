// ST1 · the Studio page's pure logic (src/lib/studio/play.ts) and its "Open in Studio" (studio/fromRow.ts): the draft
// read back, pictures added once and capped, the run's stamp written and read back, a try opened again (from its stamp,
// else from what the model got), and which page a result opens in. No network, no React.
import { NOTE_HEAD, newDraft, openedDraft, readDraft, readStudioStamp, stampOf, studioNoteOf, withPicture, type StudioPic } from "@/lib/studio/play";
import { madeInTargetOf, studioPageTargetOf, studioTargetOf } from "@/components/studio/fromRow";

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

const S = "https://storage.example.com";
const pic = (n: string, kind: "image" | "video" = "image"): StudioPic => ({ url: `${S}/${n}`, kind, label: n, from: "test" });

check("a fresh draft: Seedream 5.5 edit, nothing picked, one try", newDraft(), { v: 1, model: "bytedance/seedream-v5.5/edit", prompt: "", pictures: [], settings: {}, characterId: null, tries: 1 });
check("junk reads back as a fresh draft", [readDraft(null), readDraft({ v: 2 }), readDraft("x")].every((d) => JSON.stringify(d) === JSON.stringify(newDraft())), true);
check("a stored draft reads back: bad pictures dropped, a repeated one once, kinds from the file, odd tries → 1", readDraft({
  v: 1, model: "m/x", prompt: "hi", tries: 3, characterId: "c1",
  pictures: [{ url: `${S}/a.jpg` }, { url: `${S}/a.jpg` }, { url: "data:x" }, { url: `${S}/r.mp4`, label: "Reel" }, 7],
  settings: { "m/x": { size: "2K", n: 2, bad: { x: 1 } }, other: "nope" },
}), {
  v: 1, model: "m/x", prompt: "hi",
  pictures: [{ url: `${S}/a.jpg`, kind: "image", label: "", from: "" }, { url: `${S}/r.mp4`, kind: "video", label: "Reel", from: "" }],
  settings: { "m/x": { size: "2K", n: 2 }, other: {} }, characterId: "c1", tries: 1,
});

const two = [pic("a.jpg"), pic("b.jpg")];
check("a picture goes last, once", [withPicture(two, pic("c.jpg"), 4)?.map((p) => p.label), withPicture(two, pic("a.jpg"), 2)?.map((p) => p.label)], [["a.jpg", "b.jpg", "c.jpg"], ["a.jpg", "b.jpg"]]);
check("a frame goes first; a full model refuses (null)", [withPicture(two, pic("f.png"), 3, true)?.map((p) => p.label), withPicture(two, pic("c.jpg"), 2)], [["f.png", "a.jpg", "b.jpg"], null]);

const d = { ...newDraft(), model: "alibaba/wan-3.0-prime/reference-to-video", prompt: "@Image1 walks", pictures: [pic("f.png"), pic("r.mp4", "video")], settings: { "alibaba/wan-3.0-prime/reference-to-video": { resolution: "720p", duration: 9 }, x: { a: 1 } }, characterId: "anna", tries: 2 };
const st = stampOf(d);
check("the stamp: the model, the prompt as typed, the pictures, this model's settings, the character", st, {
  v: 1, model: "alibaba/wan-3.0-prime/reference-to-video", prompt: "@Image1 walks", pictures: d.pictures, settings: { resolution: "720p", duration: 9 }, characterId: "anna",
});
check("the stamp reads back as written; a blueprint's stamp or junk → null", [JSON.stringify(readStudioStamp(JSON.parse(JSON.stringify(st)))) === JSON.stringify(st), readStudioStamp({ v: 1, bp: "general", step: "swap" }), readStudioStamp(null)], [true, null, null]);

const opened = openedDraft({ studio: st }, newDraft());
check("a try opens again from its stamp (its settings under its model; the tries per press stay the page's)", [opened?.model, opened?.prompt, opened?.pictures.length, opened?.settings[st.model], opened?.characterId, opened?.tries], [st.model, "@Image1 walks", 2, { resolution: "720p", duration: 9 }, "anna", 1]);
check("a try with no stamp opens from what the model got (prompt, the files, the plain settings)", openedDraft({ inputs: { prompt: "p", images: [`${S}/a.jpg`, `${S}/b.jpg`], size: "2K", refers: [{ url: `${S}/v.mp4`, type: "video" }] }, model: "m/x" }, newDraft()), {
  ...newDraft(), model: "m/x", prompt: "p",
  pictures: [
    { url: `${S}/a.jpg`, kind: "image", label: "From the run", from: "Run" },
    { url: `${S}/b.jpg`, kind: "image", label: "From the run", from: "Run" },
    { url: `${S}/v.mp4`, kind: "video", label: "From the run", from: "Run" },
  ],
  settings: { "m/x": { size: "2K" } },
});
check("no stamp and no model → not opened", openedDraft({ inputs: { prompt: "p" } }, newDraft()), null);

// ── where a result opens ──
const RUN = "0f3c2a4e-1b2c-4d5e-8f90-123456789abc";
const ROW = "11111111-2222-4333-8444-555555555555";
check("the note", [studioNoteOf("Seedream 5.5"), NOTE_HEAD], ["Studio · Seedream 5.5", "Studio · "]);
const studioRow = { id: ROW, model: "bytedance/seedream-v5.5/edit", params: { note: "Studio · Seedream 5.5", workflow: { runId: RUN } } };
const bpRow = { id: ROW, model: "x/y", params: { note: "Blueprint · General · Swap", workflow: { runId: RUN } } };
check("a Studio try opens in the Studio (Open in Studio, ?open=<run>)", [studioPageTargetOf(studioRow)?.href, studioPageTargetOf(studioRow)?.label, studioTargetOf(studioRow)?.href], [`/studio?open=${RUN}`, "Open in Studio", `/studio?open=${RUN}`]);
check("a Blueprints try still opens in Blueprints; a row with no run or another note opens in neither", [
  madeInTargetOf(bpRow)?.label, studioPageTargetOf(bpRow), madeInTargetOf({ id: ROW, params: { note: "Studio · X" } }), madeInTargetOf({ id: ROW, params: { note: "Why not", workflow: { runId: RUN } } }),
], ["Open in Blueprints", null, null, null]);

console.log(`studio-play golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
