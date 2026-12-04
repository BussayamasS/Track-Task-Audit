"use client";

import { AlertTriangle, CalendarClock, CheckCircle2, ClipboardList, MessageSquare, Hourglass } from "lucide-react";
import { addDays } from "@/lib/dates";
import type { ProgressTask } from "@/lib/progress";
import { sameOption, uniqueOptions } from "@/lib/work-options";

export type MeetingFilter = "open" | "overdue" | "due" | "stale" | "waiting" | "done" | "all";
export const isOpen = (t: ProgressTask) => t.status !== "done" && t.status !== "superseded";
const isWaiting = (t: ProgressTask) => ["blocked", "paused", "asking"].includes(t.status);
export const meetingProjectName = (t: ProgressTask) => t.project || "ไม่ระบุโปรเจกต์";

export function meetingFilters(now: string, since: string) {
  const until = addDays(now, 7);
  const overdue = (t: ProgressTask) => isOpen(t) && !!t.targetDate && t.targetDate < now;
  const due = (t: ProgressTask) => isOpen(t) && !!t.targetDate && t.targetDate >= now && t.targetDate <= until;
  const stale = (t: ProgressTask) => isOpen(t) && !t.history.some(u => u.at >= since && u.at <= now);
  const completed = (t: ProgressTask) => t.status === "done" && !!t.doneDate && t.doneDate >= since && t.doneDate <= now;
  const waiting = (t: ProgressTask) => isOpen(t) && isWaiting(t);
  return [
    { id: "open", label: "งานที่ยังต้องติดตาม", matches: isOpen, icon: ClipboardList, color: "var(--accent)", description: "ทุกงานที่ยังไม่ปิด" },
    { id: "overdue", label: "เกินกำหนด", matches: overdue, icon: AlertTriangle, color: "var(--bad)", description: "เลย Target Date แล้ว" },
    { id: "due", label: "ใกล้ถึงกำหนด", matches: due, icon: CalendarClock, color: "var(--amber)", description: "วันนี้ – 7 วันข้างหน้า" },
    { id: "stale", label: "รออัปเดตความคืบหน้า", matches: stale, icon: MessageSquare, color: "var(--info)", description: "ไม่มีบันทึกตั้งแต่วันที่เลือก" },
    { id: "waiting", label: "ติดปัญหา / รอคำตอบ", matches: waiting, icon: Hourglass, color: "var(--bad)", description: "ต้องติดตามหรือช่วยกันตัดสินใจ" },
    { id: "done", label: "เสร็จในรอบนี้", matches: completed, icon: CheckCircle2, color: "var(--ok)", description: "ตามวันที่เสร็จจริง" },
  ] as const;
}

export function MeetingSummary({ scoped, base, now, since, filter, onFilter, project, onProject }: {
  scoped: ProgressTask[]; base: ProgressTask[]; now: string; since: string;
  filter: MeetingFilter; onFilter: (value: MeetingFilter) => void; project: string; onProject: (value: string) => void;
}) {
  const filters = meetingFilters(now, since);
  const overdue = filters[1].matches;
  const waiting = filters[4].matches;
  const groups = uniqueOptions(scoped.map(meetingProjectName)).map(name => {
    const list = scoped.filter(t => sameOption(meetingProjectName(t), name));
    return { name, total: list.length, active: list.filter(isOpen).length, done: list.filter(t => t.status === "done").length, overdue: list.filter(overdue).length, waiting: list.filter(waiting).length, otherClosed: list.filter(t => t.status === "superseded").length };
  }).sort((a,b) => b.active - a.active || b.overdue - a.overdue || a.name.localeCompare(b.name, "th"));
  return <div className="mb-5 space-y-3">
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {filters.map(card => <button key={card.id} type="button" aria-pressed={filter === card.id} className="glass flex min-h-28 flex-col items-start gap-1 rounded-2xl p-4 text-left transition-colors hover:bg-surface" style={filter === card.id ? { outline: `2px solid ${card.color}`, outlineOffset: -2 } : undefined} onClick={() => onFilter(filter === card.id ? "all" : card.id)}>
        <span className="flex items-center gap-2 text-sm font-semibold"><card.icon size={17} style={{ color: card.color }} />{card.label}</span>
        <span className="font-mono text-4xl font-extrabold" style={{ color: card.color }}>{base.filter(card.matches).length}</span>
        <span className="text-xs text-muted">{card.description}</span>
      </button>)}
    </div>
    <section className="panel">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-lg font-bold">ภาพรวมตามโปรเจกต์</h3><span className="text-sm text-muted">{groups.length} โปรเจกต์ · {scoped.length} งาน</span></div>
      <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {groups.map(g => <button key={g.name} className={`rounded-xl border bg-surface/70 px-4 py-3 text-left hover:border-accent ${project === g.name ? "border-accent" : "border-line"}`} onClick={() => { onProject(project === g.name ? "" : g.name); }} aria-pressed={project === g.name}>
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold break-words">{g.name}</span><span className="text-xs font-semibold text-muted">ค้าง {g.active} / {g.total}</span></div>
          <div className="my-2 flex h-2 overflow-hidden rounded-full bg-sunk" aria-label={`เสร็จ ${g.done} ค้าง ${g.active}`}><i className="bg-ok" style={{ width: `${g.done / g.total * 100}%` }} /><i className="bg-amber" style={{ width: `${g.active / g.total * 100}%` }} /></div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs"><span className="text-ok">เสร็จ {g.done}</span><span className="text-ink">ค้าง {g.active}</span>{g.overdue > 0 && <span className="text-bad">เกินกำหนด {g.overdue}</span>}{g.waiting > 0 && <span className="text-muted">รอติดตาม {g.waiting}</span>}{g.otherClosed > 0 && <span className="text-muted">ปิดรายการอื่น {g.otherClosed}</span>}</div>
        </button>)}
        {!groups.length && <p className="text-sm text-muted">ยังไม่มีงานทีม</p>}
      </div>
    </section>
  </div>;
}
