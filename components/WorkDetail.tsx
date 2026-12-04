"use client";

import { celebratePet } from "@/components/PetCompanion";

import { CalendarDays, Check, Clock, Copy, Flag, Flame, FolderKanban, Layers, Link2, Pencil, StickyNote, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";
import { setLogStatus } from "@/app/actions";
import { diffDays, fmtFull, today } from "@/lib/dates";
import { LOG_STATUS, PRIORITY, workStatusFor, type Cycle, type Log, type WorkCategory } from "@/lib/types";
import { Avatar } from "./Avatar";
import { AttachmentGallery } from "./Attachments";
import { LogProgress } from "./LogProgress";
import { fmtMinutes } from "./items";
import { Subtasks } from "./Subtasks";
import { WorkShareButton } from "./WorkShare";
import { WorkTypeToggle } from "./WorkTypeToggle";
import { Modal, Pill, toast, toastError } from "./ui";

export type WorkPerson = { id: number; name: string; username: string; emoji: string; avatarVer: number };

function OwnerList({ owners, people }: { owners: string; people: WorkPerson[] }) {
  const names = [...new Set(owners.split(/[,;\n]/).map(name => name.trim()).filter(Boolean))];
  if (!names.length) return <span className="text-muted">ไม่ระบุ</span>;
  return <div className="flex flex-wrap gap-1.5">
    {names.map(name => {
      const person = people.find(p => p.name.toLowerCase() === name.toLowerCase() || p.username.toLowerCase() === name.toLowerCase());
      return <span key={name} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-surface-2 py-1 pl-1 pr-2 text-sm font-medium">
        {person ? <Avatar user={person} size={24} /> : <span className="grid size-6 shrink-0 place-items-center rounded-full bg-sunk text-xs font-semibold text-ink">{name[0]?.toUpperCase()}</span>}
        <span className="break-words">{person?.name ?? name}</span>
      </span>;
    })}
  </div>;
}

function InfoRow({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return <div className="flex items-start gap-3 py-3">
    <span className="mt-0.5 shrink-0 text-muted">{icon}</span>
    <div className="min-w-0 flex-1">
      <div className="mb-1 text-xs text-muted">{label}</div>
      <div className="text-sm font-medium text-ink break-words">{children}</div>
    </div>
  </div>;
}

export function Tile({ icon, label, tint, children }: { icon: ReactNode; label: string; tint: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-surface-2 px-3.5 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${tint} 18%, transparent)`, color: tint }}>{icon}</span>
      <div className="min-w-0">
        <div className="text-xs text-muted">{label}</div>
        <div className="text-[.95rem] font-medium break-words text-ink">{children}</div>
      </div>
    </div>
  );
}

/** Read-only view of one piece of general work. Editing happens in WorkDialog, opened from the button here. */
export function WorkDetail({ linkedWith, log, categories, cycles, people = [], kids = [], parent, onOpenLog, onEdit, onClose }: { people?: WorkPerson[]; linkedWith?: string[]; log: Log; categories: WorkCategory[]; cycles: Cycle[]; kids?: Log[]; parent?: Log; onOpenLog?: (l: Log) => void; onEdit: () => void; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const cat = categories.find((c) => c.id === log.categoryId);
  const color = cat?.color ?? "var(--faint)";
  const cycle = cycles.find((c) => c.id === log.cycleId);
  const prio = PRIORITY[log.priority];
  const isUrl = /^https?:\/\//i.test(log.ref.trim());

  const dueDays = log.targetDate ? diffDays(today(), log.targetDate) : null;
  const dueLabel = dueDays == null || log.status === "done" || log.doneDate ? null :
    dueDays < 0 ? `เกินกำหนด ${Math.abs(dueDays)} วัน` : dueDays === 0 ? "ครบกำหนดวันนี้" : `เหลือ ${dueDays} วัน`;
  const changeStatus = (status: string) =>
    start(async () => {
      try {
        await setLogStatus(log.id, status);
        if (status === "done" && log.status !== "done") celebratePet();
        toast("อัปเดตสถานะแล้ว");
        router.refresh();
      } catch (e) {
        toastError(e);
      }
    });
  const copyRef = async () => {
    try {
      await navigator.clipboard.writeText(log.ref);
      toast("คัดลอกแล้ว");
    } catch {
      toast("คัดลอกไม่ได้ ลองเลือกข้อความแล้วกด Ctrl+C", true);
    }
  };

  return (
    <Modal title="รายละเอียดงาน" onClose={onClose} wide="xl">
      <div className="flex flex-col gap-5 px-5 py-5 sm:px-6">
        <header className="rounded-2xl border border-line px-5 py-4" style={{ borderLeft: `4px solid ${color}`, background: `color-mix(in srgb, ${color} 7%, var(--surface))` }}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-sm font-semibold">
              <i className="size-2.5 rounded-full" style={{ background: color }} />
              {cat?.name ?? (log.area || "ไม่ระบุหมวด")}
            </span>
            <Pill map={LOG_STATUS} value={log.status} />
            {prio && <span className="rounded-full px-3 py-1 text-xs font-semibold" style={{ color: "var(--ink)", background: `color-mix(in srgb, ${prio[1]} 22%, var(--surface))`, border: `1px solid ${prio[1]}` }}>{prio[0]}</span>}
          </div>
          {parent && onOpenLog && <button type="button" className="mb-1 text-xs text-accent hover:underline" onClick={() => onOpenLog(parent)}>↳ งานย่อยของ “{parent.title}”</button>}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h3 className="min-w-0 flex-1 basis-72 text-xl sm:text-[1.4rem] leading-snug font-bold break-words">{log.title}</h3>
            <div className="flex flex-wrap items-center gap-2">
              <WorkShareButton id={log.id} rootId={log.parentId} teamId={log.teamId} className="btn" />
              {log.parentId == null && log.projectId == null && <WorkTypeToggle logId={log.id} teamId={log.teamId} />}
              <select className="input !w-auto !py-2 text-sm" aria-label="สถานะงาน" value={log.status} disabled={pending} onChange={e => changeStatus(e.target.value)}>
                {workStatusFor(log.status).map(status => <option key={status} value={status}>{LOG_STATUS[status][0]}</option>)}
              </select>
              <button type="button" className="btn btn-primary" onClick={onEdit}><Pencil size={15} /> แก้ไข</button>
            </div>
          </div>
        </header>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-4">
            <LogProgress log={log} linkedWith={linkedWith} parentOwners={parent?.owners} />

            <section className="rounded-2xl border border-line px-5 py-4">
              <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink"><StickyNote size={16} /> รายละเอียด</h4>
              {log.detail ? <p className="text-[.95rem] leading-relaxed whitespace-pre-wrap break-words">{log.detail}</p> : <p className="text-sm text-muted">ยังไม่มีรายละเอียด กด “แก้ไข” เพื่อเพิ่มได้</p>}
            </section>

            {!log.parentId && onOpenLog && (
              <section className="rounded-2xl border border-line px-5 py-4">
                <h4 className="mb-3 font-semibold text-sm text-ink">งานย่อย</h4>
                <Subtasks parent={log} kids={kids} onOpen={onOpenLog} />
              </section>
            )}

            <AttachmentGallery type="log" ownerId={log.id} />
          </div>

          <aside className="min-w-0 rounded-2xl border border-line px-4 py-4">
            <h4 className="mb-1 text-sm font-semibold text-ink">ข้อมูลงาน</h4>
            <div className="divide-y divide-line">
              <InfoRow icon={<Users size={17} />} label="เจ้าของงาน"><OwnerList owners={log.owners} people={people} /></InfoRow>
              <InfoRow icon={<FolderKanban size={17} />} label="Project">{log.project || <span className="text-muted">ไม่ระบุ</span>}</InfoRow>
              <InfoRow icon={<Layers size={17} />} label="หมวด">{cat?.name ?? (log.area || <span className="text-muted">ไม่ระบุ</span>)}</InfoRow>
              <InfoRow icon={<Flame size={17} />} label="ความสำคัญ">{prio ? prio[0] : <span className="text-muted">ไม่ระบุ</span>}</InfoRow>
              <InfoRow icon={<CalendarDays size={17} />} label="วันที่เริ่ม">{fmtFull(log.date)}</InfoRow>
              <InfoRow icon={<Flag size={17} />} label="Target date">
                {log.targetDate ? <div className="flex flex-wrap items-center gap-2">
                  <span>{fmtFull(log.targetDate)}</span>
                  {dueLabel && <span className={`pill ${dueDays! < 0 ? "pill-bad" : dueDays === 0 ? "pill-warn" : "pill-info"}`}>{dueLabel}</span>}
                </div> : <span className="text-muted">ไม่ระบุ</span>}
              </InfoRow>
              <InfoRow icon={<Check size={17} />} label="Date done">{log.doneDate ? fmtFull(log.doneDate) : <span className="text-muted">ยังไม่เสร็จ</span>}</InfoRow>
              <InfoRow icon={<Clock size={17} />} label="เวลาที่ใช้">{log.minutes ? fmtMinutes(log.minutes) : <span className="text-muted">ไม่ได้บันทึกเวลา</span>}</InfoRow>
              <InfoRow icon={<Layers size={17} />} label="งวดที่เกี่ยวข้อง">{cycle ? cycle.label : <span className="text-muted">ไม่ผูกกับงวด</span>}</InfoRow>
              <InfoRow icon={<Link2 size={17} />} label="อ้างอิง">
                {log.ref ? <div className="flex items-start gap-1.5">
                  {isUrl ? <a href={log.ref.trim()} target="_blank" rel="noreferrer" className="min-w-0 break-all hover:underline">{log.ref}</a> : <span className="min-w-0 break-all font-mono text-xs">{log.ref}</span>}
                  <button type="button" className="btn btn-ghost btn-sm !px-1.5" onClick={copyRef} aria-label="คัดลอกอ้างอิง"><Copy size={14} /></button>
                </div> : <span className="text-muted">ไม่มี</span>}
              </InfoRow>
            </div>
          </aside>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <span className="text-xs text-muted">จดไว้เมื่อ {new Date(log.createdAt).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
          <button type="button" className="btn" onClick={onClose}>ปิด</button>
        </footer>
      </div>
    </Modal>
  );
}
