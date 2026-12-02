import fs from "node:fs";
import { cookies } from "next/headers";
import { enter } from "@/lib/auth";
import { attachmentFile, db, getAttachment } from "@/lib/db";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const idOf = async (ctx: Ctx) => {
  const n = Number((await ctx.params).id);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** The image itself. Add ?download=1 to save it instead of showing it. */
export async function GET(req: Request, ctx: Ctx) {
  try { enter(await cookies()); } catch { return new Response("กรุณาเข้าสู่ระบบ", { status: 401 }); }
  const id = await idOf(ctx);
  const a = id ? getAttachment(id) : null;
  if (!a) return new Response("ไม่พบรูป", { status: 404 });
  let data: Buffer;
  try {
    data = fs.readFileSync(attachmentFile(a));
  } catch {
    return new Response("ไม่พบไฟล์รูปในเครื่อง", { status: 404 });
  }
  const download = new URL(req.url).searchParams.get("download") === "1";
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": a.mime,
      "Content-Length": String(data.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(a.filename)}`,
      "X-Content-Type-Options": "nosniff",
      // Ids are per user (each has their own database), so /api/attachments/5 is a different picture when viewing
      // someone else: never reuse a cached copy without asking again.
      "Cache-Control": "private, no-cache",
    },
  });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try { enter(await cookies(), true); } catch (e) { return Response.json({ error: e instanceof Error ? e.message : "กรุณาเข้าสู่ระบบ" }, { status: 401 }); }
  const id = await idOf(ctx);
  const a = id ? getAttachment(id) : null;
  if (!a) return Response.json({ error: "ไม่พบรูป" }, { status: 404 });
  db.prepare("DELETE FROM attachments WHERE id=?").run(a.id);
  fs.rmSync(attachmentFile(a), { force: true });
  return Response.json({ ok: true });
}
