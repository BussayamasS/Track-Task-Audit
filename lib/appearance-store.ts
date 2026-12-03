import { writeHandle } from "./db";
import type { Appearance } from "./appearance";

export function getAppearance(uid: number): Appearance | null {
  const row = writeHandle(uid).prepare("SELECT color, glass_opacity, glass_blur FROM workspace_appearance WHERE id=1").get() as { color: string; glass_opacity: number; glass_blur: number } | undefined;
  return row ? { color: row.color, glassOpacity: row.glass_opacity, glassBlur: row.glass_blur } : null;
}

export function saveAppearance(uid: number, input: Appearance) {
  const { color, glassOpacity, glassBlur } = input;
  if (typeof color !== "string" || !/^#[a-f0-9]{6}$/i.test(color) || !Number.isInteger(glassOpacity) || glassOpacity < 45 || glassOpacity > 100 || !Number.isInteger(glassBlur) || glassBlur < 0 || glassBlur > 32) throw new Error("ค่าสีหรือ Glass ไม่ถูกต้อง");
  writeHandle(uid).prepare("INSERT INTO workspace_appearance (id,color,glass_opacity,glass_blur) VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET color=excluded.color,glass_opacity=excluded.glass_opacity,glass_blur=excluded.glass_blur").run(color.toLowerCase(), glassOpacity, glassBlur);
  return getAppearance(uid);
}

export const resetAppearance = (uid: number) => writeHandle(uid).prepare("DELETE FROM workspace_appearance WHERE id=1").run();
