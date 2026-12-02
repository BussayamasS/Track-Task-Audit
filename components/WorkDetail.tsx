"use client";

import { CalendarDays, Check, Clock, Copy, Layers, Link2, Pencil, StickyNote } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";
import { setLogStatus } from "@/app/actions";
import { fmtLong } from "@/lib/dates";
import { LOG_STATUS, type Cycle, type Log, type WorkCategory } from "@/lib/types";
import { AttachmentGallery } from "./Attachments";
import { fmtMinutes } from "./items";
import { Subtasks } from "./Subtasks";
import { Modal, Pill, toast, toastError } from "./ui";

const MOOD: Record<string, string> = {
  done: "เสร็จเรียบร้อยแล้ว เก่งมาก",
  wip: "กำลังทำอยู่ ค่อยๆ ไปทีละอย่าง",
  blocked: "ติดอยู่นิดหน่อย ลองดูว่ารอใครอยู่",
};

function Tile({ icon, label, tint, children }: { icon: ReactNode; label: string; tint: string; children: ReactNode }) {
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
export function WorkDetail({ log, categories, cycles, kids = [], parent, onOpenLog, onEdit, onClose }: { log: Log; categories: WorkCategory[]; cycles: Cycle[]; kids?: Log[]; parent?: Log; onOpenLog?: (l: Log) => void; onEdit: () => void; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const cat = categories.find((c) => c.id === log.categoryId);
  const color = cat?.color ?? "var(--faint)";
  const cycle = cycles.find((c) => c.id === log.cycleId);
  const isUrl = /^https?:\/\//i.test(log.ref.trim());

  const markDone = () =>
    start(async () => {
      try {
        await setLogStatus(log.id, "done");
        toast("ทำเสร็จแล้ว");
        router.refresh();
        onClose();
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
    <Modal title="รายละเอียดงาน" onClose={onClose}>
      <div className="flex flex-col gap-4 px-5 py-5">
        <div className="rounded-3xl px-5 py-4" style={{ background: `color-mix(in srgb, ${color} 14%, var(--surface))`, border: `1px solid color-mix(in srgb, ${color} 30%, transparent)` }}>
          <div className="mb-2.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-sm font-semibold">
              <i className="size-2.5 rounded-full" style={{ background: color }} />
              {cat?.name ?? (log.area || "ไม่ระบุหมวด")}
            </span>
            <Pill map={LOG_STATUS} value={log.status} />
          </div>
          {parent && onOpenLog && <button type="button" className="mb-1 text-xs text-accent hover:underline" onClick={() => onOpenLog(parent)}>↳ งานย่อยของ “{parent.title}”</button>}
          <h3 className="text-xl leading-snug font-bold break-words">{log.title}</h3>
          <p className="mt-1 text-sm text-muted">{MOOD[log.status] ?? ""}</p>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <Tile icon={<CalendarDays size={18} />} label="วันที่" tint="var(--brand)">{fmtLong(log.date)}</Tile>
          <Tile icon={<Clock size={18} />} label="เวลาที่ใช้" tint="var(--info)">
            {log.minutes ? fmtMinutes(log.minutes) : <span className="font-normal text-muted">ไม่ได้บันทึกเวลา</span>}
          </Tile>
          <Tile icon={<Layers size={18} />} label="งวดที่เกี่ยวข้อง" tint="var(--amber)">
            {cycle ? cycle.label : <span className="font-normal text-muted">ไม่ผูกกับงวด</span>}
          </Tile>
          <Tile icon={<Link2 size={18} />} label="อ้างอิง" tint="var(--ok)">
            {log.ref ? (
              <span className="flex items-center gap-1.5">
                {isUrl ? <a href={log.ref.trim()} target="_blank" rel="noreferrer" className="min-w-0 break-all">{log.ref}</a> : <span className="min-w-0 break-all font-mono text-sm">{log.ref}</span>}
                <button type="button" className="btn btn-ghost btn-sm !px-1.5" onClick={copyRef} aria-label="คัดลอกอ้างอิง"><Copy size={14} /></button>
              </span>
            ) : (
              <span className="font-normal text-muted">ไม่มี</span>
            )}
          </Tile>
        </div>

        <div className="rounded-2xl border border-dashed border-line-2 px-4 py-3">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted"><StickyNote size={14} /> รายละเอียด</div>
          {log.detail ? <p className="text-[.95rem] leading-relaxed whitespace-pre-wrap">{log.detail}</p> : <p className="text-sm text-muted">ยังไม่มีรายละเอียด กด “แก้ไข” เพื่อเพิ่มได้</p>}
        </div>

        {!log.parentId && onOpenLog && (
          <div className="rounded-2xl border border-line px-4 py-3">
            <div className="mb-1 text-xs font-semibold text-muted">งานย่อย</div>
            <Subtasks parent={log} kids={kids} onOpen={onOpenLog} />
          </div>
        )}

        <AttachmentGallery type="log" ownerId={log.id} />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <span className="text-xs text-muted">
            จดไว้เมื่อ {new Date(log.createdAt).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
          </span>
          <div className="flex flex-wrap gap-2">
            {log.status !== "done" && (
              <button type="button" className="btn" onClick={markDone} disabled={pending}><Check size={16} /> ทำเสร็จแล้ว</button>
            )}
            <button type="button" className="btn" onClick={onClose}>ปิด</button>
            <button type="button" className="btn btn-primary" onClick={onEdit}><Pencil size={15} /> แก้ไข</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
