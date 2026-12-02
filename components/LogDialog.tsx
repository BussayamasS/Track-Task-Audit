"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteLog, saveLog } from "@/app/actions";
import { today } from "@/lib/dates";
import { LOG_STATUS, LOG_TYPES, PROJECT_LOG_TYPES, type Log, type Project } from "@/lib/types";
import { Field, FormFoot, Modal, Row, toast, toastError } from "./ui";

export function LogDialog({ log, projects, areas, onClose, defaultProjectId, defaultDate }: { log?: Log | null; defaultProjectId?: number; defaultDate?: string; projects: Project[]; areas: string[]; onClose: () => void }) {
  const isProject = log?.projectId != null || defaultProjectId != null;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setF] = useState({
    date: log?.date ?? defaultDate ?? today(),
    projectId: log ? (log.projectId ?? "") : (defaultProjectId ?? ""),
    title: log?.title ?? "",
    area: log?.area ?? "",
    type: log?.type ?? "other",
    status: log?.status ?? (isProject ? "wip" : "done"),
    detail: log?.detail ?? "",
    ref: log?.ref ?? "",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      try {
        await saveLog({ ...f, id: log?.id, projectId: f.projectId === "" ? null : Number(f.projectId) });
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
        await deleteLog(log!.id);
        toast("ลบแล้ว");
        router.refresh();
        onClose();
      } catch (err) {
        toastError(err);
      }
    });

  return (
    <Modal title={isProject ? (log ? "แก้ไขความคืบหน้า" : "บันทึกความคืบหน้า") : (log ? "แก้ไขบันทึกงาน" : "บันทึกงาน")} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3 px-5 py-4" autoComplete="off">
        <Row>
          <Field label="วันที่" htmlFor="l_date"><input id="l_date" className="input" type="date" value={f.date} onChange={set("date")} required /></Field>
          {(log?.projectId != null || defaultProjectId != null) && <Field label="โปรเจกต์เว็บ" htmlFor="l_proj">
            <select id="l_proj" className="input" value={f.projectId} onChange={set("projectId")}>
              {(log?.projectId != null || defaultProjectId != null) && projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              <option value="">ไม่ระบุ</option>
            </select>
          </Field>}
        </Row>
        <Field label="ทำอะไร" htmlFor="l_title">
          <input id="l_title" className="input" value={f.title} onChange={set("title")} required autoFocus placeholder="เช่น เพิ่มตัวกรองวันที่ในหน้ารายงานงวด" />
        </Field>
        <Row>
          <Field label="ส่วนของเว็บ / โมดูล" htmlFor="l_area">
            <input id="l_area" className="input" list="tt-areas" value={f.area} onChange={set("area")} placeholder="เช่น หน้ารายงาน, API, Login" />
            <datalist id="tt-areas">{[...new Set(["ตรวจสอบข้อมูล", "ประสานงาน", "ประชุม", "จัดทำรายงาน", "วิเคราะห์ข้อมูล", "พัฒนาระบบ", ...areas])].map((a) => <option key={a} value={a} />)}</datalist>
          </Field>
          <Field label="ประเภท" htmlFor="l_type">
            <select id="l_type" className="input" value={f.type} onChange={set("type")}>
              {Object.entries(isProject ? PROJECT_LOG_TYPES : LOG_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="สถานะ" htmlFor="l_status">
            <select id="l_status" className="input" value={f.status} onChange={set("status")}>
              {Object.entries(LOG_STATUS).filter(([k]) => isProject || (k !== "unconfirmed" && k !== "superseded")).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
            </select>
          </Field>
        </Row>
        <Field label="รายละเอียด (ไม่บังคับ)" htmlFor="l_detail">
          <textarea id="l_detail" className="input" value={f.detail} onChange={set("detail")} placeholder="ไฟล์ที่แก้ เหตุผล สิ่งที่ต้องทำต่อ" />
        </Field>
        <Field label="อ้างอิง (commit / branch / ลิงก์)" htmlFor="l_ref">
          <input id="l_ref" className="input font-mono text-sm" value={f.ref} onChange={set("ref")} placeholder="เช่น a1b2c3d หรือ feature/report-filter" />
        </Field>
        <FormFoot onCancel={onClose} onDelete={log ? remove : undefined} saving={pending} />
      </form>
    </Modal>
  );
}
