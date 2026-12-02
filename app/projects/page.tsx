import { cookies } from "next/headers";
import { enterPage } from "@/lib/auth";
import { listProjects, listLogs } from "@/lib/db";
import { ProjectsView } from "./projects-view";
export default async function Page() {
  enterPage(await cookies());
  return <ProjectsView projects={listProjects()} logs={listLogs().filter(l => l.projectId != null)} />;
}
