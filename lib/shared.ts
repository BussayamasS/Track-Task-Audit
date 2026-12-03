import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DATA_DIR } from "./auth";
import { monday, today } from "./dates";

/*
 * The shared board ("หน้ารวม"): one database for everybody, data/shared.db, apart from the per-person databases.
 * Work shared from a person's own log is COPIED here (a snapshot), so nothing here depends on another person's file,
 * and unsharing / deleting the original never breaks the board. Re-sharing refreshes the copy.
 * Only ever add columns / tables in the migrations below: the same file lives on the VM and must open after a pull.
 */
export type PostKind = "update" | "note" | "notice" | "cycle"; // "notice" is the old name of a note
/** A subtask of shared work, or one line of a shared cycle checklist (level / dept / result). */
/** The sheet-style facts of shared work (project, owners, priority, dates) and its dated progress lines. */
export interface SharedExtra { project?: string; owners?: string; priority?: string; targetDate?: string; doneDate?: string; updates?: { at: string; text: string }[] }
export interface SharedKid { title: string; status: string; date: string; level?: number; dept?: string; result?: string }

export interface NoteImage { id: number; filename: string }
export interface NewNoteImage { filename: string; mime: string; bytes: Uint8Array }
export interface Post {
  id: number;
  userId: number;
  kind: PostKind;
  title: string;
  body: string;
  status: string; // LogStatus of the shared work ("" for notes / notices)
  category: string;
  date: string; // the day the work was done ("" for notes / notices)
  week: string; // Monday of the week the post belongs to
  sourceLogId: number | null; // the author's own log it was copied from
  sourceCycleId: number | null; // the author's own cycle it was copied from (kind "cycle"; kids = its checklist)
  kids: SharedKid[]; // copies of the subtasks of the shared work
  extra: SharedExtra; // project / owners / priority / dates / progress lines of the shared work
  images: NoteImage[];
  mentions: number[];
  pinned: boolean;
  teamId: number | null; // a note only for the members of this team (null = everybody)
  createdAt: number;
  updatedAt: number;
}

const SCHEMA = 8; // bump when a migration is added below
// The handle survives hot reloads / a server that stays up across a pull, so it remembers which schema it was migrated to.
const g = globalThis as unknown as { __ttShared?: DatabaseSync; __ttSharedSchema?: number };
function sdb(): DatabaseSync {
  if (g.__ttShared && g.__ttSharedSchema === SCHEMA) return g.__ttShared;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const d = g.__ttShared ?? new DatabaseSync(path.join(DATA_DIR, "shared.db"));
  d.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = DELETE;");
  d.exec("BEGIN IMMEDIATE");
  try {
    const v = Number((d.prepare("PRAGMA user_version").get() as { user_version: number }).user_version);
    if (v > SCHEMA) throw new Error(`Shared database schema ${v} is newer than this release (${SCHEMA})`);
    if (v < 1) {
      d.exec(`
        CREATE TABLE IF NOT EXISTS posts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          kind TEXT NOT NULL,
          title TEXT NOT NULL,
          body TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT '',
          date TEXT NOT NULL DEFAULT '',
          week TEXT NOT NULL,
          source_log_id INTEGER,
          pinned INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS posts_source ON posts (user_id, source_log_id) WHERE source_log_id IS NOT NULL;
        CREATE INDEX IF NOT EXISTS posts_week ON posts (week);
        PRAGMA user_version = 1;
      `);
    }
    // v2 checks the column itself rather than trusting the version number
    const cols = (d.prepare("PRAGMA table_info(posts)").all() as { name: string }[]).map((c) => c.name);
    if (!cols.includes("kids")) d.exec("ALTER TABLE posts ADD COLUMN kids TEXT NOT NULL DEFAULT '[]'");
    if (!cols.includes("source_cycle_id")) d.exec("ALTER TABLE posts ADD COLUMN source_cycle_id INTEGER");
    if (!cols.includes("team_id")) d.exec("ALTER TABLE posts ADD COLUMN team_id INTEGER"); // v5: notes for one team only
    if (!cols.includes("extra")) d.exec("ALTER TABLE posts ADD COLUMN extra TEXT NOT NULL DEFAULT '{}'"); // v7: sheet fields + progress of shared work
    d.exec("CREATE UNIQUE INDEX IF NOT EXISTS posts_cycle ON posts (user_id, source_cycle_id) WHERE source_cycle_id IS NOT NULL");
    // v4: who works which cycle together (the cycle itself lives in each person's own database)
    d.exec("CREATE TABLE IF NOT EXISTS cycle_members (group_key TEXT NOT NULL, user_id INTEGER NOT NULL, cycle_id INTEGER NOT NULL, joined_at INTEGER NOT NULL, PRIMARY KEY (group_key, user_id))");
    // v6: who shares which task (the task itself lives in each person's own database, see lib/task-group.ts)
    d.exec("CREATE TABLE IF NOT EXISTS task_members (group_key TEXT NOT NULL, user_id INTEGER NOT NULL, log_id INTEGER NOT NULL, joined_at INTEGER NOT NULL, PRIMARY KEY (group_key, user_id))");
    if (!cols.includes("mentions")) d.exec("ALTER TABLE posts ADD COLUMN mentions TEXT NOT NULL DEFAULT '[]'");
    d.exec(`CREATE TABLE IF NOT EXISTS note_images (id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, filename TEXT NOT NULL, mime TEXT NOT NULL, bytes BLOB NOT NULL);
      CREATE INDEX IF NOT EXISTS note_images_post ON note_images(post_id);
      CREATE TRIGGER IF NOT EXISTS delete_note_images AFTER DELETE ON posts BEGIN DELETE FROM note_images WHERE post_id=OLD.id; END;`);
    if (v < 8) d.exec("PRAGMA user_version = 8");
    d.exec("COMMIT");
  } catch (error) {
    d.exec("ROLLBACK");
    if (!g.__ttShared) d.close();
    throw error;
  }
  g.__ttSharedSchema = SCHEMA;
  return (g.__ttShared = d);
}

type Row = Record<string, unknown>;
function parseKids(v: unknown): SharedKid[] {
  try {
    const a = JSON.parse(String(v ?? "[]"));
    return Array.isArray(a) ? a.map((k) => ({ title: String(k.title ?? ""), status: String(k.status ?? ""), date: String(k.date ?? ""), level: Number(k.level ?? 0), dept: String(k.dept ?? ""), result: String(k.result ?? "") })) : [];
  } catch {
    return [];
  }
}
function parseExtra(v: unknown): SharedExtra {
  try {
    const o = JSON.parse(String(v ?? "{}"));
    return o && typeof o === "object" ? (o as SharedExtra) : {};
  } catch {
    return {};
  }
}
function parseMentions(value: unknown): number[] {
  try {
    const ids = JSON.parse(String(value ?? "[]"));
    return Array.isArray(ids) ? ids.filter((id) => Number.isInteger(id) && id > 0) : [];
  } catch { return []; }
}
const toPost = (r: Row): Post => ({
  id: Number(r.id), userId: Number(r.user_id), kind: String(r.kind) as PostKind, title: String(r.title), body: String(r.body),
  status: String(r.status), category: String(r.category), date: String(r.date), week: String(r.week),
  sourceLogId: r.source_log_id == null ? null : Number(r.source_log_id), sourceCycleId: r.source_cycle_id == null ? null : Number(r.source_cycle_id), kids: parseKids(r.kids), extra: parseExtra(r.extra), pinned: Number(r.pinned) === 1, teamId: r.team_id == null ? null : Number(r.team_id),
  images: r.kind === "note" || r.kind === "notice" ? (sdb().prepare("SELECT id, filename FROM note_images WHERE post_id=? ORDER BY id").all(Number(r.id)) as Row[]).map(a => ({ id: Number(a.id), filename: String(a.filename) })) : [],
  mentions: parseMentions(r.mentions),
  createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
});

export const listPosts = (): Post[] => (sdb().prepare("SELECT * FROM posts ORDER BY pinned DESC, updated_at DESC LIMIT 2000").all() as Row[]).map(toPost);
export const listPostsOf = (userId: number): Post[] => (sdb().prepare("SELECT * FROM posts WHERE user_id=?").all(userId) as Row[]).map(toPost);
export const getPost = (id: number): Post | null => {
  const r = sdb().prepare("SELECT * FROM posts WHERE id=?").get(id) as Row | undefined;
  return r ? toPost(r) : null;
};
/** Ids of this person's own logs that are on the board right now. */
export const sharedLogIds = (userId: number): number[] =>
  (sdb().prepare("SELECT source_log_id FROM posts WHERE user_id=? AND source_log_id IS NOT NULL").all(userId) as Row[]).map((r) => Number(r.source_log_id));

/** Ids of this person's own cycles that are on the board right now. */
export const sharedCycleIds = (userId: number): number[] =>
  (sdb().prepare("SELECT source_cycle_id FROM posts WHERE user_id=? AND source_cycle_id IS NOT NULL").all(userId) as Row[]).map((r) => Number(r.source_cycle_id));

export interface SharedCycle { cycleId: number; title: string; category: string; date: string; kids: SharedKid[] }

/** Same idea as syncShared, for whole cycles: ticked ones are put on the board (copy refreshed), the others taken off. */
export function syncSharedCycles(userId: number, cycles: SharedCycle[], removeCycleIds: number[]) {
  const d = sdb();
  const now = Date.now();
  const up = d.prepare(`
    INSERT INTO posts (user_id, kind, title, category, date, week, source_cycle_id, kids, created_at, updated_at)
    VALUES (?, 'cycle', ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, source_cycle_id) WHERE source_cycle_id IS NOT NULL
    DO UPDATE SET title=excluded.title, category=excluded.category, date=excluded.date, kids=excluded.kids, updated_at=excluded.updated_at`);
  const del = d.prepare("DELETE FROM posts WHERE user_id=? AND source_cycle_id=?");
  d.exec("BEGIN");
  try {
    for (const c of cycles) up.run(userId, c.title, c.category, c.date, monday(today()), c.cycleId, JSON.stringify(c.kids), now, now);
    for (const id of removeCycleIds) del.run(userId, id);
    d.exec("COMMIT");
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}

export interface SharedWork { logId: number; title: string; detail: string; status: string; category: string; date: string; kids: SharedKid[]; extra: SharedExtra }

/** Put the checked work on the board (refreshing copies already there) and take the unchecked off it. */
export function syncShared(userId: number, work: SharedWork[], removeLogIds: number[]) {
  const d = sdb();
  const now = Date.now();
  const up = d.prepare(`
    INSERT INTO posts (user_id, kind, title, body, status, category, date, week, source_log_id, kids, extra, created_at, updated_at)
    VALUES (?, 'update', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, source_log_id) WHERE source_log_id IS NOT NULL
    DO UPDATE SET title=excluded.title, body=excluded.body, status=excluded.status, category=excluded.category, date=excluded.date, week=excluded.week, kids=excluded.kids, extra=excluded.extra, updated_at=excluded.updated_at`);
  const del = d.prepare("DELETE FROM posts WHERE user_id=? AND source_log_id=?");
  d.exec("BEGIN");
  try {
    for (const w of work) up.run(userId, w.title, w.detail, w.status, w.category, w.date, monday(w.date), w.logId, JSON.stringify(w.kids), JSON.stringify(w.extra), now, now);
    for (const id of removeLogIds) del.run(userId, id);
    d.exec("COMMIT");
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}

/** A note or announcement written straight onto the board. */
export function savePost(userId: number, input: { id?: number; kind: "note" | "notice"; title: string; body: string; pinned: boolean; teamId?: number | null; mentions?: number[]; keepImages?: number[] }, images: NewNoteImage[] = []) {
  const d = sdb();
  const now = Date.now();
  const mentions = JSON.stringify(input.mentions ?? []);
  d.exec("BEGIN IMMEDIATE");
  try {
    let id: number;
    if (input.id) {
      const result = d.prepare("UPDATE posts SET kind=?, title=?, body=?, pinned=?, team_id=?, mentions=?, updated_at=? WHERE id=? AND user_id=? AND kind IN ('note','notice')").run(input.kind, input.title, input.body, input.pinned ? 1 : 0, input.teamId ?? null, mentions, now, input.id, userId);
      if (!result.changes) throw new Error("Note not found");
      id = input.id;
    } else {
      id = Number(d.prepare("INSERT INTO posts (user_id, kind, title, body, week, pinned, team_id, mentions, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)").run(userId, input.kind, input.title, input.body, monday(today()), input.pinned ? 1 : 0, input.teamId ?? null, mentions, now, now).lastInsertRowid);
    }
    const existing = d.prepare("SELECT id, length(bytes) AS size FROM note_images WHERE post_id=?").all(id) as { id: number; size: number }[];
    const kept = existing.filter(a => input.keepImages === undefined || input.keepImages.includes(a.id));
    if (kept.length + images.length > 8 || kept.reduce((n, a) => n + a.size, 0) + images.reduce((n, a) => n + a.bytes.length, 0) > 24 * 1024 * 1024) throw new Error("Maximum 8 images / 24 MB per note");
    const remove = d.prepare("DELETE FROM note_images WHERE id=? AND post_id=?");
    for (const a of existing) if (!kept.includes(a)) remove.run(a.id, id);
    const insert = d.prepare("INSERT INTO note_images (post_id, filename, mime, bytes) VALUES (?,?,?,?)");
    for (const image of images) insert.run(id, image.filename, image.mime, image.bytes);
    d.exec("COMMIT");
    return id;
  } catch (error) {
    d.exec("ROLLBACK");
    throw error;
  }
}
export function getNoteImage(id: number) {
  return sdb().prepare("SELECT i.filename, i.mime, i.bytes, p.user_id, p.team_id FROM note_images i JOIN posts p ON p.id=i.post_id WHERE i.id=? AND p.kind IN ('note','notice')").get(id) as { filename: string; mime: string; bytes: Uint8Array; user_id: number; team_id: number | null } | undefined;
}
export const deletePost = (id: number) => void sdb().prepare("DELETE FROM posts WHERE id=?").run(id);
export const setPinned = (id: number, pinned: boolean) => void sdb().prepare("UPDATE posts SET pinned=? WHERE id=?").run(pinned ? 1 : 0, id);
/** An account was removed: its posts go with it. */
export const deletePostsOf = (userId: number) => void sdb().prepare("DELETE FROM posts WHERE user_id=?").run(userId);

/* ---------- cycles worked together: membership (see lib/cycle-group.ts) ---------- */
export const addMember = (group: string, userId: number, cycleId: number) =>
  void sdb().prepare("INSERT INTO cycle_members (group_key, user_id, cycle_id, joined_at) VALUES (?,?,?,?) ON CONFLICT (group_key, user_id) DO UPDATE SET cycle_id=excluded.cycle_id").run(group, userId, cycleId, Date.now());
export const removeMember = (group: string, userId: number) => void sdb().prepare("DELETE FROM cycle_members WHERE group_key=? AND user_id=?").run(group, userId);
export const membersOf = (group: string): { userId: number; cycleId: number }[] =>
  (sdb().prepare("SELECT user_id, cycle_id FROM cycle_members WHERE group_key=? ORDER BY joined_at").all(group) as Row[]).map((r) => ({ userId: Number(r.user_id), cycleId: Number(r.cycle_id) }));
export const membershipsOf = (userId: number): { group: string; cycleId: number }[] =>
  (sdb().prepare("SELECT group_key, cycle_id FROM cycle_members WHERE user_id=?").all(userId) as Row[]).map((r) => ({ group: String(r.group_key), cycleId: Number(r.cycle_id) }));
/* ---------- tasks with several owners: membership (see lib/task-group.ts) ---------- */
export const addTaskMember = (group: string, userId: number, logId: number) =>
  void sdb().prepare("INSERT INTO task_members (group_key, user_id, log_id, joined_at) VALUES (?,?,?,?) ON CONFLICT (group_key, user_id) DO UPDATE SET log_id=excluded.log_id").run(group, userId, logId, Date.now());
export const removeTaskMember = (group: string, userId: number) => void sdb().prepare("DELETE FROM task_members WHERE group_key=? AND user_id=?").run(group, userId);
export const taskMembersOf = (group: string): { userId: number; logId: number }[] =>
  (sdb().prepare("SELECT user_id, log_id FROM task_members WHERE group_key=? ORDER BY joined_at").all(group) as Row[]).map((r) => ({ userId: Number(r.user_id), logId: Number(r.log_id) }));
export const taskMembershipsOf = (userId: number): { group: string; logId: number }[] =>
  (sdb().prepare("SELECT group_key, log_id FROM task_members WHERE user_id=?").all(userId) as Row[]).map((r) => ({ group: String(r.group_key), logId: Number(r.log_id) }));
/** An account was removed. */
export const deleteMembershipsOf = (userId: number) => {
  sdb().prepare("DELETE FROM cycle_members WHERE user_id=?").run(userId);
  sdb().prepare("DELETE FROM task_members WHERE user_id=?").run(userId);
};
