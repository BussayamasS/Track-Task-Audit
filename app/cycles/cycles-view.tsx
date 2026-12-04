"use client";

import { OrphanReviews, ReportNotesDialog, ReviewDialog } from "@/components/ReviewPanel";
import { REPORT_GROUP, REPORT_TITLES } from "@/lib/template-seed";
import { REVIEW_TOPICS, reviewTopic, type CycleReview } from "@/lib/types";
import { ChevronDown, ClipboardCheck, ImageIcon, Link2, MessageSquare, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { deleteItem, setItemStatus } from "@/app/actions";
import { CycleDialog } from "@/components/CycleDialog";
import { WorkShareButton } from "@/components/WorkShare";
import type { TeamCycle } from "@/lib/cycle-group";
import { ItemDialog } from "@/components/ItemDialog";
import { TopicPopup } from "@/components/TopicDetail";
import { isOpenTopic } from "@/components/items";
import { Empty, PageHead, toastError, uniq } from "@/components/ui";
import { currentCycle, cycleState, isClosed, progress, subtreeEnd } from "@/lib/cycle";
import { fmtShort, today } from "@/lib/dates";
import { ITEM_STATUS, splitTags, type Cycle, type CycleItem, type CycleKind, type Note, type NoteKind, type NotePhase, type TemplateItem, type Topic } from "@/lib/types";
import { NoteDialog } from "@/components/NoteDialog";
import { CycleReminders, KnowledgeBoard, NoteDetail, RemindersBoard } from "@/components/NotesBoard";

type Dialog =
  | { kind: "cycle"; cycle?: Cycle }
  | { kind: "item"; cycle: Cycle; item?: CycleItem; parent?: CycleItem | null }
  | { kind: "topic"; topic?: Topic; cycleId?: number; itemId?: number; dept?: string }
  | { kind: "note"; note?: Note; noteKind?: NoteKind; phase?: NotePhase; cycleId?: number | null }
  | { kind: "noteView"; note: Note }
  | { kind: "reportNotes"; cycleId: number; title: string }
  | { kind: "review"; cycleId: number; topic: string }
  | null;
type Tab = "cycle" | "remind" | "know";

export function CyclesView({ cycles: allCycles, kinds, topics, template, reviews, notes, teamCycles, sharedWith }: { reviews: CycleReview[]; cycles: Cycle[]; kinds: CycleKind[]; topics: Topic[]; template: TemplateItem[]; notes: Note[]; teamCycles: TeamCycle[]; sharedWith: Record<number, { id: number; name: string }[]> }) {
  const [kindFilter, setKindFilter] = useState<number | null>(null);
  const cycles = kindFilter == null ? allCycles : allCycles.filter((c) => c.kindId === kindFilter); // the cycle list; dialogs below get allCycles
  const [tab, setTab] = useState<Tab>("cycle");
  const router = useRouter();
  const [, start] = useTransition();
  const [dlg, setDlg] = useState<Dialog>(null);
  const [sub, setSub] = useState<"steps" | "reports">("steps");
  const cur = currentCycle(cycles);
  const [selected, setSelected] = useState<number | null>(cur?.id ?? cycles[0]?.id ?? null);
  const t = today();
  const depts = uniq([...topics.map((x) => x.dept), ...cycles.flatMap((c) => c.items.map((i) => i.dept))]);

  const changeStatus = (id: number, status: string) =>
    start(async () => {
      try {
        await setItemStatus(id, status);
        router.refresh();
      } catch (e) {
        toastError(e);
      }
    });

  const removeItem = (it: CycleItem, hasKids: boolean) => {
    if (!window.confirm(hasKids ? `ลบ “${it.title}” และรายการย่อยทั้งหมด?` : `ลบ “${it.title}”?`)) return;
    start(async () => {
      try {
        await deleteItem(it.id);
        router.refresh();
      } catch (e) {
        toastError(e);
      }
    });
  };

  /** Render items[from, to) as rows; a line with lines under it becomes a collapsible group. */
  const branch = (c: Cycle, from: number, to: number): ReactNode[] => {
    const out: ReactNode[] = [];
    const items = c.items;
    for (let i = from; i < to; ) {
      const it = items[i];
      const end = subtreeEnd(items, i);
      const linked = topics.filter((x) => x.itemId === it.id);
      const openLinked = linked.filter(isOpenTopic).length;
      const isReport = REPORT_TITLES.includes(it.title);
      const isCheck = it.level === 2 && REVIEW_TOPICS.includes(it.title); // a check under "prepare the data before the cycle"
      const rounds = isReport ? reviews.filter((r) => r.cycleId === c.id && r.topic === it.title) : isCheck ? reviews.filter((r) => r.cycleId === c.id && reviewTopic(r.topic) === it.title) : []; // newest first
      const late = !isClosed(it.status) && !!it.date && it.date < t;
      const row = (
        <div className="row-hover group flex items-start gap-2.5 px-2 py-2">
          <select className="status-select mt-0.5" data-s={it.status} value={it.status} aria-label={"สถานะ: " + it.title} onChange={(e) => changeStatus(it.id, e.target.value)}>
            {Object.entries(ITEM_STATUS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
          </select>
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setDlg({ kind: "item", cycle: c, item: it })}>
            <span className={`block ${it.level === 0 ? "font-semibold text-ink" : "font-medium"} ${isClosed(it.status) ? "text-muted line-through decoration-1" : ""}`}>{it.title}</span>
            {(it.dept || it.link || it.attachCount > 0 || linked.length > 0 || it.result || it.note || rounds.length > 0) && (
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[.82rem] text-muted">
                {it.dept && <span className="chip">{it.dept}</span>}
                {linked.length > 0 && (
                  <span className={`inline-flex items-center gap-1 ${openLinked ? "font-semibold text-amber" : ""}`} title="หัวข้อที่คุยกับฝ่ายอื่นเรื่องนี้">
                    <MessageSquare size={13} />{linked.length}
                  </span>
                )}
                {rounds.length > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-ink" title={isReport ? "โน้ตการแก้รายงาน" : "รอบตรวจที่บันทึกไว้"}>
                    <ClipboardCheck size={13} />
                    {isReport
                      ? `แก้ล่าสุด ${fmtShort(rounds[0].date)}: ${rounds[0].result.length > 50 ? rounds[0].result.slice(0, 50) + "…" : rounds[0].result} · ${rounds.length} ครั้ง`
                      : `ตรวจล่าสุด ${fmtShort(rounds[0].date)}${rounds[0].count != null ? ` · ${rounds[0].count.toLocaleString()} รายการ` : ""} · ${rounds.length} รอบ`}
                  </span>
                )}
                {it.link && <Link2 size={13} aria-label="มีลิงก์" />}
                {it.attachCount > 0 && <span className="inline-flex items-center gap-1" title="มีรูปแนบ"><ImageIcon size={13} />{it.attachCount}</span>}
                {it.result && <span className="font-medium text-ink">ผล: {it.result.length > 90 ? it.result.slice(0, 90) + "…" : it.result}</span>}
                {!it.result && it.note && <span className="truncate">{it.note.split("\n")[0].slice(0, 110)}</span>}
              </span>
            )}
          </button>
          <span className={`mt-0.5 min-w-[3.4rem] text-right font-mono text-[.78rem] ${late ? "font-semibold text-bad" : "text-muted"}`}>{fmtShort(it.date)}</span>
          {isReport && (
            <button type="button" className="btn btn-ghost btn-sm !px-1.5 opacity-60 group-hover:opacity-100 focus-visible:opacity-100" aria-label={"โน้ตการแก้รายงาน: " + it.title} title="โน้ตการแก้รายงาน" onClick={() => setDlg({ kind: "reportNotes", cycleId: c.id, title: it.title })}>
              <ClipboardCheck size={15} />
            </button>
          )}
          {isCheck && (
            <button type="button" className="btn btn-ghost btn-sm !px-1.5 opacity-60 group-hover:opacity-100 focus-visible:opacity-100" aria-label={"บันทึกรอบตรวจ: " + it.title} title="บันทึกรอบตรวจ" onClick={() => setDlg({ kind: "review", cycleId: c.id, topic: it.title })}>
              <ClipboardCheck size={15} />
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm !px-1.5 opacity-60 group-hover:opacity-100 focus-visible:opacity-100" aria-label={"ลบ " + it.title} title="ลบรายการ" onClick={(e) => { e.preventDefault(); e.stopPropagation(); removeItem(it, end > i + 1); }}>
            <Trash2 size={15} />
          </button>
          <button type="button" className="btn btn-ghost btn-sm !px-1.5 opacity-60 group-hover:opacity-100 focus-visible:opacity-100" aria-label={"เพิ่มรายการย่อยใน " + it.title} title="เพิ่มรายการย่อย" onClick={() => setDlg({ kind: "item", cycle: c, parent: it })}>
            <Plus size={15} />
          </button>
        </div>
      );
      if (end > i + 1) {
        const pr = progress(items, i, end);
        out.push(
          <details key={it.id} className="rounded-xl border border-line bg-surface-2/50" open={pr.done < pr.total}>
            <summary className="flex cursor-pointer list-none items-center gap-1 pr-2 [&::-webkit-details-marker]:hidden">
              <div className="min-w-0 flex-1">{row}</div>
              <span className={`pill ${pr.done === pr.total ? "pill-ok" : "pill-info"}`}>{pr.done}/{pr.total}</span>
              <ChevronDown size={17} className="chev shrink-0 text-muted" aria-hidden />
            </summary>
            <div className="ml-4 border-l border-line-2 pl-2 pb-1.5">{branch(c, i + 1, end)}</div>
          </details>,
        );
      } else out.push(<div key={it.id}>{row}</div>);
      i = end;
    }
    return out;
  };

  const reminders = notes.filter((n) => n.kind === "remind");
  const knowledge = notes.filter((n) => n.kind === "know");
  const allTags = [...new Set(knowledge.flatMap((n) => splitTags(n.tags)))];
  const linkedTopics = (it?: CycleItem) => (it ? topics.filter((x) => x.itemId === it.id) : []);

  return (
    <>
      <PageHead title="งวดงาน" sub="Timeline และรายการตรวจของแต่ละเดือน แตกเป็นรายการย่อยได้ พร้อมสถานะ ผลที่ได้ และหัวข้อที่ต้องคุยกับฝ่ายอื่น">
        <button className="btn btn-primary" onClick={() => setDlg({ kind: "cycle" })}>+ งวดใหม่</button>
      </PageHead>
      <div className="seg mb-4" role="tablist" aria-label="ส่วนของหน้างวดงาน">
        {([["cycle", "งวดและรายการ", null], ["remind", "เตือนตอนทำงวด", reminders.length], ["know", "ความรู้", knowledge.length]] as const).map(([k, label, n]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} aria-pressed={tab === k} onClick={() => setTab(k)}>{label}{n != null && <span className="ml-1.5 font-mono text-xs opacity-70">{n}</span>}</button>
        ))}
      </div>
      {tab === "cycle" && (
      <>
      {kinds.length > 1 && (
        <div className="seg mb-3 flex-wrap" role="tablist" aria-label="ประเภทงวด">
          <button type="button" role="tab" aria-selected={kindFilter == null} aria-pressed={kindFilter == null} onClick={() => setKindFilter(null)}>ทุกประเภท</button>
          {kinds.map((k) => <button key={k.id} type="button" role="tab" aria-selected={kindFilter === k.id} aria-pressed={kindFilter === k.id} onClick={() => setKindFilter(k.id)}>{k.name}</button>)}
        </div>
      )}
      <div className="mb-4 flex items-center gap-3"><label className="lbl">เดือนข้อมูล</label><select className="input w-auto" value={cycles.some(x => x.id === selected) ? selected! : cycles[0]?.id ?? ""} onChange={e => setSelected(Number(e.target.value))}>{cycles.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
      <div className="flex flex-col gap-4">
        {cycles.length ? (
          cycles.filter(c => c.id === (cycles.some(x => x.id === selected) ? selected : cycles[0]?.id)).map((c) => {
            const pr = progress(c.items);
            const st = cycleState(c);
            const tps = topics.filter((x) => x.cycleId === c.id);
            const open = tps.filter(isOpenTopic).length;
            const ri = c.items.findIndex((i) => i.level === 0 && i.title === REPORT_GROUP);
            const rEnd = ri >= 0 ? subtreeEnd(c.items, ri) : 0;
            const rp = ri >= 0 ? progress(c.items, ri, rEnd) : { done: 0, total: 0 };
            const showReports = sub === "reports" && ri >= 0;
            const cycleReviews = reviews.filter((r) => r.cycleId === c.id);
            const orphanTopics = [...new Set(cycleReviews.filter((r) => !REPORT_TITLES.includes(r.topic)).map((r) => reviewTopic(r.topic)))].filter((tp) => !c.items.some((i) => i.level === 2 && i.title === tp));
            return (
              <article key={c.id} className="panel">
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div>
                    <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold">
                      {c.label}
                      {kinds.length > 1 && <span className="chip">{kinds.find((k) => k.id === c.kindId)?.name}</span>}
                      {sharedWith[c.id]?.length > 0 && <span className="chip" title="งวดร่วม: รายการตรวจเหมือนกันและอัปเดตตามกัน">ทำร่วมกับ {sharedWith[c.id].map((p) => p.name).join(", ")}</span>}
                      {c.id === cur?.id && <span className="pill pill-info">ปัจจุบัน</span>}
                      {!c.startDate && <span className="pill pill-warn">ยังไม่กำหนดวัน</span>}
                    </h2>
                    <div className="mt-2 mb-1.5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
                      <span>ส่งตรวจล่วงหน้า <b className="ml-1 font-mono font-medium text-ink">{fmtShort(c.preDate)}</b></span>
                      <span>เริ่มงวด <b className="ml-1 font-mono font-medium text-ink">{fmtShort(c.startDate)}</b></span>
                      <span>ปิดงวด <b className="ml-1 font-mono font-medium text-ink">{fmtShort(c.endDate)}</b></span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted">{st.big} {st.text}</span>
                    <WorkShareButton id={c.id} kind="cycle" />
                    <button className="btn btn-sm" onClick={() => setDlg({ kind: "cycle", cycle: c })}>แก้ไขงวด</button>
                  </div>
                </div>
                <div className="my-2 h-1.5 overflow-hidden rounded-full bg-sunk">
                  <i className="block h-full bg-ok" style={{ width: `${pr.total ? Math.round((pr.done / pr.total) * 100) : 0}%` }} />
                </div>
                <div className="mb-3 text-sm text-muted">
                  เสร็จ {pr.done}/{pr.total} รายการ · หัวข้อที่คุย {tps.length}{open > 0 && ` (ค้าง ${open})`}{" "}
                  {tps.length > 0 && <Link className="text-accent" href={`/topics?cycle=${c.id}`}>ดูหัวข้อ</Link>}
                </div>
                <CycleReminders
                  notes={reminders.filter((n) => n.cycleId == null || n.cycleId === c.id)}
                  onOpen={(note) => setDlg({ kind: "noteView", note })}
                  onNew={() => setDlg({ kind: "note", noteKind: "remind", cycleId: null })}
                  onAll={() => setTab("remind")}
                />
                <h3 className="mt-6 mb-3 text-lg font-bold">ดำเนินงวดจริงและจัดทำรายงาน</h3>
                {ri >= 0 && (
                  <div className="seg mb-3" role="tablist" aria-label="ส่วนของรายการในงวด">
                    <button type="button" role="tab" aria-selected={!showReports} aria-pressed={!showReports} onClick={() => setSub("steps")}>ขั้นตอนของงวด</button>
                    <button type="button" role="tab" aria-selected={showReports} aria-pressed={showReports} onClick={() => setSub("reports")}>เช็คลิสต์รายงาน<span className="ml-1.5 font-mono text-xs opacity-70">{rp.done}/{rp.total}</span></button>
                  </div>
                )}
                {c.items.length ? (
                  <div className="flex flex-col gap-1.5">{ri < 0 ? branch(c, 0, c.items.length) : showReports ? branch(c, ri, rEnd) : [...branch(c, 0, ri), ...branch(c, rEnd, c.items.length)]}</div>
                ) : (
                  <Empty title="ยังไม่มีรายการในงวดนี้">กด “แก้ไขงวด” แล้วเลือก “เติมจากแม่แบบ” หรือเพิ่มรายการเองด้านล่าง</Empty>
                )}
                <div className="mt-3">
                  <button className="btn btn-sm" onClick={() => setDlg({ kind: "item", cycle: c, parent: null })}><Plus size={14} /> เพิ่มรายการ</button>
                </div>
                <OrphanReviews topics={orphanTopics} reviews={cycleReviews} onOpen={(topic) => setDlg({ kind: "review", cycleId: c.id, topic })} />
                {c.note && <p className="mt-3 whitespace-pre-wrap text-sm text-muted">{c.note}</p>}
              </article>
            );
          })
        ) : (
          <Empty title="ยังไม่มีงวดงาน">กด “+ งวดใหม่” เลือกเดือนของข้อมูล แล้วเริ่มด้วยรายการจากแม่แบบ ยังไม่มีวันก็สร้างไว้ก่อนได้</Empty>
        )}
      </div>
      </>
      )}
      {tab === "remind" && (
        <RemindersBoard notes={reminders} cycles={allCycles} onOpen={(note) => setDlg({ kind: "noteView", note })} onNew={(phase) => setDlg({ kind: "note", noteKind: "remind", phase, cycleId: null })} />
      )}
      {tab === "know" && (
        <KnowledgeBoard notes={knowledge} onOpen={(note) => setDlg({ kind: "noteView", note })} onNew={() => setDlg({ kind: "note", noteKind: "know" })} />
      )}

      {dlg?.kind === "review" && <ReviewDialog cycleId={dlg.cycleId} topic={dlg.topic} reviews={reviews} onClose={() => setDlg(null)} />}
      {dlg?.kind === "reportNotes" && <ReportNotesDialog cycleId={dlg.cycleId} title={dlg.title} reviews={reviews} onClose={() => setDlg(null)} />}
      {dlg?.kind === "noteView" && <NoteDetail note={dlg.note} cycles={allCycles} onEdit={() => setDlg({ kind: "note", note: dlg.note })} onClose={() => setDlg(null)} />}
      {dlg?.kind === "note" && <NoteDialog note={dlg.note} defaultKind={dlg.noteKind} defaultCycleId={dlg.cycleId} cycles={allCycles} tags={allTags} onClose={() => setDlg(null)} />}
      {dlg?.kind === "cycle" && <CycleDialog cycle={dlg.cycle} kinds={kinds} template={template} teamCycles={teamCycles} sharedWith={dlg.cycle ? sharedWith[dlg.cycle.id] ?? [] : []} onClose={() => setDlg(null)} />}
      {dlg?.kind === "item" && (
        <ItemDialog
          cycleId={dlg.cycle.id} item={dlg.item} parent={dlg.parent} depts={depts} topics={linkedTopics(dlg.item)}
          onTopic={(topic) => setDlg({ kind: "topic", topic })}
          onNewTopic={(dept) => setDlg({ kind: "topic", cycleId: dlg.cycle.id, itemId: dlg.item?.id, dept })} onClose={() => setDlg(null)}
        />
      )}
      {dlg?.kind === "topic" && <TopicPopup topic={dlg.topic} cycles={allCycles} depts={depts} defaultCycleId={dlg.cycleId} defaultItemId={dlg.itemId} defaultDept={dlg.dept} onClose={() => setDlg(null)} />}
    </>
  );
}
