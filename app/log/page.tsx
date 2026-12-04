import { personalWork } from "@/lib/work-options";
import { allCategoryNames, allWorkProjectNames, allWorkOwnerNames } from "@/lib/progress";
import { cookies } from "next/headers";
import { enterPage, listTeams, listUsers } from "@/lib/auth";
import { pullTasksQuietly, taskSharedWith } from "@/lib/task-group";
import { listCycleReviews, listCycles, listLogs, listNotes, listTopics, listWorkCategories } from "@/lib/db";
import { LogView } from "./log-view";

export default async function Page({ searchParams }: { searchParams: Promise<{ task?: string; open?: string }>  }) {
  const { me, viewing } = enterPage(await cookies());
  pullTasksQuietly(me.id, viewing);
  const teams = listTeams().filter(t => t.memberIds.includes(me.id));
  const teamIds = new Set(teams.map(t => t.id));
  const sp = await searchParams;
  const initialTask = sp.task && /^\d+$/.test(sp.task) ? Number(sp.task) : undefined;
  return <LogView key={`${sp.task ?? "all"}:${sp.open ?? ""}`} initialTask={initialTask} teams={teams} defaultOwner={me.name} projectOptions={allWorkProjectNames()} categoryOptions={allCategoryNames()} ownerOptions={allWorkOwnerNames()} people={listUsers().map(({ id, name, username, emoji, avatarVer }) => ({ id, name, username, emoji, avatarVer }))} linked={taskSharedWith((viewing ?? me).id)} reviews={listCycleReviews()} notes={listNotes()} categories={listWorkCategories()} cycles={listCycles()} projects={[]} logs={personalWork(listLogs().filter(l => l.projectId == null && (l.teamId == null || teamIds.has(l.teamId))), me)} topics={listTopics()} />;
}
