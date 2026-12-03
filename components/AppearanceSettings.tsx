"use client";

import { Check, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { appearanceStyle, DEFAULT_APPEARANCE, pastelColor, type Appearance } from "@/lib/appearance";
import type { WallpaperSettings } from "@/lib/wallpaper";
import { toast, toastError } from "./ui";

const COLORS = [
  ["#b8defa", "ฟ้า"], ["#bfe9d2", "มิ้นต์"], ["#ccebc4", "เขียวอ่อน"],
  ["#f2bdd4", "ชมพู"], ["#d9c5f4", "ลาเวนเดอร์"], ["#f8d0b8", "พีช"],
  ["#f5e3a5", "เหลือง"], ["#d9dee8", "เทาอ่อน"],
] as const;

export function AppearanceSettings({ initial, wallpaper }: { initial: Appearance | null; wallpaper: WallpaperSettings | null }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Appearance>(initial ?? DEFAULT_APPEARANCE);
  const [busy, setBusy] = useState(false);
  const style = { ...appearanceStyle(draft), "--custom-wallpaper": wallpaper ? `url("/api/wallpaper?v=${wallpaper.updatedAt}")` : "none", "--wallpaper-opacity": (wallpaper?.opacity ?? 55) / 100, "--wallpaper-blur": `${wallpaper?.blur ?? 2}px` } as CSSProperties;

  const save = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/appearance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "บันทึกธีมไม่ได้");
      setDraft(result as Appearance); router.refresh(); toast("บันทึกธีมแล้ว");
    } catch (error) { toastError(error); }
    finally { setBusy(false); }
  };
  const reset = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/appearance", { method: "DELETE" });
      if (!response.ok) throw Error("คืนค่าธีมไม่ได้");
      setDraft(DEFAULT_APPEARANCE); router.refresh(); toast("คืนค่าธีมเริ่มต้นแล้ว");
    } catch (error) { toastError(error); }
    finally { setBusy(false); }
  };
  return <section className="panel mb-5">
    <h2 className="mb-3 text-lg font-bold">สีหลักและเอฟเฟกต์ Glass</h2>
    <div className="grid gap-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div data-appearance="custom" className="wallpaper-preview appearance-preview" style={style}>
        <div className="wallpaper-preview-layout" aria-hidden="true"><div className="wallpaper-preview-sidebar"><i /><i /><i /></div><div className="wallpaper-preview-content"><div /><div /><div /></div></div>
        <span className="wallpaper-preview-caption" style={{ color: "var(--brand-on)", background: "var(--brand-gradient)" }}>ตัวอย่างธีม</span>
      </div>
      <div className="flex flex-col gap-3">
        <div><span className="text-sm font-medium">เลือกสีหลัก</span><div className="mt-2 flex flex-wrap items-center gap-2">
          {COLORS.map(([color, name]) => <button key={color} type="button" title={name} aria-label={name} aria-pressed={draft.color === color} className="appearance-swatch" style={{ background: color }} onClick={() => setDraft(current => ({ ...current, color }))}>{draft.color === color && <Check size={17} color="#283947" />}</button>)}
        </div><label className="mt-3 flex items-center gap-3 text-sm"><input type="color" className="appearance-color-picker" value={draft.color} onChange={e => setDraft(current => ({ ...current, color: e.target.value }))} aria-label="เลือกสีเอง" /> เลือกสีเอง <span className="font-mono text-xs text-muted">{draft.color.toUpperCase()}</span><span className="appearance-swatch ml-auto" style={{ background: pastelColor(draft.color) }} aria-label="สีที่ใช้จริง" /></label></div>
        <label className="flex flex-col gap-1 text-sm font-medium">ความทึบของกระจก <span className="text-xs text-muted">{draft.glassOpacity}%</span><input type="range" min={45} max={100} value={draft.glassOpacity} onChange={e => setDraft(current => ({ ...current, glassOpacity: Number(e.target.value) }))} style={{ accentColor: "var(--accent)" }} /></label>
        <label className="flex flex-col gap-1 text-sm font-medium">ความเบลอของกระจก <span className="text-xs text-muted">{draft.glassBlur} px</span><input type="range" min={0} max={32} value={draft.glassBlur} onChange={e => setDraft(current => ({ ...current, glassBlur: Number(e.target.value) }))} style={{ accentColor: "var(--accent)" }} /></label>
        <div className="flex flex-wrap gap-2"><button type="button" className="btn btn-primary" disabled={busy} onClick={save}>{busy ? "กำลังบันทึก..." : "บันทึกธีม"}</button><button type="button" className="btn" disabled={busy} onClick={reset}><RotateCcw size={15} /> คืนค่าเดิม</button></div>
      </div>
    </div>
  </section>;
}
