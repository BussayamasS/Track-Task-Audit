import { cookies } from "next/headers";
import { enterPage } from "@/lib/auth";
import { listCycleKinds, listLogs, listProjects, listTemplate, listWorkCategories } from "@/lib/db";
import { userDbFile } from "@/lib/auth";
import { SettingsView } from "./settings-view";
import { getWallpaper } from "@/lib/wallpaper";
import { getAppearance } from "@/lib/appearance-store";

export default async function Page() {
  const { me } = enterPage(await cookies());
  const logs = listLogs();
  const counts: Record<number, number> = {};
  logs.forEach((l) => l.projectId != null && (counts[l.projectId] = (counts[l.projectId] ?? 0) + 1));
  const catCounts: Record<number, number> = {};
  logs.forEach((l) => l.categoryId != null && (catCounts[l.categoryId] = (catCounts[l.categoryId] ?? 0) + 1));
  return <SettingsView userId={me.id} appearance={getAppearance(me.id)} wallpaper={getWallpaper(me.id)} projects={listProjects()} template={listTemplate()} kinds={listCycleKinds()} categories={listWorkCategories()} catCounts={catCounts} counts={counts} dbPath={userDbFile(me.id)} />;
}
