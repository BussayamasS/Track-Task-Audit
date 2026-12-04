"use client";

import { celebratePet } from "@/components/PetCompanion";

import { CalendarDays, Check, ClipboardList, MessageSquare, Plus, Users, X } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { deleteLog, saveWork } from "@/app/actions";
import { today } from "@/lib/dates";
import { LOG_STATUS, PRIORITY, workStatusFor, type Cycle, type Log, type WorkCategory } from "@/lib/types";
import { MentionInput } from "./MentionInput";
import { WorkChoice, workOptionColor, workOptionTint } from "./WorkChoice";
import { useWorkSharing, WorkShareButton } from "./WorkShare";
import { uniqueOptions, sameOption } from "@/lib/work-options";
import { Avatar } from "./Avatar";
import type { WorkPerson } from "./WorkDetail";
import { AttachmentField } from "./Attachments";
import { uploadImages } from "@/lib/attach-client";
import { Field, FormFoot, Modal, Row, toast, toastError } from "./ui";

const QUICK_MINUTES = [15, 30, 60, 120, 240];

type ChoiceChip = { value: string; label: string; color?: string };
function ChoiceChips({ label, choices, value, onSelect }: { label: string; choices: ChoiceChip[]; value: string; onSelect: (value: string) => void }) {
  return <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
    {choices.map(choice => {
      const selected = sameOption(value, choice.value);
      const color = choice.color ?? "var(--accent)";
      return <button key={choice.value} type="button" aria-pressed={selected} onClick={() => onSelect(choice.value)}
        className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${selected ? "shadow-sm" : "hover:brightness-95"}`}
        style={{ ...workOptionTint(color), borderColor: selected ? color : `color-mix(in srgb, ${color} 25%, var(--line))`, boxShadow: selected ? `0 0 0 1px ${color}` : undefined }}>
        {selected && <Check size={14} className="shrink-0" />}{choice.label}
      </button>;
    })}
  </div>;
}

const STATUS_COLORS: Record<string, string> = { notstarted: "var(--muted)", wip: "var(--amber)", paused: "var(--bad)", asking: "var(--info)", done: "var(--ok)", blocked: "var(--bad)" };

function WorkSection({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return <section className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-surface/45 p-3 sm:p-4">
    <h3 className="flex items-center gap-2.5 border-b border-line pb-2.5 text-sm font-bold text-ink">
      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">{icon}</span>
      {title}
    </h3>
    {children}
  </section>;
}


/** Record any piece of work that is not a web project: checking data, coordinating, meetings, reports, whatever the user files it under. */
export function WorkDialog({ log, categories, cycles, people = [], projectOptions = [], categoryOptions = [], ownerOptions = [], defaultOwner = "", defaultDate, parents = [], hasKids = false, teams, promotionTeams: suppliedPromotionTeams, onClose }: {
  log?: Log | null;
  teams?: { id: number; name: string; emoji: string; memberIds: number[] }[];
  promotionTeams?: { id: number; name: string; emoji: string; memberIds: number[] }[];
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
  const sharing = useWorkSharing();
  const promotionTeams = suppliedPromotionTeams ?? (sharing.canWrite && log && log.teamId == null && !log.parentId && log.projectId == null ? sharing.teams : undefined);
  const [pending, start] = useTransition();
  const [teamId, setTeamId] = useState<number | null>(log?.teamId ?? null);
  const [customCategory, setCustomCategory] = useState(false);
  const [ownerDraft, setOwnerDraft] = useState("");
  const [staged, setStaged] = useState<File[]>([]);
  const [f, setF] = useState({
    date: log?.date ?? defaultDate ?? today(),
    title: log?.title ?? "",
    categoryId: log?.categoryId ?? (null as number | null),
    categoryName: categories.find(c => c.id === log?.categoryId)?.name ?? log?.area ?? "",
    status: log?.status ?? (teams ? "notstarted" : "done"),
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
  const categoryNames = uniqueOptions([...categories.map(c => c.name), ...categoryOptions]);
  const categoryChoices = uniqueOptions([...categoryNames, f.categoryName]).map(name => ({ value: name, label: name, color: workOptionColor(name, categories) }));
  const selectedTeam = (teams ?? promotionTeams ?? sharing.teams).find(t => t.id === teamId);
  const availableOwners = people.filter(p => (teamId == null || selectedTeam?.memberIds.includes(p.id)) && !ownerNames.some(name => findPerson(name)?.id === p.id));
  const availableParents = parents.filter(p => (p.teamId ?? null) === teamId);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (teams && teamId == null) { toast("กรุณาเลือกทีม", true); return; }
    start(async () => {
      try {
        const savedId = await saveWork({ ...f, teamId: teams || promotionTeams ? teamId : undefined, owners: uniqueOptions([...ownerNames, ownerDraft]).join(", "), doneDate: f.status === "done" ? f.doneDate : "", id: log?.id, minutes: f.minutes ? Number(f.minutes) : null, cycleId: f.cycleId ? Number(f.cycleId) : null, parentId: f.parentId ? Number(f.parentId) : null });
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
    <Modal title={log ? (log.teamId != null ? "แก้ไขงานทีม" : "แก้ไขงานส่วนตัว") : teams ? "เพิ่มงานทีม" : "เพิ่มงานส่วนตัว"} onClose={onClose} fit>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" autoComplete="off">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
        <WorkSection title="ข้อมูลงาน" icon={<ClipboardList size={18} />}>
          {log && <div className="self-start"><WorkShareButton id={log.id} rootId={log.parentId} teamId={log.teamId} /></div>}
          {teams && <Field label="ทีม *"><ChoiceChips label="เลือกทีม" value={teamId == null ? "" : String(teamId)} choices={teams.map(t => ({ value: String(t.id), label: `${t.emoji} ${t.name}`.trim() }))} onSelect={value => setTeamId(Number(value))} /></Field>}
          {promotionTeams && promotionTeams.length > 0 && !log?.parentId && <Field label="ประเภทงาน / เปลี่ยนเป็นงานทีม"><ChoiceChips label="ประเภทงาน" value={teamId == null ? "" : String(teamId)} choices={[{ value: "", label: "งานส่วนตัว" }, ...promotionTeams.map(t => ({ value: String(t.id), label: `${t.emoji} ${t.name}`.trim() }))]} onSelect={value => { setTeamId(value ? Number(value) : null); setF(current => ({ ...current, parentId: "" })); }} />{teamId != null && <span className="text-xs text-muted">งานนี้จะแสดงในงานทีมเมื่อบันทึก และอัปเดตจากทั้งสองหน้าได้</span>}</Field>}
          <Field label="ชื่องาน *" htmlFor="w_title">
            <input id="w_title" className="input" value={f.title} onChange={set("title")} required autoFocus placeholder="เช่น ตรวจยอดรายวันงวด พ.ย. · ประชุมกับฝ่ายบัญชี · ทำรายงาน RAD M9-01" />
          </Field>

          <Field label="หมวดงาน">
            <ChoiceChips label="หมวดงาน" value={f.categoryName} choices={[{ value: "", label: "ไม่ระบุ" }, ...categoryChoices]} onSelect={categoryName => { setF(current => ({ ...current, categoryName })); setCustomCategory(false); }} />
            <button type="button" className="btn btn-sm self-start" onClick={() => setCustomCategory(!customCategory)}><Plus size={14} /> เพิ่มหมวดใหม่</button>
            {customCategory && <input className="input" value={f.categoryName} maxLength={60} onChange={set("categoryName")} placeholder="พิมพ์ชื่อหมวดงานใหม่" aria-label="ชื่อหมวดงานใหม่" autoFocus />}
            {f.categoryName.trim() && !categories.some(c => sameOption(c.name, f.categoryName)) && <span className="text-xs text-muted">ระบบจะบันทึกหมวดนี้ให้เลือกในครั้งถัดไป</span>}
          </Field>

          <Field label="โปรเจกต์ที่เกี่ยวข้อง (ถ้ามี)" htmlFor="w_proj">
            <WorkChoice id="w_proj" className="input" value={f.project} onValueChange={project => setF(current => ({ ...current, project }))} options={projectOptions} maxLength={200} placeholder="เลือก Project หรือพิมพ์ชื่อใหม่" />
            {f.project.trim() && !projectOptions.some(p => sameOption(p, f.project)) && <span className="text-xs text-muted">จะเพิ่ม Project นี้เมื่อบันทึกงาน</span>}
          </Field>
          <Field label="รายละเอียดงาน" htmlFor="w_detail">
            <textarea id="w_detail" className="input !min-h-24" value={f.detail} onChange={set("detail")} placeholder="รายละเอียด ขอบเขตงาน หรือสิ่งที่ต้องตรวจสอบ" />
          </Field>
        </WorkSection>
        <WorkSection title="ผู้รับผิดชอบ" icon={<Users size={18} />}>
          <Field label="เจ้าของงาน" >
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line-2 p-2">
              {ownerNames.map(name => {
                const person = findPerson(name);
                return <span key={name} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 py-1 pr-2 pl-1 text-sm">
                  {person && <Avatar user={person} size={23} />} {person?.name ?? name}
                  <button type="button" className="rounded-full p-1 text-muted hover:text-bad" aria-label={"เอา " + name + " ออก"} onClick={() => setOwners(ownerNames.filter(n => n !== name))}><X size={13} /></button>
                </span>;
              })}
              {availableOwners.map(person => <button key={person.id} type="button" className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-sm text-muted hover:border-accent hover:text-ink" onClick={() => setOwners([...ownerNames, person.name])}><Avatar user={person} size={22} /> {person.name} <Plus size={13} /></button>)}
            </div>
            <div className="flex gap-2">
              <WorkChoice wrapperClassName="flex-1" className="input" value={ownerDraft} onValueChange={setOwnerDraft} options={uniqueOptions([...ownerOptions, ...people.map(p => p.name)]).filter(name => !ownerNames.some(n => sameOption(n, name)))} maxLength={200} placeholder="เลือกหรือพิมพ์ชื่ออื่น" aria-label="ชื่อเจ้าของเพิ่มเติม" onConfirm={addOwnerDraft} />
              <button type="button" className="btn btn-sm" disabled={!ownerDraft.trim()} onClick={() => addOwnerDraft()}>เพิ่ม</button>
            </div>
          </Field>
        </WorkSection>
        <WorkSection title="สถานะและกำหนดเวลา" icon={<CalendarDays size={18} />}>
          <Field label="สถานะ"><ChoiceChips label="สถานะ" value={f.status} choices={workStatusFor(f.status).map(k => ({ value: k, label: LOG_STATUS[k][0], color: STATUS_COLORS[k] ?? "var(--muted)" }))} onSelect={value => set("status")({ target: { value } })} /></Field>
          <Field label="ความสำคัญ"><ChoiceChips label="ความสำคัญ" value={f.priority} choices={[{ value: "", label: "ไม่ระบุ" }, ...Object.entries(PRIORITY).map(([value, [label, color]]) => ({ value, label, color }))]} onSelect={value => set("priority")({ target: { value } })} /></Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="วันที่เริ่ม" htmlFor="w_date"><input id="w_date" className="input" type="date" value={f.date} onChange={set("date")} required /></Field>
            <Field label="กำหนดเสร็จ (Target date)" htmlFor="w_target"><input id="w_target" className="input" type="date" value={f.targetDate} onChange={set("targetDate")} /></Field>
            <Field label="วันที่เสร็จจริง" htmlFor="w_done"><input id="w_done" className="input" type="date" value={f.status === "done" ? f.doneDate : ""} onChange={set("doneDate")} disabled={f.status !== "done"} /></Field>
          </div>
        </WorkSection>
        <WorkSection title="บันทึกความคืบหน้า" icon={<MessageSquare size={18} />}>
          <Field label="ความคืบหน้า (ถ้ามี)" htmlFor="w_progress">
            <MentionInput id="w_progress" teamId={teamId} allowedOwners={f.owners} className="input !min-h-24" value={f.progressText} onValueChange={progressText => setF(current => ({ ...current, progressText }))} placeholder="สิ่งที่ทำไปล่าสุด หรือสิ่งที่กำลังรอ" maxLength={2000} />
          </Field>
          <Field label="วันที่อัปเดตความคืบหน้า" htmlFor="w_progress_date">
            <input id="w_progress_date" className="input" type="date" value={f.progressDate} onChange={set("progressDate")} required={!!f.progressText.trim()} />
          </Field>
        </WorkSection>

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
            {!hasKids && availableParents.length > 0 && <Field label="เป็นงานย่อยของงานใหญ่" htmlFor="w_parent">
              <select id="w_parent" className="input" value={f.parentId} onChange={set("parentId")}><option value="">ไม่ใช่ (เป็นงานปกติ)</option>{availableParents.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
            </Field>}
            <Field label="อ้างอิง (ลิงก์ ไฟล์ เลขที่เอกสาร)" htmlFor="w_ref">
              <input id="w_ref" className="input font-mono text-sm" value={f.ref} onChange={set("ref")} placeholder="เช่น RAD M9-02 หรือ https://…" />
            </Field>
          </div>
        </details>
        <AttachmentField type="log" ownerId={log?.id} staged={staged} setStaged={setStaged} />
        </div>
        <div className="shrink-0 border-t border-line bg-surface px-4 py-3 sm:px-5">
          <FormFoot onCancel={onClose} onDelete={log ? remove : undefined} saving={pending} saveLabel={log ? "บันทึกการแก้ไข" : "เพิ่มงาน"} />
        </div>
      </form>
    </Modal>
  );
}
