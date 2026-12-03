"use client";

import { ImagePlus, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { WallpaperSettings as Wallpaper } from "@/lib/wallpaper";
import { toast, toastError } from "./ui";

export function WallpaperSettings({ initial }: { initial: Wallpaper | null }) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [opacity, setOpacity] = useState(initial?.opacity ?? 55);
  const [blur, setBlur] = useState(initial?.blur ?? 2);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const src = preview || (saved ? `/api/wallpaper?v=${saved.updatedAt}` : "");
  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const choose = (image?: File) => {
    if (!image) return;
    if (!/\.(png|jpe?g|webp)$/i.test(image.name) || image.size > 8 * 1024 * 1024) return toast("เลือกภาพ PNG, JPG หรือ WebP ไม่เกิน 8 MB", true);
    setFile(image);
  };
  const save = async () => {
    setBusy(true);
    try {
      const form = new FormData();
      form.set("opacity", String(opacity)); form.set("blur", String(blur));
      if (file) form.set("image", file);
      const response = await fetch("/api/wallpaper", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "บันทึกไม่ได้");
      setSaved(result as Wallpaper); setFile(null); router.refresh(); toast("บันทึกภาพพื้นหลังแล้ว");
    } catch (e) { toastError(e); }
    finally { setBusy(false); }
  };
  const reset = async () => {
    setBusy(true);
    try {
      if (saved) {
        const response = await fetch("/api/wallpaper", { method: "DELETE" });
        if (!response.ok) throw new Error("คืนค่าพื้นหลังไม่ได้");
      }
      setFile(null); setSaved(null); setOpacity(55); setBlur(2); router.refresh();
      toast("คืนค่าพื้นหลังเดิมแล้ว");
    } catch (e) { toastError(e); }
    finally { setBusy(false); }
  };
  const style = { "--custom-wallpaper": src ? `url("${src}")` : "none", "--wallpaper-opacity": opacity / 100, "--wallpaper-blur": `${blur}px` } as CSSProperties;
  return <section className="panel mb-5">
    <h2 className="mb-3 text-lg font-bold">พื้นหลังและสไตล์ Glass</h2>
    <div className="grid gap-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className="wallpaper-preview" style={style} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files[0]); }}>
        <div className="wallpaper-preview-layout" aria-hidden="true"><div className="wallpaper-preview-sidebar"><i /><i /><i /></div><div className="wallpaper-preview-content"><div /><div /><div /></div></div>
        <span className="wallpaper-preview-caption">ตัวอย่างพื้นหลัง</span>
      </div>
      <div className="flex flex-col gap-3">
        <div><button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}><ImagePlus size={17} /> {src ? "เปลี่ยนภาพพื้นหลัง" : "อัปโหลดภาพพื้นหลัง"}</button><input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={e => { choose(e.target.files?.[0]); e.target.value = ""; }} /><p className="mt-1.5 text-xs text-muted">PNG, JPG, WebP ขนาดไม่เกิน 8 MB หรือลากภาพมาวางในตัวอย่าง</p></div>
        <label className="flex flex-col gap-1 text-sm font-medium">ความชัดของภาพ <span className="text-xs text-muted">{opacity}%</span><input type="range" min={10} max={80} step={5} disabled={!src || busy} value={opacity} onChange={e => setOpacity(Number(e.target.value))} style={{ accentColor: "var(--accent)" }} /></label>
        <label className="flex flex-col gap-1 text-sm font-medium">ความเบลอ <span className="text-xs text-muted">{blur} px</span><input type="range" min={0} max={16} disabled={!src || busy} value={blur} onChange={e => setBlur(Number(e.target.value))} style={{ accentColor: "var(--accent)" }} /></label>
        <div className="flex flex-wrap gap-2"><button type="button" className="btn btn-primary" disabled={!src || busy} onClick={save}>{busy ? "กำลังบันทึก..." : "บันทึกพื้นหลัง"}</button><button type="button" className="btn" disabled={!src || busy} onClick={reset}><RotateCcw size={15} /> คืนค่าเดิม</button></div>
      </div>
    </div>
  </section>;
}
