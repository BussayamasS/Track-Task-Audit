import fs from "node:fs";
import { cookies } from "next/headers";
import { enter } from "@/lib/auth";
import { ATTACH_OWNERS, attachDir, attachmentFile, db, getAttachment, listAttachments } from "@/lib/db";
import type { AttachmentOwner } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_BYTES = 12 * 1024 * 1024;
const TABLE: Record<AttachmentOwner, string> = { log: "logs", topic: "topics", item: "milestones", note: "notes" };

/** Identify the image by its first bytes; the type the browser claims is not trusted. */
function sniff(b: Buffer): string | null {
  if (b.length > 8 && b[0] === 0x89 && b.toString("latin1", 1, 4) === "PNG") return "image/png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 6 && b.toString("latin1", 0, 4) === "GIF8") return "image/gif";
  if (b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}
const parseOwner = (type: unknown, id: unknown) => {
  const t = String(type) as AttachmentOwner;
  const n = Number(id);
  return ATTACH_OWNERS.includes(t) && Number.isInteger(n) && n > 0 ? { type: t, id: n } : null;
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** List the images of one entry: GET /api/attachments?type=log&id=5 */
export async function GET(req: Request) {
  try { enter(await cookies()); } catch { return json({ error: "กรุณาเข้าสู่ระบบ" }, 401); }
  const u = new URL(req.url);
  const o = parseOwner(u.searchParams.get("type"), u.searchParams.get("id"));
  if (!o) return json({ error: "ระบุประเภทหรือรหัสไม่ถูกต้อง" }, 400);
  return json(listAttachments(o.type, o.id));
}

/** Upload one image: multipart form with type, id and file. */
export async function POST(req: Request) {
  try { enter(await cookies(), true); } catch (e) { return json({ error: e instanceof Error ? e.message : "กรุณาเข้าสู่ระบบ" }, 401); }
  const form = await req.formData().catch(() => null);
  if (!form) return json({ error: "อ่านไฟล์ที่ส่งมาไม่ได้" }, 400);
  const o = parseOwner(form.get("type"), form.get("id"));
  const file = form.get("file");
  if (!o || !(file instanceof File)) return json({ error: "ข้อมูลที่ส่งมาไม่ครบ" }, 400);
  if (file.size > MAX_BYTES) return json({ error: "ไฟล์ใหญ่เกิน 12 MB" }, 413);
  if (!db.prepare(`SELECT 1 FROM ${TABLE[o.type]} WHERE id=?`).get(o.id)) return json({ error: "ไม่พบรายการที่จะแนบรูป" }, 404);

  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = sniff(bytes);
  if (!mime) return json({ error: "รองรับเฉพาะรูป PNG, JPG, GIF และ WebP" }, 415);

  const name = (file.name || "รูปที่วาง").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120);
  const id = Number(
    db.prepare("INSERT INTO attachments (owner_type, owner_id, filename, mime, size, created_at) VALUES (?,?,?,?,?,?)").run(o.type, o.id, name, mime, bytes.length, Date.now()).lastInsertRowid,
  );
  try {
    fs.mkdirSync(attachDir(), { recursive: true });
    fs.writeFileSync(attachmentFile({ id, mime }), bytes);
  } catch {
    db.prepare("DELETE FROM attachments WHERE id=?").run(id);
    return json({ error: "บันทึกไฟล์ลงเครื่องไม่สำเร็จ" }, 500);
  }
  return json(getAttachment(id), 201);
}
