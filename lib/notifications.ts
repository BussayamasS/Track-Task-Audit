import { getUser, listTeams, listUsers } from "./auth";
import { readHandle } from "./db";
import { mentionIds } from "./mentions";
import { ownerIds } from "./task-group";
import { addNotifications, canReadNote, getPost, notificationRows, taskMembersOf, type NotificationKind, type NotificationRow, type Post } from "./shared";

export interface NotificationItem { id: number; actorId: number; actorName: string; kind: NotificationKind; title: string; href: string; createdAt: number; readAt: number | null }
type TaskRow = { id: number; title: string; owners: string; team_id: number | null; group_key: string | null; parent_id: number | null; project_id: number | null };
function task(userId: number, id: number): TaskRow | undefined {
  if (!getUser(userId)) return;
  return readHandle(userId).prepare("SELECT id,title,owners,team_id,group_key,parent_id,project_id FROM logs WHERE id=? AND project_id IS NULL").get(id) as TaskRow | undefined;
}
function recipientsForTask(uid: number, log: TaskRow) {
  if (log.team_id != null) return listTeams().find(t => t.id === log.team_id)?.memberIds ?? [];
  const owners = log.owners.trim() || (log.parent_id != null ? task(uid, log.parent_id)?.owners : "") || "";
  return ownerIds(owners);
}
export function notifyNoteMentions(actorId: number, post: Post, before: number[], after: number[], kind: "note_mention" | "comment_mention") {
  if (post.isPrivate) return;
  const users = listUsers();
  const recipients = after.filter(id => !before.includes(id) && users.some(user => user.id === id && canReadNote(post, user)));
  addNotifications(recipients, actorId, kind, { postId: post.id });
}
export function notifyTaskChange(actorId: number, uid: number, logId: number, kind: "assignment" | "progress_mention", previous: string, next: string) {
  const log = task(uid, logId);
  if (!log) return;
  const extract = kind === "assignment" ? ownerIds : (text: string) => mentionIds(text, listUsers());
  const before = extract(previous);
  const allowed = recipientsForTask(uid, log);
  const recipients = extract(next).filter(id => !before.includes(id) && allowed.includes(id));
  addNotifications(recipients, actorId, kind, { logUserId: uid, logId, groupKey: log.group_key });
}

function resolveTask(row: NotificationRow) {
  if (row.logUserId == null || row.logId == null) return;
  let uid = row.logUserId;
  let log = task(uid, row.logId);
  if (!log && row.groupKey) {
    for (const member of taskMembersOf(row.groupKey)) {
      const candidate = task(member.userId, member.logId);
      if (candidate) { log = candidate; uid = member.userId; break; }
    }
  }
  if (!log || !recipientsForTask(uid, log).includes(row.userId)) return;
  if (row.kind === "assignment" && !ownerIds(log.owners).includes(row.userId)) return;
  if (log.team_id != null) {
    const root = log.parent_id != null ? task(uid, log.parent_id) : log;
    if (!root) return;
    return { title: log.title, href: `/board?tab=progress&task=${encodeURIComponent(root.group_key || `${uid}:${root.id}`)}` };
  }
  if (uid === row.userId) return { title: log.title, href: `/log?task=${log.id}` };
  const member = log.group_key ? taskMembersOf(log.group_key).find(m => m.userId === row.userId) : undefined;
  if (member && task(member.userId, member.logId)) return { title: log.title, href: `/log?task=${member.logId}` };
}

/** Resolve current access before serializing even the title; private/deleted targets never leak via the inbox. */
export function notificationsFor(userId: number) {
  const user = getUser(userId);
  if (!user) return { items: [] as NotificationItem[], unread: 0 };
  const items: NotificationItem[] = [];
  for (const row of notificationRows(userId)) {
    const actor = getUser(row.actorId);
    if (!actor) continue;
    let target: { title: string; href: string } | undefined;
    if (row.postId != null) {
      const post = getPost(row.postId);
      if (post && !post.isPrivate && canReadNote(post, user)) target = { title: post.title, href: `/board?note=${post.id}` };
    } else target = resolveTask(row);
    if (!target) continue;
    items.push({ id: row.id, actorId: row.actorId, actorName: actor.name, kind: row.kind, ...target, createdAt: row.createdAt, readAt: row.readAt });
  }
  return { items: items.slice(0, 100), unread: items.filter(item => item.readAt == null).length };
}
