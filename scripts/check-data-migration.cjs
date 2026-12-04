/* Copy only SQLite files to a temporary directory, then migrate/check the copies. */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const ts = require("typescript");
const { DatabaseSync } = require("node:sqlite");

const sourceArg = process.argv[2];
if (!sourceArg) { console.error("Usage: node scripts/check-data-migration.cjs <stopped data directory or backup>"); process.exit(1); }
const source = path.resolve(sourceArg);
if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) throw new Error("Data directory does not exist");
const copy = fs.mkdtempSync(path.join(os.tmpdir(), "track-task-migration-"));
process.env.TRACK_TASK_DATA = copy;
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, filename);

const rows = (db, table) => db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table) ? Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n) : null;
const counts = (db, tables) => Object.fromEntries(tables.map(t => [t, rows(db, t)]).filter(([, count]) => count != null));
const checkIntegrity = db => assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
const tables = ["logs", "topics", "cycles", "notes", "log_updates", "attachments", "custom_pets", "workspace_wallpaper", "workspace_appearance"];
const copied = [];
function copyDb(relative) {
  const from = path.join(source, relative);
  if (!fs.existsSync(from)) return false;
  // A hot journal/WAL means the source was not cleanly stopped. Do not test an incomplete snapshot.
  for (const suffix of ["-wal", "-journal"]) if (fs.existsSync(from + suffix) && fs.statSync(from + suffix).size > 0) throw new Error("Data has an active SQLite journal. Stop the application cleanly before backing up.");
  const to = path.join(copy, relative); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); copied.push(to); return true;
}

let auth;
try {
  copyDb("auth.db"); copyDb("shared.db"); copyDb("track-task.db");
  const usersDir = path.join(source, "users");
  if (fs.existsSync(usersDir)) for (const entry of fs.readdirSync(usersDir, { withFileTypes: true })) if (entry.isDirectory() && /^\d+$/.test(entry.name)) copyDb(path.join("users", entry.name, "track-task.db"));
  for (const file of copied) { const d = new DatabaseSync(file, { readOnly: true }); try { checkIntegrity(d); } finally { d.close(); } }
  auth = require("../lib/auth.ts"); const model = require("../lib/db.ts"); const shared = require("../lib/shared.ts");
  let users = auth.listUsers();
  if (!users.length && fs.existsSync(path.join(copy, "track-task.db"))) {
    const legacy = auth.createUser({ username: "migration-check", name: "Migration Check", password: "ExamplePassword123", isAdmin: true });
    assert.equal(auth.adoptLegacyData(legacy.id), true); users = [legacy];
  }
  for (const user of users) {
    const file = auth.userDbFile(user.id);
    const before = fs.existsSync(file) ? new DatabaseSync(file, { readOnly: true }) : null;
    const expected = before ? counts(before, tables) : {};
    before?.close();
    const db = model.writeHandle(user.id); checkIntegrity(db);
    for (const [table, count] of Object.entries(expected)) assert.equal(rows(db, table), count, `Migration changed record count in ${table}`);
  }
  const sharedFile = path.join(copy, "shared.db");
  const oldShared = fs.existsSync(sharedFile) ? new DatabaseSync(sharedFile, { readOnly: true }) : null;
  const expected = oldShared ? counts(oldShared, ["posts", "note_images", "note_comments", "notifications", "cycle_members", "task_members"]) : {};
  oldShared?.close(); shared.listPosts(); checkIntegrity(globalThis.__ttShared);
  for (const [table, count] of Object.entries(expected)) assert.equal(rows(globalThis.__ttShared, table), count, `Migration changed record count in ${table}`);
  console.log(`PASS: ${copied.length} database copies checked, ${users.length} accounts migrated, existing primary records preserved.`);
} finally {
  if (auth) for (const id of new Set([...auth.dbHandles.rw.keys(), ...auth.dbHandles.ro.keys()])) auth.closeUserDbs(id);
  globalThis.__ttShared?.close(); globalThis.__ttAuth?.close(); fs.rmSync(copy, { recursive: true, force: true });
}
