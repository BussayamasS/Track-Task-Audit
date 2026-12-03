"use server";

import path from "node:path";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { enter, getUser, listTeams, listUsers, userDir } from "@/lib/auth";
import { today } from "@/lib/dates";
import { purgeAttachments, writeHandle } from "@/lib/db";
import { leaveTask, pushAllTasks, relinkTask, setCategoryByName } from "@/lib/task-group";
import { LOG_STATUS, PRIORITY } from "@/lib/types";
import { listCycleKinds, listCycles, listLogs, listWorkCategories } from "@/lib/db";
import { cycleToShared, toShared, resyncShared } from "@/lib/share-sync";
import { deletePost, getPost, savePost, setPinned, syncShared, syncSharedCycles, type SharedWork, type NewNoteImage } from "@/lib/shared";

const refresh = () => revalidatePath("/", "layout");
const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

/**
 * Work on the board is chosen from the person's own log. `shownIds` are the rows the person was looking at,
 * `checkedIds` the ones left ticked: ticked ones are put on the board, the rest of the shown ones are taken off.
 */
export async function shareWork(shownIds: number[], checkedIds: number[]) {
  const { me } = enter(await cookies(), true); // refused while looking at someone else's work: you share your own
  const shown = new Set(shownIds.map(Number));
  const checked = new Set(checkedIds.map(Number).filter((id) => shown.has(id)));
  const cats = listWorkCategories();
  const logs = listLogs();
  const work: SharedWork[] = logs.filter((l) => checked.has(l.id)).map((l) => toShared(l, logs, cats));
  const remove = [...shown].filter((id) => !checked.has(id));
  syncShared(me.id, work, remove);
  refresh();
}

/** Same as shareWork, for whole cycles (งวดงาน): ticked ones go on the board, the rest of the shown ones come off. */
export async function shareCycles(shownIds: number[], checkedIds: number[]) {
  const { me } = enter(await cookies(), true);
  const shown = new Set(shownIds.map(Number));
  const checked = new Set(checkedIds.map(Number).filter((id) => shown.has(id)));
  const kinds = listCycleKinds();
  const cycles = listCycles().filter((c) => checked.has(c.id)).map((c) => cycleToShared(c, kinds));
  syncSharedCycles(me.id, cycles, [...shown].filter((id) => !checked.has(id)));
  refresh();
}

export async function postNote(input: { id?: number; title: string; body: string; pinned: boolean; teamId?: number | null; mentions?: number[]; keepImages?: number[] }, files: File[] = []) {
  const { me } = enter(await cookies(), true);
  const title = str(input.title, 200);
  if (!title) throw new Error("ใส่หัวข้อก่อน");
  if (input.id) {
    const p = getPost(Number(input.id));
    if (!p || (p.kind !== "note" && p.kind !== "notice")) throw new Error("ไม่พบโพสต์");
    if (p.userId !== me.id) throw new Error("แก้ได้เฉพาะโพสต์ของตัวเอง");
  }
  // a note for one team can only be aimed at a team the author is in (an admin may pick any)
  const teamId = input.teamId ? Number(input.teamId) : null;
  if (teamId != null) {
    const t = listTeams().find((x) => x.id === teamId);
    if (!t || (!me.isAdmin && !t.memberIds.includes(me.id))) throw new Error("เลือกได้เฉพาะทีมที่คุณอยู่");
  }
  const allowed = new Set(listUsers().filter(u => teamId === null || listTeams().find(t => t.id === teamId)?.memberIds.includes(u.id) || u.id === me.id).map(u => u.id));
  const mentions = [...new Set(input.mentions ?? [])].filter(id => allowed.has(id));
  if (files.length > 8 || files.reduce((size, file) => size + file.size, 0) > 24 * 1024 * 1024) throw new Error("Maximum 8 images / 24 MB per note");
  const images: NewNoteImage[] = [];
  for (const file of files) {
    if (!(file instanceof File) || file.size > 12 * 1024 * 1024) throw new Error("Maximum 12 MB per image");
    const bytes = Buffer.from(await file.arrayBuffer());
    const mime = bytes.length > 8 && bytes[0] === 0x89 && bytes.toString("latin1", 1, 4) === "PNG" ? "image/png"
      : bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? "image/jpeg"
      : bytes.length > 6 && bytes.toString("latin1", 0, 4) === "GIF8" ? "image/gif"
      : bytes.length > 12 && bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP" ? "image/webp" : null;
    if (!mime) throw new Error("PNG, JPG, GIF, WebP only");
    images.push({ filename: str(file.name, 120) || "image", mime, bytes });
  }
  savePost(me.id, { id: input.id ? Number(input.id) : undefined, kind: "note", title, body: str(input.body, 5000), pinned: !!input.pinned, teamId, mentions, keepImages: input.keepImages }, images);
  refresh();
}

/** The author, or an admin, can remove a post. */
export async function removePost(id: number) {
  const { me } = enter(await cookies(), true);
  const p = getPost(Number(id));
  if (!p) return;
  if (p.userId !== me.id && !me.isAdmin) throw new Error("ลบได้เฉพาะโพสต์ของตัวเอง (แอดมินลบได้ทุกโพสต์)");
  deletePost(p.id);
  refresh();
}

export async function pinPost(id: number, pinned: boolean) {
  const { me } = enter(await cookies(), true);
  const p = getPost(Number(id));
  if (!p) return;
  if (p.userId !== me.id && !me.isAdmin) throw new Error("ปักหมุดได้เฉพาะโพสต์ของตัวเอง (แอดมินปักได้ทุกโพสต์)");
  setPinned(p.id, pinned);
  refresh();
}

const isDay = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ""));

/** All authenticated users can edit general work on the shared board. */
function boardHandle(uid: number) {
  if (!getUser(uid)) throw new Error("ไม่พบผู้ใช้");
  return writeHandle(uid);
}
const touch = (uid: number, logId: number) => {
  writeHandle(uid).prepare("UPDATE logs SET updated_at=? WHERE id=?").run(Date.now(), logId);
  const affected = new Set([uid]);
  try { for (const id of pushAllTasks(uid)) affected.add(id); } catch (error) { console.error("task sync", error); }
  for (const id of affected) {
    try { resyncShared(id); } catch (error) { console.error("board sync", error); }
  }
  refresh();
};

/** Add a dated progress line to somebody's task (the progress tab). Owners of a shared task get it in their copies too. */
export async function addProgressFor(userId: number, logId: number, at: string, text: string) {
  enter(await cookies(), true);
  const uid = Number(userId);
  const h = boardHandle(uid);
  const t = str(text, 2000);
  if (!t) throw new Error("ใส่ความคืบหน้าก่อน");
  if (!h.prepare("SELECT 1 FROM logs WHERE id=? AND parent_id IS NULL AND project_id IS NULL").get(Number(logId))) throw new Error("ไม่พบงานนี้");
  h.prepare("INSERT INTO log_updates (log_id, at, text) VALUES (?,?,?)").run(Number(logId), isDay(at) ? String(at) : today(), t);
  touch(uid, Number(logId));
}

export async function editProgressFor(userId: number, updateId: number, at: string, text: string) {
  enter(await cookies(), true);
  const uid = Number(userId);
  const h = boardHandle(uid);
  const t = str(text, 2000);
  if (!t) throw new Error("ใส่ความคืบหน้าก่อน");
  const u = h.prepare("SELECT u.log_id FROM log_updates u JOIN logs l ON l.id=u.log_id WHERE u.id=? AND l.parent_id IS NULL AND l.project_id IS NULL").get(Number(updateId)) as { log_id: number } | undefined;
  if (!u) throw new Error("ไม่พบความคืบหน้านี้");
  h.prepare("UPDATE log_updates SET at=?, text=? WHERE id=?").run(isDay(at) ? String(at) : today(), t, Number(updateId));
  touch(uid, Number(u.log_id));
}

export async function deleteProgressFor(userId: number, updateId: number) {
  enter(await cookies(), true);
  const uid = Number(userId);
  const h = boardHandle(uid);
  const u = h.prepare("SELECT u.log_id FROM log_updates u JOIN logs l ON l.id=u.log_id WHERE u.id=? AND l.parent_id IS NULL AND l.project_id IS NULL").get(Number(updateId)) as { log_id: number } | undefined;
  if (!u) return;
  h.prepare("DELETE FROM log_updates WHERE id=?").run(Number(updateId));
  touch(uid, Number(u.log_id));
}

export interface TaskPatch { priority?: string; owners?: string; title?: string; project?: string; category?: string; status?: string; targetDate?: string; doneDate?: string }

/** Change the sheet fields of somebody's task from the progress tab; shared tasks follow in every owner's copy. */
export async function updateTaskFor(userId: number, logId: number, patch: TaskPatch) {
  enter(await cookies(), true);
  const uid = Number(userId);
  const h = boardHandle(uid);
  const id = Number(logId);
  if (!h.prepare("SELECT 1 FROM logs WHERE id=? AND parent_id IS NULL AND project_id IS NULL").get(id)) throw new Error("ไม่พบงานนี้");
  if (patch.title !== undefined) {
    const t = str(patch.title, 300);
    if (!t) throw new Error("ชื่องานห้ามว่าง");
    h.prepare("UPDATE logs SET title=? WHERE id=?").run(t, id);
  }
  if (patch.project !== undefined) h.prepare("UPDATE logs SET proj=? WHERE id=?").run(str(patch.project, 200), id);
  if (patch.targetDate !== undefined) h.prepare("UPDATE logs SET target_date=? WHERE id=?").run(isDay(patch.targetDate) ? patch.targetDate : "", id);
  if (patch.doneDate !== undefined) h.prepare("UPDATE logs SET done_date=? WHERE id=?").run(isDay(patch.doneDate) ? patch.doneDate : "", id);
  if (patch.status !== undefined && (Object.keys(LOG_STATUS) as string[]).includes(patch.status)) {
    h.prepare("UPDATE logs SET status=? WHERE id=?").run(patch.status, id);
    // finishing a task stamps today as the finish date unless one was typed; reopening clears it
    if (patch.doneDate === undefined) h.prepare("UPDATE logs SET done_date=CASE WHEN ?='done' AND done_date='' THEN ? WHEN ?<>'done' THEN '' ELSE done_date END WHERE id=?").run(patch.status, today(), patch.status, id);
  }
  if (patch.category !== undefined) setCategoryByName(h, id, str(patch.category, 120));
  if (patch.priority !== undefined) h.prepare("UPDATE logs SET priority=? WHERE id=?").run((Object.keys(PRIORITY) as string[]).includes(patch.priority) ? patch.priority : "", id);
  if (patch.owners !== undefined) {
    h.prepare("UPDATE logs SET owners=? WHERE id=?").run(str(patch.owners, 300), id);
    try { relinkTask(uid, id); } catch { /* the owners text is saved; copies for named owners follow on the next save */ }
  }
  touch(uid, id);
}

/** Remove somebody's task from the progress tab entirely (its subtasks and attachments go with it). Other owners of a shared task keep theirs. */
export async function deleteTaskFor(userId: number, logId: number) {
  enter(await cookies(), true);
  const uid = Number(userId);
  const h = boardHandle(uid);
  const id = Number(logId);
  if (!h.prepare("SELECT 1 FROM logs WHERE id=? AND parent_id IS NULL AND project_id IS NULL").get(id)) throw new Error("ไม่พบงานนี้");
  try { leaveTask(uid, id); } catch { /* the others keep their copies */ }
  const kids = (h.prepare("SELECT id FROM logs WHERE parent_id=?").all(id) as { id: number }[]).map((r) => r.id);
  purgeAttachments("log", [id, ...kids], h, path.join(userDir(uid), "attachments"));
  h.prepare("DELETE FROM logs WHERE parent_id=?").run(id);
  h.prepare("DELETE FROM logs WHERE id=?").run(id);
  const affected = new Set([uid]);
  try { for (const i of pushAllTasks(uid)) affected.add(i); } catch (error) { console.error("task sync", error); }
  for (const i of affected) { try { resyncShared(i); } catch (error) { console.error("board sync", error); } }
  refresh();
}
