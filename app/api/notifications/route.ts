import { cookies } from "next/headers";
import { resolve } from "@/lib/auth";
import { notificationsFor } from "@/lib/notifications";
import { readNotifications } from "@/lib/shared";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
export async function GET() {
  const ctx = resolve(await cookies());
  if (!ctx) return new Response(null, { status: 401 });
  return Response.json(notificationsFor(ctx.me.id), { headers });
}
export async function POST(req: Request) {
  const ctx = resolve(await cookies());
  if (!ctx) return new Response(null, { status: 401 });
  const input = await req.json().catch(() => null);
  if (input?.all === true) readNotifications(ctx.me.id);
  else if (Number.isSafeInteger(input?.id) && input.id > 0) readNotifications(ctx.me.id, input.id);
  else return new Response(null, { status: 400 });
  return Response.json(notificationsFor(ctx.me.id), { headers });
}
