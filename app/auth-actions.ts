"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  SESSION_COOKIE, SESSION_DAYS, VIEW_COOKIE, adoptLegacyData, checkNewPassword, createSession, createUser, destroySession, destroySessionsOf,
  clearAvatar, createTeam, deleteTeam, getUser, setTeamMembers, updateTeam, hasUsers, removeUser, updateProfile, resolve, setPassword, throttleCheck, throttleClear, throttleFail, verifyLogin, verifyPasswordOf,
} from "@/lib/auth";

const refresh = () => revalidatePath("/", "layout");
const cookieOpts = { httpOnly: true, sameSite: "lax" as const, path: "/", maxAge: SESSION_DAYS * 86_400 };

async function startSession(userId: number) {
  (await cookies()).set(SESSION_COOKIE, createSession(userId), cookieOpts);
}

/** Who is signed in; throws for visitors. */
async function who() {
  const ctx = resolve(await cookies());
  if (!ctx) throw new Error("กรุณาเข้าสู่ระบบใหม่");
  return ctx.me;
}
async function adminOnly() {
  const me = await who();
  if (!me.isAdmin) throw new Error("ทำได้เฉพาะแอดมิน");
  return me;
}

/** Very first run: no accounts yet, so the first person becomes the admin and takes over the existing work. */
export async function setupAdmin(input: { username: string; name: string; password: string }): Promise<{ adopted: boolean }> {
  if (hasUsers()) throw new Error("ตั้งค่าไปแล้ว");
  const u = createUser({ username: input.username, name: input.name, password: input.password, isAdmin: true });
  const adopted = adoptLegacyData(u.id);
  await startSession(u.id);
  return { adopted };
}

export async function login(username: string, password: string): Promise<{ mustChange: boolean }> {
  throttleCheck(username);
  const u = verifyLogin(String(username ?? ""), String(password ?? ""));
  if (!u) {
    throttleFail(String(username ?? ""));
    throw new Error("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
  }
  throttleClear(username);
  await startSession(u.id);
  return { mustChange: u.mustChange };
}

export async function logout() {
  const c = await cookies();
  const t = c.get(SESSION_COOKIE)?.value;
  if (t) destroySession(t);
  c.delete(SESSION_COOKIE);
  c.delete(VIEW_COOKIE);
  redirect("/login");
}

/** Look at somebody's work (read-only). */
export async function viewUser(id: number) {
  const me = await who();
  const target = getUser(Number(id));
  if (!target) throw new Error("ไม่พบผู้ใช้");
  const c = await cookies();
  if (target.id === me.id) c.delete(VIEW_COOKIE);
  else c.set(VIEW_COOKIE, String(target.id), { httpOnly: true, sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86_400 });
  refresh();
}
export async function stopViewing() {
  await who();
  (await cookies()).delete(VIEW_COOKIE);
  refresh();
}

export async function changePassword(oldPassword: string, newPassword: string) {
  const me = await who();
  if (!verifyPasswordOf(me.id, String(oldPassword ?? ""))) throw new Error("รหัสผ่านเดิมไม่ถูกต้อง");
  if (oldPassword === newPassword) throw new Error("รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสเดิม");
  setPassword(me.id, String(newPassword ?? ""), false);
  // sign everyone else's copy of this login out, keep this one
  const c = await cookies();
  const t = c.get(SESSION_COOKIE)?.value;
  destroySessionsOf(me.id);
  if (t) c.set(SESSION_COOKIE, createSession(me.id), cookieOpts);
  refresh();
}

export async function addUser(input: { username: string; name: string; password: string; isAdmin: boolean }) {
  await adminOnly();
  createUser({ username: input.username, name: input.name, password: input.password, isAdmin: !!input.isAdmin, mustChange: true });
  refresh();
}

export async function resetPassword(id: number, newPassword: string) {
  const me = await adminOnly();
  const target = getUser(Number(id));
  if (!target) throw new Error("ไม่พบผู้ใช้");
  checkNewPassword(String(newPassword ?? ""));
  setPassword(target.id, newPassword, target.id !== me.id);
  destroySessionsOf(target.id);
  if (target.id === me.id) await startSession(me.id);
  refresh();
}

export async function deleteUser(id: number) {
  const me = await adminOnly();
  if (Number(id) === me.id) throw new Error("ลบบัญชีของตัวเองไม่ได้");
  if (!getUser(Number(id))) throw new Error("ไม่พบผู้ใช้");
  removeUser(Number(id));
  refresh();
}

export async function saveProfile(input: { name: string; bio: string; emoji: string }) {
  const me = await who();
  updateProfile(me.id, { name: String(input.name ?? ""), bio: String(input.bio ?? ""), emoji: String(input.emoji ?? "") });
  refresh();
}
export async function removeAvatar() {
  const me = await who();
  clearAvatar(me.id);
  refresh();
}

export async function addTeam(name: string, emoji: string, memberIds: number[]) {
  await adminOnly();
  const id = createTeam(String(name ?? ""), String(emoji ?? ""));
  if (memberIds?.length) setTeamMembers(id, memberIds.map(Number));
  refresh();
}
export async function editTeam(id: number, name: string, emoji: string) {
  await adminOnly();
  updateTeam(Number(id), String(name ?? ""), String(emoji ?? ""));
  refresh();
}
export async function removeTeam(id: number) {
  await adminOnly();
  deleteTeam(Number(id));
  refresh();
}
export async function saveTeamMembers(id: number, memberIds: number[]) {
  await adminOnly();
  setTeamMembers(Number(id), (memberIds ?? []).map(Number));
  refresh();
}
