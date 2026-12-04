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

export type LocalFolderBinding = { name: string; reusable: boolean };

export async function savedFolderBinding(userId: number, projectId: number): Promise<LocalFolderBinding | null> {
  try {
    const h = await idbOp<Handle>("readonly", (s) => s.get(keyOf(userId, projectId)));
    if (h?.name) return { name: h.name, reusable: true };
  } catch { /* browser storage unavailable */ }
  try {
    const name = localStorage.getItem("tt-folder-name:" + keyOf(userId, projectId));
    return name ? { name, reusable: false } : null;
  } catch { return null; }
}

export async function savedFolderName(userId: number, projectId: number): Promise<string | null> {
  return (await savedFolderBinding(userId, projectId))?.name ?? null;
}

export async function chooseFolderHandle(): Promise<Handle> {
  return (window as any).showDirectoryPicker({ mode: "read" });
}

export async function rememberLocalFolder(userId: number, projectId: number, name: string, handle?: Handle) {
  try {
    if (handle) await idbOp("readwrite", s => s.put(handle, keyOf(userId, projectId)));
    else await idbOp("readwrite", s => s.delete(keyOf(userId, projectId)));
  } catch { /* ordinary folder input still works */ }
  try {
    if (name) localStorage.setItem("tt-folder-name:" + keyOf(userId, projectId), name);
    else localStorage.removeItem("tt-folder-name:" + keyOf(userId, projectId));
  } catch { /* storage unavailable */ }
}

export async function pickLocalFolder(userId: number, projectId: number): Promise<string> {
  const handle = await chooseFolderHandle();
  await rememberLocalFolder(userId, projectId, handle.name, handle);
  return handle.name;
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

/** Ordinary folder input works on HTTP as well as HTTPS. Only metadata and dated notes are sent. */
export async function scanSelectedFiles(selected: File[], from: string, to: string): Promise<LocalScan> {
  const files: LocalFile[] = [];
  const docs: Record<string, string> = {};
  let seen = 0;
  let truncated = false;
  for (const file of selected) {
    const parts = file.webkitRelativePath.split("/").slice(1);
    if (!parts.length || parts.slice(0, -1).some(p => SKIP_DIRS.has(p) || p.startsWith("."))) continue;
    const name = parts[parts.length - 1];
    if (SKIP_FILE.test(name)) continue;
    if (parts.length === 1 && DOC_FILES.includes(name) && file.size <= MAX_DOC) {
      try { docs[name] = await file.text(); } catch { /* unavailable */ }
    }
    if (seen++ >= MAX_FILES) { truncated = true; continue; }
    const day = ymd(new Date(file.lastModified));
    if (day >= from && day <= to) files.push({ path: parts.join("/"), day, time: file.lastModified });
  }
  return { files, docs, truncated };
}
