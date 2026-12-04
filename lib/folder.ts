import { createHash } from "node:crypto";
import type { LogType, LogStatus } from "./types";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ymd } from "./dates";
import { journalRows, recordJournal } from "./db";
import { isRepo } from "./git";
import { commitsByDay, lastCommitTimes, trackedFiles, workingDelta, type DayCommit, type FileDelta } from "./gitchanges";

export interface FileChange {
  path: string; // relative, forward slashes
  time: number; // mtime ms (commit time for committed files)
  status?: string; // M modified, A added, ? new, C committed that day, T saved earlier and committed later (dated by the file)
  added?: number | null; // lines added / removed, when known
  deleted?: number | null;
  where?: string[]; // function / section names the edits sit in
}
export interface DocumentedChange {
  ref: string;
  title: string;
  detail?: string;
  type: LogType;
  logged: boolean;
  suggestedStatus: LogStatus;
  statusEvidence: string;
  saved?: { title: string; area: string; type: LogType; status: LogStatus };
}
export interface DayActivity {
  date: string;
  files: FileChange[];
  areas: { area: string; n: number }[];
  suggestion: string;
  notes: DocumentedChange[];
  commits?: { short: string; subject: string }[]; // commits made that day
}

const SKIP_DIRS = new Set(["node_modules", ".git", ".next", "dist", "build", "out", "__pycache__", ".venv", "venv", ".turbo", ".cache", "coverage"]);
const SKIP_FILE = /(\.(log|tmp|pyc|sqlite3?|db|db-journal)$|^~\$|\.DS_Store$|Thumbs\.db$)/i;

/** Files that belong to the project: git's view (tracked + untracked, minus .gitignore) when it is a repo, else a filtered walk. */
function projectFiles(dir: string): Promise<string[]> {
  if (isRepo(dir)) {
    return new Promise((resolve) => {
      execFile("git", ["-C", dir, "-c", "core.quotepath=off", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], { maxBuffer: 50 * 1024 * 1024, windowsHide: true }, (err, out) => {
        if (err) resolve(walk(dir));
        else resolve(out.split("\0").filter(Boolean));
      });
    });
  }
  return Promise.resolve(walk(dir));
}

function walk(root: string, limit = 20000): string[] {
  const out: string[] = [];
  const go = (rel: string) => {
    if (out.length >= limit) return;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const r = rel ? rel + "/" + e.name : e.name;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name) && !e.name.startsWith(".")) go(r);
      } else out.push(r);
    }
  };
  go("");
  return out;
}

// Translate file names into work areas. A file timestamp shows which area was
// touched, but cannot establish exactly what changed or whether it is finished.
function plainArea(file: string): string {
  const name = file.toLowerCase().replace(/\\/g, "/");
  const base = name.split("/").pop() ?? name;
  const training: Record<string, string> = {
    "01-intro.html": "บทนำระบบ M-Flow",
    "02-technology.html": "เทคโนโลยี M-Flow",
    "03-transaction-anatomy.html": "เนื้อหาเกี่ยวกับรายการรถผ่านทาง",
    "04-vehicle-classification.html": "เนื้อหาการจำแนกประเภทรถ",
    "05-common-errors.html": "เนื้อหาข้อผิดพลาดที่พบบ่อย",
    "06-audit-workflow.html": "ขั้นตอนการตรวจสอบ",
    "07-dispute-types.html": "ประเภทข้อโต้แย้ง",
    "08-interactive-audit.html": "กิจกรรมฝึกตรวจสอบ",
    "09-glossary.html": "คำศัพท์ที่เกี่ยวข้อง",
  };
  if (training[base]) return training[base];
  if (/storyboard|training|glossary/.test(name)) return "เนื้อหาสื่อฝึกอบรม";
  if (/readme|handoff|changelog|claude|\.md$/.test(base)) return "เอกสารและข้อมูลประกอบงาน";
  if (/test[s]?\/|test_|spec\.|regression/.test(name)) return "การตรวจสอบความถูกต้องของระบบ";
  if (/\.(png|jpe?g|gif|webp|svg|mp4|webm|woff2?)$/.test(base)) return "รูปภาพและสื่อประกอบ";
  if (/\.css$|theme|style|layout|design/.test(name)) return "หน้าตาและการจัดวางของเว็บ";
  if (/r05|reconcil|match_data/.test(name)) return "การเทียบและตรวจสอบข้อมูล";
  if (/web.?paid|payment|billing|settlement/.test(name)) return "ข้อมูลการชำระเงิน";
  if (/performance|efficiency|perf_metrics|score/.test(name)) return "สรุปประสิทธิภาพการทำงาน";
  if (/dispute|rebuttal|judgment|decision|review|exception/.test(name)) return "การตรวจสอบและผลข้อโต้แย้ง";
  if (/vehicle.class|towing|road_context/.test(name)) return "ข้อมูลประเภทรถและรถลาก";
  if (/report|export|summary|dashboard|chart/.test(name)) return "หน้าสรุปและรายงาน";
  if (/transaction|tx_overview|activity|calendar|log_analysis/.test(name)) return "ข้อมูลรายการและประวัติการทำงาน";
  if (/auth|login|user|security/.test(name)) return "การเข้าใช้งานและจัดการผู้ใช้";
  if (/deploy|config|package|requirements|docker|lock\b/.test(name)) return "การตั้งค่าระบบ";
  if (/\.(sql|csv|xlsx?|json)$|database|data\//.test(name)) return "ข้อมูลที่ใช้ในระบบ";
  if (/\.(html|tsx|jsx)$|frontend|components/.test(name)) return "หน้าเว็บและการใช้งาน";
  if (/\.(py|ts|js)$|backend/.test(name)) return "การทำงานของระบบ";
  return "ไฟล์ประกอบโปรเจกต์";
}

function summarize(areas: { area: string; n: number }[]): string {
  const names = areas.map(({ area }) => area);
  if (!names.length) return "มีการอัปเดตโปรเจกต์";
  const shown = names.slice(0, 3).join(" • ");
  return "อัปเดต " + shown + (names.length > 3 ? " และส่วนอื่น ๆ" : "");
}

// The changelog describes work performed. Only use explicit implementation or
// testing evidence, and give precedence to unfinished work recorded in the note.
function inferProgress(title: string, body: string[]): { suggestedStatus: LogStatus; statusEvidence: string } {
  // Ignore quoted labels such as "ยังไม่เสร็จ" which describe a feature.
  const text = [title, ...body].join("\n").replace(/"[^"\n]*"|“[^”\n]*”/g, "");
  const outcomeLines = body.map(line => line.replace(/^\s*[-*]\s*/, "").replace(/\*\*/g, "").trim());
  const explicit = outcomeLines.find(line => /^สถานะ\s*[:：]/.test(line))?.replace(/^สถานะ\s*[:：]\s*/, "").trim();
  const statuses: Record<string, LogStatus> = {
    "ทำเสร็จ": "done", "เสร็จ": "done", "เสร็จสมบูรณ์": "done", "กำลังพัฒนา": "wip", "กำลังดำเนินการ": "wip", "ยังไม่เสร็จ": "wip",
    "ติดปัญหา": "blocked", "ยังไม่เริ่ม": "notstarted", "หยุดก่อน": "paused", "กำลังสอบถาม": "asking", "ยังไม่ยืนยัน": "unconfirmed",
  };
  if (explicit && Object.hasOwn(statuses, explicit)) return { suggestedStatus: statuses[explicit], statusEvidence: `สถานะจาก CHANGELOG.md: ${explicit}` };
  const pending = outcomeLines.some(line => /^(?:งานที่เหลือ|ยังไม่เสร็จ|ยังไม่ได้(?:แก้|ทำ)|รอแก้ไข|ต้องแก้ต่อ|กำลังพัฒนา)/.test(line));
  if (pending) return { suggestedStatus: "wip", statusEvidence: "บันทึกระบุว่ายังมีส่วนที่ต้องทำต่อ" };
  const blocked = outcomeLines.some(line => /^(?:ติดปัญหา(?:อยู่|ที่)|ทำต่อไม่ได้|ทดสอบไม่ผ่าน)/.test(line));
  if (blocked) return { suggestedStatus: "blocked", statusEvidence: "บันทึกระบุปัญหาที่ยังติดอยู่" };

  const passed = /(?:ทดสอบ|test[s]?|TypeScript|tsc|eslint|compile|build|pytest)[^\n]{0,160}(?:ผ่าน|\d+ passed)|เรียบร้อยแล้ว|แก้เสร็จ|ทำเสร็จ/.test(text);
  const applied = outcomeLines.some(line => /ตอนนี้|แก้ให้|แก้แล้ว|ปรับให้|ปรับ(?:หน้าตา|การ|รายงาน|สูตร)|เปลี่ยน(?:เป็น|ไป|ชื่อ|ให้)|เพิ่ม(?:หน้า|เมนู|ปุ่ม|ฟิลด์|คอลัมน์|การ|ชุด|แผง|ตัวกรอง)|แสดง(?:ผล|ข้อมูล|รายการ|:|เฉพาะ)|ย้าย|เอา.+ออก|กลับไปใช้|รองรับ|ใช้.+แทน|ลดจาก|เหลือไม่ถึง|ทดสอบแล้ว/.test(line));
  if (passed || applied) {
    const qaPending = /ยังไม่ได้(?:ทดสอบ|ดูหน้าจริง|ยืนยันภาพจริง|ตรวจสอบ)|ยังไม่(?:ได้)?ทดสอบ|รอทดสอบ/.test(text);
    return { suggestedStatus: "done", statusEvidence: qaPending
      ? "ทำส่วนที่ระบุแล้ว ยังมีการทดสอบหรือยืนยันผลเพิ่มเติม"
      : passed ? "บันทึกระบุว่าทำเสร็จหรือทดสอบผ่าน" : "บันทึกอธิบายการเปลี่ยนแปลงที่ทำแล้ว" };
  }
  if (/ยังไม่เสร็จ|ยังไม่ได้(?:แก้|ทำ|ทดสอบ|ดูหน้าจริง)|รอ(?:แก้ไข|ทดสอบ)/.test(text)) return { suggestedStatus: "wip", statusEvidence: "บันทึกระบุว่ายังมีงานหรือการทดสอบที่เหลือ" };
  return { suggestedStatus: "unconfirmed", statusEvidence: "ยังไม่มีข้อความยืนยันว่าทำเสร็จ" };
}

function changeDetail(body: string[]): string {
  return body.map(line => line.replace(/^\s*[-*]\s*/, "").replace(/\*\*/g, "").trim())
    .filter(line => line && !/^สถานะ\s*[:：]/.test(line) && !/^(ทำเสร็จ|กำลังพัฒนา|ยังไม่เสร็จ|ติดปัญหา)$/.test(line))
    .map(line => line.replace(/^รายละเอียด\s*[:：]\s*/, ""))
    .join("\n").slice(0, 5000);
}

// Projects without a CHANGELOG.md often keep their work record in a handoff / notes file, as headings that carry a date,
// e.g. "## Visual redesign — theme D (2026-09-29)". Those headings are read as dated notes.
const NOTE_FILES = ["PROJECT-HANDOFF.md", "HANDOFF.md", "HANDOFF_UPDATE.md", "CLAUDE.md"];

type Reader = (name: string) => string | null;
const fsReader = (dir: string): Reader => (name) => {
  try {
    return fs.readFileSync(path.join(dir, name), "utf8");
  } catch {
    return null;
  }
};

function datedHeadingNotes(read: Reader, from: string, to: string): Map<string, DocumentedChange[]> {
  const out = new Map<string, DocumentedChange[]>();
  for (const name of NOTE_FILES) {
    const text = read(name);
    if (text == null) continue;
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const h = /^(#{2,3})\s+(.+)$/.exec(lines[i]);
      if (!h) continue;
      const dm = /(\d{4}-\d{2}-\d{2})/.exec(h[2]);
      if (!dm || dm[1] < from || dm[1] > to) continue;
      if (/as of|pending|known|file map|ที่ยังค้าง/i.test(h[2])) continue; // status snapshots and reference sections, not work done
      const date = dm[1];
      const title = h[2].replace(/`/g, "").replace(/\s*[—–-]?\s*\(?\d{4}-\d{2}-\d{2}\)?:?/, " ").replace(/\s+/g, " ").replace(/[—–:\-\s]+$/, "").trim();
      if (!title) continue;
      let type: LogType = "improve";
      if (/\b(fix|bug)/i.test(title) || /^แก้/.test(title)) type = "fix";
      else if (/\b(add|new|brand new)\b/i.test(title) || /^เพิ่ม/.test(title)) type = "feature";
      else if (/audit|check|review|fact-check|ตรวจ/i.test(title)) type = "review";
      else if (/design|theme|visual|layout|redesign/i.test(title)) type = "ui";
      const body: string[] = [];
      for (let j = i + 1; j < lines.length; j++) {
        const next = /^(#{1,6})\s/.exec(lines[j]);
        if (next && next[1].length <= h[1].length) break;
        body.push(lines[j]);
      }
      const ref = "changelog:" + date + ":" + createHash("sha256").update(name + "|" + title).digest("hex").slice(0, 10);
      const list = out.get(date) ?? [];
      if (!list.some((n) => n.ref === ref)) list.push({ ref, title, detail: changeDetail(body), type, logged: false, ...inferProgress(title, body) });
      out.set(date, list);
    }
  }
  return out;
}

/** Dated headings from the project's own development notes. */
function documentedChanges(read: Reader, from: string, to: string): Map<string, DocumentedChange[]> {
  const changes = new Map<string, DocumentedChange[]>();
  const content = read("CHANGELOG.md");
  if (content == null) return datedHeadingNotes(read, from, to);
  const lines = content.split(/\r?\n/);
  let date = "";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const heading = /^##\s+(\d{4}-\d{2}-\d{2})\b/.exec(line);
    if (heading) { date = heading[1]; continue; }
    if (line.startsWith("## ")) { date = ""; continue; }
    if (!date || date < from || date > to || !line.startsWith("### ")) continue;
    const title = line.slice(4).replace(/`[^`]+`/g, "").replace(/\s+/g, " ").trim();
    if (!title) continue;
    let type: LogType = "improve";
    if (/^(เพิ่ม|เมนูใหม่|หน้าใหม่|ปุ่มใหม่)|: เพิ่ม|: เมนูใหม่/.test(title)) type = "feature";
    else if (/^(แก้|แก้ไข)|แก้ข้อผิดพลาด/.test(title)) type = "fix";
    else if (/^(ทดสอบ|ตรวจยอด|ตรวจสอบ)/.test(title)) type = "review";
    const ref = "changelog:" + date + ":" + createHash("sha256").update(title).digest("hex").slice(0, 10);
    const body: string[] = [];
    for (let j = i + 1; j < lines.length && !/^#{2,3}\s/.test(lines[j]); j++) body.push(lines[j]);
    const completion = inferProgress(title, body);
    const list = changes.get(date) ?? [];
    if (!list.some(n => n.ref === ref)) list.push({ ref, title, detail: changeDetail(body), type, logged: false, ...completion });
    changes.set(date, list);
  }
  return changes;
}

const baseName = (p: string) => p.split("/").pop() || p;
const changeSize = (f: FileChange) => (f.added ?? 0) + (f.deleted ?? 0);
const lines = (f: FileChange) => (f.added == null ? "" : ` (+${f.added} −${f.deleted ?? 0})`);

/** A short line saying what the day's work was: commit messages first, then the biggest edited files. */
function describeDay(files: FileChange[], commits: DayCommit[]): string {
  const parts: string[] = [];
  const subjects = commits.map((c) => c.subject).filter(Boolean);
  if (subjects.length) parts.push(subjects.slice(0, 2).join("; ") + (subjects.length > 2 ? ` และอีก ${subjects.length - 2} commit` : ""));
  const open = files.filter((f) => f.status === "M" || f.status === "A" || f.status === "?").sort((a, b) => changeSize(b) - changeSize(a));
  const saved = files.filter((f) => f.status === "T");
  if (open.length) {
    const top = open.slice(0, 2).map((f) => baseName(f.path) + lines(f)).join(", ");
    parts.push(`${subjects.length ? "ยังไม่ commit: " : "แก้ "}${top}${open.length > 2 ? ` และอีก ${open.length - 2} ไฟล์` : ""}`);
  }
  if (saved.length) {
    const names = saved.slice(0, 2).map((f) => baseName(f.path)).join(", ");
    parts.push(`${parts.length ? "ไฟล์ที่แก้ก่อน commit: " : "แก้ "}${names}${saved.length > 2 ? ` และอีก ${saved.length - 2} ไฟล์` : ""}`);
  }
  return parts.join(" · ").slice(0, 220);
}

/**
 * Per-day work for a git project: files that really differ from the last commit (dated by when they were last saved),
 * what earlier scans saw on earlier days (the journal), and the commits made that day with their messages.
 */
async function gitActivity(dir: string, from: string, to: string, delta: FileDelta[], projectId?: number): Promise<DayActivity[]> {
  const days = new Map<string, Map<string, FileChange>>();
  const put = (day: string, f: FileChange) => {
    if (day < from || day > to) return;
    const m = days.get(day) ?? new Map<string, FileChange>();
    if (!m.has(f.path)) m.set(f.path, f);
    days.set(day, m);
  };

  // 1. what differs from HEAD right now
  const current: FileChange[] = [];
  for (const d of delta) {
    if (d.status === "D" || SKIP_FILE.test(d.path)) continue;
    let st: fs.Stats;
    try {
      st = fs.statSync(path.join(dir, d.path));
    } catch {
      continue;
    }
    if (!st.isFile()) continue;
    const f: FileChange = { path: d.path, time: st.mtimeMs, status: d.status, added: d.added, deleted: d.deleted, where: d.where };
    current.push(f);
    put(ymd(st.mtime), f);
  }

  // 2. remember it, and bring back what earlier scans saw on earlier days (a file saved again later keeps its older days)
  if (projectId) {
    recordJournal(projectId, current.map((f) => ({ path: f.path, mtime: f.time, day: ymd(new Date(f.time)), status: f.status ?? "M", added: f.added ?? null, deleted: f.deleted ?? null, where: f.where ?? [] })));
    for (const j of journalRows(projectId, from, to)) put(j.day, { path: j.path, time: j.mtime, status: j.status, added: j.added, deleted: j.deleted, where: j.where });
  }

  // 3. commits of each day
  const commits = await commitsByDay(dir, from, to);
  for (const [day, list] of commits) {
    for (const c of list) for (const cf of c.files) put(day, { path: cf.path, time: c.at, status: "C", added: cf.added, deleted: cf.deleted });
    if (!days.has(day)) days.set(day, new Map());
  }

  // 4. work saved on an earlier day and committed later: the file date is the day it was worked on. Files merely touched
  //    after their last commit (content unchanged) are left out.
  const changedNow = new Set(delta.map((d) => d.path));
  const [tracked, lastCommit] = await Promise.all([trackedFiles(dir), lastCommitTimes(dir)]);
  for (const rel of tracked) {
    if (changedNow.has(rel) || SKIP_FILE.test(rel)) continue;
    const committedAt = lastCommit.get(rel);
    if (committedAt === undefined) continue;
    let st: fs.Stats;
    try {
      st = fs.statSync(path.join(dir, rel));
    } catch {
      continue;
    }
    if (!st.isFile() || st.mtimeMs > committedAt + 120_000) continue; // saved after it was last committed = touched, not edited
    put(ymd(st.mtime), { path: rel, time: st.mtimeMs, status: "T", added: null, deleted: null });
  }

  const notes = documentedChanges(fsReader(dir), from, to);
  for (const date of notes.keys()) if (!days.has(date)) days.set(date, new Map());

  return [...days.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, m]) => {
      const fl = [...m.values()].sort((a, b) => b.time - a.time);
      const counts = new Map<string, number>();
      fl.forEach((f) => {
        const a = plainArea(f.path);
        counts.set(a, (counts.get(a) ?? 0) + 1);
      });
      const areas = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([area, n]) => ({ area, n }));
      const dayCommits = commits.get(date) ?? [];
      return {
        date,
        files: fl,
        areas,
        suggestion: fl.length || dayCommits.length ? describeDay(fl, dayCommits) || summarize(areas) : summarize(areas),
        notes: notes.get(date) ?? [],
        commits: dayCommits.map((c) => ({ short: c.short, subject: c.subject })),
      };
    });
}

/** Files modified on each day between from and to (inclusive), newest day first. */
export async function folderActivity(dir: string, from: string, to: string, projectId?: number): Promise<DayActivity[]> {
  if (!dir || !fs.existsSync(dir)) throw new Error("ไม่พบโฟลเดอร์ " + dir);
  // A git project is read through git (real differences + commits); anything else falls back to file times.
  const delta = await workingDelta(dir).catch(() => null);
  if (delta) return gitActivity(dir, from, to, delta, projectId);
  const files = await projectFiles(dir);
  const days = new Map<string, FileChange[]>();
  for (const rel of files) {
    if (SKIP_FILE.test(rel)) continue;
    let st: fs.Stats;
    try {
      st = fs.statSync(path.join(dir, rel));
    } catch {
      continue; // deleted in working tree
    }
    if (!st.isFile()) continue;
    const d = ymd(st.mtime);
    if (d < from || d > to) continue;
    const list = days.get(d) ?? [];
    list.push({ path: rel.replace(/\\/g, "/"), time: st.mtimeMs });
    days.set(d, list);
  }
  const notes = documentedChanges(fsReader(dir), from, to);
  for (const date of notes.keys()) if (!days.has(date)) days.set(date, []);
  return [...days.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, fl]) => {
      const counts = new Map<string, number>();
      fl.forEach((f) => {
        const a = plainArea(f.path);
        counts.set(a, (counts.get(a) ?? 0) + 1);
      });
      const areas = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([area, n]) => ({ area, n }));
      return {
        date,
        files: fl.sort((a, b) => b.time - a.time),
        areas,
        suggestion: summarize(areas),
        notes: notes.get(date) ?? [],
      };
    });
}

/** The same per-day view, built from what the visitor's browser read from a folder on their own computer (no git there). */
export function uploadActivity(files: { path: string; day: string; time: number }[], docs: Record<string, string>, from: string, to: string): DayActivity[] {
  const days = new Map<string, FileChange[]>();
  for (const f of files) {
    if (SKIP_FILE.test(f.path) || f.day < from || f.day > to) continue;
    const list = days.get(f.day) ?? [];
    list.push({ path: f.path, time: f.time });
    days.set(f.day, list);
  }
  const notes = documentedChanges((name) => docs[name] ?? null, from, to);
  for (const date of notes.keys()) if (!days.has(date)) days.set(date, []);
  return [...days.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, fl]) => {
      const counts = new Map<string, number>();
      fl.forEach((f) => counts.set(plainArea(f.path), (counts.get(plainArea(f.path)) ?? 0) + 1));
      const areas = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([area, n]) => ({ area, n }));
      return { date, files: fl.sort((a, b) => b.time - a.time), areas, suggestion: summarize(areas), notes: notes.get(date) ?? [] };
    });
}
