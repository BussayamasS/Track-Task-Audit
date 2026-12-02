import { cookies } from "next/headers";
import { enterPage } from "@/lib/auth";
import { listCycleKinds, listCycleReviews, listCycles, listLogs, listNotes, listProjects, listTemplate, listTopics, listWorkCategories } from "@/lib/db";
import { todayActivity } from "./actions";
import { TodayView } from "./today-view";

export default async function Page() {
  enterPage(await cookies());
  const activity = await todayActivity().catch(() => []);
  return (
    <TodayView projects={listProjects()} logs={listLogs().filter(l => l.projectId == null)} topics={listTopics()} cycles={listCycles()} template={listTemplate()} kinds={listCycleKinds()} reviews={listCycleReviews()} notes={listNotes()} activity={activity} categories={listWorkCategories()} />
  );
}
