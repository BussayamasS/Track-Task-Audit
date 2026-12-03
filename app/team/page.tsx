import { cookies } from "next/headers";
import { enterPage, listTeams, listUsers } from "@/lib/auth";
import { TeamView } from "./team-view";

export const dynamic = "force-dynamic";

export default async function Page() {
  const { me } = enterPage(await cookies());
  const teams = listTeams();
  const people = listUsers().map((u) => ({ ...u, teamIds: teams.filter((x) => x.memberIds.includes(u.id)).map((x) => x.id) }));
  return <TeamView me={me} people={people} teams={teams} />;
}
