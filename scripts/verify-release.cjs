/* Exercises server actions against disposable data; never points at the running database. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");
const { DatabaseSync } = require("node:sqlite");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "track-task-verify-"));
process.env.TRACK_TASK_DATA = data;
const cookieValues = new Map();
const cookieJar = { get: key => cookieValues.has(key) ? { value: cookieValues.get(key) } : undefined, set: (key, value) => cookieValues.set(key, value), delete: key => cookieValues.delete(key) };
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "next/headers") return { cookies: async () => cookieJar };
  if (request === "next/cache") return { revalidatePath() {} };
  return originalLoad.call(this, request.startsWith("@/") ? path.join(root, request.slice(2)) : request, parent, isMain);
};
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, filename);

const auth = require("../lib/auth.ts");
const model = require("../lib/db.ts");
const actions = require("../app/actions.ts");
const board = require("../app/board-actions.ts");
const shared = require("../lib/shared.ts");
const { allProgress } = require("../lib/progress.ts");
const { personalWork } = require("../lib/work-options.ts");
const { saveCustomPet, listCustomPets, deleteCustomPet, getCustomPetImage } = require("../lib/custom-pets.ts");
const { saveWallpaper, getWallpaper, getWallpaperImage, deleteWallpaper } = require("../lib/wallpaper.ts");
const { saveAppearance, getAppearance, resetAppearance } = require("../lib/appearance-store.ts");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xx3sAAAAASUVORK5CYII=", "base64");
const image = () => new File([png], "test.png", { type: "image/png" });
const pass = message => console.log(`PASS ${message}`);
const day = "2026-12-03";
const setUser = user => { cookieValues.set(auth.SESSION_COOKIE, auth.createSession(user.id)); auth.enter(cookieJar); };
const dbOf = user => model.writeHandle(user.id);
const latest = (user, table) => Number(dbOf(user).prepare(`SELECT MAX(id) AS id FROM ${table}`).get().id);

async function smoke() {
  const jane = auth.createUser({ username: "jane-test", name: "Jane Test", password: "ExamplePassword123", isAdmin: true });
  const arm = auth.createUser({ username: "arm-test", name: "Arm Test", password: "ExamplePassword123" });
  const third = auth.createUser({ username: "third-test", name: "Third Test", password: "ExamplePassword123" });
  assert.equal(auth.verifyLogin(jane.username, "wrong"), null);
  assert.equal(auth.verifyLogin(jane.username, "ExamplePassword123").id, jane.id);
  const team = auth.createTeam("M-Flow Audit", ""); auth.setTeamMembers(team, [jane.id, arm.id]);
  assert.deepEqual(auth.listTeams().find(t => t.id === team).memberIds, [jane.id, arm.id]);
  setUser(jane); pass("accounts, login and team membership");
  const previousNote = shared.savePost(jane.id, { kind: "note", title: "Legacy note", body: "Keep", pinned: false });
  globalThis.__ttShared.exec("DROP TRIGGER delete_note_comments; DROP TABLE note_comments; DROP TRIGGER delete_note_images; DROP TABLE note_images; DROP TABLE note_categories; ALTER TABLE posts DROP COLUMN mentions; PRAGMA user_version=7;");
  globalThis.__ttShared.close(); globalThis.__ttShared = undefined; globalThis.__ttSharedSchema = undefined;
  assert.equal(shared.getPost(previousNote).body, "Keep"); assert.deepEqual(shared.getPost(previousNote).images, []);
  assert.equal(shared.getPost(previousNote).category, "");
  assert.ok(shared.listNoteCategories().includes("ความรู้"));
  await board.createNoteCategory("Research");
  await board.createNoteCategory("Research");
  assert.equal(shared.listNoteCategories().filter(category => category === "Research").length, 1);
  pass("shared database v7 to v11 migration and note category creation");

  const categoryId = await actions.saveCategory({ name: "Testing", color: "#b8defa" });
  assert.equal(await actions.saveCategory({ name: "Testing", color: "#b8defa" }), categoryId);
  const work = { teamId: team, date: day, title: "Shared task", categoryId, status: "wip", minutes: 30, cycleId: null, detail: "Details", ref: "", project: "Test project", owners: "Jane Test, Arm Test", targetDate: day, priority: "important", progressText: "Initial progress", progressDate: day };
  const task = await actions.saveWork(work);
  const { notificationsFor } = require("../lib/notifications.ts");
  assert.ok(notificationsFor(arm.id).items.some(n => n.kind === "assignment" && n.title === work.title));
  assert.ok(!notificationsFor(third.id).items.some(n => n.title === work.title));
  await actions.addLogUpdate(task, day, "@arm-test please check");
  assert.ok(notificationsFor(arm.id).items.some(n => n.kind === "progress_mention" && n.title === work.title));
  const generalAssigned = await actions.saveWork({ ...work, title: "General assignment notification", teamId: null, owners: "Jane Test, Arm Test", progressText: "" });
  const generalCopy = dbOf(arm).prepare("SELECT id FROM logs WHERE title=?").get("General assignment notification");
  assert.ok(generalCopy);
  assert.ok(notificationsFor(arm.id).items.some(n => n.kind === "assignment" && n.href === `/log?task=${generalCopy.id}`));
  await actions.addLogUpdate(generalAssigned, day, "@arm-test check @third-test");
  assert.ok(notificationsFor(arm.id).items.some(n => n.kind === "progress_mention" && n.title === "General assignment notification"));
  assert.ok(!notificationsFor(third.id).items.some(n => n.title === "General assignment notification"));
  const armRow = dbOf(arm).prepare("SELECT id FROM logs WHERE title=?").get(work.title);
  assert.ok(armRow, "co-owner must receive a copy");
  assert.equal(allProgress().filter(t => t.title === work.title).length, 1);
  const general = await actions.saveWork({ ...work, teamId: null, title: "General work", owners: "Jane Test" });
  assert.ok(!allProgress().some(t => t.logId === general && t.userId === jane.id));
  await board.setWorkShared(general, true);
  assert.equal(shared.listPosts().find(p => p.sourceLogId === general).teamId, null);
  await actions.saveWork({ ...work, id: general, title: "Promoted work", owners: "Jane Test" });
  assert.equal(shared.listPosts().find(p => p.sourceLogId === general).teamId, team);
  assert.ok(allProgress(jane.id).some(t => t.logId === general && t.userId === jane.id));
  assert.equal(allProgress(third.id).length, 0);
  const unassigned = await actions.saveWork({ ...work, title: "Unassigned task", owners: "", progressText: "" });
  setUser(jane); assert.ok(!personalWork(model.listLogs(), jane).some(l => l.id === unassigned));
  assert.ok(allProgress().some(t => t.title === "Unassigned task"));
  assert.ok(!dbOf(third).prepare("SELECT 1 FROM logs WHERE title=?").get(work.title));
  const child = await actions.addSubtask(task, "Child task"); await actions.setLogStatus(child, "done");
  const attachments = require("../app/api/attachments/route.ts");
  const attachmentRoute = require("../app/api/attachments/[id]/route.ts");
  const upload = new FormData(); upload.set("type", "log"); upload.set("id", String(task)); upload.set("file", image());
  const uploaded = await attachments.POST(new Request("http://localhost/api/attachments", { method: "POST", body: upload }));
  assert.equal(uploaded.status, 201); const attachment = await uploaded.json();
  const attachmentContext = { params: Promise.resolve({ id: String(attachment.id) }) };
  const downloaded = await attachmentRoute.GET(new Request("http://localhost/api/attachments/1"), attachmentContext);
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), png);
  assert.equal((await attachmentRoute.DELETE(new Request("http://localhost/api/attachments/1"), attachmentContext)).status, 200);
  await actions.addLogUpdate(task, day, "Second update");
  const update = dbOf(jane).prepare("SELECT id FROM log_updates WHERE log_id=? AND text=?").get(task, "Second update");
  await actions.editLogUpdate(update.id, day, "Edited update");
  assert.ok(dbOf(arm).prepare("SELECT 1 FROM log_updates WHERE log_id=? AND text=?").get(armRow.id, "Edited update"));
  await actions.deleteLogUpdate(update.id);
  assert.ok(!dbOf(arm).prepare("SELECT 1 FROM log_updates WHERE log_id=? AND text=?").get(armRow.id, "Edited update"));
  await board.shareWork([task], [task]);
  assert.ok(!shared.listPosts().some(p => p.sourceLogId === task));
  await board.setWorkShared(task, true);
  assert.equal(shared.listPosts().find(p => p.sourceLogId === task).teamId, team);
  setUser(third); await assert.rejects(() => board.updateTaskFor(jane.id, task, { status: "done" }));
  setUser(arm); await board.updateTaskFor(jane.id, task, { status: "done", detail: "Updated team detail" });
  assert.equal(dbOf(jane).prepare("SELECT status FROM logs WHERE id=?").get(task).status, "done");
  assert.equal(dbOf(arm).prepare("SELECT status FROM logs WHERE id=?").get(armRow.id).status, "done");
  assert.equal(dbOf(arm).prepare("SELECT detail FROM logs WHERE id=?").get(armRow.id).detail, "Updated team detail");
  assert.equal(shared.listPosts().find(p => p.sourceLogId === task && p.userId === jane.id).body, "Updated team detail");
  await actions.setWorkTeam(armRow.id, null);
  assert.equal(dbOf(jane).prepare("SELECT team_id FROM logs WHERE id=?").get(task).team_id, null);
  assert.equal(dbOf(arm).prepare("SELECT team_id FROM logs WHERE id=?").get(armRow.id).team_id, null);
  assert.ok(!allProgress().some(t => t.title === work.title));
  assert.equal(dbOf(jane).prepare("SELECT detail FROM logs WHERE id=?").get(task).detail, "Updated team detail");
  assert.equal(shared.listPosts().find(p => p.sourceLogId === task && p.userId === jane.id).teamId, team);
  await actions.setWorkTeam(armRow.id, team);
  assert.equal(dbOf(jane).prepare("SELECT team_id FROM logs WHERE id=?").get(task).team_id, team);
  assert.ok(allProgress().some(t => t.title === work.title && t.teamId === team));
  setUser(jane); await board.setWorkShared(task, false);
  assert.ok(!shared.listPosts().some(p => p.sourceLogId === task && p.userId === jane.id));
  assert.equal(allProgress().find(t => t.title === work.title).teamId, team);
  dbOf(arm).prepare("UPDATE logs SET status='wip',updated_at=updated_at-1000 WHERE id=?").run(armRow.id);
  require("../lib/task-group.ts").pullTasksQuietly(arm.id, null);
  assert.equal(dbOf(arm).prepare("SELECT status FROM logs WHERE id=?").get(armRow.id).status, "done", "a stale copy cannot overwrite a newer edit");
  await board.updateTaskFor(jane.id, task, { owners: "Jane Test, Third Test" });
  assert.ok(!dbOf(third).prepare("SELECT 1 FROM logs WHERE title=?").get(work.title));
  assert.ok(!dbOf(arm).prepare("SELECT 1 FROM logs WHERE id=?").get(armRow.id));
  pass("work CRUD, owner filtering, subtasks, shared updates, reassign and board edit");

  setUser(jane);
  const note = await actions.saveNote({ kind: "know", title: "Knowledge", body: "Test", phase: "", cycleId: null, tags: "test", pinned: false });
  await actions.setNotePinned(note, true); assert.equal(dbOf(jane).prepare("SELECT pinned FROM notes WHERE id=?").get(note).pinned, 1);
  const cycle = await actions.saveCycle({ month: "2026-12", label: "Test cycle", preDate: day, startDate: day, endDate: "", note: "", fromTemplate: true });
  assert.ok(dbOf(jane).prepare("SELECT COUNT(*) AS n FROM milestones WHERE cycle_id=?").get(cycle).n > 0);
  const item = await actions.saveItem({ cycleId: cycle, title: "A check", date: day, status: "todo", dept: "Audit", result: "", note: "", link: "" });
  await actions.setItemStatus(item, "done");
  await actions.saveCycleReview({ cycleId: cycle, topic: "Class mismatch", date: day, count: 2, status: "done", result: "Reviewed", note: "", link: "" });
  const topic = await actions.saveTopic({ title: "Question", dept: "Audit", contact: "", date: day, question: "Test?", answer: "Test answer", status: "waiting", followUp: "", cycleId: cycle, itemId: item, newUpdate: "Follow up" });
  assert.equal(dbOf(jane).prepare("SELECT status FROM topics WHERE id=?").get(topic).status, "answered");
  setUser(arm); const joined = await actions.joinTeamCycle(jane.id, cycle);
  const copied = dbOf(arm).prepare("SELECT id,status FROM milestones WHERE cycle_id=? AND title=?").get(joined, "A check");
  assert.equal(copied.status, "done"); await actions.setItemStatus(copied.id, "wip");
  assert.equal(dbOf(jane).prepare("SELECT status FROM milestones WHERE id=?").get(item).status, "wip");
  await board.shareCycles([joined], [joined]); assert.ok(shared.listPosts().some(p => p.sourceCycleId === joined && p.userId === arm.id));
  pass("cycle template, checklist, reviews, topic follow-up, reminder and shared cycle");

  setUser(jane);
  await actions.saveProject({ name: "Web fixture", kind: "own", color: "#b8defa", repoPath: "", note: "" });
  const projectId = latest(jane, "projects");
  const { scanSelectedFiles } = require("../lib/local-folder.ts");
  const selectedFile = (relativePath, text) => {
    const file = new File([text], relativePath.split("/").pop(), { lastModified: new Date(day + "T12:00:00").getTime() });
    Object.defineProperty(file, "webkitRelativePath", { value: relativePath });
    return file;
  };
  const browserScan = await scanSelectedFiles([selectedFile("project/app/test.ts", "source"), selectedFile("project/node_modules/dependency.js", "ignore"), selectedFile("project/HANDOFF.md", "dated notes")], day, day);
  assert.ok(browserScan.files.some(f => f.path === "app/test.ts"));
  assert.ok(!browserScan.files.some(f => f.path.includes("node_modules")));
  assert.equal(browserScan.docs["HANDOFF.md"], "dated notes");
  pass("browser folder input metadata and document scanning");
  const changelog = `# Changelog
## ${day}
### Fix example
- รายละเอียด: ปรับสูตรคำนวณ
- สถานะ: ติดปัญหา
### เพิ่มหน้าสรุป
- รายละเอียด: เพิ่มกราฟ
- สถานะ: ทำเสร็จ
### แก้ไขสูตร
- รายละเอียด: แก้แล้วบางส่วน
- สถานะ: กำลังพัฒนา
- งานที่เหลือ: ทดสอบข้อมูล
`;
  const changelogDays = await actions.analyzeUpload(projectId, day, day, [], { "CHANGELOG.md": changelog });
  const entries = changelogDays[0].notes;
  assert.deepEqual(entries.map(n => n.suggestedStatus), ["blocked", "done", "wip"]);
  assert.equal(entries[1].detail, "เพิ่มกราฟ");
  assert.ok(entries[2].detail.includes("งานที่เหลือ"));
  await actions.importCommits(projectId, [{ date: day, title: entries[1].title, area: "", type: entries[1].type, ref: entries[1].ref, detail: entries[1].detail, status: entries[1].suggestedStatus }]);
  assert.equal(dbOf(jane).prepare("SELECT detail FROM logs WHERE ref=?").get(entries[1].ref).detail, "เพิ่มกราฟ");
  pass("standard CHANGELOG explicit status and detail import");
  const analysis = await actions.analyzeUpload(projectId, day, day, [{ path: "app/test.ts", day, time: new Date(day).getTime() }], {});
  assert.ok(analysis.some(d => d.files.some(file => file.path === "app/test.ts")));
  assert.equal(await actions.saveDayNotes(projectId, day, [{ title: "Imported activity", type: "other", status: "wip", area: "Web", files: [{ path: "app/test.ts", added: null, deleted: null, where: [] }] }]), 1);
  await actions.saveLog({ date: day, projectId, area: "Web", type: "other", title: "Web log", detail: "Updated", status: "wip", ref: "" });
  const webLog = latest(jane, "logs"); await actions.setLogStatus(webLog, "done");
  assert.equal(dbOf(jane).prepare("SELECT status FROM logs WHERE id=?").get(webLog).status, "done");
  assert.ok(!allProgress().some(t => t.title === "Web log"));
  assert.ok(JSON.parse(await actions.exportAll())); pass("web project, project log and JSON export");

  const noteForm = new FormData(); noteForm.set("note", JSON.stringify({ title: "Board note", body: "https://example.com", category: "Research", pinned: false, teamId: team, mentions: [arm.id, third.id] })); noteForm.append("image", image());
  const noteApi = require("../app/api/board-notes/route.ts");
  assert.equal((await noteApi.POST(new Request("http://localhost/api/board-notes", { method: "POST", body: noteForm }))).status, 200);
  const posted = shared.listPosts().find(p => p.title === "Board note");
  assert.equal(posted.category, "Research");
  assert.deepEqual(posted.mentions, [arm.id]); assert.equal(posted.images.length, 1);
  assert.deepEqual(Buffer.from(shared.getNoteImage(posted.images[0].id).bytes), png);
  const noteImageRoute = require("../app/api/board-notes/images/[id]/route.ts");
  const noteImageContext = { params: Promise.resolve({ id: String(posted.images[0].id) }) };
  setUser(arm); assert.equal((await noteImageRoute.GET(new Request("http://localhost/api/board-notes/images/1"), noteImageContext)).status, 200);
  setUser(third); assert.equal((await noteImageRoute.GET(new Request("http://localhost/api/board-notes/images/1"), noteImageContext)).status, 404);
  setUser(jane);
  await board.postNote({ id: posted.id, title: "Updated note", body: "@arm-test please confirm. @third-test", pinned: true, teamId: team, mentions: [], keepImages: [posted.images[0].id] });
  assert.equal(shared.getPost(posted.id).category, "Research");
  await board.postNote({ id: posted.id, title: "Updated note", body: "@arm-test please confirm. @third-test", category: "งาน", pinned: true, teamId: team, mentions: [], keepImages: [posted.images[0].id] });
  assert.equal(shared.getPost(posted.id).category, "งาน");
  assert.deepEqual(shared.getPost(posted.id).mentions, [arm.id]);
  assert.ok(notificationsFor(arm.id).items.some(n => n.kind === "note_mention" && n.title === "Updated note"));
  const { mentionIds } = require("../lib/mentions.ts");
  assert.deepEqual(mentionIds("@arm-test. email@third-test.com https://example.com/@third-test", [arm, third]), [arm.id]);
  assert.equal(shared.getPost(posted.id).images[0].id, posted.images[0].id);
  setUser(third); await assert.rejects(() => board.postNote({ id: posted.id, title: "No", body: "", pinned: false }));
  setUser(third); await assert.rejects(() => board.saveComment(posted.id, "No access"));
  setUser(arm); await board.saveComment(posted.id, "Team reply @jane-test");
  assert.ok(notificationsFor(jane.id).items.some(n => n.kind === "comment_mention" && n.title === "Updated note"));
  const comment = shared.getPost(posted.id).comments[0];
  assert.equal(comment.userId, arm.id);
  await board.saveComment(posted.id, "Edited reply", comment.id);
  assert.equal(shared.getPost(posted.id).comments[0].body, "Edited reply");
  setUser(third); await assert.rejects(() => board.removeComment(posted.id, comment.id));
  setUser(arm); await board.removeComment(posted.id, comment.id);
  assert.equal(shared.getPost(posted.id).comments.length, 0);
  await board.saveComment(posted.id, "Another reply");
  setUser(jane); await board.removePost(posted.id);
  assert.equal(globalThis.__ttShared.prepare("SELECT COUNT(*) AS n FROM note_comments WHERE post_id=?").get(posted.id).n, 0); assert.equal(shared.getNoteImage(posted.images[0].id), undefined);
  pass("shared note, mentions, team scope, attachment retention and deletion");
  setUser(arm);
  await board.postNote({ title: "Private note", body: "@jane-test confidential", pinned: false, isPrivate: true }, [image()]);
  const privateNote = shared.listPosts().find(p => p.title === "Private note");
  assert.ok(privateNote.isPrivate); assert.deepEqual(privateNote.mentions, []);
  assert.ok(shared.canReadNote(privateNote, arm)); assert.ok(!shared.canReadNote(privateNote, jane));
  assert.ok(!notificationsFor(jane.id).items.some(n => n.title === "Private note"));
  setUser(jane); await assert.rejects(() => board.saveComment(privateNote.id, "Forbidden"));
  await assert.rejects(() => board.pinPost(privateNote.id, true));
  assert.equal((await noteImageRoute.GET(new Request("http://localhost/api/board-notes/images/1"), { params: Promise.resolve({ id: String(privateNote.images[0].id) }) })).status, 404);
  setUser(arm);
  const { readNotifications } = shared;
  const unread = notificationsFor(arm.id).items.find(n => n.readAt == null);
  assert.ok(unread); readNotifications(third.id, unread.id); assert.equal(notificationsFor(arm.id).items.find(n => n.id === unread.id).readAt, null);
  readNotifications(arm.id, unread.id); assert.ok(notificationsFor(arm.id).items.find(n => n.id === unread.id).readAt);
  readNotifications(arm.id); assert.equal(notificationsFor(arm.id).unread, 0);
  setUser(jane); pass("private notes, mention and assignment notifications, account-scoped read state");

  const petForm = new FormData(); petForm.set("name", "Pet"); petForm.set("size", "80"); petForm.set("motion", "hop"); petForm.set("image", image());
  const pet = await saveCustomPet(jane.id, petForm); assert.equal(listCustomPets(arm.id).length, 0); assert.deepEqual(Buffer.from(getCustomPetImage(jane.id, pet.id).image), png);
  const editPet = new FormData(); editPet.set("id", String(pet.id)); editPet.set("name", "Edited pet"); editPet.set("size", "100"); editPet.set("motion", "float");
  await saveCustomPet(jane.id, editPet); assert.equal(listCustomPets(jane.id)[0].motion, "float"); deleteCustomPet(jane.id, pet.id);
  const wallpaper = new FormData(); wallpaper.set("opacity", "65"); wallpaper.set("blur", "4"); wallpaper.set("image", image());
  await saveWallpaper(jane.id, wallpaper); assert.equal(getWallpaper(arm.id), null); assert.deepEqual(Buffer.from(getWallpaperImage(jane.id).image), png);
  const settings = { color: "#f2bdd4", glassOpacity: 60, glassBlur: 14 }; assert.deepEqual(saveAppearance(jane.id, settings), settings); assert.equal(getAppearance(arm.id), null);
  const appearanceApi = require("../app/api/appearance/route.ts");
  const appearanceResponse = await appearanceApi.POST(new Request("http://localhost/api/appearance", { method: "POST", body: JSON.stringify(settings), headers: { "content-type": "application/json" } }));
  assert.equal(appearanceResponse.status, 200); assert.deepEqual(await appearanceResponse.json(), settings);
  deleteWallpaper(jane.id); resetAppearance(jane.id); pass("custom pet, wallpaper, appearance and per-account isolation");
  const rgba = new Uint8ClampedArray(5 * 5 * 4);
  for (let i = 0; i < 25; i++) rgba.set([255, 255, 255, 255], i * 4);
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) rgba.set([50, 80, 110, 255], (y * 5 + x) * 4);
  rgba.set([255, 255, 255, 255], 12 * 4);
  assert.equal(require("../lib/pet-background.ts").removeBorderBackground(rgba, 5, 5, 30), 16);
  assert.equal(rgba[3], 0); assert.equal(rgba[12 * 4 + 3], 255);
  pass("PNG background removal preserves enclosed character detail");

  // Reopen a v20-shaped database, ensuring the new migrations retain real log rows.
  const old = auth.createUser({ username: "migration-test", name: "Migration Test", password: "ExamplePassword123" });
  const oldDb = dbOf(old); oldDb.prepare("INSERT INTO logs(date,title,created_at,updated_at) VALUES (?,?,?,?)").run(day, "Keep this", 1, 1);
  oldDb.exec("DROP TABLE custom_pets; DROP TABLE workspace_wallpaper; DROP TABLE workspace_appearance; ALTER TABLE logs DROP COLUMN team_id; PRAGMA user_version=20;");
  auth.closeUserDbs(old.id); const migrated = dbOf(old);
  assert.equal(migrated.prepare("PRAGMA user_version").get().user_version, 24); assert.equal(migrated.prepare("SELECT title FROM logs").get().title, "Keep this"); assert.equal(migrated.prepare("SELECT team_id FROM logs").get().team_id, team);
  assert.equal(migrated.prepare("PRAGMA integrity_check").get().integrity_check, "ok"); pass("v20 to v24 migration and row preservation");
}

async function run() {
  try { await smoke(); console.log("Release smoke checks passed."); }
  finally {
    for (const id of new Set([...auth.dbHandles.rw.keys(), ...auth.dbHandles.ro.keys()])) auth.closeUserDbs(id);
    globalThis.__ttShared?.close(); globalThis.__ttAuth?.close(); fs.rmSync(data, { recursive: true, force: true });
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
