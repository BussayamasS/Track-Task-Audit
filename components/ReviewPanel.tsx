"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveCycleReview, deleteCycleReview } from "@/app/actions";
import { ITEM_STATUS, reviewTopic, type CycleReview } from "@/lib/types";
import { today, fmtShort } from "@/lib/dates";
import { Field, FormFoot, Modal, Pill, Row, toastError } from "./ui";

/** The rounds of results for one check under "prepare the data before the cycle": list them, add a round, edit or delete one. */
export function ReviewDialog({ cycleId, topic, reviews, onClose }: { cycleId: number; topic: string; reviews: CycleReview[]; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const history = reviews.filter((r) => r.cycleId === cycleId && reviewTopic(r.topic) === topic);
  const blank = (): CycleReview => ({ id: 0, cycleId, topic, date: today(), count: null, status: "wip", result: "", note: "", link: "" });
  const [form, setForm] = useState<CycleReview | null>(history.length ? null : blank());

  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      try {
        await fn();
        setForm(null);
        router.refresh();
      } catch (err) {
        toastError(err);
      }
    });

  return (
    <Modal title={topic} onClose={onClose}>
      {form ? (
        <form onSubmit={(e) => { e.preventDefault(); run(() => saveCycleReview(form)); }} className="flex flex-col gap-3 px-5 py-4" autoComplete="off">
          <p className="text-sm font-semibold text-muted">{form.id ? "แก้ไขรอบตรวจ" : "เพิ่มรอบตรวจ"}</p>
          <Row>
            <Field label="วันที่ตรวจสอบ"><input className="input" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label="จำนวนที่พบ (ถ้ามี)"><input className="input font-mono" type="number" min="0" step="1" value={form.count ?? ""} onChange={(e) => setForm({ ...form, count: e.target.value === "" ? null : Number(e.target.value) })} /></Field>
            <Field label="สถานะ">
              <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as CycleReview["status"] })}>
                {Object.entries(ITEM_STATUS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
              </select>
            </Field>
          </Row>
          <Field label="สิ่งที่ดำเนินการ / ผลตรวจ"><textarea className="input" required autoFocus value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })} placeholder="เช่น ตรวจเองแล้ว หรือส่ง Oper ตรวจรอบที่ 1" /></Field>
          <Field label="หมายเหตุ"><textarea className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
          <Field label="ลิงก์หรือไฟล์ที่เกี่ยวข้อง"><input className="input" value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} /></Field>
          <FormFoot saving={pending} onCancel={history.length ? () => setForm(null) : onClose} onDelete={form.id ? () => run(() => deleteCycleReview(form.id)) : undefined} />
        </form>
      ) : (
        <div className="flex flex-col gap-2.5 px-5 py-4">
          {history.map((r, i) => (
            <button key={r.id} type="button" onClick={() => setForm({ ...r, topic })} className="row-hover rounded-xl border border-line bg-surface-2 px-3.5 py-3 text-left">
              <span className="flex flex-wrap items-center gap-2 text-sm">
                <b>รอบที่ {history.length - i}</b>
                <span className="font-mono text-muted">{fmtShort(r.date)}</span>
                <Pill map={ITEM_STATUS} value={r.status} />
                {r.count != null && <span className="font-mono">{r.count.toLocaleString()} รายการ</span>}
              </span>
              <span className="mt-1 block whitespace-pre-wrap">{r.result}</span>
              {r.note && <span className="block text-sm whitespace-pre-wrap text-muted">{r.note}</span>}
              {r.link && <span className="block text-xs break-all text-muted">{r.link}</span>}
            </button>
          ))}
          <div className="flex justify-between gap-2 pt-1">
            <button type="button" className="btn" onClick={onClose}>ปิด</button>
            <button type="button" className="btn btn-primary" onClick={() => setForm(blank())}>+ เพิ่มรอบตรวจ</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Saved rounds whose check is no longer a line of this cycle (the line was deleted). Listed so the history is never hidden. */
export function OrphanReviews({ topics, reviews, onOpen }: { topics: string[]; reviews: CycleReview[]; onOpen: (topic: string) => void }) {
  if (!topics.length) return null;
  return (
    <details className="mt-3 rounded-xl border border-line px-3.5 py-2.5 text-sm">
      <summary className="cursor-pointer font-medium text-muted">รอบตรวจของหัวข้อที่ไม่มีในรายการของงวดนี้ ({topics.length} หัวข้อ)</summary>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {topics.map((t) => (
          <button key={t} type="button" className="chip hover:text-ink" onClick={() => onOpen(t)}>
            {t} · {reviews.filter((r) => reviewTopic(r.topic) === t).length} รอบ
          </button>
        ))}
      </div>
    </details>
  );
}

/**
 * Notes on one report line of the checklist: each time the report is changed, write down which part, so the next
 * person knows what was already fixed. Stored as cycle_reviews rows whose topic is the report's title.
 */
export function ReportNotesDialog({ cycleId, title, reviews, onClose }: { cycleId: number; title: string; reviews: CycleReview[]; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const history = reviews.filter((r) => r.cycleId === cycleId && r.topic === title);
  const blank = (): CycleReview => ({ id: 0, cycleId, topic: title, date: today(), count: null, status: "done", result: "", note: "", link: "" });
  const [form, setForm] = useState<CycleReview | null>(history.length ? null : blank());

  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      try {
        await fn();
        setForm(null);
        router.refresh();
      } catch (err) {
        toastError(err);
      }
    });

  return (
    <Modal title={"โน้ตการแก้รายงาน · " + title} onClose={onClose}>
      {form ? (
        <form onSubmit={(e) => { e.preventDefault(); run(() => saveCycleReview(form)); }} className="flex flex-col gap-3 px-5 py-4" autoComplete="off">
          <Field label="วันที่แก้"><input className="input" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
          <Field label="แก้ส่วนไหน / แก้อะไรไป">
            <textarea className="input" required autoFocus value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })} placeholder="เช่น แก้ยอดรวมของวันที่ 5 ตามที่ SPF แจ้ง · เพิ่มหน้าสรุปท้ายรายงาน" />
          </Field>
          <Field label="หมายเหตุ (ไม่บังคับ)"><textarea className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="เหตุผล หรือใครสั่งให้แก้" /></Field>
          <FormFoot saving={pending} onCancel={history.length ? () => setForm(null) : onClose} onDelete={form.id ? () => run(() => deleteCycleReview(form.id)) : undefined} />
        </form>
      ) : (
        <div className="flex flex-col gap-2.5 px-5 py-4">
          {history.map((r, i) => (
            <button key={r.id} type="button" onClick={() => setForm(r)} className="row-hover rounded-xl border border-line bg-surface-2 px-3.5 py-3 text-left">
              <span className="flex items-center gap-2 text-sm"><b>ครั้งที่ {history.length - i}</b><span className="font-mono text-muted">{fmtShort(r.date)}</span></span>
              <span className="mt-1 block whitespace-pre-wrap">{r.result}</span>
              {r.note && <span className="block text-sm whitespace-pre-wrap text-muted">{r.note}</span>}
            </button>
          ))}
          <div className="flex justify-between gap-2 pt-1">
            <button type="button" className="btn" onClick={onClose}>ปิด</button>
            <button type="button" className="btn btn-primary" onClick={() => setForm(blank())}>+ จดการแก้ไข</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
