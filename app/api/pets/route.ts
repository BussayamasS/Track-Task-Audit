import { cookies } from "next/headers";
import { resolve } from "@/lib/auth";
import { listCustomPets, saveCustomPet } from "@/lib/custom-pets";

export const dynamic = "force-dynamic";
export async function GET() {
  const ctx = resolve(await cookies());
  if (!ctx) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  return Response.json(listCustomPets(ctx.me.id), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const ctx = resolve(await cookies());
  if (!ctx) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  try {
    return Response.json(await saveCustomPet(ctx.me.id, await req.formData()));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "บันทึกตัวละครไม่ได้" }, { status: 400 });
  }
}
