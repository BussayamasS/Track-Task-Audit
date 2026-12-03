import { cookies } from "next/headers";
import { enterPage } from "@/lib/auth";
import { ProfileView } from "./profile-view";

export const dynamic = "force-dynamic";

export default async function Page() {
  const { me } = enterPage(await cookies());
  return <ProfileView me={me} />;
}
