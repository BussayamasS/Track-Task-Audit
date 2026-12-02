import fs from "node:fs";
import { cookies } from "next/headers";
import { avatarFile, avatarMime, clearAvatar, resolve, setAvatar } from "@/lib/auth";

export const dynamic = "force-dynamic";

const MAX_BYTES = 1024 * 1024; // the browser shrinks the photo to a small square first
function sniff(b: Buffer): string | null {
  if (b.length > 8 && b[0] === 0x89 && b.toString("latin1", 1, 4) === "PNG") return "image/png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}
type Ctx = { params: Promise<{ id: string }> };

/** Anyone signed in can see anyone's photo. */
export async function GET(_req: Request, ctx: Ctx) {
  if (!resolve(await cookies())) return new Response("กรุณาเข้าสู่ระบบ", { status: 401 });
  const id = Number((await ctx.params).id);
  const mime = Number.isInteger(id) ? avatarMime(id) : "";
  if (!mime) return new Response("ไม่มีรูป", { status: 404 });
  try {
    const data = fs.readFileSync(avatarFile(id));
    return new Response(new Uint8Array(data), { headers: { "Content-Type": mime, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=31536000, immutable" } });
  } catch {
    return new Response("ไม่มีรูป", { status: 404 });
  }
}

/** Your own photo only: the [id] in the path is ignored. */
export async function POST(req: Request) {
  const c = resolve(await cookies());
  if (!c) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_BYTES) return Response.json({ error: "ไฟล์รูปใหญ่เกิน 1 MB" }, { status: 413 });
  const mime = sniff(bytes);
  if (!mime) return Response.json({ error: "รองรับเฉพาะรูป PNG, JPG และ WebP" }, { status: 415 });
  setAvatar(c.me.id, bytes, mime);
  return Response.json({ ok: true });
}

export async function DELETE() {
  const c = resolve(await cookies());
  if (!c) return Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  clearAvatar(c.me.id);
  return Response.json({ ok: true });
}
