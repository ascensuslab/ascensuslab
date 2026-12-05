// Reference FileStore on the local disk. Keys are relative paths ("library/lines.json"). Writes are atomic
// (temporary file + rename) and updateJson is serialized per key inside the process.
// Replace it with your own store (S3, R2, a database) by implementing FileStore (src/ports.ts).
import { mkdir, readFile, rename, rm, writeFile, open } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import type { FileStore } from "../ports";

export class FsStore implements FileStore {
  readonly root: string;
  private locks = new Map<string, Promise<unknown>>();

  constructor(root: string) {
    this.root = resolve(root);
  }

  private path(key: string): string {
    const p = resolve(this.root, key);
    if (p !== this.root && !p.startsWith(this.root + sep)) throw new Error(`Invalid key: ${key}`);
    if (key.includes("..")) throw new Error(`Invalid key: ${key}`);
    return p;
  }

  locate(key: string): string {
    return this.path(key);
  }

  private async readText(key: string): Promise<string | null> {
    try {
      return await readFile(this.path(key), "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }

  async getJson<T>(key: string, opts: { strict?: boolean } = {}): Promise<T | null> {
    try {
      const txt = await this.readText(key);
      return txt === null ? null : (JSON.parse(txt) as T);
    } catch (e) {
      if (opts.strict) throw e;
      return null;
    }
  }

  private async writeAtomic(key: string, data: Uint8Array | string): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    const tmp = `${p}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    await writeFile(tmp, data);
    await rename(tmp, p);
  }

  async putJson(key: string, value: unknown): Promise<void> {
    await this.writeAtomic(key, JSON.stringify(value, null, 2));
  }

  async createJson(key: string, value: unknown): Promise<boolean> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    try {
      const fh = await open(p, "wx");
      await fh.writeFile(JSON.stringify(value, null, 2));
      await fh.close();
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw e;
    }
  }

  async updateJson<T>(key: string, fn: (cur: T | null) => T | undefined): Promise<T | null> {
    const prev = this.locks.get(key) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(async () => {
      const txt = await this.readText(key); // throws on a read failure (never "empty")
      const cur = txt === null ? null : (JSON.parse(txt) as T);
      const next = fn(cur);
      if (next === undefined) return cur;
      await this.putJson(key, next);
      return next;
    });
    this.locks.set(key, run);
    try {
      return await run;
    } finally {
      if (this.locks.get(key) === run) this.locks.delete(key);
    }
  }

  async putBytes(key: string, data: Uint8Array | ArrayBuffer): Promise<void> {
    await this.writeAtomic(key, data instanceof Uint8Array ? data : new Uint8Array(data));
  }

  async getBytes(key: string): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(await readFile(this.path(key)));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}

/** In-memory FileStore (tests, dry runs). `failReads` simulates a storage outage. */
export class MemoryStore implements FileStore {
  readonly files = new Map<string, Uint8Array>();
  failReads = false;

  locate(key: string): string {
    return `memory://${key}`;
  }
  async getJson<T>(key: string, opts: { strict?: boolean } = {}): Promise<T | null> {
    if (this.failReads) {
      if (opts.strict) throw new Error("storage unavailable");
      return null;
    }
    const b = this.files.get(key);
    return b ? (JSON.parse(new TextDecoder().decode(b)) as T) : null;
  }
  async putJson(key: string, value: unknown): Promise<void> {
    this.files.set(key, new TextEncoder().encode(JSON.stringify(value)));
  }
  async createJson(key: string, value: unknown): Promise<boolean> {
    if (this.files.has(key)) return false;
    await this.putJson(key, value);
    return true;
  }
  async updateJson<T>(key: string, fn: (cur: T | null) => T | undefined): Promise<T | null> {
    if (this.failReads) throw new Error("storage unavailable");
    const cur = await this.getJson<T>(key);
    const next = fn(cur);
    if (next === undefined) return cur;
    await this.putJson(key, next);
    return next;
  }
  async putBytes(key: string, data: Uint8Array | ArrayBuffer): Promise<void> {
    this.files.set(key, data instanceof Uint8Array ? data : new Uint8Array(data));
  }
  async getBytes(key: string): Promise<Uint8Array | null> {
    return this.files.get(key) ?? null;
  }
  async delete(key: string): Promise<void> {
    this.files.delete(key);
  }
}

export const joinKey = (...parts: string[]) => join(...parts).split(sep).join("/");
