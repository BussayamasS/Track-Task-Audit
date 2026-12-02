import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { hasUsers, resolve } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default async function Page() {
  if (resolve(await cookies())) redirect("/");
  return <LoginForm setup={!hasUsers()} />;
}
