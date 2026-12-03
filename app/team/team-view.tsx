"use client";

import { Eye, KeyRound, Plus, ShieldCheck, Trash2, UserPlus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addTeam, addUser, deleteUser, editTeam, removeTeam, saveTeamMembers, resetPassword } from "@/app/auth-actions";
import { Avatar } from "@/components/Avatar";
import { PageHead, toast, toastError } from "@/components/ui";
import type { Team, User } from "@/lib/auth";

type Person = User & { teamIds: number[] };
type Tab = "teams" | "people" | "manage";

export function TeamView({ me, people, teams }: { me: User; people: Person[]; teams: Team[] }) {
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
  const [tab, setTab] = useState<Tab>(teams.length > 0 ? "teams" : "people");
  const [nt, setNt] = useState({ name: "", emoji: "" });
  const [nu, setNu] = useState({ username: "", name: "", password: "", isAdmin: false });
  const byId = new Map(people.map((p) => [p.id, p]));
  const noTeam = people.filter((p) => p.teamIds.length === 0);

  const viewBtn = (p: Person) => (
    <button type="button" className="btn btn-sm" onClick={() => router.push(`/board?tab=progress&person=${p.id}`)}>
      <Eye size={14} /> ดูงานในหน้ารวม
    </button>
  );

  const personRow = (p: Person) => (
    <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5">
      <Avatar user={p} size={40} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="break-words font-semibold text-ink">{p.name}</span>
          {p.id === me.id && <span className="pill pill-brand">คุณ</span>}
          {p.isAdmin && <span className="chip inline-flex items-center gap-1"><ShieldCheck size={12} />แอดมิน</span>}
        </div>
        <p className="text-xs text-muted">{p.bio || `@${p.username}`}</p>
      </div>
      {viewBtn(p)}
    </li>
  );

  const tabs: [Tab, string, number | null][] = [["teams", "ทีม", teams.length], ["people", "ทุกคน", people.length], ...(me.isAdmin ? ([["manage", "จัดการ (แอดมิน)", null]] as [Tab, string, number | null][]) : [])];

  return (
    <>
      <PageHead title="ทีม" sub="ดูสมาชิกและจัดการทีม งานของทุกคนติดตามและแก้ไขได้จากหน้ารวม" />

      <div className="seg mb-4 flex-wrap" role="tablist" aria-label="ส่วนของหน้าทีม">
        {tabs.map(([k, label, n]) => (
          <button key={k} type="button" role="tab" aria-pressed={tab === k} aria-selected={tab === k} onClick={() => setTab(k)}>
            {label}{n != null && <span className="ml-1.5 font-mono text-xs opacity-70">{n}</span>}
          </button>
        ))}
      </div>

      {tab === "teams" && (
        <section className="grid gap-3 lg:grid-cols-2">
          {teams.length === 0 && (
            <p className="panel text-sm text-muted lg:col-span-2">
              ยังไม่มีทีม {me.isAdmin ? <>กดแท็บ <b>จัดการ (แอดมิน)</b> เพื่อสร้างทีมแรก</> : "ให้แอดมินสร้างทีมและเพิ่มคุณเข้าทีม"}
            </p>
          )}
          {teams.map((t) => {
            const members = t.memberIds.map((id) => byId.get(id)).filter((p): p is Person => !!p);
            const mineTeam = t.memberIds.includes(me.id);
            return (
              <article key={t.id} className="panel">
                <h3 className="flex flex-wrap items-center gap-2 text-lg font-bold">
                  <span>{t.emoji} {t.name}</span>
                  <span className="font-mono text-xs font-normal text-muted">{members.length} คน</span>
                  {mineTeam && <span className="pill pill-brand">ทีมของคุณ</span>}
                </h3>
                {members.length === 0 ? <p className="mt-2 text-sm text-muted">ยังไม่มีสมาชิก</p> : <ul className="mt-1 divide-y divide-line">{members.map(personRow)}</ul>}
              </article>
            );
          })}
          {teams.length > 0 && noTeam.length > 0 && (
            <article className="panel">
              <h3 className="flex items-center gap-2 text-lg font-bold">ยังไม่มีทีม <span className="font-mono text-xs font-normal text-muted">{noTeam.length} คน</span></h3>
              <ul className="mt-1 divide-y divide-line">{noTeam.map(personRow)}</ul>
            </article>
          )}
        </section>
      )}

      {tab === "people" && (
        <section className="panel">
          <ul className="divide-y divide-line">{people.map(personRow)}</ul>
        </section>
      )}

      {tab === "manage" && me.isAdmin && (
        <div className="flex flex-col gap-6">
          <section className="panel">
            <h3 className="mb-1 text-lg font-bold">ทีม</h3>
            <p className="mb-4 text-sm text-muted">แต่ละทีมมีรายชื่อสมาชิกด้านล่าง กด ✕ เพื่อเอาออกจากทีม หรือเลือกชื่อจากช่อง “เพิ่มคนเข้าทีม” คนหนึ่งอยู่ได้หลายทีม ทีมใช้จัดกลุ่มและให้คนในทีมเดียวกันทำงวดร่วมกันได้</p>
            <div className="flex flex-col gap-3">
              {teams.map((t) => (
                <TeamEditor key={t.id} team={t} people={people} pending={pending}
                  onRename={(name, emoji) => run(() => editTeam(t.id, name, emoji), "บันทึกชื่อทีมแล้ว")}
                  onMembers={(ids) => run(() => saveTeamMembers(t.id, ids))}
                  onDelete={() => { if (window.confirm(`ลบทีม “${t.name}”? สมาชิกไม่ถูกลบ แค่ไม่อยู่ทีมนี้แล้ว`)) run(() => removeTeam(t.id), "ลบทีมแล้ว"); }} />
              ))}
              <form className="flex flex-wrap items-end gap-2 rounded-2xl border border-dashed border-line-2 px-4 py-3" onSubmit={(e) => { e.preventDefault(); run(() => addTeam(nt.name, nt.emoji, []), "สร้างทีมแล้ว", () => setNt({ name: "", emoji: "" })); }}>
                <label className="min-w-40 flex-1 text-sm font-medium text-ink">สร้างทีมใหม่<input className="input mt-1" value={nt.name} maxLength={60} placeholder="ชื่อทีม เช่น ทีมตรวจสอบ" onChange={(e) => setNt({ ...nt, name: e.target.value })} required /></label>
                <label className="w-24 text-sm font-medium text-ink">อีโมจิ<input className="input mt-1" value={nt.emoji} maxLength={8} placeholder="🌿" onChange={(e) => setNt({ ...nt, emoji: e.target.value })} /></label>
                <button type="submit" className="btn btn-primary" disabled={pending}><Plus size={15} />สร้างทีม</button>
              </form>
            </div>
          </section>

          <section className="panel">
            <h3 className="mb-3 text-lg font-bold">บัญชีผู้ใช้</h3>
            <ul className="mb-5 divide-y divide-line">
              {people.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <Avatar user={p} size={36} />
                  <div className="min-w-0 flex-1">
                    <span className="break-words font-semibold text-ink">{p.name}</span>
                    <span className="ml-2 font-mono text-xs text-muted">@{p.username}</span>
                    {p.isAdmin && <span className="chip ml-2 inline-flex items-center gap-1"><ShieldCheck size={12} />แอดมิน</span>}
                  </div>
                  {p.id !== me.id && (
                    <>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => {
                        const pw = window.prompt(`ตั้งรหัสผ่านชั่วคราวใหม่ให้ ${p.name} (อย่างน้อย 8 ตัว)`);
                        if (pw) run(() => resetPassword(p.id, pw), "ตั้งรหัสผ่านใหม่แล้ว เขาจะถูกให้เปลี่ยนรหัสตอนเข้าครั้งหน้า");
                      }}><KeyRound size={14} />รีเซ็ตรหัส</button>
                      <button type="button" className="btn btn-ghost btn-sm" aria-label={"ลบบัญชี " + p.name} disabled={pending} onClick={() => {
                        if (window.confirm(`ลบบัญชี “${p.name}”? เข้าระบบไม่ได้อีก (ไฟล์งานถูกเก็บไว้ในโฟลเดอร์ data/removed-users)`)) run(() => deleteUser(p.id), "ลบบัญชีแล้ว");
                      }}><Trash2 size={14} /></button>
                    </>
                  )}
                </li>
              ))}
            </ul>
            <h4 className="mb-1 font-bold">สร้างบัญชีให้คนอื่น</h4>
            <p className="mb-3 text-sm text-muted">ตั้งรหัสชั่วคราวให้ เขาจะถูกให้เปลี่ยนรหัสตอนเข้าครั้งแรก คนใหม่จะได้แม่แบบงวดชุดเดียวกับที่เริ่มต้น</p>
            <form className="flex max-w-xl flex-col gap-3" onSubmit={(e) => { e.preventDefault(); run(() => addUser(nu), "สร้างบัญชีแล้ว", () => setNu({ username: "", name: "", password: "", isAdmin: false })); }}>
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
        </div>
      )}
    </>
  );
}

/** One team in the admin tab: rename, members as removable chips, a picker to add people, delete. */
function TeamEditor({ team, people, pending, onRename, onMembers, onDelete }: {
  team: Team; people: Person[]; pending: boolean;
  onRename: (name: string, emoji: string) => void; onMembers: (ids: number[]) => void; onDelete: () => void;
}) {
  const [name, setName] = useState(team.name);
  const [emoji, setEmoji] = useState(team.emoji);
  const members = people.filter((p) => team.memberIds.includes(p.id));
  const others = people.filter((p) => !team.memberIds.includes(p.id));
  const changed = name.trim() !== team.name || emoji !== team.emoji;
  return (
    <div className="rounded-2xl border border-line px-4 py-3">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input className="input w-16 text-center" value={emoji} maxLength={8} placeholder="🌿" aria-label="อีโมจิทีม" onChange={(e) => setEmoji(e.target.value)} />
        <input className="input min-w-40 flex-1" value={name} maxLength={60} aria-label="ชื่อทีม" onChange={(e) => setName(e.target.value)} />
        {changed && <button type="button" className="btn btn-primary btn-sm" disabled={pending || !name.trim()} onClick={() => onRename(name, emoji)}>บันทึกชื่อ</button>}
        <button type="button" className="btn btn-ghost btn-sm" aria-label={"ลบทีม " + team.name} disabled={pending} onClick={onDelete}><Trash2 size={14} />ลบทีม</button>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {members.length === 0 && <span className="text-sm text-muted">ยังไม่มีสมาชิก</span>}
        {members.map((p) => (
          <span key={p.id} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 py-1 pr-1.5 pl-1 text-sm text-ink">
            <Avatar user={p} size={22} />{p.name}
            <button type="button" className="rounded-full p-0.5 text-muted hover:bg-surface hover:text-ink" aria-label={`เอา ${p.name} ออกจากทีม`} disabled={pending} onClick={() => onMembers(team.memberIds.filter((x) => x !== p.id))}><X size={13} /></button>
          </span>
        ))}
      </div>
      {others.length > 0 && (
        <select className="input max-w-xs" value="" disabled={pending} aria-label="เพิ่มคนเข้าทีม" onChange={(e) => { const id = Number(e.target.value); if (id) onMembers([...team.memberIds, id]); }}>
          <option value="">+ เพิ่มคนเข้าทีม…</option>
          {others.map((p) => <option key={p.id} value={p.id}>{p.name} (@{p.username})</option>)}
        </select>
      )}
    </div>
  );
}
