"use client";

import { Camera, Eye, KeyRound, Pencil, Plus, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { addTeam, addUser, changePassword, deleteUser, editTeam, removeAvatar, removeTeam, saveTeamMembers, resetPassword, saveProfile, stopViewing, viewUser } from "@/app/auth-actions";
import { Avatar } from "@/components/Avatar";
import { AVATAR_EMOJI } from "@/lib/avatar";
import { PageHead, toast, toastError } from "@/components/ui";
import type { Team, User } from "@/lib/auth";

type Person = User & { today: number; openTopics: number; cycle: string; teamIds: number[] };

export function TeamView({ me, viewingId, people, teams }: { me: User; viewingId: number | null; people: Person[]; teams: Team[] }) {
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
  const [filter, setFilter] = useState<number | "none" | null>(null); // which team's people are shown
  const [nt, setNt] = useState({ name: "", emoji: "" });
  const shown = people.filter((p) => filter == null || (filter === "none" ? p.teamIds.length === 0 : p.teamIds.includes(filter)));
  const toggleMember = (t: Team, uid: number) => run(() => saveTeamMembers(t.id, t.memberIds.includes(uid) ? t.memberIds.filter((x) => x !== uid) : [...t.memberIds, uid]));
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [nu, setNu] = useState({ username: "", name: "", password: "", isAdmin: false });

  return (
    <>
      <PageHead title="ทีม" sub="ทุกคนมีงานและแม่แบบงวดของตัวเอง ดูงานของคนอื่นได้ แต่แก้ไม่ได้" />

      {me.mustChange && (
        <p className="mb-4 rounded-xl bg-amber-soft px-4 py-3 text-sm text-ink">รหัสผ่านของคุณเป็นรหัสชั่วคราวที่แอดมินตั้งให้ กรุณาตั้งรหัสใหม่ด้านล่าง</p>
      )}

      <section id="profile" className="panel mb-6">
        <h3 className="mb-3 text-lg font-bold">โปรไฟล์ของฉัน</h3>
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

      {(teams.length > 0 || me.isAdmin) && (
        <div className="seg mb-3 flex-wrap" role="tablist" aria-label="กรองตามทีม">
          <button type="button" role="tab" aria-pressed={filter == null} aria-selected={filter == null} onClick={() => setFilter(null)}>ทุกคน<span className="ml-1.5 font-mono text-xs opacity-70">{people.length}</span></button>
          {teams.map((t) => (
            <button key={t.id} type="button" role="tab" aria-pressed={filter === t.id} aria-selected={filter === t.id} onClick={() => setFilter(t.id)}>{t.emoji} {t.name}<span className="ml-1.5 font-mono text-xs opacity-70">{t.memberIds.length}</span></button>
          ))}
          {teams.length > 0 && people.some((p) => p.teamIds.length === 0) && (
            <button type="button" role="tab" aria-pressed={filter === "none"} aria-selected={filter === "none"} onClick={() => setFilter("none")}>ยังไม่มีทีม</button>
          )}
        </div>
      )}

      <section className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.length === 0 && <p className="panel text-sm text-muted sm:col-span-2 xl:col-span-3">ยังไม่มีใครในกลุ่มนี้</p>}
        {shown.map((p) => {
          const mine = p.id === me.id;
          const watching = p.id === viewingId;
          return (
            <article key={p.id} className="panel flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <Avatar user={p} size={52} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="break-words font-bold text-ink">{p.name}</h3>
                    {mine && <span className="pill pill-brand">คุณ</span>}
                    {p.isAdmin && <span className="chip inline-flex items-center gap-1"><ShieldCheck size={12} />แอดมิน</span>}
                  </div>
                  <p className="font-mono text-xs text-muted">@{p.username}</p>
                  {p.bio && <p className="mt-1 break-words text-sm text-muted">{p.bio}</p>}
                  {p.teamIds.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {p.teamIds.map((id) => teams.find((t) => t.id === id)).filter((t): t is Team => !!t).map((t) => <span key={t.id} className="chip">{t.emoji} {t.name}</span>)}
                    </div>
                  )}
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-xl bg-surface-2 px-3 py-2"><dt className="text-xs text-muted">งานวันนี้</dt><dd className="font-mono text-lg font-semibold text-ink">{p.today}</dd></div>
                <div className="rounded-xl bg-surface-2 px-3 py-2"><dt className="text-xs text-muted">หัวข้อค้าง</dt><dd className="font-mono text-lg font-semibold text-ink">{p.openTopics}</dd></div>
              </dl>
              <p className="min-h-5 text-sm text-muted">{p.cycle ? `งวดล่าสุด: ${p.cycle}` : "ยังไม่มีงวดงาน"}</p>
              <div className="mt-auto flex flex-wrap gap-2">
                {mine ? (
                  watching || viewingId != null ? (
                    <button type="button" className="btn btn-sm" disabled={pending} onClick={() => run(stopViewing, undefined, () => router.push("/"))}>กลับไปงานของฉัน</button>
                  ) : (
                    <button type="button" className="btn btn-sm" onClick={() => router.push("/")}>ไปที่งานของฉัน</button>
                  )
                ) : (
                  <button type="button" className="btn btn-primary btn-sm" disabled={pending} onClick={() => run(() => viewUser(p.id), undefined, () => router.push("/"))}>
                    <Eye size={14} />{watching ? "กำลังดูอยู่" : "ดูงาน"}
                  </button>
                )}
                {me.isAdmin && !mine && (
                  <>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={pending}
                      onClick={() => {
                        const pw = window.prompt(`ตั้งรหัสผ่านชั่วคราวใหม่ให้ ${p.name} (อย่างน้อย 8 ตัว)`);
                        if (pw) run(() => resetPassword(p.id, pw), "ตั้งรหัสผ่านใหม่แล้ว เขาจะถูกให้เปลี่ยนรหัสตอนเข้าครั้งหน้า");
                      }}
                    >
                      <KeyRound size={14} />รีเซ็ตรหัส
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={"ลบบัญชี " + p.name}
                      disabled={pending}
                      onClick={() => {
                        if (window.confirm(`ลบบัญชี “${p.name}”? เข้าระบบไม่ได้อีก (ไฟล์งานถูกเก็บไว้ในโฟลเดอร์ data/removed-users)`)) run(() => deleteUser(p.id), "ลบบัญชีแล้ว");
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {me.isAdmin && (
        <section id="teams" className="panel mb-6">
          <h3 className="mb-1 flex items-center gap-2 text-lg font-bold"><Users size={18} />จัดการทีม</h3>
          <p className="mb-4 text-sm text-muted">สร้างทีม แล้วกดชื่อคนเพื่อเพิ่มหรือเอาออกจากทีม คนหนึ่งอยู่ได้หลายทีม (ทีมใช้จัดกลุ่มเท่านั้น ทุกคนยังดูงานของกันได้เหมือนเดิม)</p>
          <div className="flex flex-col gap-4">
            {teams.map((t) => (
              <div key={t.id} className="rounded-2xl border border-line px-4 py-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <b className="min-w-0 break-words">{t.emoji} {t.name}</b>
                  <span className="font-mono text-xs text-muted">{t.memberIds.length} คน</span>
                  <span className="ml-auto flex gap-1">
                    <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => {
                      const name = window.prompt("ชื่อทีม", t.name);
                      if (name == null) return;
                      const emoji = window.prompt("อีโมจิประจำทีม (เว้นว่างได้)", t.emoji) ?? t.emoji;
                      run(() => editTeam(t.id, name, emoji), "แก้ชื่อทีมแล้ว");
                    }}><Pencil size={14} />แก้ชื่อ</button>
                    <button type="button" className="btn btn-ghost btn-sm" aria-label={"ลบทีม " + t.name} disabled={pending} onClick={() => { if (window.confirm(`ลบทีม “${t.name}”? สมาชิกไม่ถูกลบ แค่ไม่อยู่ทีมนี้แล้ว`)) run(() => removeTeam(t.id), "ลบทีมแล้ว"); }}><Trash2 size={14} /></button>
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {people.map((p) => {
                    const on = t.memberIds.includes(p.id);
                    return (
                      <button key={p.id} type="button" aria-pressed={on} disabled={pending} onClick={() => toggleMember(t, p.id)}
                        className={"inline-flex items-center gap-1.5 rounded-full border py-1 pr-3 pl-1 text-sm transition " + (on ? "border-brand bg-accent-soft font-semibold text-ink" : "border-line text-muted hover:bg-surface-2")}>
                        <Avatar user={p} size={22} />{p.name}{on && " ✓"}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(() => addTeam(nt.name, nt.emoji, []), "สร้างทีมแล้ว", () => setNt({ name: "", emoji: "" })); }}>
              <label className="min-w-40 flex-1 text-sm font-medium text-ink">ชื่อทีมใหม่<input className="input mt-1" value={nt.name} maxLength={60} placeholder="เช่น ทีมตรวจสอบ" onChange={(e) => setNt({ ...nt, name: e.target.value })} required /></label>
              <label className="w-24 text-sm font-medium text-ink">อีโมจิ<input className="input mt-1" value={nt.emoji} maxLength={8} placeholder="🌿" onChange={(e) => setNt({ ...nt, emoji: e.target.value })} /></label>
              <button type="submit" className="btn btn-primary" disabled={pending}><Plus size={15} />สร้างทีม</button>
            </form>
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section id="password" className="panel">
          <h3 className="mb-3 text-lg font-bold">เปลี่ยนรหัสผ่านของฉัน</h3>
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

        {me.isAdmin && (
          <section className="panel">
            <h3 className="mb-1 text-lg font-bold">สร้างบัญชีให้คนอื่น</h3>
            <p className="mb-3 text-sm text-muted">ตั้งรหัสชั่วคราวให้ เขาจะถูกให้เปลี่ยนรหัสตอนเข้าครั้งแรก คนใหม่จะได้แม่แบบงวดชุดเดียวกับที่เริ่มต้น</p>
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => addUser(nu), "สร้างบัญชีแล้ว", () => setNu({ username: "", name: "", password: "", isAdmin: false }));
              }}
            >
              <input className="input" placeholder="ชื่อผู้ใช้ (a-z 0-9 . _ -)" value={nu.username} onChange={(e) => setNu({ ...nu, username: e.target.value })} autoComplete="off" required />
              <input className="input" placeholder="ชื่อที่แสดง" value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} autoComplete="off" />
              <input className="input" type="text" placeholder="รหัสผ่านชั่วคราว (อย่างน้อย 8 ตัว)" value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} autoComplete="off" required />
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={nu.isAdmin} onChange={(e) => setNu({ ...nu, isAdmin: e.target.checked })} />
                ให้เป็นแอดมิน (สร้างบัญชี/รีเซ็ตรหัสได้)
              </label>
              <button type="submit" className="btn btn-primary self-start" disabled={pending}><UserPlus size={15} />สร้างบัญชี</button>
            </form>
          </section>
        )}
      </div>
    </>
  );
}
