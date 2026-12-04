import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { CHECK_ITEMS, CHECK_PARENT, CHECK_RENAMES, OLD_CHECK_ITEMS, OLD_CHECK_PARENT, OLD_CHECK_TITLES, OLD_DEFAULT_TITLES, PRE_GROUP, PREV_M9_TITLES, TEMPLATE_SEED, TIMELINE_SEED } from "./template-seed";
import { REVIEW_TOPICS } from "./types";
import { addDays } from "./dates";
import { createTeam, current, dbHandles, listTeams, userDbFile, userDir } from "./auth";
import type { Attachment, AttachmentOwner, Cycle, CycleKind, CycleItem, Log, LogUpdate, Note, Project, TemplateItem, Topic, TopicUpdate, WorkCategory } from "./types";


const REVIEW_SCHEMA = `CREATE TABLE IF NOT EXISTS cycle_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cycle_id INTEGER NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  date TEXT NOT NULL,
  count INTEGER,
  status TEXT NOT NULL DEFAULT 'wip',
  result TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  link TEXT NOT NULL DEFAULT ''
);`;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'own',
  color TEXT NOT NULL DEFAULT '#2446a6',
  repo_path TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  area TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'other',
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'done',
  ref TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS logs_date ON logs(date);
CREATE TABLE IF NOT EXISTS cycles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month TEXT NOT NULL,
  label TEXT NOT NULL,
  pre_date TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS milestones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cycle_id INTEGER NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  date TEXT NOT NULL DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS topics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  dept TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  question TEXT NOT NULL DEFAULT '',
  answer TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'waiting',
  follow_up TEXT NOT NULL DEFAULT '',
  cycle_id INTEGER REFERENCES cycles(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS topic_updates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  at TEXT NOT NULL,
  text TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS template_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  offset INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0
);
${REVIEW_SCHEMA}
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL DEFAULT 'remind',
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  phase TEXT NOT NULL DEFAULT '',
  cycle_id INTEGER,
  tags TEXT NOT NULL DEFAULT '',
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS file_journal (
  project_id INTEGER NOT NULL,
  path TEXT NOT NULL,
  day TEXT NOT NULL,
  mtime INTEGER NOT NULL,
  status TEXT NOT NULL,
  added INTEGER,
  deleted INTEGER,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (project_id, path, day)
);
CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_type TEXT NOT NULL,
  owner_id INTEGER NOT NULL,
  filename TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS attachments_owner ON attachments(owner_type, owner_id);
`;

/** Starting work categories; the user adds, renames and recolours them in Settings. */
const DEFAULT_CATEGORIES: [string, string][] = [
  ["ตรวจสอบข้อมูล", "#5f7a3f"],
  ["ประสานงาน", "#3f7f78"],
  ["ประชุม", "#c08a2a"],
  ["จัดทำรายงาน", "#b0623a"],
  ["วิเคราะห์ข้อมูล", "#8a5a6a"],
  ["เอกสาร / ธุรการ", "#7a6a4f"],
  ["อื่นๆ", "#8d9484"],
];

/** Schema changes after the first release, applied once each (tracked by PRAGMA user_version). */
function migrate(db: DatabaseSync) {
  const version = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  if (version > DB_SCHEMA) throw new Error(`Database schema ${version} is newer than this release (${DB_SCHEMA})`);
  if (version === DB_SCHEMA) return;
  db.exec("BEGIN IMMEDIATE");
  try {
    migrateSteps(db);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function migrateSteps(db: DatabaseSync) {
  const v = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  if (v > DB_SCHEMA) throw new Error(`Database schema ${v} is newer than this release (${DB_SCHEMA})`);
  if (v < 1) migrateV1(db);
  if (v < 2) {
    // v2: general (non-web) work is filed under user-defined categories, with optional time spent and a cycle link.
    db.exec(`
      CREATE TABLE IF NOT EXISTS work_categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '#5f7a3f',
        sort INTEGER NOT NULL DEFAULT 0
      );
      ALTER TABLE logs ADD COLUMN category_id INTEGER;
      ALTER TABLE logs ADD COLUMN minutes INTEGER;
      ALTER TABLE logs ADD COLUMN cycle_id INTEGER;
      PRAGMA user_version = 2;
    `);
  }
  if (v < 3) db.exec("ALTER TABLE file_journal ADD COLUMN where_json TEXT; PRAGMA user_version = 3;");
  // v4: a general work entry can be a subtask of a bigger one
  if (v < 4) db.exec("ALTER TABLE logs ADD COLUMN parent_id INTEGER; CREATE INDEX IF NOT EXISTS logs_parent ON logs(parent_id); PRAGMA user_version = 4;");
  if (v < 5) {
    // a template nobody edited since the first M9 version becomes the Audit / SPF / กรม day-by-day flow
    const titles = (db.prepare("SELECT title FROM template_items ORDER BY sort, id").all() as { title: string }[]).map((r) => r.title);
    if (titles.length === PREV_M9_TITLES.length && titles.every((t, i) => t === PREV_M9_TITLES[i])) db.exec("DELETE FROM template_items");
    db.exec("PRAGMA user_version = 5");
  }
  if (v < 8) {
    // Undo the short-lived merge of "prepare the data before the cycle" into the checklist (13 review topics as checklist lines).
    // Template: if it still holds the 13 topics, go back to the 11 checks. Cycles: rename lines back and drop the two lines that were added, if untouched.
    type T = { title: string; offset: number; dated: number; level: number; dept: string; note: string; link: string };
    const newTitles = new Set(CHECK_ITEMS.map((c) => c.title));
    const rows = db.prepare("SELECT title, offset, dated, level, dept, note, link FROM template_items ORDER BY sort, id").all() as unknown as T[];
    const isNew = (r: T) => r.level === 2 && newTitles.has(r.title);
    if (rows.filter(isNew).length === CHECK_ITEMS.length) {
      const next: T[] = [];
      let added = false;
      for (const r of rows) {
        if (isNew(r)) {
          if (!added) OLD_CHECK_ITEMS.forEach((c) => next.push({ title: c.title, offset: 0, dated: 0, level: 2, dept: c.dept ?? "", note: c.note ?? "", link: c.link ?? "" }));
          added = true;
        } else next.push(r.title === CHECK_PARENT ? { ...r, title: OLD_CHECK_PARENT } : r);
      }
      db.exec("DELETE FROM template_items");
      const ins = db.prepare("INSERT INTO template_items (title, offset, dated, level, dept, note, link, sort) VALUES (?,?,?,?,?,?,?,?)");
      next.forEach((r, n) => ins.run(r.title, r.offset, r.dated, r.level, r.dept, r.note, r.link, n));
    }
    const back = Object.fromEntries(Object.entries(CHECK_RENAMES).map(([o, n]) => [n, o]));
    const added2 = ["รถลาก", "Class ไม่ตรง — Web Paid"];
    for (const { id: cid } of db.prepare("SELECT id FROM cycles").all() as { id: number }[]) {
      type M = { id: number; level: number; title: string; status: string; result: string; date: string };
      const ms = db.prepare("SELECT id, level, title, status, result, date FROM milestones WHERE cycle_id=? ORDER BY sort, id").all(cid) as unknown as M[];
      const p = ms.findIndex((r) => r.level === 1 && r.title === CHECK_PARENT);
      if (p < 0) continue;
      let end = p + 1;
      while (end < ms.length && ms[end].level > 1) end++;
      db.prepare("UPDATE milestones SET title=? WHERE id=?").run(OLD_CHECK_PARENT, ms[p].id);
      const used = (id: number) =>
        !!db.prepare("SELECT 1 FROM attachments WHERE owner_type='item' AND owner_id=?").get(id) || !!db.prepare("SELECT 1 FROM topics WHERE item_id=?").get(id);
      for (const r of ms.slice(p + 1, end)) {
        if (added2.includes(r.title) && r.status === "todo" && !r.result && !r.date && !used(r.id)) db.prepare("DELETE FROM milestones WHERE id=?").run(r.id);
        else if (back[r.title]) db.prepare("UPDATE milestones SET title=? WHERE id=?").run(back[r.title], r.id);
      }
      (db.prepare("SELECT id FROM milestones WHERE cycle_id=? ORDER BY sort, id").all(cid) as { id: number }[]).forEach((r, n) => db.prepare("UPDATE milestones SET sort=? WHERE id=?").run(n, r.id));
    }
    db.exec("PRAGMA user_version = 8");
  }
  if (v < 9) {
    // Back to the classic checklist: the Audit / SPF / กรม timeline lines are taken out wherever they are still untouched.
    type T = { title: string; level: number };
    const tl = db.prepare("SELECT title, level FROM template_items ORDER BY sort, id").all() as unknown as T[];
    if (tl.length === TIMELINE_SEED.length && tl.every((r, i) => r.title === TIMELINE_SEED[i].title && r.level === TIMELINE_SEED[i].level)) {
      db.exec("DELETE FROM template_items");
      const ins = db.prepare("INSERT INTO template_items (title, offset, dated, level, dept, note, link, sort) VALUES (?,?,?,?,?,?,?,?)");
      TEMPLATE_SEED.forEach((i, n) => ins.run(i.title, i.offset ?? 0, i.offset == null ? 0 : 1, i.level, i.dept ?? "", i.note ?? "", i.link ?? "", n));
    }
    const seedOf = new Map(TIMELINE_SEED.map((i) => [i.level + "|" + i.title, i]));
    const used = (id: number) =>
      !!db.prepare("SELECT 1 FROM attachments WHERE owner_type='item' AND owner_id=?").get(id) || !!db.prepare("SELECT 1 FROM topics WHERE item_id=?").get(id);
    for (const c of db.prepare("SELECT id, start_date FROM cycles").all() as { id: number; start_date: string }[]) {
      type M = { id: number; level: number; title: string; status: string; result: string; note: string };
      const ms = db.prepare("SELECT id, level, title, status, result, note FROM milestones WHERE cycle_id=? ORDER BY sort, id").all(c.id) as unknown as M[];
      if (!ms.length) continue;
      const kept: number[] = [];
      for (const m of ms) {
        const seed = seedOf.get(m.level + "|" + m.title);
        if (seed && m.status === "todo" && !m.result && m.note === (seed.note ?? "") && !used(m.id)) db.prepare("DELETE FROM milestones WHERE id=?").run(m.id);
        else kept.push(m.id);
      }
      const have = new Set(ms.filter((m) => kept.includes(m.id)).map((m) => m.level + "|" + m.title));
      const ins = db.prepare("INSERT INTO milestones (cycle_id, level, title, date, status, dept, note, link, tpl_offset, sort) VALUES (?,?,?,?,?,?,?,?,?,?)");
      const order = [...kept];
      for (const t of TEMPLATE_SEED) {
        if (have.has(t.level + "|" + t.title)) continue;
        order.push(Number(ins.run(c.id, t.level, t.title, c.start_date && t.offset != null ? addDays(c.start_date, t.offset) : "", "todo", t.dept ?? "", t.note ?? "", t.link ?? "", t.offset, 0).lastInsertRowid));
      }
      const up = db.prepare("UPDATE milestones SET sort=? WHERE id=?");
      order.forEach((id, n) => up.run(n, id));
    }
    db.exec("PRAGMA user_version = 9");
  }
  if (v < 10) {
    // "prepare the data before the cycle" (the 13 review topics) becomes sub-tasks of "ส่งข้อมูลตรวจล่วงหน้า"
    type T = { title: string; level: number };
    const isPre = (i: { title: string; level: number }) => i.title === PRE_GROUP || (i.level === 2 && REVIEW_TOPICS.includes(i.title));
    const base = TEMPLATE_SEED.filter((i) => !isPre(i));
    const tl = db.prepare("SELECT title, level FROM template_items ORDER BY sort, id").all() as unknown as T[];
    if (tl.length === base.length && tl.every((r, i) => r.title === base[i].title && r.level === base[i].level)) {
      db.exec("DELETE FROM template_items");
      const ins = db.prepare("INSERT INTO template_items (title, offset, dated, level, dept, note, link, sort) VALUES (?,?,?,?,?,?,?,?)");
      TEMPLATE_SEED.forEach((i, n) => ins.run(i.title, i.offset ?? 0, i.offset == null ? 0 : 1, i.level, i.dept ?? "", i.note ?? "", i.link ?? "", n));
    }
    const preSeed = TEMPLATE_SEED.filter(isPre);
    for (const { id: cid } of db.prepare("SELECT id FROM cycles").all() as { id: number }[]) {
      type M = { id: number; level: number; title: string };
      const ms = db.prepare("SELECT id, level, title FROM milestones WHERE cycle_id=? ORDER BY sort, id").all(cid) as unknown as M[];
      const p = ms.findIndex((m) => m.level === 0 && m.title === "ส่งข้อมูลตรวจล่วงหน้า");
      if (p < 0 || ms.some((m) => m.level === 1 && m.title === PRE_GROUP)) continue;
      let at = p + 1;
      while (at < ms.length && ms[at].level > 0) at++;
      const ins = db.prepare("INSERT INTO milestones (cycle_id, level, title, date, status, dept, note, link, tpl_offset, sort) VALUES (?,?,?,?,?,?,?,?,?,?)");
      const order = ms.map((m) => m.id);
      for (const t of preSeed) order.splice(at++, 0, Number(ins.run(cid, t.level, t.title, "", "todo", "", t.note ?? "", "", null, 0).lastInsertRowid));
      const up = db.prepare("UPDATE milestones SET sort=? WHERE id=?");
      order.forEach((id, n) => up.run(n, id));
    }
    db.exec("PRAGMA user_version = 10");
  }
  if (v < 11) {
    // Template lines no longer get guessed dates: clear the ones that were filled in from the template offset (and still equal it)
    // and stop tracking the offset. Dates the user typed themselves stay.
    const rows = db.prepare("SELECT m.id, m.date, m.tpl_offset, c.start_date FROM milestones m JOIN cycles c ON c.id = m.cycle_id WHERE m.tpl_offset IS NOT NULL").all() as { id: number; date: string; tpl_offset: number; start_date: string }[];
    const clear = db.prepare("UPDATE milestones SET date='' WHERE id=?");
    for (const r of rows) if (r.start_date && r.date === addDays(r.start_date, r.tpl_offset)) clear.run(r.id);
    db.exec("UPDATE milestones SET tpl_offset = NULL; PRAGMA user_version = 11");
  }
  if (v < 12) db.exec("ALTER TABLE milestones ADD COLUMN updated_at INTEGER; PRAGMA user_version = 12;");
  if (v < 13) db.exec("ALTER TABLE milestones ADD COLUMN created_at INTEGER; PRAGMA user_version = 13;");
  if (v < 14) {
    // v14: cycles come in kinds (M9, M81 ...), each with its own step template. Everything that exists so far is kind 1, "M9".
    db.exec(`
      CREATE TABLE IF NOT EXISTS cycle_kinds (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0);
      INSERT INTO cycle_kinds (id, name, sort) VALUES (1, 'M9', 0);
      ALTER TABLE template_items ADD COLUMN kind_id INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE cycles ADD COLUMN kind_id INTEGER NOT NULL DEFAULT 1;
      PRAGMA user_version = 14;
    `);
  }
  // v15: cycles worked together. Add-only, like every migration.
  if (v < 15) db.exec("ALTER TABLE cycles ADD COLUMN group_key TEXT; ALTER TABLE milestones ADD COLUMN sync_key TEXT; PRAGMA user_version = 15;");
  // v16: reminder notes and rounds of checks of a shared cycle are kept in step too
  if (v < 16) db.exec("ALTER TABLE notes ADD COLUMN sync_key TEXT; ALTER TABLE cycle_reviews ADD COLUMN sync_key TEXT; PRAGMA user_version = 16;");
  // v17: work that runs for days: a target date, the day it was finished, the project it belongs to and dated progress lines (log.date is the day it started)
  if (v < 17) {
    db.exec(`
      ALTER TABLE logs ADD COLUMN target_date TEXT NOT NULL DEFAULT '';
      ALTER TABLE logs ADD COLUMN done_date TEXT NOT NULL DEFAULT '';
      ALTER TABLE logs ADD COLUMN proj TEXT NOT NULL DEFAULT '';
      CREATE TABLE IF NOT EXISTS log_updates (id INTEGER PRIMARY KEY AUTOINCREMENT, log_id INTEGER NOT NULL REFERENCES logs(id) ON DELETE CASCADE, at TEXT NOT NULL, text TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS log_updates_log ON log_updates(log_id);
      PRAGMA user_version = 17;
    `);
  }
  // v18: who is responsible for a piece of work (free text, e.g. "Arm, Aomsin")
  if (v < 18) db.exec("ALTER TABLE logs ADD COLUMN owners TEXT NOT NULL DEFAULT ''; PRAGMA user_version = 18;");
  // v19: tasks with several owners are tied together (group_key) and their progress lines carry a sync_key
  if (v < 19) db.exec("ALTER TABLE logs ADD COLUMN group_key TEXT; ALTER TABLE log_updates ADD COLUMN sync_key TEXT; PRAGMA user_version = 19;");
  // v20: how important / urgent a piece of work is ('', 'urgent', 'important', 'low'), shared by the owners of a task
  if (v < 20) db.exec("ALTER TABLE logs ADD COLUMN priority TEXT NOT NULL DEFAULT ''; PRAGMA user_version = 20;");
  if (v < 21) db.exec(`CREATE TABLE IF NOT EXISTS custom_pets (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 76, motion TEXT NOT NULL DEFAULT 'walk', mime TEXT NOT NULL, image BLOB NOT NULL, updated_at INTEGER NOT NULL); PRAGMA user_version = 21;`);
  if (v < 22) db.exec(`CREATE TABLE IF NOT EXISTS workspace_wallpaper (id INTEGER PRIMARY KEY CHECK(id=1), mime TEXT NOT NULL, image BLOB NOT NULL, opacity INTEGER NOT NULL, blur INTEGER NOT NULL, updated_at INTEGER NOT NULL); PRAGMA user_version = 22;`);
  if (v < 23) db.exec(`CREATE TABLE IF NOT EXISTS workspace_appearance (id INTEGER PRIMARY KEY CHECK(id=1), color TEXT NOT NULL, glass_opacity INTEGER NOT NULL, glass_blur INTEGER NOT NULL); PRAGMA user_version = 23;`);
  if (v < 24) {
    db.exec("ALTER TABLE logs ADD COLUMN team_id INTEGER");
    if (db.prepare("SELECT 1 FROM logs WHERE project_id IS NULL LIMIT 1").get()) {
      const legacyTeam = listTeams().find(t => t.name.trim().toLowerCase() === "m-flow audit")?.id ?? createTeam("M-Flow Audit", "🐷");
      db.prepare("UPDATE logs SET team_id=? WHERE project_id IS NULL").run(legacyTeam);
    }
    db.exec("PRAGMA user_version = 24");
  }
}

function migrateV1(db: DatabaseSync) {
  // v1: the cycle checklist became a tree with status and detail fields; topics can point at a line of it.
  db.exec(`
    ALTER TABLE milestones ADD COLUMN level INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE milestones ADD COLUMN status TEXT NOT NULL DEFAULT 'todo';
    ALTER TABLE milestones ADD COLUMN dept TEXT NOT NULL DEFAULT '';
    ALTER TABLE milestones ADD COLUMN result TEXT NOT NULL DEFAULT '';
    ALTER TABLE milestones ADD COLUMN note TEXT NOT NULL DEFAULT '';
    ALTER TABLE milestones ADD COLUMN link TEXT NOT NULL DEFAULT '';
    ALTER TABLE milestones ADD COLUMN tpl_offset INTEGER;
    UPDATE milestones SET status = 'done' WHERE done = 1;
    ALTER TABLE template_items ADD COLUMN level INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE template_items ADD COLUMN dated INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE template_items ADD COLUMN dept TEXT NOT NULL DEFAULT '';
    ALTER TABLE template_items ADD COLUMN note TEXT NOT NULL DEFAULT '';
    ALTER TABLE template_items ADD COLUMN link TEXT NOT NULL DEFAULT '';
    ALTER TABLE topics ADD COLUMN item_id INTEGER;
  `);
  // A template nobody edited still holds the five starter steps: swap it for the full M9 checklist.
  const titles = (db.prepare("SELECT title FROM template_items ORDER BY sort, id").all() as { title: string }[]).map((r) => r.title);
  if (titles.length === OLD_DEFAULT_TITLES.length && titles.every((t, i) => t === OLD_DEFAULT_TITLES[i])) db.exec("DELETE FROM template_items");
  db.exec("PRAGMA user_version = 1");
}

function seed(db: DatabaseSync) {
  const projects = db.prepare("SELECT COUNT(*) AS n FROM projects").get() as { n: number };
  if (projects.n === 0) {
    const p = db.prepare("INSERT INTO projects (name, kind, color, note, sort) VALUES (?, ?, ?, ?, ?)");
    p.run("เว็บหลัก", "own", "#5f7a3f", "เว็บที่ดูแลเอง", 0);
    p.run("เว็บรวม (ร่วมกับทีมอื่น)", "shared", "#b0623a", "โคลนโปรเจกต์ของทีมอื่นมาไว้ในเครื่อง", 1);
  }
  const cats = db.prepare("SELECT COUNT(*) AS n FROM work_categories").get() as { n: number };
  if (cats.n === 0) {
    const c = db.prepare("INSERT INTO work_categories (name, color, sort) VALUES (?,?,?)");
    DEFAULT_CATEGORIES.forEach(([name, color], i) => c.run(name, color, i));
  }
  const tpl = db.prepare("SELECT COUNT(*) AS n FROM template_items").get() as { n: number };
  if (tpl.n === 0) {
    const t = db.prepare("INSERT INTO template_items (title, offset, dated, level, dept, note, link, sort) VALUES (?,?,?,?,?,?,?,?)");
    TEMPLATE_SEED.forEach((i, n) => t.run(i.title, i.offset ?? 0, i.offset == null ? 0 : 1, i.level, i.dept ?? "", i.note ?? "", i.link ?? "", n));
  }
}

/** Opens (and creates / migrates / seeds on first use) one person's database. */
function open(userId: number): DatabaseSync {
  fs.mkdirSync(userDir(userId), { recursive: true });
  const db = new DatabaseSync(userDbFile(userId));
  // Single-file journal mode: friendlier with OneDrive than WAL's side files.
  try {
    db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = DELETE; PRAGMA foreign_keys = ON;");
    db.exec(SCHEMA);
    migrate(db);
    seed(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

const DB_SCHEMA = 24; // the newest user_version migrate() knows
// A handle outlives a hot reload or a server left running across an update, so remember how far it was migrated.
const migratedTo = ((globalThis as unknown as { __ttMig?: Map<number, number> }).__ttMig ??= new Map<number, number>());
export const writeHandle = (id: number) => {
  let h = dbHandles.rw.get(id);
  if (!h) dbHandles.rw.set(id, (h = open(id)));
  else if (migratedTo.get(id) !== DB_SCHEMA) migrate(h);
  migratedTo.set(id, DB_SCHEMA);
  return h;
};
/** A read-only connection: whatever the code does, nothing can be written to somebody else's work. */
export const readHandle = (id: number) => {
  let h = dbHandles.ro.get(id);
  writeHandle(id); // makes sure the file exists and is migrated
  if (!h) {
    h = new DatabaseSync(userDbFile(id), { readOnly: true });
    h.exec("PRAGMA busy_timeout = 5000;");
    dbHandles.ro.set(id, h);
  }
  return h;
};
/** Whose work this request reads: the person being looked at, otherwise the signed-in person. */
const effectiveUserId = () => {
  const c = current();
  if (!c) throw new Error("ยังไม่ได้เข้าสู่ระบบ");
  return (c.viewing ?? c.me).id;
};

// Opened on first use, not at import, so build workers that only load the module never touch a file.
export const db = new Proxy({} as DatabaseSync, {
  get(_, key) {
    const c = current();
    if (!c) throw new Error("ยังไม่ได้เข้าสู่ระบบ");
    const real = c.viewing ? readHandle(c.viewing.id) : writeHandle(c.me.id);
    const v = Reflect.get(real, key);
    return typeof v === "function" ? v.bind(real) : v;
  },
});

/** A few numbers about somebody's work for the team page (read-only). */
export function userSummary(id: number, day: string) {
  const h = readHandle(id);
  const n = (sql: string, ...a: string[]) => (h.prepare(sql).get(...a) as { n: number }).n;
  return {
    today: n("SELECT COUNT(*) AS n FROM logs WHERE date = ? AND parent_id IS NULL", day),
    openTopics: n("SELECT COUNT(*) AS n FROM topics WHERE status IN ('open','waiting')"),
    cycle: (h.prepare("SELECT label FROM cycles ORDER BY month DESC, id DESC LIMIT 1").get() as { label: string } | undefined)?.label ?? "",
  };
}

/* ---------- row mappers ---------- */
type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));
const nOrNull = (v: unknown) => (v == null ? null : Number(v));

const toProject = (r: Row): Project => ({
  id: Number(r.id), name: s(r.name), kind: s(r.kind) === "shared" ? "shared" : "own",
  color: s(r.color), repoPath: r.repo_path ? path.resolve(process.env.TRACK_TASK_REPO_ROOT || process.cwd(), s(r.repo_path)) : "", note: s(r.note), sort: Number(r.sort),
});
const toLog = (r: Row): Log => ({
  id: Number(r.id), date: s(r.date), projectId: nOrNull(r.project_id), teamId: nOrNull(r.team_id), area: s(r.area),
  type: s(r.type) as Log["type"], title: s(r.title), detail: s(r.detail),
  status: s(r.status) as Log["status"], ref: s(r.ref),
  categoryId: nOrNull(r.category_id), minutes: nOrNull(r.minutes), cycleId: nOrNull(r.cycle_id), parentId: nOrNull(r.parent_id), attachCount: 0,
  targetDate: s(r.target_date), doneDate: s(r.done_date), project: s(r.proj), owners: s(r.owners), priority: s(r.priority), updates: [],
  createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
});
const toItem = (r: Row): CycleItem => ({
  id: Number(r.id), cycleId: Number(r.cycle_id), level: Number(r.level), title: s(r.title), date: s(r.date),
  status: s(r.status) as CycleItem["status"], dept: s(r.dept), result: s(r.result), note: s(r.note), link: s(r.link),
  tplOffset: nOrNull(r.tpl_offset), attachCount: 0, createdAt: nOrNull(r.created_at), updatedAt: nOrNull(r.updated_at), sort: Number(r.sort),
});
const toUpdate = (r: Row): TopicUpdate => ({ id: Number(r.id), topicId: Number(r.topic_id), at: s(r.at), text: s(r.text) });

/* ---------- queries ---------- */
export function listProjects(): Project[] {
  return (db.prepare("SELECT * FROM projects ORDER BY sort, id").all() as Row[]).map(toProject);
}
export function getProject(id: number): Project | null {
  const r = db.prepare("SELECT * FROM projects WHERE id = ?").get(id) as Row | undefined;
  return r ? toProject(r) : null;
}
export function listWorkCategories(handle: DatabaseSync = db): WorkCategory[] {
  return (handle.prepare("SELECT * FROM work_categories ORDER BY sort, id").all() as Row[]).map((r) => ({
    id: Number(r.id), name: s(r.name), color: s(r.color), sort: Number(r.sort),
  }));
}
/* ---------- file journal: what each scan saw changed, so a file saved again later keeps its earlier days ---------- */
export interface JournalRow {
  path: string;
  mtime: number;
  day: string;
  status: string;
  added: number | null;
  deleted: number | null;
  where: string[];
}
export function recordJournal(projectId: number, rows: JournalRow[]) {
  if (!rows.length) return;
  const up = db.prepare(
    "INSERT INTO file_journal (project_id, path, day, mtime, status, added, deleted, where_json, seen_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(project_id, path, day) DO UPDATE SET mtime=excluded.mtime, status=excluded.status, added=excluded.added, deleted=excluded.deleted, where_json=excluded.where_json, seen_at=excluded.seen_at",
  );
  const now = Date.now();
  tx(() => rows.forEach((r) => up.run(projectId, r.path, r.day, r.mtime, r.status, r.added, r.deleted, JSON.stringify(r.where), now)));
  db.prepare("DELETE FROM file_journal WHERE seen_at < ?").run(now - 400 * 864e5);
}
export function journalRows(projectId: number, from: string, to: string): JournalRow[] {
  return (db.prepare("SELECT * FROM file_journal WHERE project_id=? AND day>=? AND day<=? ORDER BY mtime DESC").all(projectId, from, to) as Row[]).map((r) => ({
    path: s(r.path), mtime: Number(r.mtime), day: s(r.day), status: s(r.status), added: nOrNull(r.added), deleted: nOrNull(r.deleted),
    where: (() => { try { const w = JSON.parse(s(r.where_json) || "[]"); return Array.isArray(w) ? (w as string[]) : []; } catch { return []; } })(),
  }));
}

/* ---------- attachments (images; the files live in data/attachments, named by id) ---------- */
export const attachDir = () => path.join(userDir(effectiveUserId()), "attachments");
export const ATTACH_OWNERS: AttachmentOwner[] = ["log", "topic", "item", "note"];

const toAttachment = (r: Row): Attachment => ({
  id: Number(r.id), ownerType: s(r.owner_type) as AttachmentOwner, ownerId: Number(r.owner_id),
  filename: s(r.filename), mime: s(r.mime), size: Number(r.size), createdAt: Number(r.created_at),
});
export function listAttachments(type: AttachmentOwner, ownerId: number): Attachment[] {
  return (db.prepare("SELECT * FROM attachments WHERE owner_type=? AND owner_id=? ORDER BY id").all(type, ownerId) as Row[]).map(toAttachment);
}
export function getAttachment(id: number): Attachment | null {
  const r = db.prepare("SELECT * FROM attachments WHERE id=?").get(id) as Row | undefined;
  return r ? toAttachment(r) : null;
}
export const attachmentFile = (a: Pick<Attachment, "id" | "mime">) => path.join(attachDir(), a.id + extOf(a.mime));
export function extOf(mime: string) {
  return mime === "image/png" ? ".png" : mime === "image/jpeg" ? ".jpg" : mime === "image/gif" ? ".gif" : mime === "image/webp" ? ".webp" : ".bin";
}
/** How many images each owner has, as "type:id" -> count (one query for a whole list). */
function attachCounts(type: AttachmentOwner, handle: DatabaseSync = db): Map<number, number> {
  const rows = handle.prepare("SELECT owner_id, COUNT(*) AS n FROM attachments WHERE owner_type=? GROUP BY owner_id").all(type) as { owner_id: number; n: number }[];
  return new Map(rows.map((r) => [r.owner_id, r.n]));
}
/** Remove the images of the given owners (rows and files). Call when the owner is deleted. `handle`/`dir` let this target another account's database when deleting on their behalf (e.g. from the shared board). */
export function purgeAttachments(type: AttachmentOwner, ownerIds: number[], handle: DatabaseSync = db, dir: string = attachDir()) {
  if (!ownerIds.length) return;
  const mark = ownerIds.map(() => "?").join(",");
  const rows = (handle.prepare("SELECT * FROM attachments WHERE owner_type=? AND owner_id IN (" + mark + ")").all(type, ...ownerIds) as Row[]).map(toAttachment);
  handle.prepare("DELETE FROM attachments WHERE owner_type=? AND owner_id IN (" + mark + ")").run(type, ...ownerIds);
  rows.forEach((a) => fs.rm(path.join(dir, a.id + extOf(a.mime)), { force: true }, () => {}));
}

export function listNotes(): Note[] {
  const counts = attachCounts("note");
  return (db.prepare("SELECT * FROM notes ORDER BY pinned DESC, updated_at DESC").all() as Row[]).map((r) => ({
    id: Number(r.id), kind: s(r.kind) === "know" ? "know" : "remind", title: s(r.title), body: s(r.body),
    phase: (["before", "during", "after"].includes(s(r.phase)) ? s(r.phase) : "") as Note["phase"],
    cycleId: nOrNull(r.cycle_id), tags: s(r.tags), pinned: Number(r.pinned) === 1,
    createdAt: Number(r.created_at), updatedAt: Number(r.updated_at), attachCount: counts.get(Number(r.id)) ?? 0,
  }));
}
export function listLogs(handle: DatabaseSync = db): Log[] {
  const counts = attachCounts("log", handle);
  const ups = new Map<number, LogUpdate[]>();
  for (const u of handle.prepare("SELECT * FROM log_updates ORDER BY at DESC, id DESC").all() as Row[]) {
    const id = Number(u.log_id);
    ups.set(id, [...(ups.get(id) ?? []), { id: Number(u.id), logId: id, at: s(u.at), text: s(u.text) }]); // newest first
  }
  return (handle.prepare("SELECT * FROM logs ORDER BY date DESC, created_at ASC").all() as Row[]).map((r) => ({ ...toLog(r), attachCount: counts.get(Number(r.id)) ?? 0, updates: ups.get(Number(r.id)) ?? [] }));
}
export function listCycles(handle: DatabaseSync = db): Cycle[] {
  const itemCounts = attachCounts("item", handle);
  const items = (handle.prepare("SELECT * FROM milestones ORDER BY sort, id").all() as Row[]).map((r) => ({ ...toItem(r), attachCount: itemCounts.get(Number(r.id)) ?? 0 }));
  return (handle.prepare("SELECT * FROM cycles ORDER BY month DESC, start_date DESC").all() as Row[]).map((r) => ({
    id: Number(r.id), kindId: Number(r.kind_id ?? 1), month: s(r.month), label: s(r.label), preDate: s(r.pre_date),
    startDate: s(r.start_date), endDate: s(r.end_date), note: s(r.note), groupKey: s(r.group_key),
    items: items.filter((m) => m.cycleId === Number(r.id)),
  }));
}
export function listTopics(): Topic[] {
  const topicCounts = attachCounts("topic");
  const ups = (db.prepare("SELECT * FROM topic_updates ORDER BY at, id").all() as Row[]).map(toUpdate);
  return (db.prepare("SELECT * FROM topics ORDER BY updated_at DESC").all() as Row[]).map((r) => ({
    id: Number(r.id), title: s(r.title), dept: s(r.dept), contact: s(r.contact), date: s(r.date),
    question: s(r.question), answer: s(r.answer), status: s(r.status) as Topic["status"],
    followUp: s(r.follow_up), cycleId: nOrNull(r.cycle_id), itemId: nOrNull(r.item_id), attachCount: topicCounts.get(Number(r.id)) ?? 0,
    createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
    updates: ups.filter((u) => u.topicId === Number(r.id)),
  }));
}
export function listCycleKinds(handle: DatabaseSync = db): CycleKind[] {
  return (handle.prepare("SELECT id, name FROM cycle_kinds ORDER BY sort, id").all() as Row[]).map((r) => ({ id: Number(r.id), name: s(r.name) }));
}
export function listTemplate(): TemplateItem[] {
  return (db.prepare("SELECT * FROM template_items ORDER BY sort, id").all() as Row[]).map((r) => ({
    id: Number(r.id), kindId: Number(r.kind_id ?? 1), title: s(r.title), offset: Number(r.dated) === 1 ? Number(r.offset) : null, level: Number(r.level),
    dept: s(r.dept), note: s(r.note), link: s(r.link), sort: Number(r.sort),
  }));
}
export function getSetting(key: string): string | null {
  const r = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as Row | undefined;
  return r ? s(r.value) : null;
}
export function setSetting(key: string, value: string) {
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}

/** Run several statements atomically. */
export function tx<T>(fn: () => T): T {
  db.exec("BEGIN");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function listCycleReviews(): import("./types").CycleReview[] {
  db.exec(REVIEW_SCHEMA);
  return (db.prepare("SELECT * FROM cycle_reviews ORDER BY date DESC, id DESC").all() as Row[]).map(r => ({
    id: Number(r.id), cycleId: Number(r.cycle_id), topic: s(r.topic), date: s(r.date), count: nOrNull(r.count),
    status: s(r.status) as import("./types").ItemStatus, result: s(r.result), note: s(r.note), link: s(r.link)
  }));
}
