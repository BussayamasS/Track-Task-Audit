import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { isRepo } from "./git";

/** How a file differs from the last commit (HEAD). */
export interface FileDelta {
  path: string;
  status: "M" | "A" | "D" | "?"; // modified, added (staged), deleted, new and untracked
  added: number | null; // lines added; null when the file is binary or too big to count
  deleted: number | null;
  where: string[]; // the function / class / section each edit sits in (from the diff's hunk headers)
}

export interface DayCommit {
  short: string;
  subject: string;
  at: number; // ms
  files: { path: string; added: number | null; deleted: number | null }[];
}

function git(dir: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile("git", ["-C", dir, "-c", "core.quotepath=off", ...args], { maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr?.trim() || err.message));
      else resolve(stdout);
    });
  });
}

const num = (s: string) => (s === "-" ? null : Number(s));

/** Lines in a text file, or null for binary / very large files. */
function countLines(file: string): number | null {
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || st.size > 1_000_000) return null;
    const buf = fs.readFileSync(file);
    if (buf.subarray(0, 8000).includes(0)) return null;
    let n = 0;
    for (const b of buf) if (b === 10) n++;
    return buf.length && buf[buf.length - 1] !== 10 ? n + 1 : n;
  } catch {
    return null;
  }
}

/** For each file in a zero-context diff: the function / class / section names git prints after each "@@ ... @@". */
function hunkContexts(diff: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (diff.length > 40_000_000) return out;
  let file = "";
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) file = line.startsWith("+++ b/") ? line.slice(6) : "";
    else if (line.startsWith("--- ")) file = file || (line.startsWith("--- a/") ? line.slice(6) : "");
    else if (line.startsWith("@@") && file) {
      const m = /^@@ [^@]*@@\s*(.*)$/.exec(line);
      const ctx = (m?.[1] ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
      if (!ctx) continue;
      const list = out.get(file) ?? [];
      if (!list.includes(ctx) && list.length < 6) list.push(ctx);
      out.set(file, list);
    }
  }
  return out;
}

/** The actual changed lines of one file (against the last commit), for reading in the page. Long diffs are cut. */
export async function fileDiff(dir: string, rel: string, status: string): Promise<string> {
  const abs = path.resolve(dir, rel);
  if (!abs.startsWith(path.resolve(dir) + path.sep)) throw new Error("ไฟล์อยู่นอกโฟลเดอร์โปรเจกต์");
  let text = "";
  if (status === "?") {
    const buf = fs.readFileSync(abs);
    if (buf.subarray(0, 8000).includes(0)) return "(ไฟล์ไบนารี แสดงไม่ได้)";
    text = buf.toString("utf8").split("\n").slice(0, 400).map((l) => "+" + l).join("\n");
  } else {
    text = await git(dir, ["diff", "HEAD", "-U2", "--no-color", "--no-renames", "--", rel]);
  }
  const rows = text.split("\n");
  return rows.length > 400 ? rows.slice(0, 400).join("\n") + "\n… (ตัดเหลือ 400 บรรทัดแรก)" : text;
}

/**
 * Files whose content differs from the last commit, with lines added and removed.
 * Unlike file times, this ignores files that were only touched. Returns null when the folder is not a git repo or has no commit yet.
 */
export async function workingDelta(dir: string): Promise<FileDelta[] | null> {
  if (!isRepo(dir)) return null;
  try {
    await git(dir, ["rev-parse", "--verify", "HEAD"]);
  } catch {
    return null;
  }
  const [statusRaw, numstatRaw, hunkRaw] = await Promise.all([
    git(dir, ["status", "--porcelain=v1", "-z", "--untracked-files=all"]),
    git(dir, ["diff", "HEAD", "--numstat", "--no-renames", "-z"]),
    git(dir, ["diff", "HEAD", "-U0", "--no-color", "--no-renames"]).catch(() => ""),
  ]);
  const where = hunkContexts(hunkRaw);

  const stats = new Map<string, { added: number | null; deleted: number | null }>();
  for (const line of numstatRaw.split("\0").filter(Boolean)) {
    const m = /^(-|\d+)\t(-|\d+)\t(.+)$/.exec(line);
    if (m) stats.set(m[3], { added: num(m[1]), deleted: num(m[2]) });
  }

  const out: FileDelta[] = [];
  const parts = statusRaw.split("\0");
  for (let i = 0; i < parts.length; i++) {
    const e = parts[i];
    if (e.length < 4) continue;
    const xy = e.slice(0, 2);
    const p = e.slice(3);
    if (xy[0] === "R" || xy[0] === "C") i++; // the next token is the original name of a rename
    const status: FileDelta["status"] = xy === "??" ? "?" : xy.includes("D") ? "D" : xy[0] === "A" || xy[1] === "A" ? "A" : "M";
    const st = stats.get(p);
    out.push({
      path: p,
      status,
      added: st ? st.added : status === "?" ? countLines(path.join(dir, p)) : null,
      deleted: st ? st.deleted : status === "?" ? 0 : null,
      where: where.get(p) ?? [],
    });
  }
  return out;
}

/** Files git tracks (as of HEAD), relative paths. */
export async function trackedFiles(dir: string): Promise<string[]> {
  try {
    return (await git(dir, ["ls-files", "-z"])).split("\0").filter(Boolean);
  } catch {
    return [];
  }
}

/** When each file was last committed (ms), newest commit wins. */
export async function lastCommitTimes(dir: string): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  let raw = "";
  try {
    raw = await git(dir, ["log", "--all", "--no-merges", "--no-renames", "--name-only", "--max-count=5000", "--format=%x1e%at"]);
  } catch {
    return out;
  }
  for (const chunk of raw.split("\x1e").filter((c) => c.trim())) {
    const [at, ...names] = chunk.split("\n");
    const t = Number(at.trim()) * 1000;
    for (const n of names) if (n.trim() && !out.has(n.trim())) out.set(n.trim(), t); // log is newest first: keep the first
  }
  return out;
}

/** Commits made between two dates (inclusive), grouped by their date, with the files each one touched. */
export async function commitsByDay(dir: string, from: string, to: string): Promise<Map<string, DayCommit[]>> {
  const days = new Map<string, DayCommit[]>();
  if (!isRepo(dir)) return days;
  let raw = "";
  try {
    raw = await git(dir, [
      "log", "--all", "--no-merges", "--no-renames", "--numstat", "--date=short",
      `--since=${from} 00:00:00`, `--until=${to} 23:59:59`,
      "--format=%x1e%h%x1f%ad%x1f%at%x1f%s",
    ]);
  } catch {
    return days;
  }
  for (const chunk of raw.split("\x1e").filter((c) => c.trim())) {
    const [head, ...rest] = chunk.split("\n");
    const [short, date, at, ...subj] = head.split("\x1f");
    const files = rest
      .map((l) => /^(-|\d+)\t(-|\d+)\t(.+)$/.exec(l.trim()))
      .filter((m): m is RegExpExecArray => !!m)
      .map((m) => ({ path: m[3], added: num(m[1]), deleted: num(m[2]) }));
    const list = days.get(date) ?? [];
    list.push({ short, subject: subj.join("\x1f").trim(), at: Number(at) * 1000, files });
    days.set(date, list);
  }
  return days;
}
