"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteTopic, saveTopic } from "@/app/actions";
import { fmtShort, today } from "@/lib/dates";
import { TOPIC_STATUS, type Cycle, type Topic } from "@/lib/types";
import { AttachmentField } from "./Attachments";
import { uploadImages } from "@/lib/attach-client";
import { Field, FormFoot, Modal, Row, toast, toastError } from "./ui";

export function TopicDialog({ topic, cycles, depts, defaultCycleId, defaultItemId, defaultDept, onClose }: { topic?: Topic | null; cycles: Cycle[]; depts: string[]; defaultCycleId?: number | null; defaultItemId?: number | null; defaultDept?: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setF] = useState({
    title: topic?.title ?? "",
    dept: topic?.dept ?? defaultDept ?? "",
    contact: topic?.contact ?? "",
    date: topic?.date || today(),
    question: topic?.question ?? "",
    answer: topic?.answer ?? "",
    status: topic?.status ?? "waiting",
    followUp: topic?.followUp ?? "",
    cycleId: String(topic ? (topic.cycleId ?? "") : (defaultCycleId ?? "")),
    itemId: String(topic ? (topic.itemId ?? "") : (defaultItemId ?? "")),
    newUpdate: "",
  });
  const cycleItems = cycles.find((c) => String(c.id) === f.cycleId)?.items ?? [];
  const [staged, setStaged] = useState<File[]>([]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      try {
        const savedId = await saveTopic({ ...f, id: topic?.id, cycleId: f.cycleId ? Number(f.cycleId) : null, itemId: f.cycleId && f.itemId ? Number(f.itemId) : null });
        if (staged.length) {
          const errors = await uploadImages("topic", savedId, staged);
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
      await deleteTopic(topic!.id);
      toast("ลบแล้ว");
      router.refresh();
      onClose();
    });

  return (
    <Modal title={topic ? "หัวข้อที่คุย" : "หัวข้อใหม่"} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3 px-5 py-4" autoComplete="off">
        <Field label="หัวข้อ" htmlFor="t_title">
          <input id="t_title" className="input" value={f.title} onChange={set("title")} required autoFocus placeholder="เช่น ยอดเที่ยววิ่งงวด พ.ย. ไม่ตรงกับรายงาน" />
        </Field>
        <Row>
          <Field label="ฝ่าย" htmlFor="t_dept">
            <input id="t_dept" className="input" list="tt-depts" value={f.dept} onChange={set("dept")} placeholder="เช่น บัญชี, ปฏิบัติการ" />
            <datalist id="tt-depts">{depts.map((d) => <option key={d} value={d} />)}</datalist>
          </Field>
          <Field label="คุยกับใคร" htmlFor="t_contact"><input id="t_contact" className="input" value={f.contact} onChange={set("contact")} /></Field>
          <Field label="วันที่เปิดประเด็น" htmlFor="t_date"><input id="t_date" className="input" type="date" value={f.date} onChange={set("date")} /></Field>
        </Row>
        <Field label="ปัญหา / คำถาม" htmlFor="t_q"><textarea id="t_q" className="input" value={f.question} onChange={set("question")} /></Field>
        <Field label="คำตอบ / ข้อสรุป" htmlFor="t_a"><textarea id="t_a" className="input" value={f.answer} onChange={set("answer")} placeholder="เติมเมื่อได้คำตอบ" /></Field>
        <Row>
          <Field label="สถานะ" htmlFor="t_status">
            <select id="t_status" className="input" value={f.status} onChange={set("status")}>
              {Object.entries(TOPIC_STATUS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
            </select>
          </Field>
          <Field label="ตามต่อวันที่" htmlFor="t_fu"><input id="t_fu" className="input" type="date" value={f.followUp} onChange={set("followUp")} /></Field>
          <Field label="งวด" htmlFor="t_cyc">
            <select id="t_cyc" className="input" value={f.cycleId} onChange={(e) => setF({ ...f, cycleId: e.target.value, itemId: "" })}>
              <option value="">ไม่ผูกกับงวด</option>
              {cycles.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </Field>
        </Row>
        {cycleItems.length > 0 && (
          <Field label="เกี่ยวกับรายการไหนในงวด (ไม่บังคับ)" htmlFor="t_item">
            <select id="t_item" className="input" value={f.itemId} onChange={set("itemId")}>
              <option value="">ไม่ระบุ</option>
              {cycleItems.map((i) => <option key={i.id} value={i.id}>{"  ".repeat(i.level) + (i.level ? "– " : "") + i.title}</option>)}
            </select>
          </Field>
        )}
        <div className="flex flex-col gap-1">
          <label className="lbl" htmlFor="t_up">บันทึกความคืบหน้า</label>
          {!!topic?.updates.length && (
            <div className="flex max-h-56 flex-col gap-1.5 overflow-auto">
              {topic.updates.map((u) => (
                <div key={u.id} className="whitespace-pre-wrap rounded-lg bg-sunk px-2.5 py-1.5 text-[.86rem]">
                  <span className="mr-2 font-mono text-xs text-muted">{fmtShort(u.at)}</span>
                  {u.text}
                </div>
              ))}
            </div>
          )}
          <textarea id="t_up" className="input" style={{ minHeight: 50 }} value={f.newUpdate} onChange={set("newUpdate")} placeholder="เช่น โทรตามแล้ว รอส่งไฟล์พรุ่งนี้" />
        </div>
        <AttachmentField type="topic" ownerId={topic?.id} staged={staged} setStaged={setStaged} />
        <FormFoot onCancel={onClose} onDelete={topic ? remove : undefined} saving={pending} />
      </form>
    </Modal>
  );
}
