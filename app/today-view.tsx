"use client";

import Link from "next/link";
import { useState } from "react";
import { CycleDialog } from "@/components/CycleDialog";
import { WorkDetail, type WorkPerson } from "@/components/WorkDetail";
import { Subtasks, subtaskStats } from "@/components/Subtasks";
import { WorkDialog } from "@/components/WorkDialog";
import { TopicPopup } from "@/components/TopicDetail";
import { CycleStrip, LogRow, TopicCard, fmtMinutes, isDue, isOpenTopic } from "@/components/items";
import { AlertTriangle, ClipboardCheck, MessagesSquare } from "lucide-react";
import { Empty, PageHead, Pill, uniq } from "@/components/ui";
import { currentCycle } from "@/lib/cycle";
import { fmtLong, today, ymd } from "@/lib/dates";
import { ITEM_STATUS } from "@/lib/types";
import type { Cycle, CycleKind, CycleReview, Log, Note, Project, TemplateItem, Topic, WorkCategory } from "@/lib/types";

type Dialog = { kind: "log"; log?: Log } | { kind: "view"; log: Log } | { kind: "topic"; topic?: Topic } | { kind: "cycle" } | null;
const TONES = { brand: "bg-accent-soft text-accent", amber: "bg-amber-soft text-amber", info: "bg-info-soft text-info" } as const;
function Stat({ icon, tone, value, label }: { icon: React.ReactNode; tone: keyof typeof TONES; value: number; label: string }) {
  return (
    <div className="stat">
      <div className={`stat-icon ${TONES[tone]}`}>{icon}</div>
      <div className="min-w-0">
        <div className="font-mono text-2xl leading-none font-semibold text-ink tnum">{value}</div>
        <div className="mt-1 text-[.84rem] text-muted">{label}</div>
      </div>
    </div>
  );
}
type Activity = { projectId: number; name: string; files: number };

export function TodayView({ linked = {}, people, projectOptions, categoryOptions, ownerOptions, defaultOwner, projects, logs, topics, cycles, template, activity, categories, reviews, notes, kinds }: { people: WorkPerson[]; projectOptions: string[]; categoryOptions: string[]; ownerOptions: string[]; defaultOwner: string; linked?: Record<number, string[]>; projects: Project[]; logs: Log[]; topics: Topic[]; cycles: Cycle[]; template: TemplateItem[]; activity: Activity[]; categories: WorkCategory[]; reviews: CycleReview[]; notes: Note[]; kinds: CycleKind[] }) {
  const [dlg, setDlg] = useState<Dialog>(null);
  const t = today();
  const cur = currentCycle(cycles);
  // one "current cycle" card per kind of cycle (M9, M81 ...) that has one running
  const curs = kinds.map((k) => currentCycle(cycles.filter((c) => c.kindId === k.id))).filter((c): c is Cycle => !!c);
  const todays = logs.filter((l) => l.date === t);
  const todayMinutes = todays.reduce((n, l) => n + (l.minutes ?? 0), 0);
  const kidsOf = (id: number) => logs.filter((x) => x.parentId === id);
  const byId = new Map(logs.map((l) => [l.id, l]));
  const extras = (l: Log) => ({ parentTitle: l.parentId ? byId.get(l.parentId)?.title : undefined, kidStats: subtaskStats(kidsOf(l.id)) });
  // the big tasks (and plain tasks) that have something dated today, either themselves or in a subtask
  const tops = logs.filter((l) => (l.parentId == null || !byId.has(l.parentId)) && (l.date === t || kidsOf(l.id).some((k) => k.date === t)));
  // everything on the cycle pages that belongs to today: lines changed today (not still "not started"), lines added today,
  // lines dated today, rounds of checks / report notes dated today, and reminders / knowledge notes added today
  type CW = { key: string; label: string; status?: string; text: string; cycle: string; tags: string[] };
  const cycleWork: CW[] = [
    ...cycles.flatMap((c) =>
      c.items.flatMap((i): CW[] => {
        const changed = i.updatedAt != null && ymd(new Date(i.updatedAt)) === t && i.status !== "todo";
        const added = i.createdAt != null && ymd(new Date(i.createdAt)) === t;
        const dated = i.date === t;
        if (!changed && !added && !dated) return [];
        return [{ key: "i" + i.id, label: i.title, status: i.status, text: i.result, cycle: c.label, tags: [added && "เพิ่มวันนี้", dated && "กำหนดวันนี้"].filter(Boolean) as string[] }];
      }),
    ),
    ...reviews
      .filter((r) => r.date === t)
      .map((r): CW => ({ key: "r" + r.id, label: r.topic, status: r.status, text: r.result, cycle: cycles.find((c) => c.id === r.cycleId)?.label ?? "งวดงาน", tags: [] })),
    ...notes
      .filter((n) => ymd(new Date(n.createdAt)) === t)
      .map((n): CW => ({ key: "n" + n.id, label: n.title, text: "", cycle: n.kind === "remind" ? "เตือนตอนทำงวด" : "ความรู้", tags: ["เพิ่มวันนี้"] })),
  ];
  const doneToday = todays.length + cycleWork.length;
  const pending = logs.filter((l) => l.status !== "done" && l.date !== t).slice(0, 8);
  const follow = topics.filter(isOpenTopic).sort((a, b) => (a.followUp || "9").localeCompare(b.followUp || "9")).slice(0, 8);
  const close = () => setDlg(null);

  return (
    <>
      <PageHead title={fmtLong(t)} sub="วันนี้ทำอะไรไปบ้าง และมีอะไรต้องตามต่อ">
        <button className="btn" onClick={() => setDlg({ kind: "topic" })}>+ หัวข้อคุย</button>
        <Link className="btn" href="/projects">โปรเจกต์เว็บ</Link>
        <button className="btn btn-primary" onClick={() => setDlg({ kind: "log" })}>+ บันทึกงาน</button>
      </PageHead>

      {activity.map((a) => (
        <div key={a.projectId} className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber/30 bg-amber-soft px-4 py-3 text-sm text-ink">
          <span>
            วันนี้แก้ไฟล์ใน <b>{a.name}</b> ไป <b className="font-mono">{a.files}</b> ไฟล์ แต่ยังไม่ได้บันทึกงาน
          </span>
          <Link className="btn btn-sm" href="/projects">ดูโปรเจกต์เว็บ</Link>
        </div>
      ))}

      <div className="mb-5 grid grid-cols-3 gap-2.5 sm:gap-3">
        <Stat icon={<ClipboardCheck size={20} />} tone="brand" value={doneToday} label="งานที่ทำวันนี้" />
        <Stat icon={<AlertTriangle size={20} />} tone="amber" value={logs.filter((l) => l.status !== "done").length} label="ยังไม่เสร็จ / ติดปัญหา" />
        <Stat icon={<MessagesSquare size={20} />} tone="info" value={topics.filter(isDue).length} label={`ถึงกำหนดตาม (ค้างทั้งหมด ${topics.filter(isOpenTopic).length})`} />
      </div>

      {curs.length ? curs.map((c) => <CycleStrip key={c.id} cycle={c} onNew={() => setDlg({ kind: "cycle" })} />) : <CycleStrip cycle={null} onNew={() => setDlg({ kind: "cycle" })} />}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <section className="panel">
            <header className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold">งานที่ทำวันนี้ <span className="font-mono text-sm text-muted">{doneToday}</span>{todayMinutes > 0 && <span className="ml-2 text-sm font-normal text-muted">รวม {fmtMinutes(todayMinutes)}</span>}</h2>
              <button className="btn btn-sm" onClick={() => setDlg({ kind: "log" })}>+ เพิ่ม</button>
            </header>
            {tops.length || cycleWork.length ? (
              <>
              {tops.map((l) => (
                <div key={l.id} className="mb-1.5 last:mb-0">
                  <LogRow log={l} projects={projects} categories={categories} onOpen={(log) => setDlg({ kind: "view", log })} parentTitle={undefined} kidStats={extras(l).kidStats} kind={l.cycleId ? "cycle" : "general"} />
                  <Subtasks parent={l} kids={kidsOf(l.id)} onOpen={(log) => setDlg({ kind: "view", log })} />
                </div>
              ))}
              {cycleWork.map((w) => (
                <Link key={w.key} href="/cycles" className="row-hover mb-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl px-2 py-2 last:mb-0">
                  <span className="pill pill-brand">งวดงาน</span>
                  <span className="chip">{w.cycle}</span>
                  {w.status && <Pill map={ITEM_STATUS} value={w.status as keyof typeof ITEM_STATUS} />}
                  {w.tags.map((tg) => <span key={tg} className="pill pill-ok">{tg}</span>)}
                  <span className="min-w-0 break-words font-medium text-ink">{w.label}</span>
                  {w.text && <span className="min-w-0 truncate text-sm text-muted">{w.text.length > 70 ? w.text.slice(0, 70) + "…" : w.text}</span>}
                </Link>
              ))}
              </>
            ) : (
              <Empty title="ยังไม่มีบันทึกวันนี้">กด “+ เพิ่ม” หรือปุ่ม N แล้วจดสั้นๆ ว่าทำอะไร เลือกหมวดงานที่ตรงที่สุด จะตรวจข้อมูล ประชุม ประสานงาน หรือทำรายงานก็ได้ งานแก้เว็บไปจดที่หน้า โปรเจกต์เว็บ</Empty>
            )}
          </section>
          {pending.length > 0 && (
            <section className="panel">
              <header className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold">ยังไม่เสร็จ / ติดปัญหา</h2>
                <Link className="text-sm text-accent" href="/log">ดูทั้งหมด</Link>
              </header>
              {pending.map((l) => <LogRow key={l.id} log={l} projects={projects} categories={categories} showDate onOpen={(log) => setDlg({ kind: "view", log })} {...extras(l)} />)}
            </section>
          )}
        </div>
        <section className="panel">
          <header className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">หัวข้อที่ต้องตาม</h2>
            <Link className="text-sm text-accent" href="/topics">ดูทั้งหมด</Link>
          </header>
          <div className="flex flex-col gap-3">
            {follow.length ? (
              follow.map((x) => <TopicCard key={x.id} topic={x} cycles={cycles} onOpen={(topic) => setDlg({ kind: "topic", topic })} />)
            ) : (
              <Empty title="ไม่มีหัวข้อค้าง">เวลาคุยกับฝ่ายอื่นแล้วยังไม่ได้คำตอบ ให้จดไว้ที่นี่</Empty>
            )}
          </div>
        </section>
      </div>

      {dlg?.kind === "view" && <WorkDetail people={people} linkedWith={linked[dlg.log.id]} log={byId.get(dlg.log.id) ?? dlg.log} categories={categories} cycles={cycles} kids={kidsOf(dlg.log.id)} parent={dlg.log.parentId ? byId.get(dlg.log.parentId) : undefined} onOpenLog={(log) => setDlg({ kind: "view", log })} onEdit={() => setDlg({ kind: "log", log: dlg.log })} onClose={close} />}
      {dlg?.kind === "log" && <WorkDialog defaultOwner={defaultOwner} people={people} projectOptions={projectOptions} categoryOptions={categoryOptions} ownerOptions={ownerOptions} log={dlg.log} categories={categories} cycles={cycles} parents={logs.filter((x) => x.parentId == null && x.id !== dlg.log?.id)} hasKids={!!dlg.log && kidsOf(dlg.log.id).length > 0} onClose={close} />}
      {dlg?.kind === "topic" && <TopicPopup topic={dlg.topic} cycles={cycles} depts={uniq(topics.map((x) => x.dept))} defaultCycleId={cur?.id} onClose={close} />}
      {dlg?.kind === "cycle" && <CycleDialog kinds={kinds} template={template} onClose={close} />}
    </>
  );
}
