"use client";

import { Route } from "lucide-react";
import { useState } from "react";
import { login, setupAdmin } from "@/app/auth-actions";

export function LoginForm({ setup }: { setup: boolean }) {
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (setup) {
        await setupAdmin({ username, name, password });
        window.location.href = "/";
      } else {
        const r = await login(username, password);
        window.location.href = r.mustChange ? "/profile#password" : "/"; // full load so the page starts from the new session
      }
    } catch (err) {
      setError(err instanceof Error && err.message.length < 200 ? err.message : "เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง");
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <form onSubmit={submit} className="panel w-full max-w-sm">
        <div className="mb-5 flex items-center gap-3">
          <div className="brand-mark flex size-10 shrink-0 items-center justify-center rounded-xl"><Route size={20} /></div>
          <div className="leading-tight">
            <h1 className="flex items-center gap-1.5 text-xl font-bold text-ink">Track Task {process.env.NODE_ENV === "development" && <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[11px] font-semibold text-amber">UAT</span>}</h1>
            <p className="mt-0.5 text-sm text-muted">{setup ? "ตั้งค่าครั้งแรก: สร้างบัญชีแอดมิน" : "เข้าสู่ระบบ"}</p>
          </div>
        </div>
        {setup && (
          <p className="mb-4 rounded-xl bg-surface-2 px-3 py-2 text-sm leading-relaxed text-muted">
            คนแรกที่สร้างบัญชีจะเป็นแอดมิน และข้อมูลที่บันทึกไว้เดิมทั้งหมดจะเป็นของบัญชีนี้ จากนั้นสร้างบัญชีให้คนอื่นได้ที่หน้า “ทีม”
          </p>
        )}
        <label className="mb-3 block text-sm font-medium text-ink">
          ชื่อผู้ใช้
          <input className="input mt-1" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus required />
        </label>
        {setup && (
          <label className="mb-3 block text-sm font-medium text-ink">
            ชื่อที่แสดง
            <input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น จเกจ" />
          </label>
        )}
        <label className="mb-4 block text-sm font-medium text-ink">
          รหัสผ่าน{setup && <span className="ml-1 font-normal text-muted">(อย่างน้อย 8 ตัว)</span>}
          <input className="input mt-1" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={setup ? "new-password" : "current-password"} required />
        </label>
        {error && <p role="alert" className="mb-3 text-sm text-bad">{error}</p>}
        <button type="submit" className="btn btn-primary w-full" disabled={busy}>{busy ? "กำลังดำเนินการ…" : setup ? "สร้างบัญชีแอดมิน" : "เข้าสู่ระบบ"}</button>
        {!setup && <p className="mt-4 text-center text-xs text-muted">ยังไม่มีบัญชี? ให้แอดมินสร้างให้</p>}
      </form>
    </main>
  );
}
