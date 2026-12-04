"use client";

import { sameOption, splitOwners, uniqueOptions } from "@/lib/work-options";
import { LOG_STATUS, PRIORITY } from "@/lib/types";
import { useMemo, useState } from "react";
import { CategoryShare, CategoryWeeklyChart } from "@/components/Charts";
import { WorkDetail, type WorkPerson } from "@/components/WorkDetail";
import { WorkTypeFilter, matchesWorkType, type WorkType } from "@/components/WorkTypeFilter";
import { WorkDialog } from "@/components/WorkDialog";
import { ReportDialog } from "@/components/ReportDialog";
import { LogRow, fmtMinutes } from "@/components/items";
import { Empty, PageHead, uniq } from "@/components/ui";
import { addDays, fmtDay, today } from "@/lib/dates";
import { cycleWorkDays } from "@/lib/cycle-work";
import type { Cycle, CycleReview, Log, Note, Project, Topic, WorkCategory } from "@/lib/types";

const RANGES: [string, string][] = [["7", "7 วัน"], ["30", "30 วัน"], ["90", "3 เดือน"], ["all", "ทั้งหมด"]];
type Dialog = { kind: "log"; log?: Log } | { kind: "view"; log: Log } | { kind: "report" } | null;

export function LogView({ initialTask, teams, linked = {}, people, projectOptions, categoryOptions, ownerOptions, defaultOwner, projects, logs, topics, categories, cycles, reviews, notes }: { initialTask?: number; teams: { id: number; name: string; emoji: string; memberIds: number[] }[]; people: WorkPerson[]; projectOptions: string[]; categoryOptions: string[]; ownerOptions: string[]; defaultOwner: string; linked?: Record<number, string[]>; projects: Project[]; logs: Log[]; topics: Topic[]; categories: WorkCategory[]; cycles: Cycle[]; reviews: CycleReview[]; notes: Note[] }) {
  const [dlg, setDlg] = useState<Dialog>(() => { const log = logs.find(l => l.id === initialTask); return log ? { kind: "view", log } : null; });
  const [workType, setWorkType] = useState<WorkType>("all");
  const [q, setQ] = useState("");
  const [pid, setPid] = useState("all");
  const [projectFilter, setProjectFilter] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [range, setRange] = useState("all");
  const [charts, setCharts] = useState(true);
  const t = today();
  const cycleDays = useMemo(() => cycleWorkDays(cycles, reviews, notes), [cycles, reviews, notes]); // cycle work counts as work in the overview
  const byId = new Map(logs.map((l) => [l.id, l]));
  const kidsOf = (id: number) => logs.filter((x) => x.parentId === id);

  const typedLogs = logs.filter(l => matchesWorkType(l, workType));
  const typedCycleDays = workType === "team" ? [] : cycleDays;
  const days = useMemo(() => {
    let ls = logs.filter(l => matchesWorkType(l, workType));
    if (pid !== "all") ls = ls.filter(l => sameOption(l.area, pid));
    if (projectFilter) ls = ls.filter(l => sameOption(l.project, projectFilter));
    if (ownerFilter) ls = ls.filter(l => splitOwners(l.owners).some(name => sameOption(name, ownerFilter)));
    if (statusFilter) ls = ls.filter(l => statusFilter === "pending" ? l.status !== "done" : l.status === statusFilter);
    if (priorityFilter) ls = ls.filter(l => l.priority === priorityFilter);
    if (range !== "all") ls = ls.filter((l) => l.date >= addDays(t, -Number(range) + 1));
    if (q) {
      const s = q.toLowerCase();
      ls = ls.filter((l) => [l.title, l.detail, l.area, l.ref, l.project, l.owners].join(" ").toLowerCase().includes(s));
    }
    const m = new Map<string, Log[]>();
    ls.forEach((l) => m.set(l.date, [...(m.get(l.date) ?? []), l]));
    return [...m.entries()];
  }, [logs, workType, pid, range, q, t, projectFilter, ownerFilter, statusFilter, priorityFilter]);

  return (
    <>
      <PageHead title="งานของฉัน" sub="รวมงานทีมและงานส่วนตัวที่คุณรับผิดชอบ">
        <button className="btn" onClick={() => setDlg({ kind: "report" })}>สรุปเพื่ออัปเดตงาน</button>
        <button className="btn btn-primary" onClick={() => setDlg({ kind: "log" })}>+ เพิ่มงานส่วนตัว</button>
      </PageHead>

      <div className="mb-4"><WorkTypeFilter value={workType} onChange={setWorkType} logs={logs} /></div>
      {(typedLogs.length > 0 || typedCycleDays.length > 0) && (
        <section className="panel mb-5">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">ภาพรวม</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => setCharts(!charts)} aria-expanded={charts}>{charts ? "ซ่อนกราฟ" : "แสดงกราฟ"}</button>
          </header>
          {charts && (
            <div className="mt-3 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div className="min-w-0">
                <div className="lbl mb-2">จำนวนงานต่อสัปดาห์ แยกตามหมวด (12 สัปดาห์)</div>
                <CategoryWeeklyChart logs={typedLogs} categories={categories} cycleDays={typedCycleDays} />
              </div>
              <div className="min-w-0">
                <div className="lbl mb-2">จำนวนงานตามหมวด (30 วัน)</div>
                <CategoryShare logs={typedLogs} categories={categories} cycleDays={typedCycleDays} />
              </div>
            </div>
          )}
        </section>
      )}

      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <input className="input min-w-0 flex-[1_1_220px]" type="search" placeholder="ค้นหา ชื่องาน รายละเอียด อ้างอิง" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา" />
        <select className="input w-auto" value={pid} onChange={(e) => setPid(e.target.value)} aria-label="หมวดงาน">
          <option value="all">ทุกหมวดงาน</option>
          {uniqueOptions([...categories.map((c) => c.name), ...logs.map((l) => l.area)]).map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select className="input !w-auto max-w-64" value={projectFilter} onChange={e => setProjectFilter(e.target.value)} aria-label="กรองตาม Project">
          <option value="">ทุก Project</option>
          {uniqueOptions(logs.map(l => l.project)).map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        <select className="input !w-auto max-w-56" value={ownerFilter} onChange={e => setOwnerFilter(e.target.value)} aria-label="กรองตามเจ้าของ">
          <option value="">ทุกเจ้าของ</option>
          {uniqueOptions(logs.flatMap(l => splitOwners(l.owners))).map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        <select className="input !w-auto" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} aria-label="กรองตามสถานะ">
          <option value="">ทุกสถานะ</option>
          <option value="pending">ยังไม่เสร็จ / ติดปัญหา</option>
          {Object.entries(LOG_STATUS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <select className="input !w-auto" value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)} aria-label="กรองตามความสำคัญ">
          <option value="">ทุกความสำคัญ</option>
          {Object.entries(PRIORITY).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <div className="seg">
          {RANGES.map(([k, l]) => <button key={k} aria-pressed={range === k} onClick={() => setRange(k)}>{l}</button>)}
        </div>
      </div>

      <section className="panel">
        {days.length ? (
          days.map(([d, items]) => (
            <div key={d} className="mt-4 first:mt-0">
              <div className="mb-1 flex items-baseline gap-2.5 border-b border-line px-3 py-1.5">
                <b className="font-display font-semibold">{fmtDay(d)}</b>
                <span className="font-mono text-sm text-muted">{items.length} รายการ{items.some((l) => l.minutes) ? ` · ${fmtMinutes(items.reduce((n, l) => n + (l.minutes ?? 0), 0))}` : ""}</span>
                {d === t && <span className="pill pill-info">วันนี้</span>}
              </div>
              {items.map((l) => <LogRow key={l.id} log={l} projects={projects} categories={categories} onOpen={(log) => setDlg({ kind: "view", log })} parentTitle={l.parentId ? byId.get(l.parentId)?.title : undefined} kidStats={{ done: logs.filter((x) => x.parentId === l.id && x.status === "done").length, total: logs.filter((x) => x.parentId === l.id).length }} />)}
            </div>
          ))
        ) : (
          <Empty title={logs.length ? "ไม่พบรายการตามตัวกรองนี้" : "ยังไม่มีบันทึกงาน"}>
            {logs.length ? "ลองขยายช่วงเวลา หรือล้างคำค้นหา" : "เริ่มจดวันละไม่กี่บรรทัด พอถึงเวลาอัปเดตงานก็กด “สรุปเพื่ออัปเดตงาน”"}
          </Empty>
        )}
      </section>

      {dlg?.kind === "view" && <WorkDetail people={people} linkedWith={linked[dlg.log.id]} log={byId.get(dlg.log.id) ?? dlg.log} categories={categories} cycles={cycles} kids={kidsOf(dlg.log.id)} parent={dlg.log.parentId ? byId.get(dlg.log.parentId) : undefined} onOpenLog={(log) => setDlg({ kind: "view", log })} onEdit={() => setDlg({ kind: "log", log: byId.get(dlg.log.id) ?? dlg.log })} onClose={() => setDlg(null)} />}
      {dlg?.kind === "log" && <WorkDialog promotionTeams={dlg.log && dlg.log.teamId == null ? teams : undefined} defaultOwner={defaultOwner} people={people} projectOptions={projectOptions} categoryOptions={categoryOptions} ownerOptions={ownerOptions} log={dlg.log} categories={categories} cycles={cycles} parents={logs.filter((x) => x.parentId == null && x.id !== dlg.log?.id && (x.teamId ?? null) === (dlg.log?.teamId ?? null))} hasKids={!!dlg.log && kidsOf(dlg.log.id).length > 0} onClose={() => setDlg(null)} />}
      {dlg?.kind === "report" && <ReportDialog logs={typedLogs} topics={topics} projects={projects} onClose={() => setDlg(null)} />}
    </>
  );
}
