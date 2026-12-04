import { current, listTeams, listUsers } from "./auth";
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
  teamId: number;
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

export function allProgress(viewerId?: number): ProgressTask[] {
  const allowed = viewerId == null ? null : new Set(listTeams().filter(t => t.memberIds.includes(viewerId)).map(t => t.id));
  if (allowed?.size === 0) return [];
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
    for (const r of h.prepare("SELECT * FROM logs WHERE project_id IS NULL AND parent_id IS NULL AND team_id IS NOT NULL").all() as Row[]) {
      if (allowed && !allowed.has(Number(r.team_id))) continue;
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
        key, userId: u.id, logId: id, teamId: Number(r.team_id), detail: s(r.detail), ref: s(r.ref), subs: sub, history: list, category: s(r.area), priority: s(r.priority), title: s(r.title), status, project: s(r.proj), targetDate: s(r.target_date), doneDate: done, startDate: date,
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
    try {
      const me = current()?.me;
      const h = readHandle(u.id);
      if (!me || me.id === u.id) {
        for (const r of h.prepare("SELECT name FROM work_categories ORDER BY sort, id").all() as Row[]) out.add(s(r.name));
      } else {
        for (const r of h.prepare("SELECT DISTINCT area, team_id FROM logs WHERE team_id IS NOT NULL AND trim(area) <> ''").all() as Row[]) if (visibleOption(u.id, Number(r.team_id))) out.add(s(r.area));
      }
    } catch { /* skip */ }
  }
  return [...out];
}

function visibleOption(ownerId: number, teamId: number | null) {
  const me = current()?.me;
  return !me || (teamId == null ? me.id === ownerId : listTeams().some(t => t.id === teamId && t.memberIds.includes(me.id)));
}

/** Previously saved Weekly project names, across the work visible to the team board. */
export function allWorkProjectNames(): string[] {
  const names: string[] = [];
  for (const u of listUsers()) {
    try {
      const rows = readHandle(u.id).prepare("SELECT DISTINCT proj, team_id FROM logs WHERE project_id IS NULL AND trim(proj) <> ''").all() as { proj: string; team_id: number | null }[];
      names.push(...rows.filter(row => visibleOption(u.id, row.team_id)).map(row => row.proj));
    } catch { /* a newly created account may not have a database yet */ }
  }
  return uniqueOptions(names);
}

/** Names used for work owners, including external contacts without a Track Task account. */
export function allWorkOwnerNames(): string[] {
  const names: string[] = [];
  for (const user of listUsers()) {
    try {
      const rows = readHandle(user.id).prepare("SELECT DISTINCT owners, team_id FROM logs WHERE project_id IS NULL AND trim(owners) <> ''").all() as { owners: string; team_id: number | null }[];
      names.push(...rows.filter(row => visibleOption(user.id, row.team_id)).flatMap(row => splitOwners(row.owners)));
    } catch { /* account storage may not exist yet */ }
  }
  return uniqueOptions(names);
}
