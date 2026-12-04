import { listCycleKinds, listCycles, listLogs, listWorkCategories, readHandle } from "./db";
import type { Cycle, CycleKind, Log, WorkCategory } from "./types";
import { listPostsOf, syncShared, syncSharedCycles, type SharedCycle, type SharedExtra, type SharedWork } from "./shared";

/** The copy of one log that goes on the board: its own fields plus a copy of its subtasks. */
function extraOf(l: Log): SharedExtra {
  return { project: l.project, owners: l.owners, priority: l.priority, targetDate: l.targetDate, doneDate: l.doneDate, updates: l.updates.slice(0, 100).map((u) => ({ at: u.at, text: u.text.slice(0, 1000) })) };
}
export function toShared(l: Log, all: Log[], cats: WorkCategory[]): SharedWork {
  return {
    extra: extraOf(l), teamId: l.teamId ?? null,
    logId: l.id, title: l.title.slice(0, 200), detail: l.detail.slice(0, 1500), status: l.status, date: l.date,
    category: cats.find((c) => c.id === l.categoryId)?.name ?? l.area ?? "",
    kids: all.filter((k) => k.parentId === l.id).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt).slice(0, 50).map((k) => ({ title: k.title.slice(0, 200), status: k.status, date: k.date })),
  };
}

/** The copy of one cycle that goes on the board: its name, kind and the whole checklist (title, status, date, who it depends on, outcome). */
export function cycleToShared(c: Cycle, kinds: CycleKind[]): SharedCycle {
  return {
    cycleId: c.id, title: c.label.slice(0, 200), category: kinds.find((k) => k.id === c.kindId)?.name ?? "", date: c.startDate || "",
    kids: c.items.slice(0, 200).map((i) => ({ title: i.title.slice(0, 200), status: i.status, date: i.date, level: i.level, dept: i.dept.slice(0, 100), result: i.result.slice(0, 300) })),
  };
}

/**
 * Keeps the board's copies of a person's shared work in step with their own log: call it after any change to the log
 * (inside that person's request context). Only copies that really differ are rewritten. If the original log was
 * deleted, the copy stays on the board as it was (use the trash button there to remove it).
 */
export function resyncShared(userId: number) {
  const handle = readHandle(userId);
  const posts = listPostsOf(userId);
  const mine = posts.filter((p) => p.sourceLogId != null);
  const myCycles = posts.filter((p) => p.sourceCycleId != null);
  if (myCycles.length) {
    const kinds = listCycleKinds(handle);
    const byId = new Map(listCycles(handle).map((c) => [c.id, c]));
    const changed: SharedCycle[] = [];
    for (const p of myCycles) {
      const c = byId.get(p.sourceCycleId!);
      if (!c) continue;
      const w = cycleToShared(c, kinds);
      if (w.title !== p.title || w.category !== p.category || w.date !== p.date || JSON.stringify(w.kids) !== JSON.stringify(p.kids)) changed.push(w);
    }
    if (changed.length) syncSharedCycles(userId, changed, []);
  }
  if (!mine.length) return;
  const all = listLogs(handle);
  const logs = new Map(all.map((l) => [l.id, l]));
  const cats = listWorkCategories(handle);
  const work: SharedWork[] = [];
  for (const p of mine) {
    const l = logs.get(p.sourceLogId!);
    if (!l) continue;
    const w = toShared(l, all, cats);
    // Changing a team task to personal must not broaden an already shared post's audience.
    if (w.teamId == null && p.teamId != null) w.teamId = p.teamId;
    if (w.teamId !== p.teamId || w.title !== p.title || w.detail !== p.body || w.status !== p.status || w.category !== p.category || w.date !== p.date || JSON.stringify(w.kids) !== JSON.stringify(p.kids) || JSON.stringify(w.extra) !== JSON.stringify(p.extra)) work.push(w);
  }
  if (work.length) syncShared(userId, work, []);
}
