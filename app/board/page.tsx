import { cookies } from "next/headers";
import { enterPage, listTeams, listUsers } from "@/lib/auth";
import { addDays, monday, today } from "@/lib/dates";
import { personalWork } from "@/lib/work-options";
import { allProgress } from "@/lib/progress";
import { BoardHeader } from "./board-tabs";
import { ProgressView } from "./progress-view";
import { listCycleKinds, listCycles, listLogs, listWorkCategories, readHandle } from "@/lib/db";
import { canReadNote, getPost, listPosts, listNoteCategories, sharedCycleIds, sharedLogIds } from "@/lib/shared";
import { BoardView } from "./board-view";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string; week?: string; person?: string; task?: string; note?: string; open?: string }>  }) {
  const { me, viewing } = enterPage(await cookies());
  const teams = listTeams();
  const myTeams = teams.filter(t => t.memberIds.includes(me.id));
  const myTeamIds = new Set(myTeams.map(t => t.id));
  const sp = await searchParams;
  if (sp.tab === "progress" || sp.tab === "meeting" || (!sp.tab && sp.week)) {
    const week = monday(/^\d{4}-\d{2}-\d{2}$/.test(sp.week ?? "") ? (sp.week as string) : today());
    return (
      <div className="glass-stage">
        <BoardHeader active="progress" />
        <ProgressView key={`${sp.task ?? "all"}:${sp.open ?? ""}`} initialTask={sp.task ?? ""} initialPerson={sp.person ?? ""} me={me.id} week={week} people={listUsers().map((u) => ({ id: u.id, name: u.name, username: u.username, emoji: u.emoji, avatarVer: u.avatarVer }))} teams={myTeams.map((t) => ({ id: t.id, name: t.name, emoji: t.emoji, memberIds: t.memberIds }))} tasks={allProgress(me.id)} categories={listWorkCategories().map(c => c.name)} defaultOwner={me.name} workCategories={listWorkCategories()} canWrite={!viewing} editable={listUsers().map(u => u.id)} />
      </div>
    );
  }
  const active = sp.tab === "shared" && !sp.note ? "shared" : "notes";
  // a note for one team is only sent to its members (and to its author and admins), not merely hidden in the page
  const selectedNote = sp.note && /^\d+$/.test(sp.note) ? getPost(Number(sp.note)) : null;
  const candidates = listPosts(active === "notes" ? ["note", "notice"] : ["update", "cycle"]);
  if (selectedNote && !candidates.some(p => p.id === selectedNote.id)) candidates.unshift(selectedNote);
  const posts = candidates.filter((p) => {
    if (p.kind === "note" || p.kind === "notice") return canReadNote(p, me);
    if (p.sourceLogId != null) {
      const log = readHandle(p.userId).prepare("SELECT team_id FROM logs WHERE id=?").get(p.sourceLogId) as { team_id: number | null } | undefined;
      if (log?.team_id != null) return myTeamIds.has(log.team_id);
      if (p.teamId != null) return myTeamIds.has(p.teamId);
    }
    return p.teamId == null || p.userId === me.id || me.isAdmin || myTeamIds.has(p.teamId);
  });
  const people = listUsers().map((u) => ({ id: u.id, name: u.name, username: u.username, emoji: u.emoji, avatarVer: u.avatarVer }));
  // Only the signed-in person's assignments are offered for sharing.
  let mine: { id: number; title: string; date: string; status: string; category: string; shared: boolean }[] = [];
  let myCycles: { id: number; label: string; kind: string; done: number; total: number; shared: boolean }[] = [];
  if (!viewing) {
    const onC = new Set(sharedCycleIds(me.id));
    const kinds = listCycleKinds();
    myCycles = listCycles().map((c) => ({ id: c.id, label: c.label, kind: kinds.find((k) => k.id === c.kindId)?.name ?? "", done: c.items.filter((i) => i.status === "done").length, total: c.items.length, shared: onC.has(c.id) }));
    const on = new Set(sharedLogIds(me.id));
    const cats = listWorkCategories();
    const from = addDays(today(), -27);
    mine = personalWork(listLogs(), me)
      .filter((l) => l.projectId == null && l.teamId == null && !l.parentId && l.date >= from) // subtasks travel with their big task
      .map((l) => ({ id: l.id, title: l.title, date: l.date, status: l.status, category: cats.find((c) => c.id === l.categoryId)?.name ?? l.area ?? "", shared: on.has(l.id) }));
  }
  return <BoardView key={`${active}:${sp.note ?? "all"}:${sp.open ?? ""}`} active={active} initialNote={selectedNote?.id} me={{ id: me.id, isAdmin: me.isAdmin }} canWrite={!viewing} people={people} posts={posts} noteCategories={listNoteCategories()} teams={teams.filter((t) => me.isAdmin || myTeamIds.has(t.id)).map((t) => ({ id: t.id, name: t.name, emoji: t.emoji, memberIds: t.memberIds }))} mine={mine} myCycles={myCycles} />;
}
