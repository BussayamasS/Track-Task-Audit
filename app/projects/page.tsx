import { cookies } from "next/headers";
import { enterPage } from "@/lib/auth";
import { listProjects, listLogs } from "@/lib/db";
import { ProjectsView } from "./projects-view";
export default async function Page({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const { me } = enterPage(await cookies());
  const requested = Number((await searchParams).project);
  return <ProjectsView initialProjectId={requested} userId={me.id} projects={listProjects()} logs={listLogs().filter(l => l.projectId != null)} />;
}
