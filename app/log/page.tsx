import { personalWork } from "@/lib/work-options";
import { allCategoryNames, allWorkProjectNames, allWorkOwnerNames } from "@/lib/progress";
import { cookies } from "next/headers";
import { enterPage, listUsers } from "@/lib/auth";
import { pullTasksQuietly, taskSharedWith } from "@/lib/task-group";
import { listCycleReviews, listCycles, listLogs, listNotes, listTopics, listWorkCategories } from "@/lib/db";
import { LogView } from "./log-view";

export default async function Page() {
  const { me, viewing } = enterPage(await cookies());
  pullTasksQuietly(me.id, viewing);
  return <LogView defaultOwner={me.name} projectOptions={allWorkProjectNames()} categoryOptions={allCategoryNames()} ownerOptions={allWorkOwnerNames()} people={listUsers().map(({ id, name, username, emoji, avatarVer }) => ({ id, name, username, emoji, avatarVer }))} linked={taskSharedWith((viewing ?? me).id)} reviews={listCycleReviews()} notes={listNotes()} categories={listWorkCategories()} cycles={listCycles()} projects={[]} logs={personalWork(listLogs().filter(l => l.projectId == null), me)} topics={listTopics()} />;
}
