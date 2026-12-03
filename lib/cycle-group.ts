import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { getUser, listTeams } from "./auth";
import { readHandle, writeHandle } from "./db";
import { addMember, membersOf, membershipsOf, removeMember } from "./shared";

/*
 * Cycles worked together (งวดร่วม).
 *
 * Everybody keeps their OWN copy of the cycle in their own database, so every page keeps working as before (topics,
 * rounds, notes and logs stay personal). The copies are tied together by a group key, and the checklist lines carry a
 * sync_key. After any change a person makes, pushAll() copies the checklist lines of their grouped cycles into the
 * other members' copies (inside those people's databases), so everyone sees the same lines and statuses.
 *
 * Synced: the checklist lines (title, level, date, status, who it depends on, outcome, note, link, order), the cycle's own
 * name/dates/note, the rounds of checks and the reminder notes of the cycle.
 * Not synced: pictures attached to lines, topics (หัวข้อที่ต้องตาม) and work-log entries, which stay personal.
 */
type Row = Record<string, unknown>;
const ITEM_COLS = ["title", "level", "date", "status", "dept", "result", "note", "link", "tpl_offset", "sort", "created_at", "updated_at"] as const;
const SAME_COLS = ["title", "level", "date", "status", "dept", "result", "note", "link", "sort"] as const;

const key = () => crypto.randomBytes(12).toString("hex");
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
/** Rows that were never synced get their key the first time they are pushed. */
/** Which rows of a table belong to the cycle. Reminder notes of the person (not tied to any cycle) count as theirs for every cycle they work, so the others get them. */
const owned = (table: string) => (table === "notes" ? "(cycle_id=? OR (cycle_id IS NULL AND kind='remind'))" : "cycle_id=?");
/** In the target, rows that are already tied to the cycle, or a general note that was synced before (so it is not added twice). */
const heldBy = (table: string) => (table === "notes" ? "(cycle_id=? OR (cycle_id IS NULL AND sync_key IS NOT NULL))" : "cycle_id=?");
function ensureKeys(h: DatabaseSync, cycleId: number, table = "milestones") {
  const missing = h.prepare(`SELECT id FROM ${table} WHERE ${owned(table)} AND sync_key IS NULL`).all(cycleId) as Row[];
  const up = h.prepare(`UPDATE ${table} SET sync_key=? WHERE id=?`);
  for (const r of missing) up.run(key(), Number(r.id));
}

/** Other things that belong to a cycle and are kept the same for everyone: reminder notes and rounds of checks. */
const CHILDREN = [
  { table: "notes", cols: ["kind", "title", "body", "phase", "tags", "pinned", "created_at", "updated_at"] },
  { table: "cycle_reviews", cols: ["topic", "date", "count", "status", "result", "note", "link"] },
] as const;
/** The cycle's own details (not its kind or key). */
const CYCLE_COLS = ["month", "label", "pre_date", "start_date", "end_date", "note"] as const;
const val = (v: unknown) => (v ?? null) as string | number | null;

/** Make the target's rows of one child table equal to the source's (matched by sync_key). Whoever just edited is the source. */
function mirror(sh: DatabaseSync, srcCid: number, th: DatabaseSync, tgtCid: number, table: string, cols: readonly string[]) {
  const src = sh.prepare(`SELECT * FROM ${table} WHERE ${owned(table)}`).all(srcCid) as Row[];
  const keys = new Set(src.map((r) => String(r.sync_key)));
  const have = new Map((th.prepare(`SELECT * FROM ${table} WHERE ${heldBy(table)}`).all(tgtCid) as Row[]).map((r) => [String(r.sync_key), r]));
  for (const [k, r] of have) if (k !== "null" && !keys.has(k)) th.prepare(`DELETE FROM ${table} WHERE id=?`).run(Number(r.id));
  const ins = th.prepare(`INSERT INTO ${table} (cycle_id, sync_key, ${cols.join(", ")}) VALUES (?, ?, ${cols.map(() => "?").join(", ")})`);
  const upd = th.prepare(`UPDATE ${table} SET ${cols.map((c) => c + "=?").join(", ")} WHERE id=?`);
  for (const r of src) {
    const t = have.get(String(r.sync_key));
    if (!t) ins.run(tgtCid, String(r.sync_key), ...cols.map((c) => val(r[c])));
    else if (cols.some((c) => String(t[c] ?? "") !== String(r[c] ?? ""))) upd.run(...cols.map((c) => val(r[c])), Number(t.id));
  }
}

/** People who share a team with this person: only their cycles can be joined. */
export function teammateIds(meId: number): Set<number> {
  const out = new Set<number>();
  for (const t of listTeams()) if (t.memberIds.includes(meId)) for (const id of t.memberIds) if (id !== meId) out.add(id);
  return out;
}

export interface TeamCycle { ownerId: number; ownerName: string; cycleId: number; label: string; kind: string; done: number; total: number }

/** Cycles of teammates this person could join (one per group; ones they are already in are left out). */
export function teamCycles(meId: number): TeamCycle[] {
  const mine = new Set(membershipsOf(meId).map((m) => m.group));
  const seen = new Set<string>();
  const out: TeamCycle[] = [];
  for (const uid of teammateIds(meId)) {
    const u = getUser(uid);
    if (!u) continue;
    const rows = readHandle(uid).prepare(`
      SELECT c.id, c.label, c.group_key,
        (SELECT name FROM cycle_kinds WHERE id = c.kind_id) AS kind,
        (SELECT COUNT(*) FROM milestones WHERE cycle_id = c.id) AS total,
        (SELECT COUNT(*) FROM milestones WHERE cycle_id = c.id AND status = 'done') AS done
      FROM cycles c ORDER BY c.month DESC, c.id DESC`).all() as Row[];
    for (const r of rows) {
      const g = r.group_key == null ? "" : String(r.group_key);
      if (g && (mine.has(g) || seen.has(g))) continue;
      if (g) seen.add(g);
      out.push({ ownerId: uid, ownerName: u.name, cycleId: Number(r.id), label: String(r.label), kind: String(r.kind ?? ""), done: Number(r.done), total: Number(r.total) });
    }
  }
  return out;
}

/** Join a teammate's cycle: takes a copy of it as it is now (same lines, same progress) and keeps it in step from then on. */
export function joinCycle(meId: number, ownerId: number, ownerCycleId: number): number {
  if (!teammateIds(meId).has(ownerId)) throw new Error("เข้าร่วมได้เฉพาะงวดของเพื่อนร่วมทีม");
  const oh = writeHandle(ownerId);
  const oc = oh.prepare("SELECT * FROM cycles WHERE id=?").get(ownerCycleId) as Row | undefined;
  if (!oc) throw new Error("ไม่พบงวดนี้แล้ว");
  const group = oc.group_key ? String(oc.group_key) : key();
  if (membersOf(group).some((m) => m.userId === meId)) throw new Error("คุณอยู่ในงวดร่วมนี้แล้ว");
  inTx(oh, () => {
    if (!oc.group_key) oh.prepare("UPDATE cycles SET group_key=? WHERE id=?").run(group, ownerCycleId);
    ensureKeys(oh, ownerCycleId);
    for (const c of CHILDREN) ensureKeys(oh, ownerCycleId, c.table);
  });
  addMember(group, ownerId, ownerCycleId);

  const mh = writeHandle(meId);
  const kindName = String((oh.prepare("SELECT name FROM cycle_kinds WHERE id=?").get(Number(oc.kind_id ?? 1)) as Row | undefined)?.name ?? "M9");
  const myId = inTx(mh, () => {
    let kind = (mh.prepare("SELECT id FROM cycle_kinds WHERE name = ? COLLATE NOCASE").get(kindName) as Row | undefined)?.id;
    if (kind == null) {
      // a kind this person does not have yet: create it with the owner's template, so their own next cycle of it works too
      kind = Number(mh.prepare("INSERT INTO cycle_kinds (name, sort) VALUES (?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM cycle_kinds))").run(kindName).lastInsertRowid);
      const tpl = oh.prepare("SELECT * FROM template_items WHERE kind_id=? ORDER BY sort, id").all(Number(oc.kind_id ?? 1)) as Row[];
      const ti = mh.prepare("INSERT INTO template_items (title, offset, dated, level, dept, note, link, sort, kind_id) VALUES (?,?,?,?,?,?,?,?,?)");
      for (const t of tpl) ti.run(String(t.title), Number(t.offset ?? 0), Number(t.dated ?? 1), Number(t.level ?? 0), String(t.dept ?? ""), String(t.note ?? ""), String(t.link ?? ""), Number(t.sort ?? 0), Number(kind));
    }
    const cid = Number(mh.prepare("INSERT INTO cycles (month, label, pre_date, start_date, end_date, note, kind_id, group_key) VALUES (?,?,?,?,?,?,?,?)")
      .run(String(oc.month), String(oc.label), String(oc.pre_date ?? ""), String(oc.start_date ?? ""), String(oc.end_date ?? ""), String(oc.note ?? ""), Number(kind), group).lastInsertRowid);
    const items = oh.prepare("SELECT * FROM milestones WHERE cycle_id=? ORDER BY sort, id").all(ownerCycleId) as Row[];
    const ins = mh.prepare(`INSERT INTO milestones (cycle_id, sync_key, ${ITEM_COLS.join(", ")}) VALUES (?, ?, ${ITEM_COLS.map(() => "?").join(", ")})`);
    for (const it of items) ins.run(cid, String(it.sync_key), ...ITEM_COLS.map((c) => (it[c] ?? null) as string | number | null));
    for (const c of CHILDREN) mirror(oh, ownerCycleId, mh, cid, c.table, c.cols);
    return cid;
  });
  addMember(group, meId, myId);
  return myId;
}

/** Copy this person's grouped cycles into the other members' copies. Cheap when nothing changed. */
export function pushAll(meId: number) {
  const affected = new Set([meId]);
  for (const m of membershipsOf(meId)) {
    pushCycle(meId, m.cycleId, m.group);
    for (const member of membersOf(m.group)) affected.add(member.userId);
  }
  return affected;
}

/** Bring this person's copies up to date with what the others have done (so nobody has to save something first). */
export function pullAll(meId: number) {
  for (const m of membershipsOf(meId)) {
    for (const o of membersOf(m.group)) {
      if (o.userId !== meId) pushCycle(o.userId, o.cycleId, m.group, meId);
    }
  }
}

/** pullAll for page loads: never breaks the page, and does nothing while looking at someone else's data. */
export function pullQuietly(meId: number, viewing: unknown) {
  if (viewing) return;
  try { pullAll(meId); } catch (e) { console.error("pullAll", e); }
}

function pushCycle(meId: number, cycleId: number, group: string, only?: number) {
  const sh = writeHandle(meId);
  if (!sh.prepare("SELECT 1 FROM cycles WHERE id=?").get(cycleId)) {
    removeMember(group, meId); // the cycle is gone
    return;
  }
  ensureKeys(sh, cycleId);
  for (const c of CHILDREN) ensureKeys(sh, cycleId, c.table);
  const mine = sh.prepare("SELECT * FROM cycles WHERE id=?").get(cycleId) as Row;
  const src = sh.prepare("SELECT * FROM milestones WHERE cycle_id=? ORDER BY sort, id").all(cycleId) as Row[];
  const keys = new Set(src.map((r) => String(r.sync_key)));
  for (const m of membersOf(group)) {
    if (m.userId === meId || (only != null && m.userId !== only)) continue;
    const th = writeHandle(m.userId);
    if (!th.prepare("SELECT 1 FROM cycles WHERE id=?").get(m.cycleId)) { removeMember(group, m.userId); continue; }
    const have = new Map((th.prepare("SELECT * FROM milestones WHERE cycle_id=?").all(m.cycleId) as Row[]).map((r) => [String(r.sync_key), r]));
    const stale = [...have.entries()].filter(([k]) => k !== "null" && k !== "undefined" && !keys.has(k)).map(([, r]) => Number(r.id));
    const toAdd = src.filter((r) => !have.has(String(r.sync_key)));
    const toFix = src.filter((r) => {
      const t = have.get(String(r.sync_key));
      return t && SAME_COLS.some((c) => String(t[c] ?? "") !== String(r[c] ?? "")) && Number(r.updated_at ?? 0) >= Number(t.updated_at ?? 0);
    });
    inTx(th, () => {
      const tc = th.prepare("SELECT * FROM cycles WHERE id=?").get(m.cycleId) as Row;
      if (CYCLE_COLS.some((c) => String(tc[c] ?? "") !== String(mine[c] ?? ""))) {
        th.prepare(`UPDATE cycles SET ${CYCLE_COLS.map((c) => c + "=?").join(", ")} WHERE id=?`).run(...CYCLE_COLS.map((c) => val(mine[c])), m.cycleId);
      }
      for (const c of CHILDREN) mirror(sh, cycleId, th, m.cycleId, c.table, c.cols);
      if (!stale.length && !toAdd.length && !toFix.length) return;
      for (const id of stale) {
        th.prepare("UPDATE topics SET item_id=NULL WHERE item_id=?").run(id);
        th.prepare("DELETE FROM milestones WHERE id=?").run(id);
      }
      const ins = th.prepare(`INSERT INTO milestones (cycle_id, sync_key, ${ITEM_COLS.join(", ")}) VALUES (?, ?, ${ITEM_COLS.map(() => "?").join(", ")})`);
      for (const r of toAdd) ins.run(m.cycleId, String(r.sync_key), ...ITEM_COLS.map((c) => (r[c] ?? null) as string | number | null));
      const upd = th.prepare(`UPDATE milestones SET ${ITEM_COLS.map((c) => c + "=?").join(", ")} WHERE cycle_id=? AND sync_key=?`);
      for (const r of toFix) upd.run(...ITEM_COLS.map((c) => (r[c] ?? null) as string | number | null), m.cycleId, String(r.sync_key));
    });
  }
}

/** Stop working a cycle together: this person keeps their copy, which no longer follows the others. */
export function leaveCycle(meId: number, cycleId: number) {
  const h = writeHandle(meId);
  const g = (h.prepare("SELECT group_key FROM cycles WHERE id=?").get(cycleId) as Row | undefined)?.group_key;
  if (!g) return;
  const group = String(g);
  h.prepare("UPDATE cycles SET group_key=NULL WHERE id=?").run(cycleId);
  removeMember(group, meId);
  const rest = membersOf(group);
  if (rest.length === 1) {
    // nobody left to work with: the last copy becomes an ordinary cycle again
    writeHandle(rest[0].userId).prepare("UPDATE cycles SET group_key=NULL WHERE id=?").run(rest[0].cycleId);
    removeMember(group, rest[0].userId);
  }
}

/** For the cycles page: who else works each of this person's cycles. */
export function sharedWith(userId: number): Record<number, { id: number; name: string }[]> {
  const out: Record<number, { id: number; name: string }[]> = {};
  for (const m of membershipsOf(userId)) {
    out[m.cycleId] = membersOf(m.group).filter((x) => x.userId !== userId).map((x) => ({ id: x.userId, name: getUser(x.userId)?.name ?? "ผู้ใช้ที่ถูกลบ" }));
  }
  return out;
}
