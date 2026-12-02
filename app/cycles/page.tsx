import { cookies } from "next/headers";
import { enterPage } from "@/lib/auth";
import { listCycleKinds, listCycleReviews, listCycles, listNotes, listTemplate, listTopics } from "@/lib/db";
import { CyclesView } from "./cycles-view";

export default async function Page() {
  enterPage(await cookies());
  return <CyclesView notes={listNotes()} kinds={listCycleKinds()} reviews={listCycleReviews()} cycles={listCycles()} topics={listTopics()} template={listTemplate()} />;
}
