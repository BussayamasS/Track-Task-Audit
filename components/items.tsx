"use client";

import Link from "next/link";
import { MentionText } from "./MentionInput";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toggleItemDone } from "@/app/actions";
import { cycleState, isClosed, progress } from "@/lib/cycle";
import { fmtShort, today } from "@/lib/dates";
import { LOG_STATUS, LOG_TYPES, TOPIC_STATUS, type Cycle, type Log, type Project, type Topic, type WorkCategory } from "@/lib/types";
import { ImageIcon } from "lucide-react";
import { Pill, ProjTag, toastError } from "./ui";
import { WorkShareButton } from "./WorkShare";
import { WorkTypeToggle } from "./WorkTypeToggle";

export const fmtMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} ชม.${m % 60 ? ` ${m % 60} น.` : ""}` : `${m} น.`);

export function LogRow({ log, projects, categories, onOpen, showDate, parentTitle, kidStats, kind }: { log: Log; projects: Project[]; categories?: WorkCategory[]; onOpen: (l: Log) => void; showDate?: boolean; parentTitle?: string; kidStats?: { done: number; total: number }; kind?: "cycle" | "general" }) {
  const general = log.projectId == null;
  const cat = general ? categories?.find((c) => c.id === log.categoryId) : undefined;
  return (
    <div className="flex flex-wrap items-start gap-1 sm:flex-nowrap">
    <button
      type="button"
      onClick={() => onOpen(log)}
      className="row-hover grid min-w-0 flex-1 basis-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-3 py-3 text-left sm:basis-0"
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        {general ? (
          <span className="inline-flex items-center gap-1.5 text-[.8rem] font-semibold whitespace-nowrap">
            <i className="inline-block size-2 rounded-full" style={{ background: cat?.color ?? "var(--faint)" }} />
            {cat?.name ?? (log.area || "ไม่ระบุหมวด")}
          </span>
        ) : (
          <>
            <ProjTag project={projects.find((p) => p.id === log.projectId)} />
            {log.area && <span className="chip">{log.area}</span>}
            <span className="chip">{LOG_TYPES[log.type] ?? "อื่นๆ"}</span>
          </>
        )}
        {general && <span className={log.teamId != null ? "pill pill-info" : "chip"}>{log.teamId != null ? "งานทีม" : "งานส่วนตัว"}</span>}
        {general && log.minutes ? <span className="font-mono text-xs text-muted">{fmtMinutes(log.minutes)}</span> : null}
        {kind && <span className={kind === "cycle" ? "pill pill-brand" : "chip"}>{kind === "cycle" ? "งวดงาน" : "ไม่ใช่งวดงาน"}</span>}
        {parentTitle && <span className="chip" title="งานย่อยของงานใหญ่">↳ {parentTitle.length > 28 ? parentTitle.slice(0, 28) + "…" : parentTitle}</span>}
        {kidStats && kidStats.total > 0 && <span className={`pill ${kidStats.done === kidStats.total ? "pill-ok" : "pill-info"}`}>งานย่อย {kidStats.done}/{kidStats.total}</span>}
        {log.project && <span className="chip">{log.project}</span>}
        {log.owners && <span className="chip" title="ผู้รับผิดชอบ">👤 {log.owners}</span>}
        {log.updates.length > 0 && <span className="pill pill-info" title="ความคืบหน้าที่จดไว้">ความคืบหน้า {log.updates.length}</span>}
        {log.targetDate && log.status !== "done" && <span className={`pill ${log.targetDate < today() ? "pill-bad" : ""}`} title="เป้าหมายเสร็จ">เป้าหมาย {fmtShort(log.targetDate)}</span>}
        {log.attachCount > 0 && <span className="inline-flex items-center gap-1 text-xs text-muted" title="มีรูปแนบ"><ImageIcon size={13} />{log.attachCount}</span>}
        {showDate && <span className="font-mono text-xs text-muted">{fmtShort(log.date)}</span>}
      </div>
      <div><Pill map={LOG_STATUS} value={log.status} /></div>
      <div className="col-span-2 font-medium">
        {log.title} {log.ref && <span className="ref">{log.ref}</span>}
      </div>
      {log.detail && <div className="col-span-2 whitespace-pre-wrap text-[.88rem] text-muted">{log.detail}</div>}
      {log.updates[0] && <div className="col-span-2 line-clamp-2 text-[.88rem] text-muted"><span className="font-mono text-xs font-semibold text-ink">ล่าสุด {fmtShort(log.updates[0].at)}</span> <MentionText text={log.updates[0].text} /></div>}
    </button>
    <div className="flex shrink-0 flex-wrap items-start gap-2 px-3 pb-3 sm:px-0 sm:pr-2 sm:pt-3 sm:pb-0">
      {general && log.parentId == null && <WorkTypeToggle logId={log.id} teamId={log.teamId} />}
      <WorkShareButton id={log.id} rootId={log.parentId} teamId={log.teamId} />
    </div>
    </div>
  );
}

export const isOpenTopic = (x: Topic) => x.status === "open" || x.status === "waiting";
export const isDue = (x: Topic) => isOpenTopic(x) && !!x.followUp && x.followUp <= today();

export function TopicCard({ topic, cycles, onOpen }: { topic: Topic; cycles: Cycle[]; onOpen: (t: Topic) => void }) {
  const due = isDue(topic);
  const cyc = cycles.find((c) => c.id === topic.cycleId);
  return (
    <button type="button" onClick={() => onOpen(topic)} className="flex min-w-0 flex-col gap-1.5 rounded-2xl border border-line bg-surface px-4 py-3.5 text-left transition-colors hover:border-line-2 hover:bg-accent-wash">
      <div className="flex items-start justify-between gap-2.5">
        <span className="font-semibold">{topic.title}</span>
        <Pill map={TOPIC_STATUS} value={topic.status} />
      </div>
      <div className="text-sm text-muted">
        {topic.dept || "ไม่ระบุฝ่าย"}
        {topic.contact && " · " + topic.contact}
        {cyc && " · " + cyc.label}
        {topic.attachCount > 0 && <span className="ml-2 inline-flex items-center gap-1 text-xs" title="มีรูปแนบ"><ImageIcon size={13} />{topic.attachCount}</span>}
      </div>
      {topic.followUp && isOpenTopic(topic) && (
        <div className={`text-sm ${due ? "font-semibold text-bad" : "text-muted"}`}>
          ตามต่อ {fmtShort(topic.followUp)}{due && " (ถึงกำหนดแล้ว)"}
        </div>
      )}
      {topic.answer && (
        <div className="whitespace-pre-wrap rounded-lg bg-ok-soft px-2.5 py-1.5 text-[.88rem]">
          <b className="text-ok">คำตอบ:</b> {topic.answer.length > 180 ? topic.answer.slice(0, 180) + "…" : topic.answer}
        </div>
      )}
    </button>
  );
}

export function useToggleItem() {
  const router = useRouter();
  const [, start] = useTransition();
  return (id: number) =>
    start(async () => {
      try {
        await toggleItemDone(id);
        router.refresh();
      } catch (e) {
        toastError(e);
      }
    });
}

export function CycleStrip({ cycle, onNew }: { cycle: Cycle | null; onNew: () => void }) {
  const toggle = useToggleItem();
  if (!cycle)
    return (
      <div className="cycle-card mb-5 flex flex-wrap items-start justify-between gap-3 p-5">
        <div>
          <h2 className="text-lg font-bold">ยังไม่มีงวดงาน</h2>
          <p className="mt-1 text-sm text-muted">ใส่วันเริ่มงวดจริง ระบบตั้งชื่องวดตามเดือนของข้อมูลที่ตรวจให้ แล้วกดเติม timeline จากแม่แบบ</p>
        </div>
        <button className="btn btn-primary" onClick={onNew}>+ สร้างงวด</button>
      </div>
    );
  const st = cycleState(cycle);
  const t = today();
  const steps = cycle.items.filter((m) => m.level === 0); // the main steps; their sub-lines live on the Cycles page
  const next = steps.find((m) => !isClosed(m.status));
  const pr = progress(cycle.items);
  return (
    <div className="cycle-card mb-5 px-5 pt-5 pb-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-sm text-muted">งวดปัจจุบัน</div>
          <h2 className="text-xl font-bold"><Link href="/cycles" className="hover:underline">{cycle.label}</Link></h2>
          <div className="text-sm text-muted">
            ส่งตรวจล่วงหน้า <span className="font-mono">{fmtShort(cycle.preDate)}</span> · เริ่มงวด <span className="font-mono">{fmtShort(cycle.startDate)}</span> · ปิดงวด <span className="font-mono">{fmtShort(cycle.endDate)}</span>
          </div>
        </div>
        <div className="text-right">
          <div className="mb-2"><WorkShareButton id={cycle.id} kind="cycle" /></div>
          <div className={`font-display text-[2rem] leading-none font-bold ${st.warn ? "text-amber" : "text-accent"}`}>{st.big}</div>
          <div className="text-sm text-muted">{st.text}</div>
          {pr.total > 0 && (
            <Link href="/cycles" className="mt-1 inline-block text-sm text-accent hover:underline">เสร็จ {pr.done}/{pr.total} รายการ · ดูรายละเอียด</Link>
          )}
        </div>
      </div>
      {steps.length ? (
        <div className="mt-3.5 overflow-x-auto pb-2.5">
          <div className="strip">
            {steps.map((m) => {
              const done = m.status === "done";
              const late = !isClosed(m.status) && !!m.date && m.date < t;
              const cls = ["ms", done && "done", late && "late", m === next && !late && "next", m.date === t && "is-today"].filter(Boolean).join(" ");
              return (
                <div key={m.id} className={cls}>
                  <button type="button" className="dot" onClick={() => toggle(m.id)} aria-label={(done ? "ยกเลิกเสร็จ: " : "ทำเครื่องหมายเสร็จ: ") + m.title} />
                  <span className="d">{m.date ? fmtShort(m.date) : " "}</span>
                  <span className="t">{m.title}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="py-2 text-sm text-muted">ยังไม่มีขั้นตอนในงวดนี้ <Link className="text-accent" href="/cycles">เพิ่มรายการ</Link></p>
      )}
    </div>
  );
}
