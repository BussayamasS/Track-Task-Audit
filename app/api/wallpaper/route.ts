import { cookies } from "next/headers";
import { resolve } from "@/lib/auth";
import { deleteWallpaper, getWallpaperImage, saveWallpaper } from "@/lib/wallpaper";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = resolve(await cookies());
  if (!ctx) return new Response(null, { status: 401 });
  const image = getWallpaperImage(ctx.me.id);
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image.image), { headers: { "Content-Type": image.mime, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request) {
  const ctx = resolve(await cookies());
  if (!ctx) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  try { return Response.json(await saveWallpaper(ctx.me.id, await req.formData())); }
  catch (e) { return Response.json({ error: e instanceof Error ? e.message : "บันทึกภาพพื้นหลังไม่ได้" }, { status: 400 }); }
}

export async function DELETE() {
  const ctx = resolve(await cookies());
  if (!ctx) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  deleteWallpaper(ctx.me.id);
  return Response.json({ ok: true });
}
