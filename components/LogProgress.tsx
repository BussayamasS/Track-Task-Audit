"use client";

import { MessageSquare, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addLogUpdate, deleteLogUpdate, editLogUpdate } from "@/app/actions";
import { fmtShort, today } from "@/lib/dates";
import type { Log } from "@/lib/types";
import { MentionInput, MentionText } from "./MentionInput";
import { toast, toastError } from "./ui";

/** Dated progress lines of one piece of work, newest first, with a quick form to add the next one. */
export function LogProgress({ log, linkedWith, parentOwners }: { log: Log; linkedWith?: string[]; parentOwners?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [at, setAt] = useState(today());
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<{ id: number; at: string; text: string } | null>(null);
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

  return (
    <section className="rounded-2xl border border-line px-5 py-4">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h4 className="flex items-center gap-2 text-base font-semibold text-ink"><MessageSquare size={18} /> ความคืบหน้า</h4>
        <span className="rounded-full bg-sunk px-2 py-0.5 font-mono text-xs font-semibold text-ink">{log.updates.length}</span>
        {linkedWith && linkedWith.length > 0 && <span className="ml-auto text-xs text-muted" title="ความคืบหน้า สถานะ เป้าหมายและวันเสร็จ อัปเดตตามกันทุกคน">ซิงก์กับ {linkedWith.join(", ")}</span>}
      </div>
      <form className="mb-4 rounded-xl border border-line bg-surface-2/60 p-3" onSubmit={(e) => { e.preventDefault(); run(() => addLogUpdate(log.id, at, text), "เพิ่มความคืบหน้าแล้ว", () => setText("")); }}>
        <MentionInput teamId={log.teamId} allowedOwners={log.owners || parentOwners || ""} className="input !min-h-[84px]" maxLength={2000} rows={3} value={text} onValueChange={setText} placeholder="วันนี้ทำอะไรไปบ้าง หรือมีสิ่งที่ต้องติดตาม?" aria-label="ความคืบหน้า" />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <label className="flex flex-wrap items-center gap-2 text-xs text-muted">วันที่อัปเดต
            <input className="input !w-auto !py-1.5" type="date" value={at} onChange={(e) => setAt(e.target.value)} aria-label="วันที่ของความคืบหน้า" required />
          </label>
          <button type="submit" className="btn btn-primary" disabled={pending || !text.trim()}><Plus size={15} /> เพิ่มความคืบหน้า</button>
        </div>
      </form>
      {log.updates.length === 0 ? (
        <p className="text-sm text-muted">ยังไม่มีความคืบหน้า จดไว้ทีละวัน แล้วจะเห็นเป็นไทม์ไลน์ของงานนี้</p>
      ) : (
        <ol className="relative flex flex-col gap-3 border-l border-line-2 pl-4">
          {log.updates.map((u, index) => (
            <li key={u.id} className="group relative">
              <i className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-surface" style={{ background: "var(--brand)" }} />
              {editing?.id === u.id ? (
                <form className="flex flex-wrap items-start gap-2" onSubmit={(e) => { e.preventDefault(); run(() => editLogUpdate(u.id, editing.at, editing.text), "แก้แล้ว", () => setEditing(null)); }}>
                  <input className="input !w-auto" type="date" value={editing.at} onChange={(e) => setEditing({ ...editing, at: e.target.value })} required />
                  <MentionInput teamId={log.teamId} allowedOwners={log.owners || parentOwners || ""} wrapperClassName="flex-1 basis-56" className="input" maxLength={2000} rows={2} value={editing.text} onValueChange={text => setEditing({ ...editing, text })} autoFocus />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={pending || !editing.text.trim()}>บันทึก</button>
                  <button type="button" className="btn btn-sm" onClick={() => setEditing(null)}>ยกเลิก</button>
                </form>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-ink">{fmtShort(u.at)}</span>
                    {index === 0 && <span className="pill pill-info">ล่าสุด</span>}
                    <span className="ml-auto flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <button type="button" className="btn btn-ghost btn-sm !px-1.5" aria-label="แก้ความคืบหน้า" onClick={() => setEditing({ id: u.id, at: u.at, text: u.text })}><Pencil size={13} /></button>
                      <button type="button" className="btn btn-ghost btn-sm !px-1.5" aria-label="ลบความคืบหน้า" disabled={pending} onClick={() => { if (window.confirm("ลบความคืบหน้านี้?")) run(() => deleteLogUpdate(u.id), "ลบแล้ว"); }}><Trash2 size={13} /></button>
                    </span>
                  </div>
                  <p className="text-[.92rem] leading-relaxed whitespace-pre-wrap break-words"><MentionText text={u.text} /></p>
                </>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
