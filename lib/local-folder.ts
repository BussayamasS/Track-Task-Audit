/* Browser-side reader for "the project folder on my own computer" (File System Access API: Chrome / Edge).
   The server (maybe a VM) cannot see the visitor's disk, so the browser walks the folder the visitor picked and sends only a
   list of file names + days they were last saved, and the text of the notes files (CHANGELOG / HANDOFF ...). */
import { ymd } from "./dates";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Handle = any;

export interface LocalFile { path: string; day: string; time: number }
export interface LocalScan { files: LocalFile[]; docs: Record<string, string>; truncated: boolean }

const SKIP_DIRS = new Set(["node_modules", ".git", ".next", "dist", "build", "out", "__pycache__", ".venv", "venv", ".turbo", ".cache", "coverage"]);
const SKIP_FILE = /(\.(log|tmp|pyc|sqlite3?|db|db-journal)$|^~\$|\.DS_Store$|Thumbs\.db$)/i;
const DOC_FILES = ["CHANGELOG.md", "PROJECT-HANDOFF.md", "HANDOFF.md", "HANDOFF_UPDATE.md", "CLAUDE.md"];
const MAX_FILES = 30000;
const MAX_DOC = 600 * 1024;

export const localFolderSupported = () => typeof window !== "undefined" && typeof (window as any).showDirectoryPicker === "function";

/* The chosen folder handle can only be kept in IndexedDB (it cannot be serialised anywhere else). One per account + project. */
function idb(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open("tt-folders", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("h");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function idbOp<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await idb();
  return new Promise((ok, fail) => {
    const req = run(d.transaction("h", mode).objectStore("h"));
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
}
const keyOf = (userId: number, projectId: number) => `${userId}:${projectId}`;

export async function savedFolderName(userId: number, projectId: number): Promise<string | null> {
  try {
    const h = await idbOp<Handle>("readonly", (s) => s.get(keyOf(userId, projectId)));
    return h?.name ?? null;
  } catch {
    return null;
  }
}

/** Lets the visitor pick the folder (must be called straight from a click). Returns its name. */
export async function pickLocalFolder(userId: number, projectId: number): Promise<string> {
  const h: Handle = await (window as any).showDirectoryPicker({ mode: "read", id: "tt-project-" + projectId });
  await idbOp("readwrite", (s) => s.put(h, keyOf(userId, projectId)));
  return h.name as string;
}

/** Reads the saved folder: files last saved between `from` and `to` (local days), plus the notes files. */
export async function scanLocalFolder(userId: number, projectId: number, from: string, to: string): Promise<LocalScan> {
  const root: Handle = await idbOp<Handle>("readonly", (s) => s.get(keyOf(userId, projectId)));
  if (!root) throw new Error("ยังไม่ได้เลือกโฟลเดอร์ในเครื่อง");
  if ((await root.queryPermission({ mode: "read" })) !== "granted" && (await root.requestPermission({ mode: "read" })) !== "granted") {
    throw new Error("ไม่ได้รับอนุญาตให้อ่านโฟลเดอร์ กดอนุญาตที่ช่องเล็กๆ ของเบราว์เซอร์แล้วลองใหม่");
  }
  const files: LocalFile[] = [];
  let seen = 0;
  let truncated = false;
  const walk = async (dir: Handle, rel: string) => {
    for await (const [name, entry] of dir.entries() as AsyncIterable<[string, Handle]>) {
      if (seen >= MAX_FILES) { truncated = true; return; }
      const path = rel ? rel + "/" + name : name;
      if (entry.kind === "directory") {
        if (!SKIP_DIRS.has(name) && !name.startsWith(".")) await walk(entry, path);
      } else if (!SKIP_FILE.test(name)) {
        seen++;
        try {
          const f: File = await entry.getFile();
          const day = ymd(new Date(f.lastModified));
          if (day >= from && day <= to) files.push({ path, day, time: f.lastModified });
        } catch { /* file vanished or is locked */ }
      }
    }
  };
  await walk(root, "");

  const docs: Record<string, string> = {};
  for (const name of DOC_FILES) {
    try {
      const f: File = await (await root.getFileHandle(name)).getFile();
      if (f.size <= MAX_DOC) docs[name] = await f.text();
    } catch { /* not there */ }
  }
  return { files, docs, truncated };
}
