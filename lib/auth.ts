import { DatabaseSync } from "node:sqlite";
import { AsyncLocalStorage } from "node:async_hooks";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { redirect } from "next/navigation";
import { AVATAR_EMOJI } from "./avatar";

/**
 * Accounts and sessions live in data/auth.db. Every person's work lives in their own database file,
 * data/users/<id>/track-task.db (images beside it), so one person's queries can never touch another's rows.
 * The signed-in person (and whose work they are looking at) is carried per request in an AsyncLocalStorage.
 */
export const DATA_DIR = process.env.TRACK_TASK_DATA || path.join(process.cwd(), "data"); // TRACK_TASK_DATA lets tests use a copy
export const SESSION_COOKIE = "tt_session";
export const VIEW_COOKIE = "tt_view";
export const SESSION_DAYS = 30;

export interface User {
  id: number;
  username: string;
  name: string;
  isAdmin: boolean;
  mustChange: boolean;
  bio: string;
  emoji: string; // the cute stand-in shown when there is no photo
  avatarVer: number; // 0 = no photo, otherwise the upload time (cache buster)
}
/** `me` is who is signed in; `viewing` is set while looking (read-only) at somebody else's work. */
export interface Ctx {
  me: User;
  viewing: User | null;
}

export const userDir = (id: number) => path.join(DATA_DIR, "users", String(id));
export const userDbFile = (id: number) => path.join(userDir(id), "track-task.db");

/* ---------- accounts database ---------- */
const g = globalThis as unknown as { __ttAuth?: DatabaseSync };
function authDb(): DatabaseSync {
  if (g.__ttAuth) return g.__ttAuth;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const a = new DatabaseSync(path.join(DATA_DIR, "auth.db"));
  a.exec(`
    PRAGMA busy_timeout = 5000; PRAGMA journal_mode = DELETE; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      pw_salt TEXT NOT NULL,
      pw_hash TEXT NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0,
      must_change INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
  `);
  const cols = (a.prepare("PRAGMA table_info(users)").all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes("bio")) a.exec("ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT ''");
  if (!cols.includes("emoji")) a.exec("ALTER TABLE users ADD COLUMN emoji TEXT NOT NULL DEFAULT ''");
  if (!cols.includes("avatar_ver")) a.exec("ALTER TABLE users ADD COLUMN avatar_ver INTEGER NOT NULL DEFAULT 0; ALTER TABLE users ADD COLUMN avatar_mime TEXT NOT NULL DEFAULT ''");
  a.exec(`
    CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      emoji TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS team_members (
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (team_id, user_id)
    );
  `);
  return (g.__ttAuth = a);
}

type Row = Record<string, unknown>;
const toUser = (r: Row): User => ({ id: Number(r.id), username: String(r.username), name: String(r.name), isAdmin: Number(r.is_admin) === 1, mustChange: Number(r.must_change) === 1, bio: String(r.bio ?? ""), emoji: String(r.emoji ?? ""), avatarVer: Number(r.avatar_ver ?? 0) });

const hashPw = (pw: string, salt: string) => crypto.scryptSync(pw, salt, 64).toString("hex");
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

/* ---------- teams (set up by an admin; a person can be in several; viewing rights do not depend on them) ---------- */
export interface Team {
  id: number;
  name: string;
  emoji: string;
  memberIds: number[];
}
export function listTeams(): Team[] {
  const a = authDb();
  const members = a.prepare("SELECT team_id, user_id FROM team_members ORDER BY user_id").all() as { team_id: number; user_id: number }[];
  return (a.prepare("SELECT id, name, emoji FROM teams ORDER BY name").all() as { id: number; name: string; emoji: string }[]).map((t) => ({
    id: Number(t.id), name: String(t.name), emoji: String(t.emoji), memberIds: members.filter((m) => m.team_id === t.id).map((m) => Number(m.user_id)),
  }));
}
export function createTeam(name: string, emoji: string): number {
  const n = name.trim().slice(0, 60);
  if (!n) throw new Error("ต้องใส่ชื่อทีม");
  if (authDb().prepare("SELECT 1 FROM teams WHERE name=?").get(n)) throw new Error("มีทีมชื่อนี้แล้ว");
  return Number(authDb().prepare("INSERT INTO teams (name, emoji, created_at) VALUES (?,?,?)").run(n, emoji.trim().slice(0, 8), Date.now()).lastInsertRowid);
}
export function updateTeam(id: number, name: string, emoji: string) {
  const n = name.trim().slice(0, 60);
  if (!n) throw new Error("ต้องใส่ชื่อทีม");
  if (authDb().prepare("SELECT 1 FROM teams WHERE name=? AND id<>?").get(n, id)) throw new Error("มีทีมชื่อนี้แล้ว");
  authDb().prepare("UPDATE teams SET name=?, emoji=? WHERE id=?").run(n, emoji.trim().slice(0, 8), id);
}
export const deleteTeam = (id: number) => void authDb().prepare("DELETE FROM teams WHERE id=?").run(id);
export function setTeamMembers(teamId: number, userIds: number[]) {
  const a = authDb();
  if (!a.prepare("SELECT 1 FROM teams WHERE id=?").get(teamId)) throw new Error("ไม่พบทีม");
  const valid = new Set(listUsers().map((u) => u.id));
  a.prepare("DELETE FROM team_members WHERE team_id=?").run(teamId);
  const ins = a.prepare("INSERT OR IGNORE INTO team_members (team_id, user_id) VALUES (?,?)");
  for (const u of new Set(userIds.map(Number))) if (valid.has(u)) ins.run(teamId, u);
}

export const hasUsers = () => (authDb().prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n > 0;
export const listUsers = (): User[] => (authDb().prepare("SELECT * FROM users ORDER BY id").all() as Row[]).map(toUser);
export const getUser = (id: number): User | null => {
  const r = authDb().prepare("SELECT * FROM users WHERE id=?").get(id) as Row | undefined;
  return r ? toUser(r) : null;
};

export function checkNewPassword(pw: string) {
  if (pw.length < 8) throw new Error("รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร");
  if (pw.length > 200) throw new Error("รหัสผ่านยาวเกินไป");
}

export function createUser(input: { username: string; name: string; password: string; isAdmin?: boolean; mustChange?: boolean }): User {
  const username = input.username.trim();
  const name = input.name.trim() || username;
  if (!/^[A-Za-z0-9._-]{3,32}$/.test(username)) throw new Error("ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - ยาว 3-32 ตัว");
  checkNewPassword(input.password);
  if (authDb().prepare("SELECT 1 FROM users WHERE username=?").get(username)) throw new Error("มีชื่อผู้ใช้นี้แล้ว");
  const salt = crypto.randomBytes(16).toString("hex");
  const r = authDb()
    .prepare("INSERT INTO users (username, name, pw_salt, pw_hash, is_admin, must_change, created_at) VALUES (?,?,?,?,?,?,?)")
    .run(username, name.slice(0, 80), salt, hashPw(input.password, salt), input.isAdmin ? 1 : 0, input.mustChange ? 1 : 0, Date.now());
  return getUser(Number(r.lastInsertRowid))!;
}

export function setPassword(id: number, password: string, mustChange: boolean) {
  checkNewPassword(password);
  const salt = crypto.randomBytes(16).toString("hex");
  authDb().prepare("UPDATE users SET pw_salt=?, pw_hash=?, must_change=? WHERE id=?").run(salt, hashPw(password, salt), mustChange ? 1 : 0, id);
}

/** Right password → the user, otherwise null. Same cost either way so a wrong name is not told apart by timing. */
export function verifyLogin(username: string, password: string): User | null {
  const r = authDb().prepare("SELECT * FROM users WHERE username=?").get(username.trim()) as Row | undefined;
  const salt = r ? String(r.pw_salt) : "0".repeat(32);
  const got = Buffer.from(hashPw(password, salt), "hex");
  const want = Buffer.from(r ? String(r.pw_hash) : "0".repeat(128), "hex");
  return crypto.timingSafeEqual(got, want) && r ? toUser(r) : null;
}

export function verifyPasswordOf(id: number, password: string): boolean {
  const r = authDb().prepare("SELECT pw_salt, pw_hash FROM users WHERE id=?").get(id) as Row | undefined;
  if (!r) return false;
  return crypto.timingSafeEqual(Buffer.from(hashPw(password, String(r.pw_salt)), "hex"), Buffer.from(String(r.pw_hash), "hex"));
}

export const avatarFile = (id: number) => path.join(userDir(id), "avatar.bin");

export function updateProfile(id: number, input: { name: string; bio: string; emoji: string }) {
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error("ต้องใส่ชื่อที่แสดง");
  const emoji = AVATAR_EMOJI.includes(input.emoji) ? input.emoji : "";
  authDb().prepare("UPDATE users SET name=?, bio=?, emoji=? WHERE id=?").run(name, input.bio.trim().slice(0, 140), emoji, id);
}
export function setAvatar(id: number, bytes: Buffer, mime: string) {
  fs.mkdirSync(userDir(id), { recursive: true });
  fs.writeFileSync(avatarFile(id), bytes);
  authDb().prepare("UPDATE users SET avatar_ver=?, avatar_mime=? WHERE id=?").run(Date.now(), mime, id);
}
export function clearAvatar(id: number) {
  fs.rmSync(avatarFile(id), { force: true });
  authDb().prepare("UPDATE users SET avatar_ver=0, avatar_mime='' WHERE id=?").run(id);
}
export const avatarMime = (id: number) => String((authDb().prepare("SELECT avatar_mime FROM users WHERE id=?").get(id) as Row | undefined)?.avatar_mime ?? "");

/** Removing an account keeps the person's files: the folder is set aside under data/removed-users instead of deleted. */
export function removeUser(id: number) {
  authDb().prepare("DELETE FROM users WHERE id=?").run(id);
  closeUserDbs(id);
  const dir = userDir(id);
  if (fs.existsSync(dir)) {
    const to = path.join(DATA_DIR, "removed-users");
    fs.mkdirSync(to, { recursive: true });
    fs.renameSync(dir, path.join(to, `${id}-${Date.now()}`));
  }
}

/* ---------- sessions ---------- */
export function createSession(userId: number): string {
  const token = crypto.randomBytes(32).toString("base64url");
  const a = authDb();
  a.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  a.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?,?,?)").run(sha(token), userId, Date.now() + SESSION_DAYS * 86_400_000);
  return token;
}
export const destroySession = (token: string) => void authDb().prepare("DELETE FROM sessions WHERE token_hash=?").run(sha(token));
export const destroySessionsOf = (userId: number) => void authDb().prepare("DELETE FROM sessions WHERE user_id=?").run(userId);

function sessionUser(token: string | undefined): User | null {
  if (!token) return null;
  const r = authDb().prepare("SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash=? AND s.expires_at > ?").get(sha(token), Date.now()) as Row | undefined;
  return r ? toUser(r) : null;
}

/* ---------- login throttle: 5 wrong passwords for a name → locked for a minute ---------- */
const fails = new Map<string, { n: number; until: number }>();
export function throttleCheck(username: string) {
  const f = fails.get(username.toLowerCase());
  if (f && f.until > Date.now()) throw new Error("ใส่รหัสผิดหลายครั้ง รอสักครู่แล้วลองใหม่");
}
export function throttleFail(username: string) {
  const k = username.toLowerCase();
  const f = fails.get(k) ?? { n: 0, until: 0 };
  f.n += 1;
  if (f.n >= 5) { f.until = Date.now() + 60_000; f.n = 0; }
  fails.set(k, f);
}
export const throttleClear = (username: string) => void fails.delete(username.toLowerCase());

/* ---------- per-request context ---------- */
type CookieGetter = { get(name: string): { value: string } | undefined };
const als = new AsyncLocalStorage<Ctx>();
export const current = () => als.getStore();

export function resolve(c: CookieGetter): Ctx | null {
  const me = sessionUser(c.get(SESSION_COOKIE)?.value);
  if (!me) return null;
  const vid = Number(c.get(VIEW_COOKIE)?.value);
  const viewing = Number.isInteger(vid) && vid > 0 && vid !== me.id ? getUser(vid) : null; // anyone signed in may look at anyone's work, read-only
  return { me, viewing };
}

/*
 * These must be called directly (not through an awaited helper) as the first thing in a page, layout, route or action:
 *   enterPage(await cookies());
 * AsyncLocalStorage.enterWith only reaches the code that runs after it in the same function.
 */
/** Layout: sets the context when signed in; returns null otherwise (the login page has no shell). */
export function softEnter(c: CookieGetter): Ctx | null {
  const ctx = resolve(c);
  if (ctx) als.enterWith(ctx);
  return ctx;
}
/** Page: sends visitors who are not signed in to /login. */
export function enterPage(c: CookieGetter): Ctx {
  const ctx = resolve(c);
  if (!ctx) redirect("/login");
  als.enterWith(ctx);
  return ctx;
}
/** Server action / route handler: `write` calls are refused while looking at somebody else's work. */
export function enter(c: CookieGetter, write = false): Ctx {
  const ctx = resolve(c);
  if (!ctx) throw new Error("กรุณาเข้าสู่ระบบใหม่");
  if (write && ctx.viewing) throw new Error(`กำลังดูงานของ ${ctx.viewing.name} อยู่ (ดูอย่างเดียว) กลับไปที่งานของคุณก่อนจึงจะแก้ได้`);
  als.enterWith(ctx);
  return ctx;
}
export function requireAdmin() {
  if (!current()?.me.isAdmin) throw new Error("ทำได้เฉพาะแอดมิน (ฟีเจอร์นี้อ่านโฟลเดอร์ในเครื่องเซิร์ฟเวอร์)");
}

/* ---------- per-user database handles (opened by lib/db.ts, closed here when an account goes away) ---------- */
export const dbHandles = ((globalThis as unknown as { __ttDbs?: { rw: Map<number, DatabaseSync>; ro: Map<number, DatabaseSync> } }).__ttDbs ??= { rw: new Map(), ro: new Map() });
export function closeUserDbs(id: number) {
  for (const m of [dbHandles.rw, dbHandles.ro]) {
    try { m.get(id)?.close(); } catch { /* already closed */ }
    m.delete(id);
  }
}

/** First account only: take over the work that was recorded before accounts existed. */
export function adoptLegacyData(userId: number) {
  const oldDb = path.join(DATA_DIR, "track-task.db");
  if (!fs.existsSync(oldDb) || fs.existsSync(userDbFile(userId))) return false;
  fs.mkdirSync(userDir(userId), { recursive: true });
  fs.copyFileSync(oldDb, userDbFile(userId)); // copied, not moved: the old file stays as a backup
  const oldAtt = path.join(DATA_DIR, "attachments");
  if (fs.existsSync(oldAtt)) fs.cpSync(oldAtt, path.join(userDir(userId), "attachments"), { recursive: true });
  return true;
}
