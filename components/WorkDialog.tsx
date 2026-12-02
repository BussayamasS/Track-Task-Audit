"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteLog, saveCategory, saveWork } from "@/app/actions";
import { today } from "@/lib/dates";
import { PROJECT_COLORS, type Cycle, type Log, type WorkCategory } from "@/lib/types";
import { AttachmentField } from "./Attachments";
import { uploadImages } from "@/lib/attach-client";
import { Field, FormFoot, Modal, Row, toast, toastError } from "./ui";

const STATUSES: [string, string][] = [["done", "เสร็จ"], ["wip", "กำลังทำ"], ["blocked", "ติดปัญหา / รอ"]];
const QUICK_MINUTES = [15, 30, 60, 120, 240];

/** Record any piece of work that is not a web project: checking data, coordinating, meetings, reports, whatever the user files it under. */
export function WorkDialog({ log, categories, cycles, defaultDate, parents = [], hasKids = false, onClose }: {
  log?: Log | null;
  categories: WorkCategory[];
  cycles: Cycle[];
  defaultDate?: string;
  parents?: Log[]; // big tasks this could become a subtask of
  hasKids?: boolean; // this task already has subtasks, so it is a big task itself
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [cats, setCats] = useState(categories);
  const [adding, setAdding] = useState(false);
  const [staged, setStaged] = useState<File[]>([]);
  const [newName, setNewName] = useState("");
  const [f, setF] = useState({
    date: log?.date ?? defaultDate ?? today(),
    title: log?.title ?? "",
    categoryId: log?.categoryId ?? (null as number | null),
    status: log?.status ?? "done",
    minutes: log?.minutes ? String(log.minutes) : "",
    cycleId: log?.cycleId ? String(log.cycleId) : "",
    detail: log?.detail ?? "",
    ref: log?.ref ?? "",
    parentId: log?.parentId ? String(log.parentId) : "",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const hasMore = !!(log && (log.cycleId || log.detail || log.ref || log.parentId));

  const createCategory = () =>
    start(async () => {
      const name = newName.trim();
      if (!name) return;
      try {
        const color = PROJECT_COLORS[cats.length % PROJECT_COLORS.length][0];
        const id = await saveCategory({ name, color });
        if (!cats.some((c) => c.id === id)) setCats([...cats, { id, name, color, sort: cats.length }]);
        setF((p) => ({ ...p, categoryId: id }));
        setNewName("");
        setAdding(false);
        router.refresh();
      } catch (e) {
        toastError(e);
      }
    });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      try {
        const savedId = await saveWork({ ...f, id: log?.id, minutes: f.minutes ? Number(f.minutes) : null, cycleId: f.cycleId ? Number(f.cycleId) : null, parentId: f.parentId ? Number(f.parentId) : null });
        if (staged.length) {
          const errors = await uploadImages("log", savedId, staged);
          if (errors.length) toast(errors[0], true);
        }
        toast("บันทึกแล้ว");
        router.refresh();
        onClose();
      } catch (err) {
        toastError(err);
      }
    });
  };
  const remove = () =>
    start(async () => {
      try {
        if (hasKids && !window.confirm("งานนี้มีงานย่อย ลบแล้วงานย่อยจะหายไปด้วย ลบเลยไหม?")) return;
        await deleteLog(log!.id);
        toast("ลบแล้ว");
        router.refresh();
        onClose();
      } catch (err) {
        toastError(err);
      }
    });

  return (
    <Modal title={log ? "แก้ไขบันทึกงาน" : "บันทึกงาน"} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3.5 px-5 py-4" autoComplete="off">
        <Field label="ทำอะไร" htmlFor="w_title">
          <input id="w_title" className="input" value={f.title} onChange={set("title")} required autoFocus placeholder="เช่น ตรวจยอดรายวันงวด พ.ย. · ประชุมกับฝ่ายบัญชี · ทำรายงาน RAD M9-01" />
        </Field>

        <div className="flex flex-col gap-1.5">
          <span className="lbl" id="w_cat_lbl">หมวดงาน (กดอีกครั้งเพื่อไม่ระบุ)</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="w_cat_lbl">
            {cats.map((c) => {
              const on = f.categoryId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setF({ ...f, categoryId: on ? null : c.id })}
                  className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors"
                  style={on ? { borderColor: c.color, background: `color-mix(in srgb, ${c.color} 16%, transparent)`, color: "var(--ink)", fontWeight: 600 } : { borderColor: "var(--line-2)", color: "var(--muted)" }}
                >
                  <i className="size-2.5 rounded-full" style={{ background: c.color }} />
                  {c.name}
                </button>
              );
            })}
            {adding ? (
              <span className="inline-flex items-center gap-1">
                <input
                  className="input !w-44 !rounded-full !py-1" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="ชื่อหมวดใหม่" autoFocus aria-label="ชื่อหมวดใหม่"
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); createCategory(); } if (e.key === "Escape") { e.stopPropagation(); setAdding(false); } }}
                />
                <button type="button" className="btn btn-sm" onClick={createCategory} disabled={pending || !newName.trim()}>เพิ่ม</button>
              </span>
            ) : (
              <button type="button" className="rounded-full border border-dashed border-line-2 px-3 py-1 text-sm text-muted hover:text-ink" onClick={() => setAdding(true)}>+ หมวดใหม่</button>
            )}
          </div>
        </div>

        <Row>
          <Field label="วันที่" htmlFor="w_date"><input id="w_date" className="input" type="date" value={f.date} onChange={set("date")} required /></Field>
          <Field label="สถานะ" htmlFor="w_status">
            <select id="w_status" className="input" value={f.status} onChange={set("status")}>
              {STATUSES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="เวลาที่ใช้ (นาที ไม่บังคับ)" htmlFor="w_min">
            <input id="w_min" className="input font-mono" type="number" min={0} step={5} value={f.minutes} onChange={set("minutes")} placeholder="เช่น 45" />
            <div className="mt-1 flex flex-wrap gap-1">
              {QUICK_MINUTES.map((m) => (
                <button key={m} type="button" className="chip hover:text-ink" onClick={() => setF({ ...f, minutes: String(m) })}>{m >= 60 ? `${m / 60} ชม.` : `${m} น.`}</button>
              ))}
            </div>
          </Field>
        </Row>

        <AttachmentField type="log" ownerId={log?.id} staged={staged} setStaged={setStaged} />

        <details className="rounded-xl border border-line bg-surface-2/60 px-3 py-2" open={hasMore}>
          <summary className="cursor-pointer select-none text-sm font-medium text-muted">รายละเอียดเพิ่มเติม (งวด บันทึก ลิงก์)</summary>
          <div className="mt-3 flex flex-col gap-3">
            {!hasKids && parents.length > 0 && (
              <Field label="เป็นงานย่อยของงานใหญ่" htmlFor="w_parent">
                <select id="w_parent" className="input" value={f.parentId} onChange={set("parentId")}>
                  <option value="">ไม่ใช่ (เป็นงานปกติ)</option>
                  {parents.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
              </Field>
            )}
            <Field label="เป็นงานของงวดไหน" htmlFor="w_cycle">
              <select id="w_cycle" className="input" value={f.cycleId} onChange={set("cycleId")}>
                <option value="">ไม่ระบุ</option>
                {cycles.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </Field>
            <Field label="รายละเอียด" htmlFor="w_detail">
              <textarea id="w_detail" className="input" value={f.detail} onChange={set("detail")} placeholder="สิ่งที่พบ ข้อสรุป สิ่งที่ต้องทำต่อ" />
            </Field>
            <Field label="อ้างอิง (ลิงก์ ไฟล์ เลขที่เอกสาร)" htmlFor="w_ref">
              <input id="w_ref" className="input font-mono text-sm" value={f.ref} onChange={set("ref")} placeholder="เช่น RAD M9-02 หรือ https://… หรือ C:\…\ไฟล์.xlsx" />
            </Field>
          </div>
        </details>
        <FormFoot onCancel={onClose} onDelete={log ? remove : undefined} saving={pending} />
      </form>
    </Modal>
  );
}
