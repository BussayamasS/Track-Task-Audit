import { cookies } from "next/headers";
import { resolve } from "@/lib/auth";
import { deleteCustomPet, getCustomPetImage } from "@/lib/custom-pets";

type Context = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: Context) {
  const ctx = resolve(await cookies());
  if (!ctx) return new Response(null, { status: 401 });
  const id = Number((await context.params).id);
  const image = Number.isSafeInteger(id) && id > 0 ? getCustomPetImage(ctx.me.id, id) : undefined;
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image.image), { headers: { "Content-Type": image.mime, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
}

export async function DELETE(_req: Request, context: Context) {
  const ctx = resolve(await cookies());
  if (!ctx) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  const id = Number((await context.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: "ไม่พบตัวละคร" }, { status: 404 });
  deleteCustomPet(ctx.me.id, id);
  return Response.json({ ok: true });
}
