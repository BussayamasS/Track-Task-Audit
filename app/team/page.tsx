import { cookies } from "next/headers";
import { enterPage, listTeams, listUsers } from "@/lib/auth";
import { userSummary } from "@/lib/db";
import { today } from "@/lib/dates";
import { TeamView } from "./team-view";

export const dynamic = "force-dynamic";

export default async function Page() {
  const { me, viewing } = enterPage(await cookies());
  const t = today();
  const teams = listTeams();
  const people = listUsers().map((u) => ({ ...u, ...userSummary(u.id, t), teamIds: teams.filter((x) => x.memberIds.includes(u.id)).map((x) => x.id) }));
  return <TeamView me={me} viewingId={viewing?.id ?? null} people={people} teams={teams} />;
}
