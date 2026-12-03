import { cookies } from "next/headers";
import { enterPage } from "@/lib/auth";
import { pullQuietly, sharedWith, teamCycles } from "@/lib/cycle-group";
import { listCycleKinds, listCycleReviews, listCycles, listNotes, listTemplate, listTopics } from "@/lib/db";
import { CyclesView } from "./cycles-view";

export default async function Page() {
  const { me, viewing } = enterPage(await cookies());
  pullQuietly(me.id, viewing);
  return <CyclesView teamCycles={viewing ? [] : teamCycles(me.id)} sharedWith={sharedWith((viewing ?? me).id)} notes={listNotes()} kinds={listCycleKinds()} reviews={listCycleReviews()} cycles={listCycles()} topics={listTopics()} template={listTemplate()} />;
}
