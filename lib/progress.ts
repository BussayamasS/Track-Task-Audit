import { listUsers } from "./auth";
import { namedOwner, splitOwners, uniqueOptions } from "./work-options";
import { readHandle } from "./db";

/*
 * Everybody's progress for one week (the "ความคืบหน้า" tab of the board), read straight from each person's own database
 * through a read-only connection. A task shared by several owners (same group_key) shows once, with all its owners.
 */
type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));

export type ProgressTask = {
  key: string;
  userId: number; // whose copy this card shows (and where a new progress line is written)
  logId: number;
  detail: string;
  ref: string;
  subs: { title: string; done: boolean }[];
  history: { id: number; at: string; text: string }[]; // every progress line, newest first
  category: string;
  priority: string;
  title: string;
  status: string;
  project: string;
  targetDate: string;
  doneDate: string;
  startDate: string;
  ownerIds: number[]; // named accounts (unassigned work remains on the board)
  ownersText: string;
  subDone: number;
  subTotal: number;
  lastAt: string;
};

export function allProgress(): ProgressTask[] {
  const byKey = new Map<string, ProgressTask>();
  const observedAt = new Map<string, number>();
  const users = listUsers();
  for (const u of users) {
    let h;
    try { h = readHandle(u.id); } catch { continue; }
    const subs = new Map<number, { title: string; done: boolean }[]>();
    for (const r of h.prepare("SELECT parent_id, title, status FROM logs WHERE parent_id IS NOT NULL ORDER BY id").all() as Row[]) {
      const k = Number(r.parent_id);
      subs.set(k, [...(subs.get(k) ?? []), { title: s(r.title), done: s(r.status) === "done" }]);
    }
    const ups = new Map<number, { id: number; at: string; text: string }[]>();
    for (const r of h.prepare("SELECT id, log_id, at, text FROM log_updates ORDER BY at DESC, id DESC").all() as Row[]) {
      const k = Number(r.log_id);
      ups.set(k, [...(ups.get(k) ?? []), { id: Number(r.id), at: s(r.at), text: s(r.text) }]);
    }
    for (const r of h.prepare("SELECT * FROM logs WHERE project_id IS NULL AND parent_id IS NULL").all() as Row[]) {
      const id = Number(r.id);
      const list = ups.get(id) ?? [];
      const date = s(r.date), done = s(r.done_date), status = s(r.status);
      const last = list[0]?.at ?? "";
      const key = s(r.group_key) || `${u.id}:${id}`;
      const updatedAt = Number(r.updated_at ?? 0);
      if (byKey.has(key) && (observedAt.get(key) ?? 0) >= updatedAt) continue;
      observedAt.set(key, updatedAt);
      const owners = s(r.owners);
      const assigned = users.filter(person => namedOwner(owners, person)).map(person => person.id);
      const sub = subs.get(id) ?? [];
      byKey.set(key, {
        key, userId: u.id, logId: id, detail: s(r.detail), ref: s(r.ref), subs: sub, history: list, category: s(r.area), priority: s(r.priority), title: s(r.title), status, project: s(r.proj), targetDate: s(r.target_date), doneDate: done, startDate: date,
        ownerIds: assigned, ownersText: owners, subDone: sub.filter((x) => x.done).length, subTotal: sub.length, lastAt: last,
      });
    }
  }
  return [...byKey.values()];
}

/** Every category name anybody uses, to pick from when filing a task. */
export function allCategoryNames(): string[] {
  const out = new Set<string>();
  for (const u of listUsers()) {
    try { for (const r of readHandle(u.id).prepare("SELECT name FROM work_categories ORDER BY sort, id").all() as Row[]) out.add(s(r.name)); } catch { /* skip */ }
  }
  return [...out];
}

/** Previously saved Weekly project names, across the work visible to the team board. */
export function allWorkProjectNames(): string[] {
  const names: string[] = [];
  for (const u of listUsers()) {
    try {
      const rows = readHandle(u.id).prepare("SELECT DISTINCT proj FROM logs WHERE project_id IS NULL AND trim(proj) <> ''").all() as { proj: string }[];
      names.push(...rows.map(row => row.proj));
    } catch { /* a newly created account may not have a database yet */ }
  }
  return uniqueOptions(names);
}

/** Names used for work owners, including external contacts without a Track Task account. */
export function allWorkOwnerNames(): string[] {
  const names: string[] = [];
  for (const user of listUsers()) {
    try {
      const rows = readHandle(user.id).prepare("SELECT DISTINCT owners FROM logs WHERE project_id IS NULL AND trim(owners) <> ''").all() as { owners: string }[];
      names.push(...rows.flatMap(row => splitOwners(row.owners)));
    } catch { /* account storage may not exist yet */ }
  }
  return uniqueOptions(names);
}
