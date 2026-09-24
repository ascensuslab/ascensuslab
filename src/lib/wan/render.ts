// The Wan 3.0 template language — fill.py's render(), _sections() and _tidy(), ported line for
// line (handoff §4.2). Small on purpose. Pure and isomorphic (Studio preview + /api/video).
//   · lines starting with # are comments and are dropped;
//   · a line holding only a marker ([[if x]] [[if not x]] [[else]] [[end]]) loses its line
//     break, so block-level conditions leave no blank lines behind;
//   · conditions resolve INNERMOST first ([[if x]]…[[end]] whose body holds no other "[[if ");
//     an unknown condition, or a stray marker left over, is an error;
//   · [[name]] slots are filled in ONE pass, so the user's own text is never re-read as a
//     marker, and a slot with no value is an error — that catches template mistakes.
// These errors are template bugs (plain Error → a 500), never WanJobError (a 400 the user fixes).

/** character.txt's sections, each rendered once per person; a line "@@ name" starts one. */
export const SECTIONS = ["task", "refs", "subject", "constraints"] as const;
export type WanSection = (typeof SECTIONS)[number];

// Python's str.splitlines() line boundaries (a template saved with CRLF still renders the same)
const LINE_BREAK = /\r\n|[\n\v\f\r\x1c-\x1e\x85\u2028\u2029]/;
const MARKER_LINE = /^[ \t]*(\[\[(?:if (?:not )?\w+|else|end)\]\])[ \t]*\n/gm;
// Python's re.S "." is [\s\S] here: the s flag is ES2018 and tsconfig targets ES2017
const IF = /\[\[if (not )?(\w+)\]\]((?:(?!\[\[if )[\s\S])*?)\[\[end\]\]/;
const STRAY = /\[\[(?:if [^\]]*|else|end)\]\]/;
const SLOT = /\[\[(\w+)\]\]/g;

const has = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);

/** Python's str.splitlines(): no empty last line after a trailing break. */
export function splitLines(text: string): string[] {
  const lines = text.split(LINE_BREAK);
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** Resolve [[if x]] / [[if not x]] / [[else]] / [[end]], then fill the [[x]] slots. */
export function render(template: string, values: Readonly<Record<string, string>>): string {
  let text = splitLines(template).filter((l) => !l.startsWith("#")).join("\n") + "\n";
  text = text.replace(MARKER_LINE, "$1"); // a marker alone on its line takes its line break with it
  for (let m = IF.exec(text); m; m = IF.exec(text)) {
    const [whole, negate, key, body] = m;
    if (!has(values, key)) throw new Error(`unknown condition [[if ${key}]]`);
    const cut = body.indexOf("[[else]]"); // body.partition("[[else]]")
    const keep = cut < 0 ? body : body.slice(0, cut);
    const drop = cut < 0 ? "" : body.slice(cut + "[[else]]".length);
    text = text.slice(0, m.index) + (Boolean(values[key]) !== Boolean(negate) ? keep : drop) + text.slice(m.index + whole.length);
  }
  const stray = STRAY.exec(text);
  if (stray) throw new Error(`unbalanced ${stray[0]} in the template`);
  // one pass (a replacer's return value is inserted literally), so user text is never read as a slot
  return text.replace(SLOT, (_, key: string) => {
    if (!has(values, key)) throw new Error(`nothing fills [[${key}]]`);
    if (!values[key]) throw new Error(`[[${key}]] is used outside its [[if ${key}]]`);
    return values[key];
  });
}

/** character.txt → {section: template}. Sections start with a line "@@ name". */
export function sections(text: string): Record<string, string> {
  const out = new Map<string, string[]>();
  let name = "";
  for (const line of splitLines(text)) {
    if (line.startsWith("@@ ")) {
      name = line.slice(3).trim();
      out.set(name, []);
    } else if (name) {
      out.get(name)!.push(line);
    }
  }
  const missing = SECTIONS.filter((s) => !out.has(s));
  if (missing.length) throw new Error(`character template lacks section(s): ${missing.join(", ")}`);
  return Object.fromEntries([...out].map(([k, v]) => [k, v.join("\n")]));
}

/** Three or more newlines become two; then strip. */
export function tidy(text: string): string {
  return text.replace(/\n{3,}/g, "\n\n").trim();
}
