import { postNote } from "@/app/board-actions";
import { cookies } from "next/headers";
import { enter } from "@/lib/auth";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try { enter(await cookies(), true); } catch { return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 }); }
  try {
    const form = await req.formData();
    const input = JSON.parse(String(form.get("note") ?? "{}"));
    const images = form.getAll("image").filter((file): file is File => file instanceof File);
    await postNote(input, images);
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to save note" }, { status: 400 });
  }
}
