// The memory tool's backend (Hairline A3, brief §4 "training it while you talk"): memory_20250818 is CLIENT-executed —
// the model asks for view / create / str_replace / insert / delete / rename under /memories and this module answers,
// over one row per file in agent_memory (supabase/phase-ay-agent.sql; per user). The return strings are the memory-tool
// docs' reference strings (platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool, "Tool commands").
// Paths: only "/memories" and below, normalised; "..", "\\", "%2e" and control characters are refused (the docs' path
// traversal rules). Sizes: a file ≤ 100 000 characters (the column's check), ≤ 200 files per user. `create` OVERWRITES
// (the docs allow it: the tool's description says "creates or overwrites"). PURE over a MemoryStore (the golden fakes it).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MemoryToolHandlers } from "@anthropic-ai/sdk/helpers/beta/memory";

export const MEMORY_ROOT = "/memories";
export const MEMORY_FILE_MAX = 100_000;
export const MEMORY_FILES_MAX = 200;
/** the index sent with each turn lists the files; their text too while the whole fits in this many characters */
export const MEMORY_INLINE_MAX = 4_000;

export type MemoryFile = { path: string; content: string; updated_at?: string };
export interface MemoryStore {
  list(): Promise<MemoryFile[]>;
  get(path: string): Promise<MemoryFile | null>;
  put(path: string, content: string): Promise<void>;
  remove(paths: string[]): Promise<void>;
}

export class MemoryPathError extends Error {}

/** "/memories/a/b.md" normalised, or a MemoryPathError in words. */
export function memoryPath(raw: unknown): string {
  if (typeof raw !== "string") throw new MemoryPathError("Error: the path must be text");
  const p = raw.trim();
  if (/[\u0000-\u001f\\]/.test(p) || /%2e|%2f|%5c/i.test(p)) throw new MemoryPathError(`Error: The path ${p} is not allowed`);
  const parts = p.split("/").filter((s) => s !== "" && s !== ".");
  if (parts.some((s) => s === "..")) throw new MemoryPathError(`Error: The path ${p} is not allowed`);
  const norm = "/" + parts.join("/");
  if (norm !== MEMORY_ROOT && !norm.startsWith(MEMORY_ROOT + "/")) {
    throw new MemoryPathError(`Error: The path ${p} is outside ${MEMORY_ROOT}`);
  }
  if (norm.length > 500) throw new MemoryPathError(`Error: The path ${p} is too long`);
  return norm;
}

const size = (chars: number): string => (chars < 1024 ? `${chars}` : `${(chars / 1024).toFixed(1)}K`);
const under = (dir: string, path: string) => path.startsWith(dir === "/" ? "/" : dir + "/");
const numbered = (lines: string[], from: number) => lines.map((l, i) => `${String(i + from).padStart(6, " ")}\t${l}`).join("\n");
const linesOf = (text: string) => text.replace(/\n$/, "").split("\n");

/** The six handlers over a store (betaMemoryTool(handlers) makes the runnable tool). */
export function memoryHandlers(store: MemoryStore): MemoryToolHandlers {
  const view = async (pathRaw: string, range?: number[]) => {
    const path = memoryPath(pathRaw);
    const file = path === MEMORY_ROOT ? null : await store.get(path);
    if (file) {
      const lines = linesOf(file.content);
      if (lines.length > 999_999) return `File ${path} exceeds maximum line limit of 999,999 lines.`;
      if (range && range.length === 2) {
        const start = Math.max(1, Math.floor(range[0]!));
        const end = range[1] === -1 ? lines.length : Math.min(lines.length, Math.floor(range[1]!));
        return `Here's the content of ${path} with line numbers:\n${numbered(lines.slice(start - 1, end), start)}`;
      }
      return `Here's the content of ${path} with line numbers:\n${numbered(lines, 1)}`;
    }
    const all = await store.list();
    const inDir = all.filter((f) => under(path, f.path));
    if (path !== MEMORY_ROOT && inDir.length === 0) return `The path ${path} does not exist. Please provide a valid path.`;
    // up to 2 levels deep below `path`; hidden items excluded
    const depth = path.split("/").length;
    const shown = inDir.filter((f) => f.path.split("/").length - depth <= 2 && !f.path.split("/").some((s) => s.startsWith(".")));
    const total = inDir.reduce((s, f) => s + f.content.length, 0);
    const rows = [`${size(total)}\t${path}`, ...shown.sort((a, b) => (a.path < b.path ? -1 : 1)).map((f) => `${size(f.content.length)}\t${f.path}`)];
    return `Here're the files and directories up to 2 levels deep in ${path}, excluding hidden items and node_modules:\n${rows.join("\n")}`;
  };
  const write = async (path: string, content: string) => {
    if (content.length > MEMORY_FILE_MAX) throw new MemoryPathError(`Error: ${path} would be over ${MEMORY_FILE_MAX} characters; keep memory files short`);
    await store.put(path, content);
  };
  return {
    view: (c) => view(c.path, c.view_range),
    async create(c) {
      const path = memoryPath(c.path);
      if (path === MEMORY_ROOT) return `Error: ${MEMORY_ROOT} is the memory directory, not a file`;
      const exists = await store.get(path);
      if (!exists && (await store.list()).length >= MEMORY_FILES_MAX) {
        return `Error: the memory holds ${MEMORY_FILES_MAX} files already; merge or delete some first`;
      }
      await write(path, String(c.file_text ?? ""));
      return `File created successfully at: ${path}`;
    },
    async str_replace(c) {
      const path = memoryPath(c.path);
      const f = await store.get(path);
      if (!f) return `Error: The path ${path} does not exist. Please provide a valid path.`;
      const oldStr = String(c.old_str ?? "");
      const at: number[] = [];
      for (let i = f.content.indexOf(oldStr); oldStr && i !== -1; i = f.content.indexOf(oldStr, i + 1)) at.push(i);
      if (!oldStr || at.length === 0) return `No replacement was performed, old_str \`${oldStr}\` did not appear verbatim in ${path}.`;
      if (at.length > 1) {
        const lines = at.map((i) => f.content.slice(0, i).split("\n").length);
        return `No replacement was performed. Multiple occurrences of old_str \`${oldStr}\` in lines: ${lines.join(", ")}. Please ensure it is unique`;
      }
      const next = f.content.slice(0, at[0]) + String(c.new_str ?? "") + f.content.slice(at[0]! + oldStr.length);
      await write(path, next);
      const line = next.slice(0, at[0]).split("\n").length;
      const lines = linesOf(next);
      const from = Math.max(1, line - 2);
      return `The memory file has been edited.\n${numbered(lines.slice(from - 1, line + 2), from)}`;
    },
    async insert(c) {
      const path = memoryPath(c.path);
      const f = await store.get(path);
      if (!f) return `Error: The path ${path} does not exist`;
      const lines = f.content === "" ? [] : f.content.replace(/\n$/, "").split("\n");
      const at = Number(c.insert_line);
      if (!Number.isInteger(at) || at < 0 || at > lines.length) {
        return `Error: Invalid \`insert_line\` parameter: ${c.insert_line}. It should be within the range of lines of the file: [0, ${lines.length}]`;
      }
      lines.splice(at, 0, String(c.insert_text ?? "").replace(/\n$/, ""));
      await write(path, lines.join("\n") + "\n");
      return `The file ${path} has been edited.`;
    },
    async delete(c) {
      const path = memoryPath(c.path);
      if (path === MEMORY_ROOT) return `Error: The ${MEMORY_ROOT} directory itself cannot be deleted`;
      const all = await store.list();
      const hit = all.filter((f) => f.path === path || under(path, f.path)).map((f) => f.path);
      if (hit.length === 0) return `Error: The path ${path} does not exist`;
      await store.remove(hit);
      return `Successfully deleted ${path}`;
    },
    async rename(c) {
      const from = memoryPath(c.old_path);
      const to = memoryPath(c.new_path);
      if (from === MEMORY_ROOT || to === MEMORY_ROOT) return `Error: The ${MEMORY_ROOT} directory itself cannot be renamed`;
      const all = await store.list();
      const moving = all.filter((f) => f.path === from || under(from, f.path));
      if (moving.length === 0) return `Error: The path ${from} does not exist`;
      if (all.some((f) => f.path === to || under(to, f.path))) return `Error: The destination ${to} already exists`;
      for (const f of moving) await store.put(to + f.path.slice(from.length), f.content);
      await store.remove(moving.map((f) => f.path));
      return `Successfully renamed ${from} to ${to}`;
    },
  };
}

/** The memory's index for a turn's context: the files (and their text while small). "" when the memory is empty. */
export function memoryIndex(files: readonly MemoryFile[]): string {
  if (files.length === 0) return `Your memory (${MEMORY_ROOT}) is empty.`;
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : 1));
  const total = sorted.reduce((s, f) => s + f.content.length, 0);
  if (total <= MEMORY_INLINE_MAX) {
    return `Your memory (${MEMORY_ROOT}) as it is now — no need to view it again unless you change it:\n` +
      sorted.map((f) => `--- ${f.path}\n${f.content.replace(/\n$/, "")}`).join("\n");
  }
  return `Your memory (${MEMORY_ROOT}) holds these files (view the ones that matter):\n` +
    sorted.map((f) => `${size(f.content.length)}\t${f.path}`).join("\n");
}

/** agent_memory as a MemoryStore for one user (the service-role client; every query scoped to user_id). */
export function dbMemoryStore(admin: SupabaseClient, userId: string): MemoryStore {
  const fail = (what: string, e: { message: string } | null) => {
    throw new Error(`The memory could not be ${what} (${e?.message ?? "no answer"}).`);
  };
  return {
    async list() {
      const { data, error } = await admin.from("agent_memory").select("path, content, updated_at").eq("user_id", userId).order("path").limit(MEMORY_FILES_MAX + 50);
      if (error) fail("read", error);
      return (data ?? []) as MemoryFile[];
    },
    async get(path) {
      const { data, error } = await admin.from("agent_memory").select("path, content, updated_at").eq("user_id", userId).eq("path", path).maybeSingle();
      if (error) fail("read", error);
      return (data as MemoryFile | null) ?? null;
    },
    async put(path, content) {
      const { error } = await admin
        .from("agent_memory")
        .upsert({ user_id: userId, path, content, updated_at: new Date().toISOString() }, { onConflict: "user_id,path" });
      if (error) fail("written", error);
    },
    async remove(paths) {
      if (!paths.length) return;
      const { error } = await admin.from("agent_memory").delete().eq("user_id", userId).in("path", paths);
      if (error) fail("changed", error);
    },
  };
}

/** A MemoryStore in a Map (the goldens; a dev without the table). */
export function memoryStoreInMemory(seed: MemoryFile[] = []): MemoryStore {
  const m = new Map(seed.map((f) => [f.path, f.content]));
  return {
    list: async () => [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([path, content]) => ({ path, content })),
    get: async (path) => (m.has(path) ? { path, content: m.get(path)! } : null),
    put: async (path, content) => void m.set(path, content),
    remove: async (paths) => paths.forEach((p) => m.delete(p)),
  };
}
