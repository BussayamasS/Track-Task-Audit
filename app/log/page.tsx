import { cookies } from "next/headers";
import { enterPage } from "@/lib/auth";
import { listCycleReviews, listCycles, listLogs, listNotes, listTopics, listWorkCategories } from "@/lib/db";
import { LogView } from "./log-view";

export default async function Page() {
  enterPage(await cookies());
  return <LogView reviews={listCycleReviews()} notes={listNotes()} categories={listWorkCategories()} cycles={listCycles()} projects={[]} logs={listLogs().filter(l => l.projectId == null)} topics={listTopics()} />;
}
