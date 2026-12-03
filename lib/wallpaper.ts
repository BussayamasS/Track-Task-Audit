import { writeHandle } from "./db";

export type WallpaperSettings = { opacity: number; blur: number; updatedAt: number };

export function getWallpaper(uid: number): WallpaperSettings | null {
  const row = writeHandle(uid).prepare("SELECT opacity, blur, updated_at FROM workspace_wallpaper WHERE id=1").get() as { opacity: number; blur: number; updated_at: number } | undefined;
  return row ? { opacity: row.opacity, blur: row.blur, updatedAt: row.updated_at } : null;
}

export async function saveWallpaper(uid: number, form: FormData) {
  const opacity = Number(form.get("opacity")), blur = Number(form.get("blur"));
  if (!Number.isInteger(opacity) || opacity < 10 || opacity > 80 || !Number.isInteger(blur) || blur < 0 || blur > 16) throw new Error("ค่าความชัดหรือความเบลอไม่ถูกต้อง");
  const file = form.get("image");
  const db = writeHandle(uid);
  if (file instanceof File && file.size > 0) {
    if (file.size > 8 * 1024 * 1024) throw new Error("รูปภาพต้องมีขนาดไม่เกิน 8 MB");
    const image = Buffer.from(await file.arrayBuffer());
    const mime = image.length > 8 && image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? "image/png"
      : image.length > 3 && image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff ? "image/jpeg"
      : image.length > 12 && image.toString("ascii", 0, 4) === "RIFF" && image.toString("ascii", 8, 12) === "WEBP" ? "image/webp" : null;
    if (!mime) throw new Error("รองรับภาพ PNG, JPG และ WebP");
    db.prepare("INSERT INTO workspace_wallpaper (id,mime,image,opacity,blur,updated_at) VALUES (1,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET mime=excluded.mime,image=excluded.image,opacity=excluded.opacity,blur=excluded.blur,updated_at=excluded.updated_at").run(mime, image, opacity, blur, Date.now());
  } else {
    const result = db.prepare("UPDATE workspace_wallpaper SET opacity=?,blur=? WHERE id=1").run(opacity, blur);
    if (!result.changes) throw new Error("กรุณาเลือกภาพก่อนบันทึก");
  }
  return getWallpaper(uid);
}

export const getWallpaperImage = (uid: number) => writeHandle(uid).prepare("SELECT mime,image FROM workspace_wallpaper WHERE id=1").get() as { mime: string; image: Uint8Array } | undefined;
export const deleteWallpaper = (uid: number) => writeHandle(uid).prepare("DELETE FROM workspace_wallpaper WHERE id=1").run();
