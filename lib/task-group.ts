import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { getUser, listTeams, listUsers } from "./auth";
import { readHandle, writeHandle } from "./db";
import { addTaskMember, removeTaskMember, taskMembersOf, taskMembershipsOf } from "./shared";

/*
 * Tasks with several owners (งานที่มีผู้รับผิดชอบหลายคน).
 *
 * Like cycles worked together, everybody keeps their OWN copy of the task in their own database; the copies are tied by a
 * group key (logs.group_key, members listed in shared.db), and the dated progress lines carry a sync_key. After a change,
 * pushAllTasks() copies the progress lines and the shared facts (status, target date, finish date, owners, project) into the
 * other owners' copies, so one person adding a progress line shows it to all. Team tasks also share detail, start date
 * and reference. Minutes, pictures and subtasks stay personal. Title and category are shared for all linked tasks.
 *
 * A task is linked when its "ผู้รับผิดชอบ" names other accounts: they get a copy made for them. Names are matched to
 * accounts by user name or display name.
 */
type Row = Record<string, unknown>;
const TASK_COLS = ["title", "status", "done_date", "target_date", "proj", "owners", "priority", "team_id"] as const;
const TEAM_TASK_COLS = [...TASK_COLS, "date", "detail", "ref"] as const;
const UPD_COLS = ["at", "text"] as const;
const key = () => crypto.randomBytes(12).toString("hex");
const val = (v: unknown) => (v ?? null) as string | number | null;
function inTx<T>(h: DatabaseSync, fn: () => T): T {
  h.exec("BEGIN");
  try {
    const r = fn();
    h.exec("COMMIT");
    return r;
  } catch (e) {
    h.exec("ROLLBACK");
    throw e;
  }
}

/** Account ids named in an owners text ("Arm, Aomsin"), matched on user name or display name. */
export function ownerIds(text: string): number[] {
  const names = String(text ?? "").split(/[,;\n]/).map((x) => x.trim().toLowerCase()).filter(Boolean);
  const users = listUsers();
  const out: number[] = [];
  for (const n of names) {
    const u = users.find((x) => x.username.toLowerCase() === n || x.name.toLowerCase() === n);
    if (u && !out.includes(u.id)) out.push(u.id);
  }
  return out;
}

function ensureUpdateKeys(h: DatabaseSync, logId: number) {
  const missing = h.prepare("SELECT id FROM log_updates WHERE log_id=? AND sync_key IS NULL").all(logId) as Row[];
  const up = h.prepare("UPDATE log_updates SET sync_key=? WHERE id=?");
  for (const r of missing) up.run(key(), Number(r.id));
}

/** Make the target's progress lines equal to the source's (matched by sync_key). Whoever just edited is the source. */
function mirrorUpdates(sh: DatabaseSync, srcLogId: number, th: DatabaseSync, tgtLogId: number) {
  const src = sh.prepare("SELECT * FROM log_updates WHERE log_id=?").all(srcLogId) as Row[];
  const keys = new Set(src.map((r) => String(r.sync_key)));
  const have = new Map((th.prepare("SELECT * FROM log_updates WHERE log_id=?").all(tgtLogId) as Row[]).map((r) => [String(r.sync_key), r]));
  for (const [k, r] of have) if (k !== "null" && !keys.has(k)) th.prepare("DELETE FROM log_updates WHERE id=?").run(Number(r.id));
  const ins = th.prepare("INSERT INTO log_updates (log_id, sync_key, at, text) VALUES (?,?,?,?)");
  const upd = th.prepare("UPDATE log_updates SET at=?, text=? WHERE id=?");
  for (const r of src) {
    const t = have.get(String(r.sync_key));
    if (!t) ins.run(tgtLogId, String(r.sync_key), String(r.at), String(r.text));
    else if (UPD_COLS.some((c) => String(t[c] ?? "") !== String(r[c] ?? ""))) upd.run(String(r.at), String(r.text), Number(t.id));
  }
}

/** File a task under the category with this name in that person's own list (made if they do not have it yet). */
export function setCategoryByName(h: DatabaseSync, logId: number, name: string) {
  const n = name.trim();
  if (!n) { h.prepare("UPDATE logs SET area='', category_id=NULL WHERE id=?").run(logId); return; }
  let c = h.prepare("SELECT id, name FROM work_categories WHERE name = ? COLLATE NOCASE").get(n) as Row | undefined;
  if (!c) {
    const sort = Number((h.prepare("SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM work_categories").get() as Row).n);
    const id = Number(h.prepare("INSERT INTO work_categories (name, sort) VALUES (?,?)").run(n, sort).lastInsertRowid);
    c = { id, name: n };
  }
  h.prepare("UPDATE logs SET area=?, category_id=? WHERE id=?").run(String(c.name), Number(c.id), logId);
}

/** Put one more person's copy of the task in place (their own database), with the same progress lines. */
function copyTo(sh: DatabaseSync, log: Row, userId: number, group: string): number {
  const th = writeHandle(userId);
  const cat = log.area ? (th.prepare("SELECT id, name FROM work_categories WHERE name = ? COLLATE NOCASE").get(String(log.area)) as Row | undefined) : undefined;
  const id = inTx(th, () => {
    const lid = Number(th.prepare(`INSERT INTO logs (date, project_id, area, type, title, detail, status, ref, category_id, target_date, done_date, proj, owners, priority, group_key, created_at, updated_at, team_id)
      VALUES (?,NULL,?,'other',?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      String(log.date), String(cat?.name ?? log.area ?? ""), String(log.title), String(log.detail ?? ""), String(log.status), String(log.ref ?? ""),
      cat ? Number(cat.id) : null, String(log.target_date ?? ""), String(log.done_date ?? ""), String(log.proj ?? ""), String(log.owners ?? ""), String(log.priority ?? ""), group,
      Number(log.created_at), Number(log.updated_at), val(log.team_id)).lastInsertRowid);
    mirrorUpdates(sh, Number(log.id), th, lid);
    if (log.area && !cat) setCategoryByName(th, lid, String(log.area));
    return lid;
  });
  addTaskMember(group, userId, id);
  return id;
}

/** After a task is saved: if its owners name other accounts, tie their copies to it (making the copies they do not have yet). */
export function linkTask(meId: number, logId: number) {
  const h = writeHandle(meId);
  const log = h.prepare("SELECT * FROM logs WHERE id=? AND project_id IS NULL AND parent_id IS NULL").get(logId) as Row | undefined;
  if (!log) return;
  const team = log.team_id == null ? undefined : listTeams().find(t => t.id === Number(log.team_id));
  const want = ownerIds(String(log.owners ?? "")).filter(id => id !== meId && (log.team_id == null || team?.memberIds.includes(id)));
  if (!want.length) return;
  const group = log.group_key ? String(log.group_key) : key();
  const members = taskMembersOf(group);
  const missing = want.filter((id) => !members.some((m) => m.userId === id));
  if (!missing.length && log.group_key) return;
  inTx(h, () => {
    if (!log.group_key) h.prepare("UPDATE logs SET group_key=? WHERE id=?").run(group, logId);
    ensureUpdateKeys(h, logId);
  });
  addTaskMember(group, meId, logId);
  const fresh = h.prepare("SELECT * FROM logs WHERE id=?").get(logId) as Row;
  for (const uid of missing) copyTo(h, fresh, uid, group);
}

/** After the owners text of a task changed: copy it to newly named accounts, and let go of people no longer named. */
export function relinkTask(meId: number, logId: number) {
  linkTask(meId, logId);
  const h = writeHandle(meId);
  const log = h.prepare("SELECT owners, group_key FROM logs WHERE id=?").get(logId) as Row | undefined;
  if (!log?.group_key) return;
  const group = String(log.group_key);
  const keep = new Set<number>([meId, ...ownerIds(String(log.owners ?? ""))]);
  for (const m of taskMembersOf(group)) {
    if (keep.has(m.userId)) continue;
    const th = writeHandle(m.userId);
    // Preserve copies containing local subtasks or files so the shared task remains intact.
    const own = Number((th.prepare("SELECT (SELECT COUNT(*) FROM logs WHERE parent_id=?) + (SELECT COUNT(*) FROM attachments WHERE owner_type='log' AND owner_id=?) AS n").get(m.logId, m.logId) as Row).n);
    if (own === 0) {
      removeTaskMember(group, m.userId);
      inTx(th, () => {
        th.prepare("DELETE FROM log_updates WHERE log_id=?").run(m.logId);
        th.prepare("DELETE FROM logs WHERE id=?").run(m.logId);
      });
    }
  }
  const rest = taskMembersOf(group);
  if (rest.length === 1) {
    removeTaskMember(group, rest[0].userId);
    writeHandle(rest[0].userId).prepare("UPDATE logs SET group_key=NULL WHERE id=?").run(rest[0].logId);
  }
}

function pushTask(srcId: number, logId: number, group: string, only?: number) {
  const sh = writeHandle(srcId);
  const mine = sh.prepare("SELECT * FROM logs WHERE id=?").get(logId) as Row | undefined;
  if (!mine) { removeTaskMember(group, srcId); return; }
  ensureUpdateKeys(sh, logId);
  for (const m of taskMembersOf(group)) {
    if (m.userId === srcId || (only != null && m.userId !== only)) continue;
    if (mine.team_id != null && !listTeams().some(t => t.id === Number(mine.team_id) && t.memberIds.includes(m.userId))) continue;
    const th = writeHandle(m.userId);
    const theirs = th.prepare("SELECT * FROM logs WHERE id=?").get(m.logId) as Row | undefined;
    if (!theirs) { removeTaskMember(group, m.userId); continue; }
    if (Number(theirs.updated_at ?? 0) > Number(mine.updated_at ?? 0)) continue;
    const columns = mine.team_id == null ? TASK_COLS : TEAM_TASK_COLS;
    inTx(th, () => {
      if (columns.some((c) => String(theirs[c] ?? "") !== String(mine[c] ?? ""))) {
        th.prepare(`UPDATE logs SET ${columns.map((c) => c + "=?").join(", ")} WHERE id=?`).run(...columns.map((c) => val(mine[c])), m.logId);
      }
      if (String(theirs.area ?? "").toLowerCase() !== String(mine.area ?? "").toLowerCase()) setCategoryByName(th, m.logId, String(mine.area ?? ""));
      th.prepare("UPDATE logs SET team_id=? WHERE parent_id=?").run(val(mine.team_id), m.logId);
      mirrorUpdates(sh, logId, th, m.logId);
      th.prepare("UPDATE logs SET updated_at=? WHERE id=?").run(Number(mine.updated_at ?? 0), m.logId);
    });
  }
}

/** Copy this person's linked tasks into the other owners' copies. */
export function pushAllTasks(meId: number) {
  const affected = new Set([meId]);
  for (const m of taskMembershipsOf(meId)) {
    pushTask(meId, m.logId, m.group);
    for (const member of taskMembersOf(m.group)) affected.add(member.userId);
  }
  return affected;
}

/** Catch up named assignments from existing tasks, including owners outside the creator's team. */
function catchUpAssignments(meId: number) {
  const me = getUser(meId);
  if (!me) return;
  const linked = new Set(taskMembershipsOf(meId).map(m => m.group));
  const names = new Set([me.name, me.username].map(name => name.trim().toLowerCase()));
  const isNamed = (owners: unknown) => String(owners ?? "").split(/[,;\n]/).some(name => names.has(name.trim().toLowerCase()));
  for (const user of listUsers()) {
    if (user.id === meId) continue;
    try {
      const rows = readHandle(user.id).prepare("SELECT id, owners, group_key, team_id FROM logs WHERE project_id IS NULL AND parent_id IS NULL AND trim(owners) <> ''").all() as Row[];
      for (const row of rows) {
        if ((row.team_id != null && !listTeams().some(t => t.id === Number(row.team_id) && t.memberIds.includes(meId))) || !isNamed(row.owners) || (row.group_key && linked.has(String(row.group_key)))) continue;
        linkTask(user.id, Number(row.id));
        for (const membership of taskMembershipsOf(meId)) linked.add(membership.group);
      }
    } catch (error) { console.error("catchUpAssignments", error); }
  }
}

/** Bring this person's copies up to date with what the other owners did (so nobody has to save something first). */
export function pullTasksQuietly(meId: number, viewing: unknown) {
  if (viewing) return;
  try {
    catchUpAssignments(meId);
    for (const m of taskMembershipsOf(meId)) {
      for (const o of taskMembersOf(m.group)) if (o.userId !== meId) pushTask(o.userId, o.logId, m.group, meId);
    }
  } catch (e) {
    console.error("pullTasks", e);
  }
}

/** This person's copy is going away: the others keep theirs (the last one left is an ordinary task again). */
export function leaveTask(meId: number, logId: number) {
  const h = writeHandle(meId);
  const g = (h.prepare("SELECT group_key FROM logs WHERE id=?").get(logId) as Row | undefined)?.group_key;
  if (!g) return;
  const group = String(g);
  removeTaskMember(group, meId);
  const rest = taskMembersOf(group);
  if (rest.length === 1) {
    writeHandle(rest[0].userId).prepare("UPDATE logs SET group_key=NULL WHERE id=?").run(rest[0].logId);
    removeTaskMember(group, rest[0].userId);
  }
}

/** For the work pages: who else shares each of this person's tasks. */
export function taskSharedWith(userId: number): Record<number, string[]> {
  const out: Record<number, string[]> = {};
  for (const m of taskMembershipsOf(userId)) {
    out[m.logId] = taskMembersOf(m.group).filter((x) => x.userId !== userId).map((x) => getUser(x.userId)?.name ?? "ผู้ใช้ที่ถูกลบ");
  }
  return out;
}
