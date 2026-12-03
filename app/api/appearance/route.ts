import { cookies } from "next/headers";
import { resolve } from "@/lib/auth";
import { resetAppearance, saveAppearance } from "@/lib/appearance-store";

export async function POST(req: Request) {
  const ctx = resolve(await cookies());
  if (!ctx) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  try { return Response.json(saveAppearance(ctx.me.id, await req.json())); }
  catch (e) { return Response.json({ error: e instanceof Error ? e.message : "บันทึกธีมไม่ได้" }, { status: 400 }); }
}

export async function DELETE() {
  const ctx = resolve(await cookies());
  if (!ctx) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  resetAppearance(ctx.me.id);
  return Response.json({ ok: true });
}
