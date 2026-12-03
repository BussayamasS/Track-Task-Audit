import { cookies } from "next/headers";
import { enterPage, listTeams, listUsers } from "@/lib/auth";
import { addDays, monday, today } from "@/lib/dates";
import { personalWork } from "@/lib/work-options";
import { allCategoryNames, allProgress } from "@/lib/progress";
import { BoardHeader } from "./board-tabs";
import { ProgressView } from "./progress-view";
import { listCycleKinds, listCycles, listLogs, listWorkCategories } from "@/lib/db";
import { listPosts, sharedCycleIds, sharedLogIds } from "@/lib/shared";
import { BoardView } from "./board-view";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string; week?: string; person?: string }> }) {
  const { me, viewing } = enterPage(await cookies());
  const teams = listTeams();
  const sp = await searchParams;
  if (sp.tab === "progress" || (!sp.tab && sp.week)) {
    const week = monday(/^\d{4}-\d{2}-\d{2}$/.test(sp.week ?? "") ? (sp.week as string) : today());
    return (
      <div className="glass-stage">
        <BoardHeader active="progress" />
        <ProgressView initialPerson={sp.person ?? ""} me={me.id} week={week} people={listUsers().map((u) => ({ id: u.id, name: u.name, username: u.username, emoji: u.emoji, avatarVer: u.avatarVer }))} teams={teams.map((t) => ({ id: t.id, name: t.name, emoji: t.emoji, memberIds: t.memberIds }))} tasks={allProgress()} categories={allCategoryNames()} canWrite={!viewing} editable={listUsers().map(u => u.id)} />
      </div>
    );
  }
  const myTeamIds = new Set(teams.filter((t) => t.memberIds.includes(me.id)).map((t) => t.id));
  // a note for one team is only sent to its members (and to its author and admins), not merely hidden in the page
  const posts = listPosts().filter((p) => p.teamId == null || p.userId === me.id || me.isAdmin || myTeamIds.has(p.teamId));
  const people = listUsers().map((u) => ({ id: u.id, name: u.name, emoji: u.emoji, avatarVer: u.avatarVer }));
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
      .filter((l) => l.projectId == null && !l.parentId && l.date >= from) // subtasks travel with their big task
      .map((l) => ({ id: l.id, title: l.title, date: l.date, status: l.status, category: cats.find((c) => c.id === l.categoryId)?.name ?? l.area ?? "", shared: on.has(l.id) }));
  }
  return <BoardView me={{ id: me.id, isAdmin: me.isAdmin }} canWrite={!viewing} people={people} posts={posts} teams={teams.filter((t) => me.isAdmin || myTeamIds.has(t.id)).map((t) => ({ id: t.id, name: t.name, emoji: t.emoji, memberIds: t.memberIds }))} mine={mine} myCycles={myCycles} />;
}
