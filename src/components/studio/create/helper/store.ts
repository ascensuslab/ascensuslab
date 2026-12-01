// The helper box's browser storage (Create · Studio): each tool keeps its draft per Studio kind, the box keeps open /
// folded and its tool. A read that fails (private window, blocked storage) is "nothing kept".

export const readJson = (key: string): unknown => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};
export const writeJson = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {}
};
