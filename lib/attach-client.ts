import type { AttachmentOwner } from "./types";

export const isImageFile = (f: File) => f.type.startsWith("image/");

/** Upload images to an entry one by one. Resolves with an error message for each that failed (empty when all went through). */
export async function uploadImages(type: AttachmentOwner, ownerId: number, files: File[]): Promise<string[]> {
  const errors: string[] = [];
  for (const file of files) {
    const fd = new FormData();
    fd.set("type", type);
    fd.set("id", String(ownerId));
    fd.set("file", file, file.name || "รูปที่วาง.png");
    try {
      const r = await fetch("/api/attachments", { method: "POST", body: fd });
      if (!r.ok) errors.push(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "อัปโหลดไม่สำเร็จ");
    } catch {
      errors.push("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    }
  }
  return errors;
}

export async function deleteImage(id: number): Promise<boolean> {
  try {
    return (await fetch(`/api/attachments/${id}`, { method: "DELETE" })).ok;
  } catch {
    return false;
  }
}
