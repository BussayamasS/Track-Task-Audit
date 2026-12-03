"use client";

import { celebratePet } from "@/components/PetCompanion";

import { X } from "lucide-react";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteLog, saveWork } from "@/app/actions";
import { today } from "@/lib/dates";
import { LOG_STATUS, PRIORITY, workStatusFor, type Cycle, type Log, type WorkCategory } from "@/lib/types";
import { WorkChoice } from "./WorkChoice";
import { uniqueOptions, sameOption } from "@/lib/work-options";
import { Avatar } from "./Avatar";
import type { WorkPerson } from "./WorkDetail";
import { AttachmentField } from "./Attachments";
import { uploadImages } from "@/lib/attach-client";
import { Field, FormFoot, Modal, Row, toast, toastError } from "./ui";

const QUICK_MINUTES = [15, 30, 60, 120, 240];

/** Record any piece of work that is not a web project: checking data, coordinating, meetings, reports, whatever the user files it under. */
export function WorkDialog({ log, categories, cycles, people = [], projectOptions = [], categoryOptions = [], ownerOptions = [], defaultOwner = "", defaultDate, parents = [], hasKids = false, onClose }: {
  log?: Log | null;
  people?: WorkPerson[];
  projectOptions?: string[];
  categoryOptions?: string[];
  ownerOptions?: string[];
  defaultOwner?: string;
  categories: WorkCategory[];
  cycles: Cycle[];
  defaultDate?: string;
  parents?: Log[]; // big tasks this could become a subtask of
  hasKids?: boolean; // this task already has subtasks, so it is a big task itself
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [ownerDraft, setOwnerDraft] = useState("");
  const [staged, setStaged] = useState<File[]>([]);
  const [f, setF] = useState({
    date: log?.date ?? defaultDate ?? today(),
    title: log?.title ?? "",
    categoryId: log?.categoryId ?? (null as number | null),
    categoryName: categories.find(c => c.id === log?.categoryId)?.name ?? log?.area ?? "",
    status: log?.status ?? "done",
    minutes: log?.minutes ? String(log.minutes) : "",
    cycleId: log?.cycleId ? String(log.cycleId) : "",
    detail: log?.detail ?? "",
    ref: log?.ref ?? "",
    parentId: log?.parentId ? String(log.parentId) : "",
    targetDate: log?.targetDate ?? "",
    doneDate: log?.doneDate ?? "",
    project: log?.project ?? "",
    owners: log?.owners ?? defaultOwner,
    priority: log?.priority ?? "",
    progressText: "",
    progressDate: defaultDate ?? today(),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const hasMore = !!(log && (log.cycleId || log.ref || log.parentId || log.minutes));
  const ownerNames = [...new Set(f.owners.split(/[,;\n]/).map(name => name.trim()).filter(Boolean))];
  const findPerson = (name: string) => people.find(p => p.name.toLowerCase() === name.toLowerCase() || p.username.toLowerCase() === name.toLowerCase());
  const setOwners = (names: string[]) => setF(current => ({ ...current, owners: names.join(", ") }));
  const addOwnerDraft = (draft = ownerDraft) => {
    const value = draft.trim();
    if (value && !ownerNames.some(name => sameOption(name, value))) setOwners([...ownerNames, value]);
    setOwnerDraft("");
  };
  const availableOwners = people.filter(p => !ownerNames.some(name => findPerson(name)?.id === p.id));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      try {
        const savedId = await saveWork({ ...f, owners: uniqueOptions([...ownerNames, ownerDraft]).join(", "), doneDate: f.status === "done" ? f.doneDate : "", id: log?.id, minutes: f.minutes ? Number(f.minutes) : null, cycleId: f.cycleId ? Number(f.cycleId) : null, parentId: f.parentId ? Number(f.parentId) : null });
        if (f.status === "done" && log?.status !== "done") celebratePet();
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
    <Modal title={log ? "แก้ไขบันทึกงาน" : "บันทึกงาน"} onClose={onClose} wide="xl">
      <form onSubmit={submit} className="flex flex-col gap-3.5 px-5 py-4" autoComplete="off">
        <Field label="ทำอะไร" htmlFor="w_title">
          <input id="w_title" className="input" value={f.title} onChange={set("title")} required autoFocus placeholder="เช่น ตรวจยอดรายวันงวด พ.ย. · ประชุมกับฝ่ายบัญชี · ทำรายงาน RAD M9-01" />
        </Field>

        <Field label="หมวดงาน" htmlFor="w_cat">
          <WorkChoice id="w_cat" className="input" value={f.categoryName} onValueChange={categoryName => setF(current => ({ ...current, categoryName }))} options={uniqueOptions([...categories.map(c => c.name), ...categoryOptions])} placeholder="เลือกหมวดที่มี หรือพิมพ์หมวดใหม่" maxLength={60} />
          {f.categoryName.trim() && !categories.some(c => sameOption(c.name, f.categoryName)) && <span className="text-xs text-muted">จะเพิ่มหมวดนี้เมื่อบันทึกงาน</span>}
        </Field>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line p-4">
            <h3 className="text-sm font-semibold text-ink">ข้อมูลงาน (Weekly)</h3>
            <Field label="Project" htmlFor="w_proj">
              <WorkChoice id="w_proj" className="input" value={f.project} onValueChange={project => setF(current => ({ ...current, project }))} options={projectOptions} maxLength={200} placeholder="เลือก Project หรือพิมพ์ชื่อใหม่" />
              {f.project.trim() && !projectOptions.some(p => sameOption(p, f.project)) && <span className="text-xs text-muted">จะเพิ่ม Project นี้เมื่อบันทึกงาน</span>}
            </Field>
            <Field label="เจ้าของงาน" htmlFor="w_owners">
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line-2 p-2">
                {ownerNames.map(name => {
                  const person = findPerson(name);
                  return <span key={name} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 py-1 pr-2 pl-1 text-sm">
                    {person && <Avatar user={person} size={23} />} {person?.name ?? name}
                    <button type="button" className="rounded-full p-1 text-muted hover:text-bad" aria-label={"เอา " + name + " ออก"} onClick={() => setOwners(ownerNames.filter(n => n !== name))}><X size={13} /></button>
                  </span>;
                })}
                <select id="w_owners" className="input !w-auto max-w-full !py-1.5" value="" onChange={e => { const p = people.find(person => person.id === Number(e.target.value)); if (p) setOwners([...ownerNames, p.name]); }}>
                  <option value="">+ เพิ่มคน</option>
                  {availableOwners.map(p => <option key={p.id} value={p.id}>{p.name} (@{p.username})</option>)}
                </select>
              </div>
              <div className="flex gap-2">
                <WorkChoice wrapperClassName="flex-1" className="input" value={ownerDraft} onValueChange={setOwnerDraft} options={uniqueOptions([...ownerOptions, ...people.map(p => p.name)]).filter(name => !ownerNames.some(n => sameOption(n, name)))} maxLength={200} placeholder="เลือกหรือพิมพ์ชื่ออื่น" aria-label="ชื่อเจ้าของเพิ่มเติม" onConfirm={addOwnerDraft} />
                <button type="button" className="btn btn-sm" disabled={!ownerDraft.trim()} onClick={() => addOwnerDraft()}>เพิ่ม</button>
              </div>
            </Field>
            <Row>
              <Field label="สถานะ" htmlFor="w_status">
                <select id="w_status" className="input" value={f.status} onChange={set("status")}>
                  {workStatusFor(f.status).map(k => <option key={k} value={k}>{LOG_STATUS[k][0]}</option>)}
                </select>
              </Field>
              <Field label="ความสำคัญ" htmlFor="w_prio">
                <select id="w_prio" className="input" value={f.priority} onChange={set("priority")}>
                  <option value="">ไม่ระบุ</option>
                  {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
                </select>
              </Field>
            </Row>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="วันที่เริ่ม" htmlFor="w_date"><input id="w_date" className="input" type="date" value={f.date} onChange={set("date")} required /></Field>
              <Field label="Target date" htmlFor="w_target"><input id="w_target" className="input" type="date" value={f.targetDate} onChange={set("targetDate")} /></Field>
              <Field label="Date done" htmlFor="w_done"><input id="w_done" className="input" type="date" value={f.status === "done" ? f.doneDate : ""} onChange={set("doneDate")} disabled={f.status !== "done"} /></Field>
            </div>
          </section>
          <section className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line p-4">
            <h3 className="text-sm font-semibold text-ink">รายละเอียดและความคืบหน้า</h3>
            <Field label="รายละเอียดงาน" htmlFor="w_detail">
              <textarea id="w_detail" className="input !min-h-24" value={f.detail} onChange={set("detail")} placeholder="รายละเอียด ขอบเขตงาน หรือสิ่งที่ต้องตรวจสอบ" />
            </Field>
            <Field label="ความคืบหน้า (ถ้ามี)" htmlFor="w_progress">
              <textarea id="w_progress" className="input !min-h-24" value={f.progressText} onChange={set("progressText")} placeholder="สิ่งที่ทำไปล่าสุด หรือสิ่งที่กำลังรอ" maxLength={2000} />
            </Field>
            <Field label="วันที่อัปเดตความคืบหน้า" htmlFor="w_progress_date">
              <input id="w_progress_date" className="input" type="date" value={f.progressDate} onChange={set("progressDate")} required={!!f.progressText.trim()} />
            </Field>
          </section>
        </div>

        <details className="rounded-xl border border-line bg-surface-2/60 px-3 py-3" open={hasMore}>
          <summary className="cursor-pointer select-none text-sm font-medium text-ink">ข้อมูลเพิ่มเติม (เวลาที่ใช้ งวด งานย่อย อ้างอิง)</summary>
          <div className="mt-3 flex flex-col gap-3">
            <Row>
              <Field label="เวลาที่ใช้ (นาที ไม่บังคับ)" htmlFor="w_min">
                <input id="w_min" className="input font-mono" type="number" min={0} step={5} value={f.minutes} onChange={set("minutes")} placeholder="เช่น 45" />
                <div className="mt-1 flex flex-wrap gap-1">{QUICK_MINUTES.map(m => <button key={m} type="button" className="chip hover:text-ink" onClick={() => setF({ ...f, minutes: String(m) })}>{m >= 60 ? `${m / 60} ชม.` : `${m} น.`}</button>)}</div>
              </Field>
              <Field label="เป็นงานของงวดไหน" htmlFor="w_cycle">
                <select id="w_cycle" className="input" value={f.cycleId} onChange={set("cycleId")}><option value="">ไม่ระบุ</option>{cycles.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
              </Field>
            </Row>
            {!hasKids && parents.length > 0 && <Field label="เป็นงานย่อยของงานใหญ่" htmlFor="w_parent">
              <select id="w_parent" className="input" value={f.parentId} onChange={set("parentId")}><option value="">ไม่ใช่ (เป็นงานปกติ)</option>{parents.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
            </Field>}
            <Field label="อ้างอิง (ลิงก์ ไฟล์ เลขที่เอกสาร)" htmlFor="w_ref">
              <input id="w_ref" className="input font-mono text-sm" value={f.ref} onChange={set("ref")} placeholder="เช่น RAD M9-02 หรือ https://…" />
            </Field>
          </div>
        </details>
        <AttachmentField type="log" ownerId={log?.id} staged={staged} setStaged={setStaged} />
        <FormFoot onCancel={onClose} onDelete={log ? remove : undefined} saving={pending} />
      </form>
    </Modal>
  );
}
