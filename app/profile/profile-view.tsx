"use client";

import { Camera } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { changePassword, removeAvatar, saveProfile } from "@/app/auth-actions";
import { Avatar } from "@/components/Avatar";
import { AVATAR_EMOJI } from "@/lib/avatar";
import { PageHead, toast, toastError } from "@/components/ui";
import type { User } from "@/lib/auth";

export function ProfileView({ me }: { me: User }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<unknown>, ok?: string, after?: () => void) =>
    start(async () => {
      try {
        await fn();
        if (ok) toast(ok);
        after?.();
        router.refresh();
      } catch (e) {
        toastError(e);
      }
    });

  const [prof, setProf] = useState({ name: me.name, bio: me.bio, emoji: me.emoji });
  const [preview, setPreview] = useState<{ id: number; name: string; emoji: string; avatarVer: number }>(me);
  const fileRef = useRef<HTMLInputElement>(null);
  /** Crops the picked photo to a centred square and shrinks it to 256px in the browser, so uploads stay tiny. */
  async function uploadPhoto(file: File) {
    try {
      const bmp = await createImageBitmap(file);
      const side = Math.min(bmp.width, bmp.height);
      const cv = document.createElement("canvas");
      cv.width = cv.height = 256;
      cv.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 256, 256);
      const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/jpeg", 0.88));
      if (!blob) throw new Error("อ่านรูปไม่ได้");
      const r = await fetch("/api/avatar/" + me.id, { method: "POST", body: blob });
      if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "อัปโหลดรูปไม่สำเร็จ");
      setPreview((p) => ({ ...p, avatarVer: Date.now() }));
      toast("เปลี่ยนรูปโปรไฟล์แล้ว");
      router.refresh();
    } catch (e) {
      toastError(e);
    }
  }
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");

  return (
    <>
      <PageHead title="โปรไฟล์ของฉัน" sub="ชื่อ รูป และรหัสผ่านของคุณ คนอื่นจะเห็นชื่อ รูป และข้อความสั้นๆ ในหน้าทีมและหน้ารวม" />

      {me.mustChange && (
        <p className="mb-4 rounded-xl bg-amber-soft px-4 py-3 text-sm text-ink">รหัสผ่านของคุณเป็นรหัสชั่วคราวที่แอดมินตั้งให้ กรุณาตั้งรหัสใหม่ด้านล่าง</p>
      )}

      <section id="profile" className="panel mb-6">
        <div className="flex flex-col gap-5 sm:flex-row">
          <div className="flex flex-col items-center gap-2 sm:w-40">
            <Avatar user={{ ...preview, emoji: prof.emoji, name: prof.name }} size={112} />
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadPhoto(f); }} />
            <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()}><Camera size={14} />เลือกรูป</button>
            {preview.avatarVer > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => run(removeAvatar, "ลบรูปแล้ว", () => setPreview((p) => ({ ...p, avatarVer: 0 })))}>ลบรูป</button>
            )}
          </div>
          <form
            className="flex min-w-0 flex-1 flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => saveProfile(prof), "บันทึกโปรไฟล์แล้ว");
            }}
          >
            <label className="text-sm font-medium text-ink">ชื่อที่แสดง<input className="input mt-1" value={prof.name} maxLength={80} onChange={(e) => setProf({ ...prof, name: e.target.value })} required /></label>
            <label className="text-sm font-medium text-ink">ข้อความสั้นๆ ของฉัน<input className="input mt-1" value={prof.bio} maxLength={140} placeholder="เช่น วันนี้ขอกาแฟก่อนนะ ☕" onChange={(e) => setProf({ ...prof, bio: e.target.value })} /></label>
            <div>
              <div className="mb-1.5 text-sm font-medium text-ink">ตัวการ์ตูนแทนรูป <span className="font-normal text-muted">(แสดงเมื่อไม่มีรูป)</span></div>
              <div className="flex flex-wrap gap-1.5">
                {AVATAR_EMOJI.map((em) => (
                  <button key={em} type="button" aria-pressed={prof.emoji === em} aria-label={"ใช้ " + em} onClick={() => setProf({ ...prof, emoji: prof.emoji === em ? "" : em })}
                    className={"flex size-10 items-center justify-center rounded-full text-xl transition " + (prof.emoji === em ? "bg-surface-2 ring-2 ring-[var(--brand)]" : "hover:bg-surface-2")}>{em}</button>
                ))}
              </div>
            </div>
            <button type="submit" className="btn btn-primary self-start" disabled={pending}>บันทึกโปรไฟล์</button>
          </form>
        </div>
      </section>

      <section id="password" className="panel max-w-xl">
        <h3 className="mb-3 text-lg font-bold">เปลี่ยนรหัสผ่าน</h3>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => changePassword(oldPw, newPw), "เปลี่ยนรหัสผ่านแล้ว", () => { setOldPw(""); setNewPw(""); });
          }}
        >
          <input className="input" type="password" placeholder="รหัสผ่านเดิม" value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoComplete="current-password" required />
          <input className="input" type="password" placeholder="รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" required />
          <button type="submit" className="btn btn-primary self-start" disabled={pending}>เปลี่ยนรหัสผ่าน</button>
        </form>
      </section>
    </>
  );
}
