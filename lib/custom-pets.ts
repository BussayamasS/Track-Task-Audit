import { writeHandle } from "./db";
import { PET_MOTIONS, type CustomPet, type PetMotion } from "./pet-types";

type Row = { id: number; name: string; size: number; motion: PetMotion; updated_at: number };
const toPet = (row: Row): CustomPet => ({ id: row.id, name: row.name, size: row.size, motion: row.motion, updatedAt: row.updated_at });
const fields = "id, name, size, motion, updated_at";

export const listCustomPets = (uid: number) => (writeHandle(uid).prepare(`SELECT ${fields} FROM custom_pets ORDER BY id`).all() as Row[]).map(toPet);

export async function saveCustomPet(uid: number, form: FormData): Promise<CustomPet> {
  const rawId = form.get("id");
  const id = rawId ? Number(rawId) : null;
  const name = String(form.get("name") ?? "").trim().slice(0, 40);
  const size = Number(form.get("size"));
  const motion = String(form.get("motion")) as PetMotion;
  if (!name || !Number.isInteger(size) || size < 48 || size > 120 || !PET_MOTIONS.includes(motion)) throw new Error("กรุณาระบุชื่อ ขนาด และการเคลื่อนไหวให้ถูกต้อง");
  if (id != null && (!Number.isSafeInteger(id) || id <= 0)) throw new Error("ไม่พบตัวละคร");
  const file = form.get("image");
  let image: Buffer | undefined;
  let mime = "";
  if (file instanceof File && file.size > 0) {
    if (file.size > 2 * 1024 * 1024) throw new Error("ภาพต้องมีขนาดไม่เกิน 2 MB");
    image = Buffer.from(await file.arrayBuffer());
    if (image.length > 8 && image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) mime = "image/png";
    else if (image.length > 6 && ["GIF87a", "GIF89a"].includes(image.toString("ascii", 0, 6))) mime = "image/gif";
    else throw new Error("รองรับภาพ PNG และ GIF เท่านั้น");
  }
  const db = writeHandle(uid);
  const now = Date.now();
  let savedId: number;
  if (id != null) {
    const result = image
      ? db.prepare("UPDATE custom_pets SET name=?, size=?, motion=?, mime=?, image=?, updated_at=? WHERE id=?").run(name, size, motion, mime, image, now, id)
      : db.prepare("UPDATE custom_pets SET name=?, size=?, motion=?, updated_at=? WHERE id=?").run(name, size, motion, now, id);
    if (!result.changes) throw new Error("ไม่พบตัวละคร");
    savedId = id;
  } else {
    if (!image) throw new Error("กรุณาอัปโหลดภาพก่อนบันทึก");
    const count = db.prepare("SELECT COUNT(*) AS n FROM custom_pets").get() as { n: number };
    if (count.n >= 20) throw new Error("เพิ่มตัวละครได้ไม่เกิน 20 ตัว");
    savedId = Number(db.prepare("INSERT INTO custom_pets (name,size,motion,mime,image,updated_at) VALUES (?,?,?,?,?,?)").run(name, size, motion, mime, image, now).lastInsertRowid);
  }
  return toPet(db.prepare(`SELECT ${fields} FROM custom_pets WHERE id=?`).get(savedId) as Row);
}

export const getCustomPetImage = (uid: number, id: number) => writeHandle(uid).prepare("SELECT mime, image FROM custom_pets WHERE id=?").get(id) as { mime: string; image: Uint8Array } | undefined;
export const deleteCustomPet = (uid: number, id: number) => writeHandle(uid).prepare("DELETE FROM custom_pets WHERE id=?").run(id);
