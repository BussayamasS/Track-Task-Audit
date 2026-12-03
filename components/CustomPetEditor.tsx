"use client";

import { ImagePlus, WandSparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { petImageUrl, type CustomPet, type PetMotion } from "@/lib/pet-types";
import { makeTransparentPet } from "@/lib/pet-background";

export function CustomPetEditor({ pet, onSave, onCancel }: { pet: CustomPet | null; onSave: (pet: CustomPet) => void; onCancel: () => void }) {
  const [name, setName] = useState(pet?.name ?? "");
  const [size, setSize] = useState(pet?.size ?? 76);
  const [motion, setMotion] = useState<PetMotion>(pet?.motion ?? "walk");
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState<File | null>(null);
  const [removeBackground, setRemoveBackground] = useState(false);
  const [tolerance, setTolerance] = useState(30);
  const [processing, setProcessing] = useState(false);
  const [preview, setPreview] = useState(pet ? petImageUrl(pet) : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    setProcessing(true);
    setError("");
    const transform = removeBackground && /\.png$/i.test(source.name) ? makeTransparentPet(source, tolerance) : Promise.resolve(source);
    transform.then(result => {
      if (!cancelled) setFile(result);
    }).catch(e => {
      if (!cancelled) { setError(e instanceof Error ? e.message : "ลบพื้นหลังไม่ได้"); setFile(source); }
    }).finally(() => { if (!cancelled) setProcessing(false); });
    return () => { cancelled = true; };
  }, [source, removeBackground, tolerance]);

  const choose = (next?: File) => {
    if (!next) return;
    if (!/\.(png|gif)$/i.test(next.name) || next.size > 2 * 1024 * 1024) { setError("เลือกภาพ PNG หรือ GIF ไม่เกิน 2 MB"); return; }
    setProcessing(true);
    setSource(next);
    setRemoveBackground(/\.png$/i.test(next.name));
    setError("");
  };
  const removeExisting = async () => {
    if (!pet) return;
    setProcessing(true); setError("");
    try {
      const response = await fetch(petImageUrl(pet));
      if (!response.ok) throw new Error("เปิดภาพเดิมไม่ได้");
      const blob = await response.blob();
      if (blob.type !== "image/png") throw new Error("การลบพื้นหลังรองรับภาพ PNG");
      setSource(new File([blob], "pet.png", { type: "image/png" }));
      setRemoveBackground(true);
    } catch (e) { setError(e instanceof Error ? e.message : "เปิดภาพเดิมไม่ได้"); setProcessing(false); }
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (processing) return;
    setBusy(true); setError("");
    try {
      const form = new FormData();
      if (pet) form.set("id", String(pet.id));
      form.set("name", name); form.set("size", String(size)); form.set("motion", motion);
      if (file) form.set("image", file);
      const response = await fetch("/api/pets", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "บันทึกไม่ได้");
      onSave(result as CustomPet);
    } catch (e) { setError(e instanceof Error ? e.message : "บันทึกไม่ได้"); }
    finally { setBusy(false); }
  };
  return <form className="flex flex-col gap-3" onSubmit={save} onPaste={e => {
    const image = Array.from(e.clipboardData.files).find(f => f.type === "image/png" || f.type === "image/gif");
    if (image) { e.preventDefault(); choose(image); }
  }}>
    <div className="pet-upload-preview pet-transparent-preview" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files[0]); }}>
      {preview ? <img src={preview} alt="ตัวอย่างตัวละคร" className={`pet-custom-image pet-preview-${motion}`} style={{ width: size, height: size }} /> : <ImagePlus size={30} className="text-muted" />}
    </div>
    <button type="button" className="btn w-full" onClick={() => input.current?.click()}><ImagePlus size={16} /> {preview ? "เปลี่ยนภาพ" : "อัปโหลด PNG / GIF"}</button>
    <input ref={input} type="file" hidden accept="image/png,image/gif" onChange={e => { choose(e.target.files?.[0]); e.target.value = ""; }} />
    {pet && !source && <button type="button" className="btn w-full" disabled={processing || busy} onClick={removeExisting}><WandSparkles size={16} /> ลบพื้นหลังภาพเดิม</button>}
    {source && /\.png$/i.test(source.name) && <div className="rounded-xl border border-line bg-surface-2 p-3">
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={removeBackground} onChange={e => { setProcessing(true); setRemoveBackground(e.target.checked); }} /> ลบพื้นหลังอัตโนมัติ</label>
      {removeBackground && <label className="mt-2 flex flex-col gap-1 text-xs text-muted">ความไว {tolerance}<input type="range" min={5} max={75} step={5} value={tolerance} onChange={e => { setProcessing(true); setTolerance(Number(e.target.value)); }} style={{ accentColor: "var(--brand)" }} /></label>}
      <p className="mt-1 text-xs text-muted">เหมาะกับภาพพื้นหลังสีเรียบ ลองปรับความไวหากยังมีขอบสีติดอยู่</p>
    </div>}
    {processing && <p role="status" className="text-xs text-muted">กำลังประมวลผลภาพ...</p>}
    <p className="text-xs text-muted">PNG / GIF ไม่เกิน 2 MB พื้นที่ลายตารางคือส่วนโปร่งใส</p>
    <label className="flex flex-col gap-1 text-sm font-medium">ชื่อตัวละคร<input className="input" value={name} maxLength={40} required onChange={e => setName(e.target.value)} /></label>
    <label className="flex flex-col gap-1 text-sm font-medium">ขนาด {size} px<input type="range" min={48} max={120} step={4} value={size} onChange={e => setSize(Number(e.target.value))} style={{ accentColor: "var(--brand)" }} /></label>
    <label className="flex flex-col gap-1 text-sm font-medium">การเคลื่อนไหว<select className="input" value={motion} onChange={e => setMotion(e.target.value as PetMotion)}><option value="walk">เดินเล่น</option><option value="hop">กระโดด</option><option value="float">ลอยไปมา</option></select></label>
    {error && <p role="alert" className="rounded-xl bg-bad-soft p-2 text-sm text-bad">{error}</p>}
    <div className="flex gap-2"><button type="button" className="btn flex-1" disabled={busy} onClick={onCancel}>ยกเลิก</button><button type="submit" className="btn btn-primary flex-1" disabled={busy || processing || !name.trim() || (!file && !pet)}>{busy ? "กำลังบันทึก..." : "บันทึก"}</button></div>
  </form>;
}
