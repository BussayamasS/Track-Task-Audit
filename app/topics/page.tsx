import { cookies } from "next/headers";
import { enterPage } from "@/lib/auth";
import { listCycles, listTopics } from "@/lib/db";
import { TopicsView } from "./topics-view";

export default async function Page({ searchParams }: { searchParams: Promise<{ cycle?: string }> }) {
  enterPage(await cookies());
  const sp = await searchParams;
  return <TopicsView key={sp.cycle ?? "all"} topics={listTopics()} cycles={listCycles()} cycleFilter={sp.cycle ? Number(sp.cycle) : null} />;
}
