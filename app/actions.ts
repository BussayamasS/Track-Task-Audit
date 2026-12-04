"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { current, enter, listTeams, requireAdmin } from "@/lib/auth";
import { notifyTaskChange } from "@/lib/notifications";
import { taskMembersOf } from "@/lib/shared";
import { resyncShared } from "@/lib/share-sync";
import { joinCycle, leaveCycle, pushAll } from "@/lib/cycle-group";
import { leaveTask, linkTask, ownerIds, pullTasksQuietly, pushAllTasks, relinkTask } from "@/lib/task-group";
import { db, getProject, listCycleReviews, listCycles, listLogs, listProjects, listTemplate, listTopics, listWorkCategories, purgeAttachments, readHandle, tx } from "@/lib/db";
import { listCommits, scanRepos } from "@/lib/git";
import { folderActivity, uploadActivity, type DayActivity } from "@/lib/folder";
import { fileDiff } from "@/lib/gitchanges";
import { addDays, isDate, today } from "@/lib/dates";
import { ITEM_STATUS, LOG_STATUS, LOG_TYPES, PROJECT_COLORS, PRIORITY, TOPIC_STATUS, type Commit, type ItemStatus, type LogStatus, type LogType, type TopicStatus } from "@/lib/types";

const refresh = () => {
  const context = current();
  if (context && !context.viewing) {
    const affected = new Set([context.me.id]);
    try { for (const id of pushAll(context.me.id)) affected.add(id); } catch (error) { console.error("cycle sync", error); }
    try { for (const id of pushAllTasks(context.me.id)) affected.add(id); } catch (error) { console.error("task sync", error); }
    for (const id of affected) {
      try { resyncShared(id); } catch (error) { console.error("board sync", error); }
    }
  }
  revalidatePath("/", "layout");
};
const str = (v: unknown, max = 5000) => String(v ?? "").trim().slice(0, max);
const date = (v: unknown) => (isDate(String(v ?? "")) ? String(v) : "");
const idOrNull = (v: unknown) => (v == null || v === "" ? null : Number(v));
const pick = <T extends string>(v: unknown, map: Record<T, unknown>, fallback: T): T =>
  (Object.keys(map) as T[]).includes(v as T) ? (v as T) : fallback;

/* ---------- logs ---------- */
export interface LogInput {
  id?: number;
  date: string;
  projectId: number | null;
  area: string;
  type: string;
  title: string;
  detail: string;
  status: string;
  ref: string;
}

export async function saveLog(input: LogInput) {
  enter(await cookies(), true);
  const title = str(input.title, 300);
  if (!title) throw new Error("ต้องใส่ว่าทำอะไร");
  const now = Date.now();
  const vals = [
    date(input.date) || today(), idOrNull(input.projectId), str(input.area, 120),
    pick<LogType>(input.type, LOG_TYPES, "other"), title, str(input.detail),
    pick<LogStatus>(input.status, LOG_STATUS, "done"), str(input.ref, 200),
  ] as const;
  if (input.id) {
    db.prepare("UPDATE logs SET date=?, project_id=?, area=?, type=?, title=?, detail=?, status=?, ref=?, updated_at=? WHERE id=?")
      .run(...vals, now, input.id);
  } else {
    db.prepare("INSERT INTO logs (date, project_id, area, type, title, detail, status, ref, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run(...vals, now, now);
  }
  refresh();
}

/* ---------- general work: anything that is not a web project, filed under the user's own categories ---------- */
export interface WorkInput {
  id?: number;
  date: string;
  title: string;
  categoryId: number | null;
  categoryName?: string;
  teamId?: number | null;
  status: string;
  minutes: number | null;
  cycleId: number | null;
  parentId?: number | null; // make this a subtask of that big task
  detail: string;
  ref: string;
  targetDate?: string;
  doneDate?: string;
  project?: string;
  owners?: string;
  priority?: string;
  progressText?: string;
  progressDate?: string;
}

export async function saveWork(input: WorkInput): Promise<number> {
  const { me } = enter(await cookies(), true);
  const title = str(input.title, 300);
  if (!title) throw new Error("ต้องใส่ว่าทำอะไร");
  const mins = Number(input.minutes);
  const parentId = idOrNull(input.parentId);
  if (parentId) {
    const p = db.prepare("SELECT id, parent_id, project_id, team_id FROM logs WHERE id=?").get(parentId) as { id: number; parent_id: number | null; project_id: number | null; team_id: number | null } | undefined;
    if (!p || p.project_id != null || p.parent_id != null || parentId === input.id) throw new Error("เลือกงานใหญ่ไม่ถูกต้อง (งานย่อยทำได้ชั้นเดียว)");
    if (input.id && db.prepare("SELECT 1 FROM logs WHERE parent_id=?").get(input.id)) throw new Error("งานนี้มีงานย่อยอยู่แล้ว จึงเป็นงานย่อยของงานอื่นไม่ได้");
  }
  const status = pick<LogStatus>(input.status, LOG_STATUS, "done");
  const day = date(input.date) || today();
  // a finished piece of work has a finish day: the one given, else the day it was done
  const doneDate = status === "done" ? date(input.doneDate) || day : date(input.doneDate);
  const now = Date.now();
  const previous = input.id ? db.prepare("SELECT owners, team_id, group_key FROM logs WHERE id=? AND project_id IS NULL").get(input.id) as { owners: string; team_id: number | null; group_key: string | null } | undefined : undefined;
  const inherited = parentId ? (db.prepare("SELECT team_id FROM logs WHERE id=?").get(parentId) as { team_id: number | null }).team_id : null;
  const teamId = parentId ? inherited : input.teamId === undefined ? previous?.team_id ?? null : input.teamId;
  const teams = listTeams();
  if (previous?.team_id != null && !teams.some(t => t.id === previous.team_id && t.memberIds.includes(me.id))) throw new Error("ไม่มีสิทธิ์แก้ไขงานทีมนี้");
  if (teamId != null && !teams.some(t => t.id === teamId && t.memberIds.includes(me.id))) throw new Error("กรุณาเลือกทีมที่เป็นสมาชิก");
  if (previous?.team_id != null && teamId !== previous.team_id) throw new Error("งานทีมต้องอยู่ในทีมเดิม");
  if (teamId != null && (previous?.team_id !== teamId || previous?.owners !== str(input.owners, 200))) {
    const memberIds = teams.find(t => t.id === teamId)?.memberIds ?? [];
    const existing = previous?.group_key && previous.team_id == null ? taskMembersOf(previous.group_key).map(m => m.userId) : [];
    if ([...ownerIds(str(input.owners, 200)), ...existing].some(id => !memberIds.includes(id))) throw new Error("ผู้รับผิดชอบร่วมต้องเป็นสมาชิกทีมที่เลือก");
  }
  const savedId = tx(() => {
    let cat = idOrNull(input.categoryId) ? db.prepare("SELECT id, name FROM work_categories WHERE id=?").get(Number(input.categoryId)) as { id: number; name: string } | undefined : undefined;
    if (input.categoryName !== undefined) {
      const name = str(input.categoryName, 60);
      cat = name ? db.prepare("SELECT id, name FROM work_categories WHERE lower(name)=lower(?)").get(name) as { id: number; name: string } | undefined : undefined;
      if (name && !cat) {
        const sort = Number((db.prepare("SELECT COALESCE(MAX(sort),-1)+1 AS n FROM work_categories").get() as { n: number }).n);
        const color = PROJECT_COLORS[sort % PROJECT_COLORS.length][0];
        const id = Number(db.prepare("INSERT INTO work_categories (name,color,sort) VALUES (?,?,?)").run(name,color,sort).lastInsertRowid);
        cat = { id, name };
      }
    }
    const vals = [
      day, cat?.name ?? "", title, str(input.detail), status, str(input.ref, 300),
      cat?.id ?? null, Number.isFinite(mins) && mins > 0 ? Math.round(mins) : null, idOrNull(input.cycleId), parentId,
      date(input.targetDate), doneDate, str(input.project, 200), str(input.owners, 200),
      input.priority && input.priority in PRIORITY ? input.priority : "",
    ] as const;

    if (input.id) {
      const updated = db.prepare("UPDATE logs SET date=?, area=?, title=?, detail=?, status=?, ref=?, category_id=?, minutes=?, cycle_id=?, parent_id=?, target_date=?, done_date=?, proj=?, owners=?, priority=?, team_id=?, updated_at=? WHERE id=? AND project_id IS NULL")
        .run(...vals, teamId, now, input.id);
      if (!updated.changes) throw new Error("ไม่พบงานที่ต้องการแก้ไข");
    } else {
      db.prepare("INSERT INTO logs (date, project_id, area, type, title, detail, status, ref, category_id, minutes, cycle_id, parent_id, target_date, done_date, proj, owners, priority, team_id, created_at, updated_at) VALUES (?,NULL,?, 'other', ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .run(...vals, teamId, now, now);
    }
    const id = input.id ?? (db.prepare("SELECT last_insert_rowid() AS id").get() as { id: number }).id;
    if (!parentId) db.prepare("UPDATE logs SET team_id=? WHERE parent_id=?").run(teamId, id);
    const progress = str(input.progressText, 2000);
    if (progress) {
      db.prepare("INSERT INTO log_updates (log_id, at, text) VALUES (?,?,?)").run(id, date(input.progressDate) || today(), progress);
    }
    return id;
  });
  try {
    if (previous && previous.owners !== str(input.owners, 200)) relinkTask(me.id, savedId);
    else linkTask(me.id, savedId);
  } catch { /* linking owners is a side effect: never fail the save */ }
  refresh();
  notifyTaskChange(me.id, me.id, savedId, "assignment", previous?.owners ?? "", str(input.owners, 200));
  if (str(input.progressText, 2000)) notifyTaskChange(me.id, me.id, savedId, "progress_mention", "", str(input.progressText, 2000));
  return savedId;
}

/** Change where a saved task is displayed without recreating it or editing its fields. */
export async function setWorkTeam(logId: number, teamId: number | null) {
  const { me } = enter(await cookies(), true);
  pullTasksQuietly(me.id, null);
  const log = db.prepare("SELECT id, team_id, group_key, owners, updated_at FROM logs WHERE id=? AND project_id IS NULL AND parent_id IS NULL").get(logId) as { id: number; team_id: number | null; group_key: string | null; owners: string; updated_at: number } | undefined;
  if (!log) throw new Error("ไม่พบงานหลัก");
  const teams = listTeams();
  const oldTeam = teams.find(t => t.id === log.team_id);
  const newTeam = teams.find(t => t.id === teamId);
  if (log.team_id != null && !oldTeam?.memberIds.includes(me.id)) throw new Error("ไม่มีสิทธิ์แก้ไขงานทีมนี้");
  if (teamId != null && !newTeam?.memberIds.includes(me.id)) throw new Error("กรุณาเลือกทีมที่เป็นสมาชิก");
  if (log.team_id === teamId) return;
  if (log.team_id != null && teamId != null) throw new Error("กรุณาเปลี่ยนเป็นงานส่วนตัวก่อนเลือกทีมใหม่");
  const members = log.group_key ? taskMembersOf(log.group_key) : [];
  const scope = newTeam ?? oldTeam;
  if (scope && [...ownerIds(log.owners), ...members.map(m => m.userId)].some(id => !scope.memberIds.includes(id))) throw new Error("กรุณาตรวจสอบผู้รับผิดชอบให้เป็นสมาชิกทีมก่อนเปลี่ยนประเภทงาน");
  let updatedAt = Math.max(Date.now(), log.updated_at + 1);
  for (const member of members) {
    const row = readHandle(member.userId).prepare("SELECT updated_at FROM logs WHERE id=?").get(member.logId) as { updated_at: number } | undefined;
    if (row) updatedAt = Math.max(updatedAt, row.updated_at + 1);
  }
  tx(() => {
    db.prepare("UPDATE logs SET team_id=?, updated_at=? WHERE id=? OR parent_id=?").run(teamId, updatedAt, logId, logId);
  });
  if (teamId != null) {
    try { linkTask(me.id, logId); } catch (error) { console.error("task linking", error); }
  }
  refresh();
}

/** Create or edit a category; returns its id. A new name that already exists returns the existing one. */
export async function saveCategory(input: { id?: number; name: string; color: string }): Promise<number> {
  enter(await cookies(), true);
  const name = str(input.name, 60);
  if (!name) throw new Error("ต้องใส่ชื่อหมวด");
  const color = /^#[0-9a-f]{6}$/i.test(input.color) ? input.color : "#5f7a3f";
  let id = input.id;
  tx(() => {
    const same = db.prepare("SELECT id FROM work_categories WHERE lower(name)=lower(?) AND id IS NOT ?").get(name, id ?? null) as { id: number } | undefined;
    if (same) {
      if (!id) id = same.id;
      else throw new Error("มีหมวดชื่อนี้อยู่แล้ว");
      return;
    }
    if (id) {
      db.prepare("UPDATE work_categories SET name=?, color=? WHERE id=?").run(name, color, id);
      db.prepare("UPDATE logs SET area=?, updated_at=? WHERE category_id=? AND area<>?").run(name, Date.now(), id, name); // keep the name shown on older entries in step
    } else {
      const n = (db.prepare("SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM work_categories").get() as { n: number }).n;
      id = Number(db.prepare("INSERT INTO work_categories (name, color, sort) VALUES (?,?,?)").run(name, color, n).lastInsertRowid);
    }
  });
  refresh();
  return id!;
}

/** Entries keep their text (area) but are no longer linked to the removed category. */
export async function deleteCategory(id: number) {
  enter(await cookies(), true);
  tx(() => {
    db.prepare("UPDATE logs SET category_id=NULL WHERE category_id=?").run(id);
    db.prepare("DELETE FROM work_categories WHERE id=?").run(id);
  });
  refresh();
}

export async function setLogStatus(id: number, status: string) {
  enter(await cookies(), true);
  const st = pick<LogStatus>(status, LOG_STATUS, "done");
  db.prepare("UPDATE logs SET status=?, done_date=CASE WHEN ?='done' AND done_date='' THEN ? WHEN ?<>'done' THEN '' ELSE done_date END, updated_at=? WHERE id=?").run(st, st, today(), st, Date.now(), id);
  refresh();
}

/** Add one dated line of progress to a piece of work (the date defaults to today). */
export async function addLogUpdate(logId: number, at: string, text: string) {
  const { me } = enter(await cookies(), true);
  const t = str(text, 2000);
  if (!t) throw new Error("ใส่ความคืบหน้าก่อน");
  if (!db.prepare("SELECT 1 FROM logs WHERE id=?").get(logId)) throw new Error("ไม่พบงานนี้");
  db.prepare("INSERT INTO log_updates (log_id, at, text) VALUES (?,?,?)").run(logId, date(at) || today(), t);
  db.prepare("UPDATE logs SET updated_at=? WHERE id=?").run(Date.now(), logId);
  refresh();
  notifyTaskChange(me.id, me.id, logId, "progress_mention", "", t);
}

export async function editLogUpdate(id: number, at: string, text: string) {
  const { me } = enter(await cookies(), true);
  const previous = db.prepare("SELECT log_id, text FROM log_updates WHERE id=?").get(id) as { log_id: number; text: string } | undefined;
  const t = str(text, 2000);
  if (!t) throw new Error("ใส่ความคืบหน้าก่อน");
  db.prepare("UPDATE log_updates SET at=?, text=? WHERE id=?").run(date(at) || today(), t, id);
  db.prepare("UPDATE logs SET updated_at=? WHERE id=(SELECT log_id FROM log_updates WHERE id=?)").run(Date.now(), id);
  refresh();
  if (previous) notifyTaskChange(me.id, me.id, previous.log_id, "progress_mention", previous.text, t);
}

export async function deleteLogUpdate(id: number) {
  enter(await cookies(), true);
  db.prepare("UPDATE logs SET updated_at=? WHERE id=(SELECT log_id FROM log_updates WHERE id=?)").run(Date.now(), id);
  db.prepare("DELETE FROM log_updates WHERE id=?").run(id);
  refresh();
}

/** Add a subtask to a big task in one go (title only): same category and cycle as the big task, dated today, not finished. */
export async function addSubtask(parentId: number, title: string): Promise<number> {
  enter(await cookies(), true);
  const t = str(title, 300);
  if (!t) throw new Error("ต้องใส่ชื่องานย่อย");
  const p = db.prepare("SELECT id, parent_id, project_id, area, category_id, cycle_id, team_id FROM logs WHERE id=?").get(parentId) as
    | { id: number; parent_id: number | null; project_id: number | null; area: string; category_id: number | null; cycle_id: number | null; team_id: number | null }
    | undefined;
  if (!p || p.project_id != null || p.parent_id != null) throw new Error("เพิ่มงานย่อยได้เฉพาะในงานใหญ่ของงานส่วนตัวหรืองานทีม");
  const now = Date.now();
  const r = db.prepare("INSERT INTO logs (date, project_id, area, type, title, detail, status, ref, category_id, minutes, cycle_id, parent_id, team_id, created_at, updated_at) VALUES (?,NULL,?,'other',?,'','wip','',?,NULL,?,?,?,?,?)")
    .run(today(), p.area, t, p.category_id, p.cycle_id, p.id, p.team_id, now, now);
  refresh();
  return Number(r.lastInsertRowid);
}

export async function deleteLog(id: number) {
  const { me } = enter(await cookies(), true);
  try { leaveTask(me.id, id); } catch { /* the others keep their copies */ }
  // a big task takes its subtasks with it
  const kids = (db.prepare("SELECT id FROM logs WHERE parent_id=?").all(id) as { id: number }[]).map((r) => r.id);
  purgeAttachments("log", [id, ...kids]);
  db.prepare("DELETE FROM logs WHERE parent_id=?").run(id);
  db.prepare("DELETE FROM logs WHERE id=?").run(id);
  refresh();
}

/* ---------- git import ---------- */
export async function fetchCommits(projectId: number, from: string, to: string, mineOnly: boolean): Promise<Commit[]> {
  enter(await cookies(), true);
  requireAdmin();
  const p = getProject(projectId);
  if (!p) throw new Error("ไม่พบโปรเจกต์");
  if (!p.repoPath) throw new Error(`ยังไม่ได้ตั้งโฟลเดอร์ repo ของ “${p.name}” ไปตั้งได้ที่หน้าตั้งค่า`);
  const commits = await listCommits(p.repoPath, date(from) || today(), date(to) || today(), mineOnly);
  const refs = (db.prepare("SELECT ref FROM logs WHERE project_id = ? AND ref <> ''").all(projectId) as { ref: string }[]).map((r) => r.ref);
  return commits.map((c) => ({ ...c, alreadyLogged: refs.some((r) => r.includes(c.short)) }));
}

/** Files changed per day in the project folder (by modified time), flagged when that day already has a log for the project. */
export async function fetchFolderActivity(projectId: number, from: string, to: string): Promise<(DayActivity & { logged: number })[]> {
  enter(await cookies(), true);
  requireAdmin();
  const p = getProject(projectId);
  if (!p) throw new Error("ไม่พบโปรเจกต์");
  if (!p.repoPath) throw new Error(`ยังไม่ได้ตั้งโฟลเดอร์ของ “${p.name}” ไปตั้งได้ที่หน้าตั้งค่า`);
  return withLogged(projectId, await folderActivity(p.repoPath, date(from) || today(), date(to) || today(), p.id));
}

/** Marks which days / notes already have entries saved for the project. */
function withLogged(projectId: number, days: DayActivity[]): (DayActivity & { logged: number })[] {
  const cnt = db.prepare("SELECT COUNT(*) AS n FROM logs WHERE project_id = ? AND date = ? AND detail LIKE 'ไฟล์ที่แก้:%'");
  const saved = new Map(listLogs().filter(l => l.projectId === projectId && l.ref.startsWith("changelog:")).map(l => [l.ref, l]));
  return days.map(d => ({
    ...d,
    logged: Number((cnt.get(projectId, d.date) as { n: number }).n),
    notes: d.notes.map(n => {
      const log = saved.get(n.ref);
      return { ...n, logged: !!log, saved: log ? { title: log.title, area: log.area, type: log.type, status: log.status } : undefined };
    }),
  }));
}

/**
 * The same view for a folder on the visitor's own computer: their browser reads the folder and sends file names, the day each
 * was last saved, and the text of the notes files. Nothing on the server's disk is read, so any signed-in person can use it.
 */
export async function analyzeUpload(
  projectId: number, from: string, to: string,
  files: { path: string; day: string; time: number }[], docs: Record<string, string>,
): Promise<(DayActivity & { logged: number })[]> {
  enter(await cookies(), true);
  if (!getProject(projectId)) throw new Error("ไม่พบโปรเจกต์");
  const clean = (Array.isArray(files) ? files : []).slice(0, 30000).flatMap((f) =>
    typeof f?.path === "string" && isDate(String(f.day)) && Number.isFinite(Number(f.time)) ? [{ path: f.path.slice(0, 400), day: String(f.day), time: Number(f.time) }] : [],
  );
  const texts: Record<string, string> = {};
  for (const name of ["CHANGELOG.md", "PROJECT-HANDOFF.md", "HANDOFF.md", "HANDOFF_UPDATE.md", "CLAUDE.md"]) if (typeof docs?.[name] === "string") texts[name] = docs[name].slice(0, 600 * 1024);
  return withLogged(projectId, uploadActivity(clean, texts, date(from) || today(), date(to) || today()));
}

/** The changed lines of one file of a project, for the "ดูที่แก้" button. */
export async function fetchFileDiff(projectId: number, rel: string, status: string): Promise<string> {
  enter(await cookies(), true);
  requireAdmin();
  const p = getProject(projectId);
  if (!p?.repoPath) throw new Error("ยังไม่ได้ตั้งโฟลเดอร์ของโปรเจกต์");
  return fileDiff(p.repoPath, rel, status);
}

export interface DayNoteInput {
  title: string;
  type: string;
  status: string;
  area: string;
  files: { path: string; added: number | null; deleted: number | null; where: string[] }[];
}

/** Save what was done on one day as several entries, each with the files (and the places in them) it covers. */
export async function saveDayNotes(projectId: number, day: string, entries: DayNoteInput[]): Promise<number> {
  enter(await cookies(), true);
  const d = date(day) || today();
  const now = Date.now();
  const ins = db.prepare("INSERT INTO logs (date, project_id, area, type, title, detail, status, ref, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)");
  let n = 0;
  tx(() => {
    entries.forEach((e, i) => {
      const title = str(e.title, 300);
      if (!title) return;
      // The header is what the Projects page recognises as "activity taken from the folder".
      const lines = e.files.slice(0, 60).map((f) => "- " + f.path + (f.added == null ? "" : ` (+${f.added} −${f.deleted ?? 0})`) + (f.where?.length ? " · " + f.where.slice(0, 3).join(", ") : ""));
      const detail = "ไฟล์ที่แก้:\n" + (lines.length ? lines.join("\n") : "- (ไม่ระบุไฟล์)") + (e.files.length > 60 ? `\n… และอีก ${e.files.length - 60} ไฟล์` : "");
      ins.run(d, projectId, str(e.area, 120), pick<LogType>(e.type, LOG_TYPES, "improve"), title, detail, pick<LogStatus>(e.status, LOG_STATUS, "wip"), "", now + i, now + i);
      n++;
    });
  });
  refresh();
  return n;
}

/** Today's unlogged folder activity for every project with a folder (for the reminder on the Today page). */
export async function todayActivity(): Promise<{ projectId: number; name: string; files: number }[]> {
  enter(await cookies());
  if (current()?.viewing) return []; // never read the server's folders on behalf of a visitor
  const t = today();
  const out: { projectId: number; name: string; files: number }[] = [];
  for (const p of listProjects().filter((x) => x.repoPath)) {
    const logged = (db.prepare("SELECT COUNT(*) AS n FROM logs WHERE project_id = ? AND date = ? AND detail LIKE 'ไฟล์ที่แก้:%'").get(p.id, t) as { n: number }).n;
    if (logged) continue;
    const days = await folderActivity(p.repoPath, t, t, p.id).catch(() => []);
    if (days[0]?.files.length) out.push({ projectId: p.id, name: p.name, files: days[0].files.length });
  }
  return out;
}

/** Update only imported notes whose completion has not been confirmed yet. */
export async function syncDocumentedStatuses(projectId: number, from: string, to: string) {
  enter(await cookies(), true);
  const days = await fetchFolderActivity(projectId, from, to);
  const update = db.prepare("UPDATE logs SET status=?, updated_at=? WHERE project_id=? AND ref=? AND status='unconfirmed'");
  let changed = 0;
  tx(() => {
    for (const day of days) for (const note of day.notes) {
      if (note.suggestedStatus !== "unconfirmed") {
        changed += Number(update.run(note.suggestedStatus, Date.now(), projectId, note.ref).changes);
      }
    }
  });
  refresh();
  return changed;
}

export async function importCommits(projectId: number, items: { date: string; title: string; area: string; type: string; ref: string; detail: string; status?: string }[]) {
  enter(await cookies(), true);
  const now = Date.now();
  const ins = db.prepare("INSERT INTO logs (date, project_id, area, type, title, detail, status, ref, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)");
  const existing = db.prepare("SELECT id FROM logs WHERE project_id=? AND ref=? ORDER BY id LIMIT 1");
  const update = db.prepare("UPDATE logs SET title=?,area=?,type=?,status=?,updated_at=? WHERE id=?");
  const updateDocumented = db.prepare("UPDATE logs SET title=?,area=?,type=?,status=?,detail=?,updated_at=? WHERE id=?");
  let count = 0;
  tx(() => {
    items.forEach((it, i) => {
      const title = str(it.title, 300);
      if (!title) return;
      const ref = str(it.ref, 200);
      const area = str(it.area, 120);
      const type = pick<LogType>(it.type, LOG_TYPES, "other");
      const status = pick<LogStatus>(it.status, LOG_STATUS, "unconfirmed");
      const old = ref ? existing.get(projectId, ref) as { id: number } | undefined : undefined;
      if (old && ref.startsWith("changelog:")) updateDocumented.run(title, area, type, status, str(it.detail), now + i, old.id);
      else if (old) update.run(title, area, type, status, now + i, old.id);
      else ins.run(date(it.date) || today(), projectId, area, type, title, str(it.detail), status, ref, now + i, now + i);
      count++;
    });
  });
  refresh();
  return count;
}

/* ---------- notes: reminders for doing a cycle, and knowledge ---------- */
export interface NoteInput {
  id?: number;
  kind: string;
  title: string;
  body: string;
  phase: string;
  cycleId: number | null;
  tags: string;
  pinned: boolean;
}

export async function saveNote(input: NoteInput): Promise<number> {
  enter(await cookies(), true);
  const title = str(input.title, 200);
  if (!title) throw new Error("ต้องใส่หัวข้อโน้ต");
  const kind = input.kind === "know" ? "know" : "remind";
  const phase = kind === "remind" && ["before", "during", "after"].includes(input.phase) ? input.phase : "";
  const tags = kind === "know" ? [...new Set(str(input.tags, 300).split(/[,，\n]/).map((t) => t.trim()).filter(Boolean))].join(", ") : "";
  const vals = [kind, title, str(input.body, 20000), phase, idOrNull(input.cycleId), tags, input.pinned ? 1 : 0] as const;
  const now = Date.now();
  if (input.id) {
    db.prepare("UPDATE notes SET kind=?, title=?, body=?, phase=?, cycle_id=?, tags=?, pinned=?, updated_at=? WHERE id=?").run(...vals, now, input.id);
    refresh();
    return input.id;
  }
  const r = db.prepare("INSERT INTO notes (kind, title, body, phase, cycle_id, tags, pinned, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)").run(...vals, now, now);
  refresh();
  return Number(r.lastInsertRowid);
}

export async function setNotePinned(id: number, pinned: boolean) {
  enter(await cookies(), true);
  db.prepare("UPDATE notes SET pinned=? WHERE id=?").run(pinned ? 1 : 0, id);
  refresh();
}

export async function deleteNote(id: number) {
  enter(await cookies(), true);
  purgeAttachments("note", [id]);
  db.prepare("DELETE FROM notes WHERE id=?").run(id);
  refresh();
}

/* ---------- topics ---------- */
export interface TopicInput {
  id?: number;
  title: string;
  dept: string;
  contact: string;
  date: string;
  question: string;
  answer: string;
  status: string;
  followUp: string;
  cycleId: number | null;
  itemId: number | null;
  newUpdate: string;
}

export async function saveTopic(input: TopicInput): Promise<number> {
  enter(await cookies(), true);
  let savedId = input.id ?? 0;
  const title = str(input.title, 300);
  if (!title) throw new Error("ต้องใส่หัวข้อ");
  const now = Date.now();
  let status = pick<TopicStatus>(input.status, TOPIC_STATUS, "waiting");
  const answer = str(input.answer);
  if (answer && status === "waiting" && input.id) {
    const prev = db.prepare("SELECT answer FROM topics WHERE id=?").get(input.id) as { answer: string } | undefined;
    if (prev && !prev.answer) status = "answered";
  } else if (answer && status === "waiting") status = "answered";
  const vals = [title, str(input.dept, 120), str(input.contact, 120), date(input.date) || today(), str(input.question), answer, status, date(input.followUp), idOrNull(input.cycleId), idOrNull(input.cycleId) ? idOrNull(input.itemId) : null] as const;
  tx(() => {
    let id = input.id;
    if (id) {
      db.prepare("UPDATE topics SET title=?, dept=?, contact=?, date=?, question=?, answer=?, status=?, follow_up=?, cycle_id=?, item_id=?, updated_at=? WHERE id=?").run(...vals, now, id);
    } else {
      const r = db.prepare("INSERT INTO topics (title, dept, contact, date, question, answer, status, follow_up, cycle_id, item_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(...vals, now, now);
      id = Number(r.lastInsertRowid);
    }
    savedId = id;
    const up = str(input.newUpdate);
    if (up) db.prepare("INSERT INTO topic_updates (topic_id, at, text) VALUES (?,?,?)").run(id, today(), up);
  });
  refresh();
  return savedId;
}

export async function deleteTopic(id: number) {
  enter(await cookies(), true);
  purgeAttachments("topic", [id]);
  db.prepare("DELETE FROM topics WHERE id=?").run(id);
  refresh();
}

/* ---------- cycles ---------- */
export interface CycleInput {
  id?: number;
  month: string;
  label: string;
  preDate: string;
  startDate: string;
  endDate: string;
  note: string;
  fromTemplate?: boolean; // new cycle only: start with the template's checklist
  kindId?: number; // which kind of cycle (M9, M81 ...); a new cycle takes that kind's template
}

/** Append the template's lines the cycle does not have yet (matched by level + title). Lines come without dates: the user sets a date only when it is certain. */
function addTemplateItems(cycleId: number) {
  const have = new Set((db.prepare("SELECT level, title FROM milestones WHERE cycle_id=?").all(cycleId) as { level: number; title: string }[]).map((r) => r.level + "|" + r.title));
  let sort = (db.prepare("SELECT COALESCE(MAX(sort), -1) AS n FROM milestones WHERE cycle_id=?").get(cycleId) as { n: number }).n + 1;
  const ins = db.prepare("INSERT INTO milestones (cycle_id, level, title, date, status, dept, note, link, tpl_offset, sort) VALUES (?,?,?,?,?,?,?,?,?,?)");
  const kind = Number((db.prepare("SELECT kind_id FROM cycles WHERE id=?").get(cycleId) as { kind_id: number } | undefined)?.kind_id ?? 1);
  for (const t of listTemplate().filter((x) => x.kindId === kind)) {
    if (have.has(t.level + "|" + t.title)) continue;
    ins.run(cycleId, t.level, t.title, "", "todo", t.dept, t.note, t.link, null, sort++);
  }
}

export async function saveCycle(input: CycleInput) {
  enter(await cookies(), true);
  const month = /^\d{4}-\d{2}$/.test(input.month) ? input.month : today().slice(0, 7);
  const startDate = date(input.startDate);
  const vals = [month, str(input.label, 120) || "งวดงาน", date(input.preDate), startDate, date(input.endDate), str(input.note)] as const;
  const kindOk = !!input.kindId && !!db.prepare("SELECT 1 FROM cycle_kinds WHERE id=?").get(Number(input.kindId));
  const kindId = kindOk ? Number(input.kindId) : (db.prepare("SELECT id FROM cycle_kinds ORDER BY sort, id LIMIT 1").get() as { id: number }).id;
  let id = input.id;
  tx(() => {
    if (id) {
      db.prepare("UPDATE cycles SET month=?, label=?, pre_date=?, start_date=?, end_date=?, note=? WHERE id=?").run(...vals, id);
      if (kindOk) db.prepare("UPDATE cycles SET kind_id=? WHERE id=?").run(kindId, id);
    }
    else {
      id = Number(db.prepare("INSERT INTO cycles (month, label, pre_date, start_date, end_date, note, kind_id) VALUES (?,?,?,?,?,?,?)").run(...vals, kindId).lastInsertRowid);
      if (input.fromTemplate) addTemplateItems(id);
    }
  });
  refresh();
  return id!;
}

/** Join a teammate's cycle: a copy of it as it is now, then kept in step. Returns the new cycle's id. */
export async function joinTeamCycle(ownerId: number, cycleId: number) {
  const { me } = enter(await cookies(), true);
  const id = joinCycle(me.id, Number(ownerId), Number(cycleId));
  refresh();
  return id;
}

export async function leaveSharedCycle(cycleId: number) {
  const { me } = enter(await cookies(), true);
  leaveCycle(me.id, Number(cycleId));
  refresh();
}

export async function applyTemplate(cycleId: number) {
  enter(await cookies(), true);
  if (!db.prepare("SELECT 1 FROM cycles WHERE id=?").get(cycleId)) throw new Error("ไม่พบงวด");
  tx(() => addTemplateItems(cycleId));
  refresh();
}

export async function deleteCycle(id: number) {
  const { me } = enter(await cookies(), true);
  leaveCycle(me.id, id); // a cycle worked together is left first; teammates keep theirs
  const own = (db.prepare("SELECT id FROM notes WHERE cycle_id=? AND kind='remind'").all(id) as { id: number }[]).map((r) => r.id);
  purgeAttachments("note", own);
  if (own.length) db.prepare("DELETE FROM notes WHERE id IN (" + own.map(() => "?").join(",") + ")").run(...own);
  db.prepare("UPDATE notes SET cycle_id=NULL WHERE cycle_id=?").run(id);
  purgeAttachments("item", (db.prepare("SELECT id FROM milestones WHERE cycle_id=?").all(id) as { id: number }[]).map((r) => r.id));
  db.prepare("UPDATE topics SET item_id=NULL WHERE cycle_id=?").run(id);
  db.prepare("DELETE FROM cycles WHERE id=?").run(id);
  refresh();
}

/* ---------- cycle checklist items ---------- */
export interface ItemInput {
  id?: number;
  cycleId: number;
  parentId?: number | null; // new line only: put it last under this line (null = top level)
  title: string;
  date: string;
  status: string;
  dept: string;
  result: string;
  note: string;
  link: string;
}

export async function saveItem(input: ItemInput): Promise<number> {
  enter(await cookies(), true);
  let savedId = input.id ?? 0;
  const title = str(input.title, 300);
  if (!title) throw new Error("ต้องใส่ชื่อรายการ");
  const rest = [date(input.date), pick<ItemStatus>(input.status, ITEM_STATUS, "todo"), str(input.dept, 120), str(input.result), str(input.note), str(input.link, 500)] as const;
  tx(() => {
    if (input.id) {
      db.prepare("UPDATE milestones SET title=?, date=?, status=?, dept=?, result=?, note=?, link=?, updated_at=? WHERE id=?").run(title, ...rest, Date.now(), input.id);
      return;
    }
    const rows = db.prepare("SELECT id, level, sort FROM milestones WHERE cycle_id=? ORDER BY sort, id").all(input.cycleId) as { id: number; level: number; sort: number }[];
    let level = 0;
    let pos = rows.length ? rows[rows.length - 1].sort + 1 : 0;
    const pi = input.parentId == null ? -1 : rows.findIndex((r) => r.id === input.parentId);
    if (pi >= 0) {
      level = Math.min(rows[pi].level + 1, 3);
      let j = pi + 1;
      while (j < rows.length && rows[j].level > rows[pi].level) j++;
      pos = j < rows.length ? rows[j].sort : rows[rows.length - 1].sort + 1;
      db.prepare("UPDATE milestones SET sort = sort + 1 WHERE cycle_id=? AND sort >= ?").run(input.cycleId, pos);
    }
    db.prepare("INSERT INTO milestones (cycle_id, level, title, date, status, dept, result, note, link, sort, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run(input.cycleId, level, title, ...rest, pos, Date.now());
    savedId = Number((db.prepare("SELECT last_insert_rowid() AS id").get() as { id: number }).id);
  });
  refresh();
  return savedId;
}

export async function setItemStatus(id: number, status: string) {
  enter(await cookies(), true);
  db.prepare("UPDATE milestones SET status=?, updated_at=? WHERE id=?").run(pick<ItemStatus>(status, ITEM_STATUS, "todo"), Date.now(), id);
  refresh();
}

/** Tick / untick a line (used by the timeline dots). */
export async function toggleItemDone(id: number) {
  enter(await cookies(), true);
  db.prepare("UPDATE milestones SET status = CASE WHEN status = 'done' THEN 'todo' ELSE 'done' END, updated_at=? WHERE id=?").run(Date.now(), id);
  refresh();
}

/** Delete a line together with the lines under it. */
export async function deleteItem(id: number) {
  enter(await cookies(), true);
  tx(() => {
    const me = db.prepare("SELECT cycle_id, level, sort FROM milestones WHERE id=?").get(id) as { cycle_id: number; level: number; sort: number } | undefined;
    if (!me) return;
    const rows = db.prepare("SELECT id, level FROM milestones WHERE cycle_id=? AND sort > ? ORDER BY sort, id").all(me.cycle_id, me.sort) as { id: number; level: number }[];
    const ids = [id];
    for (const r of rows) {
      if (r.level <= me.level) break;
      ids.push(r.id);
    }
    const mark = ids.map(() => "?").join(",");
    db.prepare("UPDATE topics SET item_id=NULL WHERE item_id IN (" + mark + ")").run(...ids);
    purgeAttachments("item", ids);
    db.prepare("DELETE FROM milestones WHERE id IN (" + mark + ")").run(...ids);
  });
  refresh();
}

/* ---------- projects & template ---------- */
export interface ProjectInput {
  id?: number;
  name: string;
  kind: string;
  color: string;
  repoPath: string;
  note: string;
}

export async function saveProject(input: ProjectInput) {
  enter(await cookies(), true);
  const name = str(input.name, 120);
  if (!name) throw new Error("ต้องใส่ชื่อโปรเจกต์");
  const vals = [name, input.kind === "shared" ? "shared" : "own", str(input.color, 20) || "#2446a6", current()?.me.isAdmin ? str(input.repoPath, 500) : "", str(input.note)] as const; // only the admin can point a project at a folder on the server
  let savedId = input.id;
  if (input.id) db.prepare("UPDATE projects SET name=?, kind=?, color=?, repo_path=?, note=? WHERE id=?").run(...vals, input.id);
  else {
    const n = (db.prepare("SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM projects").get() as { n: number }).n;
    savedId = Number(db.prepare("INSERT INTO projects (name, kind, color, repo_path, note, sort) VALUES (?,?,?,?,?,?)").run(...vals, n).lastInsertRowid);
  }
  refresh();
  return savedId!;
}

export async function deleteProject(id: number) {
  enter(await cookies(), true);
  db.prepare("DELETE FROM projects WHERE id=?").run(id);
  refresh();
}

export async function saveTemplate(kindId: number, items: { title: string; offset: number | null; level: number; dept: string; note: string; link: string }[]) {
  enter(await cookies(), true);
  tx(() => {
    if (!db.prepare("SELECT 1 FROM cycle_kinds WHERE id=?").get(Number(kindId))) throw new Error("ไม่พบประเภทงวด");
    db.prepare("DELETE FROM template_items WHERE kind_id=?").run(Number(kindId));
    const ins = db.prepare("INSERT INTO template_items (title, offset, dated, level, dept, note, link, sort, kind_id) VALUES (?,?,?,?,?,?,?,?,?)");
    let prev = -1;
    items
      .filter((i) => str(i.title))
      .forEach((i, n) => {
        const level = Math.max(0, Math.min(Math.round(Number(i.level) || 0), prev + 1, 3)); // a line can only sit one level below the one above
        prev = level;
        const dated = i.offset != null && Number.isFinite(Number(i.offset));
        ins.run(str(i.title, 200), dated ? Math.round(Number(i.offset)) : 0, dated ? 1 : 0, level, str(i.dept, 120), str(i.note), str(i.link, 500), n, Number(kindId));
      });
  });
  refresh();
}

export async function findRepos(): Promise<string[]> {
  enter(await cookies());
  requireAdmin();
  return scanRepos();
}

export async function exportAll(): Promise<string> {
  enter(await cookies());
  return JSON.stringify(
    { exportedAt: new Date().toISOString(), projects: listProjects(), logs: listLogs(), topics: listTopics(), cycles: listCycles(), categories: listWorkCategories(), cycleReviews: listCycleReviews(), template: listTemplate() },
    null,
    2,
  );
}

export async function saveCycleReview(input: Omit<import("@/lib/types").CycleReview, "id"> & { id?: number }) {
  enter(await cookies(), true);
  const topic = str(input.topic, 150);
  const result = str(input.result);
  if (!topic || !result) throw new Error("กรุณาระบุหัวข้อและผลการตรวจสอบ");
  const count = input.count == null ? null : Number(input.count);
  if (count != null && (!Number.isSafeInteger(count) || count < 0)) throw new Error("จำนวนต้องเป็นจำนวนเต็มตั้งแต่ 0");
  const vals = [input.cycleId, topic, date(input.date) || today(), count, pick<ItemStatus>(input.status, ITEM_STATUS, "wip"), result, str(input.note), str(input.link, 500)] as const;
  if (input.id) db.prepare("UPDATE cycle_reviews SET cycle_id=?, topic=?, date=?, count=?, status=?, result=?, note=?, link=? WHERE id=?").run(...vals, input.id);
  else db.prepare("INSERT INTO cycle_reviews (cycle_id,topic,date,count,status,result,note,link) VALUES (?,?,?,?,?,?,?,?)").run(...vals);
  refresh();
}
export async function deleteCycleReview(id: number) {
  enter(await cookies(), true);
  db.prepare("DELETE FROM cycle_reviews WHERE id=?").run(id);
  refresh();
}

/* ---------- kinds of cycle (M9, M81 ...) ---------- */
/** Make a new kind; `copyFrom` starts it with a copy of that kind's template, otherwise it starts empty. */
export async function addKind(name: string, copyFrom: number | null): Promise<number> {
  enter(await cookies(), true);
  const n = str(name, 40);
  if (!n) throw new Error("ต้องใส่ชื่อประเภทงวด");
  if (db.prepare("SELECT 1 FROM cycle_kinds WHERE name = ? COLLATE NOCASE").get(n)) throw new Error("มีประเภทงวดชื่อนี้แล้ว");
  let id = 0;
  tx(() => {
    const sort = (db.prepare("SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM cycle_kinds").get() as { n: number }).n;
    id = Number(db.prepare("INSERT INTO cycle_kinds (name, sort) VALUES (?, ?)").run(n, sort).lastInsertRowid);
    if (copyFrom != null) {
      db.prepare("INSERT INTO template_items (title, offset, dated, level, dept, note, link, sort, kind_id) SELECT title, offset, dated, level, dept, note, link, sort, ? FROM template_items WHERE kind_id = ?").run(id, Number(copyFrom));
    }
  });
  refresh();
  return id;
}
export async function renameKind(id: number, name: string) {
  enter(await cookies(), true);
  const n = str(name, 40);
  if (!n) throw new Error("ต้องใส่ชื่อประเภทงวด");
  if (db.prepare("SELECT 1 FROM cycle_kinds WHERE name = ? COLLATE NOCASE AND id <> ?").get(n, Number(id))) throw new Error("มีประเภทงวดชื่อนี้แล้ว");
  db.prepare("UPDATE cycle_kinds SET name=? WHERE id=?").run(n, Number(id));
  refresh();
}
export async function deleteKind(id: number) {
  enter(await cookies(), true);
  if ((db.prepare("SELECT COUNT(*) AS n FROM cycle_kinds").get() as { n: number }).n <= 1) throw new Error("ต้องเหลืออย่างน้อย 1 ประเภทงวด");
  const used = (db.prepare("SELECT COUNT(*) AS n FROM cycles WHERE kind_id=?").get(Number(id)) as { n: number }).n;
  if (used) throw new Error(`ยังมี ${used} งวดที่เป็นประเภทนี้ ลบงวดเหล่านั้นหรือย้ายไปประเภทอื่นก่อน`);
  tx(() => {
    db.prepare("DELETE FROM template_items WHERE kind_id=?").run(Number(id));
    db.prepare("DELETE FROM cycle_kinds WHERE id=?").run(Number(id));
  });
  refresh();
}
