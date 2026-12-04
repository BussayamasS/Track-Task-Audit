import { personalWork } from "@/lib/work-options";
import { allCategoryNames, allWorkProjectNames, allWorkOwnerNames } from "@/lib/progress";
import { cookies } from "next/headers";
import { enterPage, listTeams, listUsers } from "@/lib/auth";
import { pullQuietly } from "@/lib/cycle-group";
import { pullTasksQuietly, taskSharedWith } from "@/lib/task-group";
import { listCycleKinds, listCycleReviews, listCycles, listLogs, listNotes, listProjects, listTemplate, listTopics, listWorkCategories } from "@/lib/db";
import { todayActivity } from "./actions";
import { TodayView } from "./today-view";

export default async function Page() {
  const { me, viewing } = enterPage(await cookies());
  pullQuietly(me.id, viewing);
  pullTasksQuietly(me.id, viewing);
  const activity = await todayActivity().catch(() => []);
  return (
    <TodayView defaultOwner={me.name} projectOptions={allWorkProjectNames()} categoryOptions={allCategoryNames()} ownerOptions={allWorkOwnerNames()} people={listUsers().map(({ id, name, username, emoji, avatarVer }) => ({ id, name, username, emoji, avatarVer }))} linked={taskSharedWith((viewing ?? me).id)} projects={listProjects()} logs={personalWork(listLogs().filter(l => l.projectId == null && (l.teamId == null || listTeams().some(t => t.id === l.teamId && t.memberIds.includes(me.id)))), me)} topics={listTopics()} cycles={listCycles()} template={listTemplate()} kinds={listCycleKinds()} reviews={listCycleReviews()} notes={listNotes()} activity={activity} categories={listWorkCategories()} />
  );
}
