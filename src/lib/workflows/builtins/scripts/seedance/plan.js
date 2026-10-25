// Video · Seedance 2.5 — script step `plan` ("Plan the run"): the run's files in citation order and the perception
// calls' messages. The references, in upload order = citation number (docs/SEEDANCE25_HANDOFF.md §3): @Image 1 the
// face sheet, @Image 2 the expressions / angle sheet, @Image 3 the body sheet, @Image 4 the outfit picture (each only
// when the character has it), @Audio 1 the voice sample (the run's `voice` input, when given). Their names are what the
// writer reads ("Reference filenames are read by the model", §6 rule 5): the role, and the outfit's own name. The
// clip is NEVER a reference (§6 rule 2): it is watched (describe, transcribe, observe) and described in words.
// The messages are sdwriter's, word for word: describe.py describe_clip, transcribe.py _once (one_call_prompt's user
// text), listen.py _listen_one (its length unknown before the call: the sentence is left out, as sdwriter does for an
// unmeasured file), the automation's wardrobe.observe. `write` false = a hand-written prompt (`promptOverride`): the
// calls are skipped and the prompt goes as written. Bundled into ../../scripts.generated.ts by `npm run workflows:scripts`.
// EX2 (2026-10-25): her extras (`extras`: the character step's [{ url, label }]) follow the outfit, @Image 5 on (fewer
// pictures before them = fewer numbers), each named by its label (`full-sheet.png` — the writer reads what a picture is
// for from its name), at most MAX_IMAGES pictures in all (the model's reference_images cap).
export default (inputs) => {
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const picUrl = (p) => (typeof p === "string" ? p : isObj(p) && typeof p.url === "string" ? p.url : "");
  /** Python's "%.Nf": an exact binary tie rounds to the even digit */
  const pyFixed = (x, d) => {
    const q = x * 10 ** d;
    if (Number.isInteger(q * 2) && !Number.isInteger(q)) {
      const lo = Math.floor(q);
      return ((lo % 2 === 0 ? lo : lo + 1) / 10 ** d).toFixed(d);
    }
    return x.toFixed(d);
  };
  const baseName = (url) => {
    let path = String(url || "");
    const q = path.search(/[?#]/);
    if (q >= 0) path = path.slice(0, q);
    const name = path.slice(path.lastIndexOf("/") + 1);
    try {
      return decodeURIComponent(name);
    } catch {
      return name;
    }
  };
  const extOf = (url, fallback) => {
    const m = /\.([A-Za-z0-9]{2,5})$/.exec(baseName(url));
    return m ? `.${m[1].toLowerCase()}` : fallback;
  };
  const slug = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  /** Seedance 2.5 reference-to-video's reference_images cap (its schema; builtins/seedance.ts SEEDANCE_MAX_IMAGES) */
  const MAX_IMAGES = 30;

  const clip = typeof inputs.clip === "string" ? inputs.clip.trim() : "";
  if (!clip) throw new Error("The step needs `clip`: the reel to copy.");
  const job = inputs.job;
  if (!isObj(job) || !Array.isArray(job.characters) || !job.characters.length) throw new Error("The step needs `job`: the character step's job.");
  const person = job.characters[0];
  const seconds = typeof inputs.seconds === "number" && Number.isFinite(inputs.seconds) ? inputs.seconds : 0;
  const refs = isObj(inputs.references) ? inputs.references : {};
  const outfitName = isObj(refs.outfit) && typeof refs.outfit.name === "string" ? refs.outfit.name : "";

  // the pictures, in citation order
  const images = [];
  const add = (role, url, name) => {
    if (url) images.push({ role, url, name });
  };
  add("face", picUrl(person.face), `face-ref${extOf(picUrl(person.face), ".jpg")}`);
  add("expressions", picUrl(person.expressions), `face-angles-ref${extOf(picUrl(person.expressions), ".jpg")}`);
  add("body", picUrl(person.body), `body-ref${extOf(picUrl(person.body), ".jpg")}`);
  const outfitUrl = picUrl(person.outfit);
  add("outfit", outfitUrl, `${outfitName && slug(outfitName) ? `outfit-${slug(outfitName)}` : "outfit"}${extOf(outfitUrl, ".jpg")}`);
  if (!images.length || images[0].role !== "face") throw new Error(`${person.name || "The character"} has no face picture yet — Seedance needs the face sheet.`);
  // EX2: her extras, after the outfit, each named by its label (a second one of the same name gets "-2")
  const extras = (Array.isArray(inputs.extras) ? inputs.extras : []).filter((x) => isObj(x) && typeof x.url === "string" && x.url);
  const names = new Set(images.map((im) => im.name));
  extras.forEach((x, i) => {
    const label = typeof x.label === "string" ? x.label.trim() : "";
    const base = slug(label) || `extra-${i + 1}`;
    const ext = extOf(x.url, ".jpg");
    let name = `${base}${ext}`;
    for (let k = 2; names.has(name); k++) name = `${base}-${k}${ext}`;
    names.add(name);
    images.push({ role: "extra", url: x.url, name, label });
  });
  if (images.length > MAX_IMAGES) throw new Error(`Seedance 2.5 takes at most ${MAX_IMAGES} pictures; this run has ${images.length}. Leave out ${images.length - MAX_IMAGES} of her extras.`);

  const voiceUrl = typeof inputs.voice === "string" ? inputs.voice.trim() : "";
  const voice = voiceUrl ? { url: voiceUrl, name: baseName(voiceUrl) || "voice.mp3" } : null;
  const override = typeof inputs.override === "string" && inputs.override.trim() !== "";
  const write = !override;

  // what the notes add for this run (the automation's job notes: plan.py / remake's batch file)
  const planNotes = [
    outfitUrl ? "She wears the outfit from the outfit picture, never the clothes she wears in the clip." : "",
    voice ? "Her voice timbre and accent come from the voice clip." : "",
  ].filter(Boolean).join(" ");

  const describeText = "Describe this reference video." + (seconds ? ` It is ${pyFixed(seconds, 1)} seconds long; timestamps must stay below that.` : "");
  const transcribeText = `Transcribe this with speakers and timestamps. The clip is ${pyFixed(seconds, 2)} s long; every start and end must stay below that.`;
  return {
    write,
    listen: write && !!voice,
    pronoun: person.gender === "male" ? "his" : "her",
    speaker: typeof person.name === "string" && person.name.trim() ? person.name.trim() : "Subject 1",
    planNotes,
    assets: { clip: { url: clip, name: baseName(clip) || "clip.mp4", seconds, hasSound: true }, images, voice },
    describeParts: [{ file: clip, kind: "video" }, { text: describeText }],
    transcribeParts: [{ file: clip, kind: "video" }, { text: transcribeText }],
    observeParts: [{ file: clip, kind: "video" }, { text: "What does she wear?" }],
    listenParts: voice ? [{ file: voice.url, kind: "audio" }, { text: `Listen to this audio (@Audio 1, ${voice.name}). Return the JSON object.` }] : null,
  };
};
