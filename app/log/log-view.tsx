"use client";

import { useMemo, useState } from "react";
import { CategoryShare, CategoryWeeklyChart } from "@/components/Charts";
import { WorkDetail } from "@/components/WorkDetail";
import { WorkDialog } from "@/components/WorkDialog";
import { ReportDialog } from "@/components/ReportDialog";
import { LogRow, fmtMinutes } from "@/components/items";
import { Empty, PageHead, uniq } from "@/components/ui";
import { addDays, fmtDay, today } from "@/lib/dates";
import { cycleWorkDays } from "@/lib/cycle-work";
import type { Cycle, CycleReview, Log, Note, Project, Topic, WorkCategory } from "@/lib/types";

const RANGES: [string, string][] = [["7", "7 วัน"], ["30", "30 วัน"], ["90", "3 เดือน"], ["all", "ทั้งหมด"]];
type Dialog = { kind: "log"; log?: Log } | { kind: "view"; log: Log } | { kind: "report" } | null;

export function LogView({ projects, logs, topics, categories, cycles, reviews, notes }: { projects: Project[]; logs: Log[]; topics: Topic[]; categories: WorkCategory[]; cycles: Cycle[]; reviews: CycleReview[]; notes: Note[] }) {
  const [dlg, setDlg] = useState<Dialog>(null);
  const [q, setQ] = useState("");
  const [pid, setPid] = useState("all");
  const [range, setRange] = useState("30");
  const [charts, setCharts] = useState(true);
  const t = today();
  const cycleDays = useMemo(() => cycleWorkDays(cycles, reviews, notes), [cycles, reviews, notes]); // cycle work counts as work in the overview
  const byId = new Map(logs.map((l) => [l.id, l]));
  const kidsOf = (id: number) => logs.filter((x) => x.parentId === id);

  const days = useMemo(() => {
    let ls = logs;
    if (pid !== "all") ls = ls.filter((l) => l.area === pid);
    if (range !== "all") ls = ls.filter((l) => l.date >= addDays(t, -Number(range) + 1));
    if (q) {
      const s = q.toLowerCase();
      ls = ls.filter((l) => [l.title, l.detail, l.area, l.ref].join(" ").toLowerCase().includes(s));
    }
    const m = new Map<string, Log[]>();
    ls.forEach((l) => m.set(l.date, [...(m.get(l.date) ?? []), l]));
    return [...m.entries()];
  }, [logs, pid, range, q, t]);

  return (
    <>
      <PageHead title="บันทึกงาน" sub="งานที่ทำในแต่ละวัน จัดตามหมวดงานที่คุณกำหนดเอง (งานแก้เว็บดูที่หน้า โปรเจกต์เว็บ)">
        <button className="btn" onClick={() => setDlg({ kind: "report" })}>สรุปเพื่ออัปเดตงาน</button>
        <button className="btn btn-primary" onClick={() => setDlg({ kind: "log" })}>+ บันทึกงาน</button>
      </PageHead>

      {(logs.length > 0 || cycleDays.length > 0) && (
        <section className="panel mb-5">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">ภาพรวม</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => setCharts(!charts)} aria-expanded={charts}>{charts ? "ซ่อนกราฟ" : "แสดงกราฟ"}</button>
          </header>
          {charts && (
            <div className="mt-3 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div className="min-w-0">
                <div className="lbl mb-2">จำนวนงานต่อสัปดาห์ แยกตามหมวด (12 สัปดาห์)</div>
                <CategoryWeeklyChart logs={logs} categories={categories} cycleDays={cycleDays} />
              </div>
              <div className="min-w-0">
                <div className="lbl mb-2">จำนวนงานตามหมวด (30 วัน)</div>
                <CategoryShare logs={logs} categories={categories} cycleDays={cycleDays} />
              </div>
            </div>
          )}
        </section>
      )}

      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <input className="input min-w-0 flex-[1_1_220px]" type="search" placeholder="ค้นหา ชื่องาน รายละเอียด อ้างอิง" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา" />
        <select className="input w-auto" value={pid} onChange={(e) => setPid(e.target.value)} aria-label="หมวดงาน">
          <option value="all">ทุกหมวดงาน</option>
          {uniq([...categories.map((c) => c.name), ...logs.map((l) => l.area)]).map((a) => <option key={a} value={a}>{a}</option>)}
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

      {dlg?.kind === "view" && <WorkDetail log={dlg.log} categories={categories} cycles={cycles} kids={kidsOf(dlg.log.id)} parent={dlg.log.parentId ? byId.get(dlg.log.parentId) : undefined} onOpenLog={(log) => setDlg({ kind: "view", log })} onEdit={() => setDlg({ kind: "log", log: dlg.log })} onClose={() => setDlg(null)} />}
      {dlg?.kind === "log" && <WorkDialog log={dlg.log} categories={categories} cycles={cycles} parents={logs.filter((x) => x.parentId == null && x.id !== dlg.log?.id)} hasKids={!!dlg.log && kidsOf(dlg.log.id).length > 0} onClose={() => setDlg(null)} />}
      {dlg?.kind === "report" && <ReportDialog logs={logs} topics={topics} projects={projects} onClose={() => setDlg(null)} />}
    </>
  );
}
