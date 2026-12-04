"use client";

import { celebratePet } from "@/components/PetCompanion";

import { ChevronDown, ChevronUp, Maximize, Pencil, Plus, Printer, Search, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { addProgressFor, deleteProgressFor, deleteTaskFor, editProgressFor, updateTaskFor, type TaskPatch } from "@/app/board-actions";
import { MeetingSummary, meetingFilters, meetingProjectName, type MeetingFilter } from "./meeting-view";
import { MentionInput, MentionText } from "@/components/MentionInput";
import { WorkDialog } from "@/components/WorkDialog";
import { useWorkSharing, WorkShareButton } from "@/components/WorkShare";
import { WorkTypeToggle } from "@/components/WorkTypeToggle";
import { WorkChoice } from "@/components/WorkChoice";
import { sameOption, splitOwners, uniqueOptions } from "@/lib/work-options";
import { Avatar } from "@/components/Avatar";
import { toast, toastError } from "@/components/ui";
import { fmtFull, fmtShort, today } from "@/lib/dates";
import type { ProgressTask } from "@/lib/progress";
import { LOG_STATUS, PRIORITY, PRIORITY_RANK, WORK_STATUS, workStatusFor, type LogStatus, type WorkCategory } from "@/lib/types";

type Person = { id: number; name: string; username: string; emoji: string; avatarVer: number };
type TeamLite = { id: number; name: string; emoji: string; memberIds: number[] };

const ORDER: Record<string, number> = { blocked: 0, paused: 1, asking: 2, wip: 3, notstarted: 4, unconfirmed: 5, done: 6, superseded: 7 };
const STATUS_TINT: Record<string, string> = { done: "var(--ok)", wip: "var(--amber)", blocked: "var(--bad)", paused: "var(--bad)", asking: "var(--info)", notstarted: "var(--faint)" };
const ctl = "input !px-2.5 !py-1.5 !text-[.88rem] w-full";
const LEGACY = ["blocked", "unconfirmed", "superseded"] as const; // shown only while some task still has one of these

function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={"flex min-w-0 flex-col gap-1 " + className}>
      <span className="text-xs font-semibold text-ink opacity-75">{label}</span>
      {children}
    </div>
  );
}
const Plain = ({ children }: { children: React.ReactNode }) => <div className="min-h-[2rem] py-1 text-[.9rem] break-words">{children || <span className="text-muted">–</span>}</div>;

/** Every task being followed, one card each: the sheet fields in a strip (all editable) and every progress line below. Changes reach every owner's copy. */
export function ProgressView({ initialPerson = "", initialTask = "", me, week, people, teams, tasks, editable, canWrite, categories, defaultOwner, workCategories }: { initialPerson?: string; initialTask?: string; me: number; week: string; people: Person[]; teams: TeamLite[]; tasks: ProgressTask[]; editable: number[]; canWrite: boolean; categories: string[]; defaultOwner: string; workCategories: WorkCategory[] }) {
  const router = useRouter();
  const [focusedTask, setFocusedTask] = useState(initialTask);
  const [creating, setCreating] = useState(false);
  const [pending, start] = useTransition();
  const presentation = useRef<HTMLDivElement>(null);
  const now = today();
  const [since, setSince] = useState(week);
  const [meetingFilter, setMeetingFilter] = useState<MeetingFilter>("all");
  const [team, setTeam] = useState<number | null>(null);
  const [person, setPerson] = useState(() => people.some(p => String(p.id) === initialPerson) ? initialPerson : "");
  const [projectFilter, setProjectFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [status, setStatus] = useState<string>("all");
  const [q, setQ] = useState("");
  const [prio, setPrio] = useState<string>("");
  const run = (fn: () => Promise<unknown>, ok?: string) =>
    start(async () => {
      try {
        await fn();
        if (ok) toast(ok);
        router.refresh();
      } catch (e) {
        toastError(e);
      }
    });
  const save = (t: ProgressTask, patch: TaskPatch) => run(async () => {
    await updateTaskFor(t.userId, t.logId, patch);
    if (patch.status === "done" && t.status !== "done") celebratePet();
  });

  const inTeam = (id: number) => team == null || !!teams.find((t) => t.id === team)?.memberIds.includes(id);
  const needle = q.trim().toLowerCase();
  const projectOptions = uniqueOptions(tasks.map(t => t.project));
  const categoryOptions = uniqueOptions([...categories, ...tasks.map(t => t.category)]);
  const knownNames = people.flatMap(p => [p.name, p.username]);
  const typedOwners = uniqueOptions(tasks.filter(t => team == null || t.teamId === team).flatMap(t => splitOwners(t.ownersText))).filter(name => !knownNames.some(known => sameOption(known, name)));
  const matchesOwner = (t: ProgressTask) => {
    if (!person) return true;
    if (person.startsWith("name:")) return splitOwners(t.ownersText).some(name => sameOption(name, person.slice(5)));
    const p = people.find(p => p.id === Number(person));
    return !!p && (t.ownerIds.includes(p.id) || splitOwners(t.ownersText).some(name => sameOption(name, p.name) || sameOption(name, p.username)));
  };
  const scoped = tasks.filter((t) =>
    (!focusedTask || t.key === focusedTask) && (team == null || t.teamId === team) && matchesOwner(t) &&
    (!categoryFilter || sameOption(t.category, categoryFilter)) &&
    (!prio || (prio === "any" ? !!t.priority : t.priority === prio)) &&
    (!needle || `${t.title} ${t.project} ${t.category} ${t.ownersText}`.toLowerCase().includes(needle)));
  const base = scoped.filter(t => !projectFilter || sameOption(meetingProjectName(t), projectFilter));
  const selectedFilter = meetingFilters(now, since).find(card => card.id === meetingFilter);
  const rows = base
    .filter(t => (status === "all" || t.status === status) && (!selectedFilter || selectedFilter.matches(t)))
    .sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) || (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9) || (b.lastAt || b.doneDate).localeCompare(a.lastAt || a.doneDate));
  const end = now;

  if (teams.length === 0) return <div className="glass rounded-xl p-5 text-sm text-muted">คุณยังไม่ได้เป็นสมาชิกทีม เมื่อเข้าร่วมทีมแล้วจึงจะเห็นงานของทีมนั้น</div>;

  return (
    <div ref={presentation} className="meeting-dashboard">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-muted">ติดตามงานที่ต้องอัปเดตร่วมกันในทีม</span><div className="flex flex-wrap gap-2 print:hidden"><button className="btn" onClick={() => { const el = presentation.current; if (document.fullscreenElement) document.exitFullscreen().catch(toastError); else if (el?.requestFullscreen) el.requestFullscreen().catch(toastError); }}><Maximize size={16} /> เต็มจอ</button><button className="btn" onClick={() => window.print()}><Printer size={16} /> พิมพ์สรุป</button>{canWrite && teams.length > 0 && <button className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} /> เพิ่มงานทีม</button>}</div></div>
      {focusedTask && <div className="mb-3 flex flex-wrap items-center gap-2 text-sm print:hidden"><button className="btn btn-sm" onClick={() => { setFocusedTask(""); router.replace("/board?tab=progress"); }}>ดูงานทีมทั้งหมด</button></div>}
      {creating && <WorkDialog teams={teams} defaultOwner={defaultOwner} people={people} projectOptions={projectOptions} categoryOptions={categoryOptions} categories={workCategories} cycles={[]} onClose={() => setCreating(false)} />}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <label className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">ติดตามอัปเดตตั้งแต่ <input className="input !w-auto" type="date" value={since} max={now} onChange={e => { if (e.target.value && e.target.value <= now) setSince(e.target.value); }} /></label>
        <span className="text-xs text-muted">งานค้างแสดงทุกช่วงเวลา</span>
      </div>
      <MeetingSummary scoped={scoped} base={base} now={now} since={since} filter={meetingFilter} onFilter={value => { setMeetingFilter(value); setStatus("all"); }} project={projectFilter} onProject={setProjectFilter} />
      <div className="mb-5 flex flex-wrap items-center gap-2 print:hidden">
        <div className="relative min-w-48 flex-1 sm:max-w-72 sm:flex-none">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input className="input !pl-9" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหางาน Project หมวด" aria-label="ค้นหางาน" />
        </div>
        {teams.length > 0 && (
          <select className="input !w-auto" value={team ?? ""} onChange={(e) => { setTeam(e.target.value ? Number(e.target.value) : null); setPerson(""); setProjectFilter(""); }} aria-label="กรองตามทีม">
            <option value="">ทุกทีม</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{`${t.emoji} ${t.name}`.trim()}</option>)}
          </select>
        )}
        <select className="input !w-auto" value={person} onChange={(e) => setPerson(e.target.value)} aria-label="กรองตามคน">
          <option value="">ทุกคน</option>
          {people.filter((p) => inTeam(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          {typedOwners.map(name => <option key={name} value={"name:" + name}>{name}</option>)}
        </select>
        <select className="input !w-auto max-w-64" value={projectFilter} onChange={e => setProjectFilter(e.target.value)} aria-label="กรองตาม Project">
          <option value="">ทุก Project</option>
          {uniqueOptions(tasks.map(meetingProjectName)).map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        <select className="input !w-auto max-w-56" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} aria-label="กรองตามหมวด">
          <option value="">ทุกหมวด</option>
          {categoryOptions.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        <select className="input !w-auto" value={prio} onChange={(e) => setPrio(e.target.value)} aria-label="กรองตามความสำคัญ">
          <option value="">ทุกความสำคัญ</option>
          <option value="any">มีระดับความสำคัญ</option>
          {Object.entries(PRIORITY).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <select className="input !w-auto" value={status} onChange={e => { setStatus(e.target.value); setMeetingFilter("all"); }} aria-label="สถานะงาน">
          <option value="all">ทุกสถานะ</option>
          {[...WORK_STATUS, ...LEGACY.filter(k => base.some(t => t.status === k))].map(k => <option key={k} value={k}>{LOG_STATUS[k][0]}</option>)}
        </select>
        <button className="btn btn-sm ml-auto" onClick={() => { setMeetingFilter("all"); setStatus("all"); setProjectFilter(""); setTeam(null); setPerson(""); setCategoryFilter(""); setPrio(""); setQ(""); }}>ล้างตัวกรอง</button>
      </div>
      <p className="mb-3 hidden text-lg font-bold print:block">งานทีม · ติดตามอัปเดต {fmtFull(since)} – {fmtFull(now)}</p>
      <div className="mb-3 flex flex-wrap items-center gap-2"><h2 className="text-lg font-bold text-ink">{selectedFilter?.label ?? "รายการงานทีม"}</h2><span className="text-sm text-muted">{rows.length} งาน</span>{meetingFilter !== "all" && <button className="btn btn-sm print:hidden" onClick={() => setMeetingFilter("all")}>ดูทุกสถานะ</button>}</div>

      {rows.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line-2 px-6 py-10 text-center text-sm text-muted">ไม่มีงานที่ตรงกับตัวกรอง</div>
      ) : (
        <div className={"flex flex-col gap-5 " + (pending ? "opacity-80" : "")}>
          {rows.map((t, i) => (
            <TaskCard key={t.key} initialExpanded={focusedTask === t.key} teamName={`${teams.find(team => team.id === t.teamId)?.emoji ?? ""} ${teams.find(team => team.id === t.teamId)?.name ?? ""}`.trim()} i={i + 1} t={t} week={since} end={end} edit={canWrite && editable.includes(t.userId)} people={people.filter(p => teams.find(team => team.id === t.teamId)?.memberIds.includes(p.id))} categories={categoryOptions} categoryColors={workCategories} projectOptions={projectOptions} ownerOptions={typedOwners} save={save} run={run} pending={pending} />
          ))}
        </div>
      )}
      {!canWrite && <p className="mt-3 text-sm text-muted">กำลังดูงานของคนอื่นอยู่ จึงแก้ไม่ได้</p>}
    </div>
  );
}

/** Owners as chips: remove with ×, add from the list of accounts. The text is what the task stores ("Arm, Aomsin"). */
function Owners({ t, people, ownerOptions, edit, save }: { t: ProgressTask; people: Person[]; ownerOptions: string[]; edit: boolean; save: (t: ProgressTask, p: TaskPatch) => void }) {
  const [typed, setTyped] = useState("");
  const names = (t.ownersText ? t.ownersText.split(/[,;\n]/) : t.ownerIds.map((id) => people.find((p) => p.id === id)?.name ?? "")).map((x) => x.trim()).filter(Boolean);
  const match = (n: string) => people.find((p) => p.username.toLowerCase() === n.toLowerCase() || p.name.toLowerCase() === n.toLowerCase());
  const taken = new Set(names.map((n) => match(n)?.id).filter((x): x is number => x != null));
  const free = people.filter((p) => !taken.has(p.id));
  const commit = (list: string[]) => save(t, { owners: list.join(", ") });
  return (
    <div className="flex min-h-[2rem] flex-wrap items-center gap-1.5">
      {names.length === 0 && !edit && <span className="text-sm text-muted">–</span>}
      {names.map((n) => {
        const p = match(n);
        return (
          <span key={n} className="inline-flex items-center gap-1 rounded-full bg-sunk py-0.5 pr-1.5 pl-0.5 text-[.82rem]">
            {p ? <Avatar user={p} size={20} /> : <span className="w-1.5" />}{p?.name ?? n}
            {edit && <button type="button" className="rounded-full p-0.5 text-muted hover:text-bad print:hidden" aria-label={`เอา ${n} ออก`} onClick={() => commit(names.filter((x) => x !== n))}><X size={12} /></button>}
          </span>
        );
      })}
      {edit && free.length > 0 && (
        <select className="input !w-auto !py-0.5 !text-[.82rem] print:hidden" value="" aria-label="เพิ่มผู้รับผิดชอบ" onChange={(e) => { const p = people.find((x) => x.id === Number(e.target.value)); if (p) commit([...names, p.name]); }}>
          <option value="">+ เพิ่มคน</option>
          {free.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      {edit && <form className="flex min-w-0 items-center gap-1 print:hidden" onSubmit={e => {
        e.preventDefault();
        const value = typed.trim();
        if (!value || names.some(name => sameOption(name, value))) return;
        commit([...names, value]);
        setTyped("");
      }}>
        <WorkChoice wrapperClassName="w-32" className="input !py-1 !text-[.82rem]" value={typed} onValueChange={setTyped} options={ownerOptions.filter(name => !names.some(n => sameOption(n, name)))} placeholder="พิมพ์ชื่อ" aria-label="กรอกชื่อเจ้าของ" onConfirm={name => { if (name && !names.some(n => sameOption(n, name))) commit([...names, name]); setTyped(""); }} />
        <button type="submit" className="btn btn-sm" disabled={!typed.trim()}>เพิ่ม</button>
      </form>}
    </div>
  );
}

function TaskCard({ i, t, initialExpanded, teamName, week, end, edit, people, categories, categoryColors, projectOptions, ownerOptions, save, run, pending }: { i: number; t: ProgressTask; initialExpanded: boolean; teamName: string; week: string; end: string; edit: boolean; people: Person[]; categories: string[]; categoryColors: WorkCategory[]; projectOptions: string[]; ownerOptions: string[]; save: (t: ProgressTask, p: TaskPatch) => void; run: (fn: () => Promise<unknown>, ok?: string) => void; pending: boolean }) {
  const sharing = useWorkSharing();
  const myLogId = t.userId === sharing.me ? t.logId : sharing.linked[t.key];
  const [expanded, setExpanded] = useState(initialExpanded);
  const [adding, setAdding] = useState(false);
  const [at, setAt] = useState(today());
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<{ id: number; at: string; text: string } | null>(null);
  const [more, setMore] = useState(false);
  const hasMore = edit || !!(t.detail || t.ref || t.subs.length);
  const tint = STATUS_TINT[t.status] ?? "var(--faint)";
  const pc = PRIORITY[t.priority]?.[1] ?? "";
  const pillStyle = { background: `color-mix(in srgb, ${tint} 16%, transparent)`, color: t.status === "notstarted" ? "var(--ink)" : tint, border: `1px solid color-mix(in srgb, ${tint} 40%, transparent)` };

  return (
    <article className="glass relative overflow-visible rounded-3xl break-inside-avoid focus-within:z-20" style={pc ? { backgroundImage: `linear-gradient(115deg, color-mix(in srgb, ${pc} var(--priority-glass-tint), transparent), color-mix(in srgb, ${pc} 6%, transparent) 55%, transparent)`, borderColor: `color-mix(in srgb, ${pc} 55%, transparent)`, boxShadow: `0 10px 36px color-mix(in srgb, ${pc} 22%, transparent), inset 0 1px 0 rgba(255,255,255,.3)` } : undefined}>
      <div className="h-1.5 rounded-t-3xl" style={{ background: pc ? `linear-gradient(90deg, ${pc}, ${tint})` : `linear-gradient(90deg, ${tint}, color-mix(in srgb, ${tint} 30%, transparent))` }} />
      <div className="px-5 pt-3"><span className="chip">{teamName}</span></div>
      <header className="flex flex-wrap items-start gap-3 px-5 pt-2">
        <span className="mt-1 grid size-9 shrink-0 place-items-center rounded-xl bg-brand font-mono text-sm font-bold text-brand-on shadow-md">{i}</span>
        {edit ? (
          <textarea key={t.title} className="input min-w-0 flex-1 basis-64 !min-h-0 !border-transparent !bg-transparent !px-2 !py-1 !text-[1.4rem] !leading-snug font-extrabold tracking-tight text-ink hover:!border-line focus:!bg-surface" rows={Math.max(1, Math.ceil(t.title.length / 60))} defaultValue={t.title} aria-label="ชื่องาน" onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== t.title) save(t, { title: v }); }} />
        ) : <h3 className="min-w-0 flex-1 basis-64 text-[1.4rem] leading-snug font-extrabold tracking-tight break-words text-ink">{t.title}</h3>}
        {edit ? (
          <select key={"p" + t.priority} className="cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-semibold" style={pc ? { background: pc, color: "#111", border: "1px solid transparent" } : { background: "transparent", color: "var(--ink)", border: "1px dashed var(--line-2)" }} defaultValue={t.priority} aria-label="ความสำคัญ" onChange={(e) => save(t, { priority: e.target.value })}>
            <option value="" style={{ color: "initial" }}>ความสำคัญ: –</option>
            {Object.entries(PRIORITY).map(([k, [label]]) => <option key={k} value={k} style={{ color: "initial" }}>{label}</option>)}
          </select>
        ) : pc ? <span className="rounded-full px-3.5 py-1.5 text-sm font-bold" style={{ background: pc, color: "#111" }}>{PRIORITY[t.priority][0]}</span> : null}
        {edit ? (
          <select key={t.status} className="cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-semibold" style={pillStyle} defaultValue={t.status} aria-label="สถานะ" onChange={(e) => save(t, { status: e.target.value })}>
            {workStatusFor(t.status).map((k: LogStatus) => <option key={k} value={k} style={{ color: "initial" }}>{LOG_STATUS[k][0]}</option>)}
          </select>
        ) : <span className="rounded-full px-3.5 py-1.5 text-sm font-semibold" style={pillStyle}>{LOG_STATUS[t.status as keyof typeof LOG_STATUS]?.[0] ?? t.status}</span>}
        {edit && myLogId != null && t.ownerIds.includes(sharing.me) && <WorkTypeToggle logId={myLogId} teamId={t.teamId} />}
        {edit && myLogId != null && <WorkShareButton id={myLogId} teamId={t.teamId} className="btn btn-sm print:hidden" />}
        {edit && (
          <button type="button" className="btn btn-ghost btn-sm !px-2 text-muted hover:text-bad print:hidden" aria-label="ลบงานนี้"
            onClick={() => { if (window.confirm(`ลบงาน "${t.title}" ทิ้งเลยไหม? ลบแล้วกู้คืนไม่ได้`)) run(() => deleteTaskFor(t.userId, t.logId), "ลบงานแล้ว"); }}>
            <Trash2 size={15} />
          </button>
        )}
      </header>

      <div className="mx-5 mt-4 grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl bg-surface/50 p-4 md:grid-cols-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.9fr)]">
        <Field label="หมวด">
          {edit ? (
            <WorkChoice key={t.category} optionColors={categoryColors} className={ctl} defaultValue={t.category} options={categories} placeholder="เลือกหรือพิมพ์หมวดใหม่" aria-label="หมวดงาน" onCommit={category => { if (!sameOption(category, t.category)) save(t, { category }); }} />
          ) : <Plain>{t.category}</Plain>}
        </Field>
        <Field label="Project">
          {edit ? <WorkChoice key={t.project} className={ctl} defaultValue={t.project} options={projectOptions} placeholder="เลือกหรือพิมพ์ Project ใหม่" aria-label="Project" onCommit={project => { if (!sameOption(project, t.project)) save(t, { project }); }} /> : <Plain>{t.project}</Plain>}
        </Field>
        <Field label="Target date">
          {edit ? <input key={"t" + t.targetDate} type="date" className={ctl} defaultValue={t.targetDate} aria-label="Target date" onChange={(e) => save(t, { targetDate: e.target.value })} /> : <Plain>{t.targetDate && fmtShort(t.targetDate)}</Plain>}
        </Field>
        <Field label="Date done">
          {edit ? <input key={"d" + t.doneDate} type="date" className={ctl} defaultValue={t.doneDate} aria-label="Date done" onChange={(e) => save(t, { doneDate: e.target.value })} /> : <Plain>{t.doneDate && fmtShort(t.doneDate)}</Plain>}
        </Field>
        <Field label="เจ้าของ" className="col-span-2 md:col-span-4 xl:col-span-1"><Owners t={t} people={people} ownerOptions={ownerOptions} edit={edit} save={save} /></Field>
      </div>

      {(t.subTotal > 0 || hasMore) && (
        <div className="mx-5 mt-3 flex items-center gap-3 text-sm">
          {t.subTotal > 0 && <span className="text-ink">งานย่อย {t.subDone}/{t.subTotal}</span>}
          {hasMore && <button type="button" className="text-accent print:hidden" onClick={() => setMore(!more)}>{more ? "ซ่อนรายละเอียดงาน" : "รายละเอียดงาน"}</button>}
        </div>
      )}
      {more && (
        <div className="mx-5 mt-2 flex flex-col gap-2 rounded-2xl border border-line px-4 py-3 text-sm text-ink">
          {edit ? <Field label="รายละเอียดงาน"><textarea key={t.detail} className="input min-h-24" defaultValue={t.detail} onBlur={e => { if (e.target.value.trim() !== t.detail) save(t, { detail: e.target.value }); }} /></Field> : t.detail && <p className="whitespace-pre-wrap break-words">{t.detail}</p>}
          {edit ? <Field label="อ้างอิง"><input key={t.ref} className="input" defaultValue={t.ref} onBlur={e => { if (e.target.value.trim() !== t.ref) save(t, { ref: e.target.value }); }} /></Field> : t.ref && <p className="break-all">{/^https?:\/\//.test(t.ref) ? <a className="text-accent underline" href={t.ref} target="_blank" rel="noreferrer">{t.ref}</a> : <>อ้างอิง: {t.ref}</>}</p>}
          {t.subs.length > 0 && <ul>{t.subs.map((s, k) => <li key={k} className={s.done ? "line-through opacity-70" : ""}>{s.done ? "✓" : "○"} {s.title}</li>)}</ul>}
        </div>
      )}

      <section className="px-5 pt-4 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className="btn btn-ghost btn-sm !px-0 font-bold" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />} ความคืบหน้า <span className="rounded-full bg-sunk px-2 py-0.5 text-xs font-semibold">{t.history.length}</span><span className="text-xs text-muted">{expanded ? "ย่อประวัติ" : "ดูประวัติ"}</span></button>
          {edit && !adding && <button type="button" className="btn btn-sm print:hidden" onClick={() => { setAt(today()); setExpanded(true); setAdding(true); }}><Plus size={14} /> เพิ่มความคืบหน้า</button>}
        </div>
        {!expanded && t.history[0] && <div className="mt-2 flex items-center gap-2 min-w-0 text-sm text-muted"><span className="shrink-0 font-mono text-xs font-semibold">{fmtShort(t.history[0].at)}</span><p className="min-w-0 truncate"><MentionText text={t.history[0].text} /></p></div>}
        {!expanded && !t.history.length && <p className="mt-2 text-xs text-muted">ยังไม่มีความคืบหน้า</p>}
        {expanded && <div className="mt-3">
        {edit && adding && (
          <form className="mb-3 flex flex-wrap items-start gap-2 rounded-xl border border-line bg-surface/70 p-3 print:hidden" onSubmit={(e) => { e.preventDefault(); run(() => addProgressFor(t.userId, t.logId, at, text), "เพิ่มความคืบหน้าแล้ว"); setText(""); setAdding(false); }}>
            <input className="input !w-auto !py-1" type="date" value={at} onChange={(e) => setAt(e.target.value)} aria-label="วันที่ของความคืบหน้า" required />
            <MentionInput teamId={t.teamId} wrapperClassName="flex-1 basis-48" className="input !py-1" maxLength={2000} rows={2} value={text} onValueChange={setText} placeholder="ความคืบหน้าล่าสุด" aria-label="ความคืบหน้า" autoFocus />
            <button type="submit" className="btn btn-primary btn-sm" disabled={pending || !text.trim()}>เพิ่ม</button>
            <button type="button" className="btn btn-sm" onClick={() => setAdding(false)}>ยกเลิก</button>
          </form>
        )}
        {t.history.length === 0 && !adding && <p className="text-sm text-ink">ยังไม่มีความคืบหน้า</p>}
        <ol className="flex flex-col gap-2">
          {t.history.map((u) => {
            const now = u.at >= week && u.at <= end;
            return (
              <li key={u.id} className="group grid grid-cols-[4.75rem_minmax(0,1fr)] items-start gap-3 rounded-xl border border-line px-3 py-2.5" style={now ? { borderColor: "var(--brand)", background: "color-mix(in srgb, var(--brand) 9%, transparent)" } : undefined}>
                {editing?.id === u.id ? (
                  <form className="col-span-2 flex flex-wrap items-start gap-2" onSubmit={(e) => { e.preventDefault(); run(() => editProgressFor(t.userId, u.id, editing.at, editing.text), "แก้แล้ว"); setEditing(null); }}>
                    <input className="input !w-auto !py-1" type="date" value={editing.at} onChange={(e) => setEditing({ ...editing, at: e.target.value })} required />
                    <MentionInput teamId={t.teamId} wrapperClassName="flex-1 basis-48" className="input !py-1" maxLength={2000} rows={2} value={editing.text} onValueChange={text => setEditing({ ...editing, text })} autoFocus />
                    <button type="submit" className="btn btn-primary btn-sm" disabled={pending || !editing.text.trim()}>บันทึก</button>
                    <button type="button" className="btn btn-sm" onClick={() => setEditing(null)}>ยกเลิก</button>
                  </form>
                ) : (
                  <>
                    <span className="rounded-lg bg-sunk px-2 py-1 text-center font-mono text-xs font-semibold text-ink">{fmtShort(u.at)}</span>
                    <p className="min-w-0 text-[.95rem] leading-relaxed whitespace-pre-wrap break-words text-ink">
                      <MentionText text={u.text} />
                      {edit && (
                        <span className="ml-2 inline-flex gap-0.5 align-middle opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 print:hidden">
                          <button type="button" className="btn btn-ghost btn-sm !px-1" aria-label="แก้ความคืบหน้า" onClick={() => setEditing({ id: u.id, at: u.at, text: u.text })}><Pencil size={13} /></button>
                          <button type="button" className="btn btn-ghost btn-sm !px-1" aria-label="ลบความคืบหน้า" onClick={() => { if (window.confirm("ลบความคืบหน้านี้?")) run(() => deleteProgressFor(t.userId, u.id), "ลบแล้ว"); }}><Trash2 size={13} /></button>
                        </span>
                      )}
                    </p>
                  </>
                )}
              </li>
            );
          })}
        </ol>
        </div>}
      </section>
    </article>
  );
}
