"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteItem, saveItem } from "@/app/actions";
import { fmtShort } from "@/lib/dates";
import { ITEM_STATUS, TOPIC_STATUS, type CycleItem, type Topic } from "@/lib/types";
import { AttachmentField } from "./Attachments";
import { uploadImages } from "@/lib/attach-client";
import { Field, FormFoot, Modal, Pill, Row, toast, toastError } from "./ui";

/** Add a line (pass `parent`: null = top level of the cycle) or edit one (pass `item`). */
export function ItemDialog({
  cycleId, item, parent, depts, topics, onTopic, onNewTopic, onClose,
}: {
  cycleId: number;
  item?: CycleItem | null;
  parent?: CycleItem | null;
  depts: string[];
  topics: Topic[]; // topics already linked to this line
  onTopic: (t: Topic) => void;
  onNewTopic: (dept: string) => void; // start a topic already linked to this line
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setF] = useState({
    title: item?.title ?? "",
    status: item?.status ?? "todo",
    date: item?.date ?? "",
    dept: item?.dept ?? "",
    result: item?.result ?? "",
    note: item?.note ?? "",
    link: item?.link ?? "",
  });
  const [staged, setStaged] = useState<File[]>([]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      try {
        const savedId = await saveItem({ ...f, id: item?.id, cycleId, parentId: item ? undefined : (parent?.id ?? null) });
        if (staged.length) {
          const errors = await uploadImages("item", savedId, staged);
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
      await deleteItem(item!.id);
      toast("ลบรายการแล้ว");
      router.refresh();
      onClose();
    });

  const isUrl = /^https?:\/\//i.test(f.link.trim());
  return (
    <Modal title={item ? "แก้ไขรายการ" : parent ? `เพิ่มรายการใน “${parent.title}”` : "เพิ่มรายการในงวด"} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3 px-5 py-4" autoComplete="off">
        <Field label="รายการ" htmlFor="i_title">
          <input id="i_title" className="input" value={f.title} onChange={set("title")} required autoFocus placeholder="เช่น ตรวจ R05 Unmatch" />
        </Field>
        <Row>
          <Field label="สถานะ" htmlFor="i_status">
            <select id="i_status" className="input" value={f.status} onChange={set("status")}>
              {Object.entries(ITEM_STATUS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
            </select>
          </Field>
          <Field label="วันกำหนด" htmlFor="i_date"><input id="i_date" className="input" type="date" value={f.date} onChange={set("date")} /></Field>
          <Field label="ฝ่ายที่เกี่ยวข้อง" htmlFor="i_dept">
            <input id="i_dept" className="input" list="tt-item-depts" value={f.dept} onChange={set("dept")} placeholder="เช่น บัญชี, Audit" />
            <datalist id="tt-item-depts">{depts.map((d) => <option key={d} value={d} />)}</datalist>
          </Field>
        </Row>
        <Field label="ผลที่ได้ (ตัวเลข จำนวนที่พบ สรุปสั้นๆ)" htmlFor="i_result">
          <textarea id="i_result" className="input" style={{ minHeight: 56 }} value={f.result} onChange={set("result")} placeholder="เช่น พบ 12 รายการ แก้แล้ว 10 รอคำตอบ 2" />
        </Field>
        <Field label="วิธีทำ / บันทึก" htmlFor="i_note">
          <textarea id="i_note" className="input" style={{ minHeight: 96 }} value={f.note} onChange={set("note")} />
        </Field>
        <Field label="ลิงก์หรือที่อยู่ไฟล์" htmlFor="i_link">
          <input id="i_link" className="input font-mono text-sm" value={f.link} onChange={set("link")} placeholder="https://… หรือ C:\…\ไฟล์.xlsx" />
          {isUrl && <a className="text-sm" href={f.link.trim()} target="_blank" rel="noreferrer">เปิดลิงก์</a>}
        </Field>
        {item && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="lbl">หัวข้อที่คุยกับฝ่ายอื่นเรื่องนี้</span>
              <button type="button" className="btn btn-sm" onClick={() => onNewTopic(f.dept)}>+ หัวข้อใหม่</button>
            </div>
            {!topics.length && <p className="text-sm text-muted">ยังไม่มี ถ้าต้องถามหรือรอคำตอบจากฝ่ายอื่น กด “+ หัวข้อใหม่” จะผูกกับรายการนี้ให้</p>}
            {topics.map((t) => (
              <button key={t.id} type="button" onClick={() => onTopic(t)} className="row-hover flex items-center justify-between gap-2 px-3 py-2 text-left">
                <span className="min-w-0">
                  <span className="font-medium">{t.title}</span>
                  <span className="ml-2 text-sm text-muted">{t.dept}{t.followUp && ` · ตามต่อ ${fmtShort(t.followUp)}`}</span>
                </span>
                <Pill map={TOPIC_STATUS} value={t.status} />
              </button>
            ))}
          </div>
        )}
        <AttachmentField type="item" ownerId={item?.id} staged={staged} setStaged={setStaged} />
        <FormFoot onCancel={onClose} onDelete={item ? remove : undefined} saving={pending} />
      </form>
    </Modal>
  );
}
