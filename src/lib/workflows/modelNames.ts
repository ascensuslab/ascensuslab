// A model's name in a run's words, for the Feed's queued cards (openRuns.ts) and a Trending copy's estimate
// (lib/trending/copyRun.ts). Pure; never an id or a host.

const words = (s: string): string[] => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
/** every word of the short name is in the model's own name: a step's title still names the step's model ("Wan 3.0"
 *  for Wan-3.0-Prime) */
export function namesAgree(short: string, full: string): boolean {
  const have = new Set(words(full));
  const want = words(short);
  return want.length > 0 && want.every((w) => have.has(w));
}

const TASK_WORD = /^((text|image|images|video|audio|reference|speech|frames?|start-end|first-last)-to-[a-z0-9-]+|edit|developer)$/i;
/** a catalog name without its trailing task words: "Kling v3.0 Pro Image-to-Video" → "Kling v3.0 Pro",
 *  "Nano Banana 2 Edit Developer" → "Nano Banana 2" (nothing left = the name as it is) */
export function shortModelName(name: string): string {
  const w = name.trim().split(/\s+/);
  while (w.length > 1 && TASK_WORD.test(w[w.length - 1])) w.pop();
  return w.join(" ");
}
