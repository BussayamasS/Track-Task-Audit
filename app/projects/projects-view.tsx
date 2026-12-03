"use client";

import { celebratePet } from "@/components/PetCompanion";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { analyzeUpload, fetchFolderActivity, saveLog, setLogStatus, syncDocumentedStatuses } from "@/app/actions";
import { localFolderSupported, pickLocalFolder, savedFolderName, scanLocalFolder } from "@/lib/local-folder";
import { CommitImport } from "@/components/CommitImport";
import { LogDialog } from "@/components/LogDialog";
import { Empty, PageHead, Pill, toast, toastError, uniq } from "@/components/ui";
import { today, addDays, fmtDay } from "@/lib/dates";
import { LOG_STATUS, PROJECT_LOG_TYPES, PROJECT_LOG_GROUPS } from "@/lib/types";
import type { Project, Log, LogStatus, LogType } from "@/lib/types";
import type { DayActivity, FileChange } from "@/lib/folder";
import { DayNotes } from "@/components/DayNotes";
import { CommitList, FileChangeList } from "@/components/FileChanges";

type DateRange = { from: string; to: string };
type Scan = { key: string; projectId: number; days: DayActivity[]; at: number };
const tally = (days: DayActivity[]) => ({
  notes: days.reduce((n, d) => n + d.notes.length, 0),
  files: days.reduce((n, d) => n + d.files.length, 0),
  lines: days.reduce((n, d) => n + d.files.reduce((m, f) => m + (f.added ?? 0) + (f.deleted ?? 0), 0), 0),
  commits: days.reduce((n, d) => n + (d.commits?.length ?? 0), 0),
});
const clock = (ms: number) => new Date(ms).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const delta = (n: number) => (n > 0 ? ` (+${n})` : n < 0 ? ` (${n})` : "");

export function ProjectsView({ projects, logs, userId }: { projects: Project[]; logs: Log[]; userId: number }) {
  const router = useRouter();
  const [id, setId] = useState(projects[0]?.id ?? 0);
  const [statusFilter, setStatusFilter] = useState<LogStatus | null>(null);
  const [from, setFrom] = useState(addDays(today(), -29));
  const [to, setTo] = useState(today());
  const [followToday, setFollowToday] = useState(true); // "to" stays on today (also after midnight) until the user picks another end date
  const [activityResult, setActivityResult] = useState<Scan | null>(null);
  const manualScan = useRef(false);
  const lastScan = useRef<Scan | null>(null);
  const [loading, setLoading] = useState(false);
  const [scanVersion, setScanVersion] = useState(0);
  const [importRange, setImportRange] = useState<DateRange | null>(null);
  const [dayNotes, setDayNotes] = useState<{ date: string; files: FileChange[]; commits: { short: string; subject: string }[] } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const quickInput = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<Log | null>(null);
  const [savingStatus, startStatus] = useTransition();
  const project = projects.find(p => p.id === id);
  // a folder on the visitor's own computer, read by their browser (for projects with no folder on the server)
  const [localName, setLocalName] = useState<string | null>(null);
  const [localOk, setLocalOk] = useState(false);
  useEffect(() => { setLocalOk(localFolderSupported()); }, []);
  useEffect(() => { let on = true; savedFolderName(userId, id).then(n => { if (on) setLocalName(n); }); return () => { on = false; }; }, [userId, id]);
  async function scanLocal() {
    setLoading(true);
    try {
      const scanned = await scanLocalFolder(userId, id, from, to);
      const days = await analyzeUpload(id, from, to, scanned.files, scanned.docs);
      const scan: Scan = { key: activityKey, projectId: id, days, at: Date.now() };
      lastScan.current = scan;
      setActivityResult(scan);
      const t = tally(days);
      toast(`อ่านโฟลเดอร์ในเครื่องแล้ว ไฟล์ที่แก้ ${t.files} · บันทึกในเอกสาร ${t.notes}${scanned.truncated ? " (โฟลเดอร์ใหญ่มาก อ่านได้ไม่ครบ)" : ""}`);
    } catch (e) {
      toastError(e);
    } finally {
      setLoading(false);
    }
  }
  async function chooseLocal() {
    try {
      setLocalName(await pickLocalFolder(userId, id));
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // closed the picker
      return toastError(e);
    }
    await scanLocal();
  }
  const activityKey = JSON.stringify([id, project?.repoPath ?? "", from, to]);
  const activity = activityResult && activityResult.projectId === id ? activityResult.days.filter(d => d.date >= from && d.date <= to) : null;
  const records = logs.filter(l => l.projectId === id);
  const visibleRecords = records.filter(l => l.date >= from && l.date <= to);
  const progressRecords = visibleRecords.filter(l => !isFolderSummary(l) || !activity?.find(d => d.date === l.date)?.notes.length);
  const pendingNotes = (activity ?? []).flatMap(day => day.notes.filter(n => !visibleRecords.some(l => l.ref === n.ref)));
  const pendingFolderCount = (activity ?? []).filter(day => !day.notes.length && day.files.length && !visibleRecords.some(l => l.date === day.date && isFolderSummary(l))).length;
  const filteredRecords = progressRecords.filter(l => !statusFilter || l.status === statusFilter);
  const filteredNoteDates = (activity ?? []).filter(day =>
    day.notes.some(n => !visibleRecords.some(l => l.ref === n.ref) && (!statusFilter || n.suggestedStatus === statusFilter))
    || ((!statusFilter || statusFilter === "unconfirmed") && !day.notes.length && day.files.length > 0 && !visibleRecords.some(l => l.date === day.date && isFolderSummary(l)))
  ).map(day => day.date);
  const dates = [...new Set([
    ...(statusFilter ? filteredRecords : visibleRecords).map(l => l.date),
    ...(statusFilter ? filteredNoteDates : (activity ?? []).map(day => day.date)),
  ])].sort((a, b) => b.localeCompare(a));

  const newestRecordedDay = [...visibleRecords.map(l => l.date), ...(activity ?? []).map(day => day.date)].sort((a, b) => b.localeCompare(a))[0];
  const latestDay = to >= today() && from <= today() ? today() : (newestRecordedDay ?? to);
  function focusQuickProgress() {
    quickInput.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    quickInput.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    let active = true;
    setLoading(false);
    if (project?.repoPath && from <= to) {
      // background re-reads stay quiet; only the first read of a project and the button show the loading state
      setLoading(manualScan.current || lastScan.current?.projectId !== id);
      fetchFolderActivity(id, from, to)
        .then(result => {
          if (!active) return;
          const scan: Scan = { key: activityKey, projectId: id, days: result, at: Date.now() };
          const before = lastScan.current && lastScan.current.key === activityKey ? tally(lastScan.current.days) : null;
          const after = tally(result);
          lastScan.current = scan;
          setActivityResult(scan);
          if (manualScan.current) {
            manualScan.current = false;
            const same = before && before.notes === after.notes && before.files === after.files && before.lines === after.lines && before.commits === after.commits;
            toast(same
              ? `ตรวจแล้ว ไม่มีการเปลี่ยนแปลงใหม่ตั้งแต่ครั้งก่อน (${after.files} ไฟล์ · ${after.notes} รายการจากบันทึกพัฒนา)`
              : `ตรวจแล้ว ไฟล์ที่แก้ ${after.files}${before ? delta(after.files - before.files) : ""} · บรรทัดที่เปลี่ยน ${after.lines}${before ? delta(after.lines - before.lines) : ""} · commit ${after.commits}${before ? delta(after.commits - before.commits) : ""} · รายการจากบันทึกพัฒนา ${after.notes}${before ? delta(after.notes - before.notes) : ""}`);
          }
        })
        .catch(error => { if (active) toastError(error); })
        .finally(() => { if (active) setLoading(false); });
    }
    return () => { active = false; };
  }, [id, project?.repoPath, from, to, scanVersion, activityKey]);

  useEffect(() => {
    const poke = () => {
      if (document.visibilityState !== "visible") return;
      if (followToday && to !== today()) { setTo(today()); return; }
      setScanVersion(v => v + 1);
      router.refresh();
    };
    const onFocus = () => { if (Date.now() - (lastScan.current?.at ?? 0) > 15_000) poke(); };
    const timer = setInterval(poke, 60_000);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => { clearInterval(timer); window.removeEventListener("focus", onFocus); document.removeEventListener("visibilitychange", onFocus); };
  }, [followToday, to, router]);

  function updateFromFolder() {
    manualScan.current = true;
    if (followToday && to !== today()) setTo(today());
    setLoading(true);
    startStatus(async () => {
      try {
        const count = await syncDocumentedStatuses(id, from, to);
        if (count) toast(`อัปเดตสถานะจากบันทึกแล้ว ${count} รายการ`);
        router.refresh();
      } catch (error) {
        toastError(error);
      } finally {
        setScanVersion(v => v + 1);
      }
    });
  }

  function changeStatus(log: Log, status: string) {
    startStatus(async () => {
      try {
        await setLogStatus(log.id, status);
        if (status === "done" && log.status !== "done") celebratePet();
        router.refresh();
      } catch (error) {
        toastError(error);
      }
    });
  }

  return (
    <>
      <PageHead title="โปรเจกต์เว็บ" sub="ติดตามสิ่งที่เพิ่มใหม่ สิ่งที่อัปเดต และสถานะของงาน">
        <Link href="/settings" className="btn">จัดการโปรเจกต์</Link>
      </PageHead>
      <div className="grid gap-3 sm:grid-cols-2 mb-5">
        {projects.map(p => (
          <button key={p.id} className={`panel text-left ${id === p.id ? "!border-brand" : ""}`} onClick={() => { setId(p.id); setStatusFilter(null); }}>
            <div className="flex items-center gap-2">
              <span className="size-3 rounded-full" style={{ background: p.color }} />
              <b>{p.name}</b>
            </div>
            <p className="mt-2 text-sm text-muted">{p.repoPath ? "เชื่อมโฟลเดอร์แล้ว" : "ยังไม่ได้กำหนดโฟลเดอร์"}</p>
          </button>
        ))}
      </div>
      {project ? (
        <section className="panel">
          <h2 className="text-lg font-bold">{project.name} · ความคืบหน้ารายวัน</h2>
          <div className="flex flex-wrap items-end gap-2 my-4">
            <label className="text-sm">ตั้งแต่<input className="input block" type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
            <label className="text-sm">ถึง<input className="input block" type="date" value={to} onChange={e => { setTo(e.target.value); setFollowToday(e.target.value === today()); }} /></label>
            <div className="seg" aria-label="ช่วงย้อนหลัง">
              {([[30, "30 วัน"], [90, "3 เดือน"], [365, "1 ปี"]] as const).map(([n, label]) => (
                <button key={n} type="button" aria-pressed={followToday && from === addDays(today(), -n + 1)} onClick={() => { setFrom(addDays(today(), -n + 1)); setTo(today()); setFollowToday(true); }}>{label}</button>
              ))}
            </div>
            {project.repoPath ? (
              <button className="btn" disabled={loading || from > to} onClick={updateFromFolder}>{loading ? "กำลังอ่าน..." : "อัปเดตจากโฟลเดอร์"}</button>
            ) : localOk ? (
              localName ? (
                <>
                  <button className="btn btn-primary" disabled={loading || from > to} onClick={scanLocal} title="อ่านโฟลเดอร์ในเครื่องคุณอีกครั้ง">{loading ? "กำลังอ่าน..." : "อัปเดตจากโฟลเดอร์ในเครื่อง"}</button>
                  <button className="btn btn-ghost btn-sm" disabled={loading} onClick={chooseLocal} title={"โฟลเดอร์ที่เลือกไว้: " + localName}>เปลี่ยนโฟลเดอร์ ({localName})</button>
                </>
              ) : (
                <button className="btn btn-primary" disabled={loading} onClick={chooseLocal}>เลือกโฟลเดอร์ในเครื่องฉัน</button>
              )
            ) : (
              <span className="self-center text-xs text-muted">อ่านโฟลเดอร์ในเครื่องได้เฉพาะ Chrome / Edge</span>
            )}
            {activityResult && activityResult.projectId === id && <span className="self-center text-xs text-muted" title="ระบบอ่านโฟลเดอร์ใหม่เองเมื่อกลับมาที่หน้านี้และทุก 1 นาที">ตรวจล่าสุด {clock(activityResult.at)}</span>}
            <button className="btn" disabled={!project.repoPath || from > to} onClick={() => setImportRange({ from, to })}>นำเข้ากิจกรรม</button>
            {(() => { const t = activity?.find(d => d.date === today()); return t && t.files.length > 0 ? <button className="btn btn-primary" onClick={() => setDayNotes({ date: t.date, files: t.files, commits: t.commits ?? [] })}>วันนี้ทำอะไรบ้าง ({t.files.length} ไฟล์)</button> : null; })()}
            <button className="btn btn-primary" onClick={focusQuickProgress}>+ เพิ่มความคืบหน้า</button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-6">
            {Object.keys(LOG_STATUS).map(key => (
              <button key={key} type="button" aria-pressed={statusFilter === key}
                className={`rounded-xl border px-3 py-3 text-left transition-colors cursor-pointer ${statusFilter === key ? "border-brand ring-2 ring-accent/30 bg-accent-soft" : "border-line hover:border-brand hover:bg-surface-2"}`}
                onClick={() => setStatusFilter(current => current === key ? null : key as LogStatus)}>
                <Pill map={LOG_STATUS} value={key} />
                <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
                  <span className="text-xl font-semibold font-mono">{progressRecords.filter(l => l.status === key).length}</span>
                  {(() => { const waiting = pendingNotes.filter(n => n.suggestedStatus === key).length + (key === "unconfirmed" ? pendingFolderCount : 0); return waiting > 0 ? <span className="text-xs text-amber">+{waiting} รอบันทึก</span> : null; })()}
                </div>
              </button>
            ))}
          </div>
          {statusFilter && (
            <div className="flex items-center justify-between gap-2 mb-4 text-sm">
              <span>แสดงเฉพาะ <b>{LOG_STATUS[statusFilter][0]}</b></span>
              <button className="btn btn-sm" onClick={() => setStatusFilter(null)}>แสดงทั้งหมด</button>
            </div>
          )}

          <QuickProgress key={id + ":" + latestDay} projectId={id} date={latestDay} inputRef={quickInput}
            onSaved={() => { setStatusFilter(null); router.refresh(); }} />

          {dates.length ? dates.map(date => {
            const allDayRecords = visibleRecords.filter(l => l.date === date);
            const detected = activity?.find(d => d.date === date);
            const dayRecords = filteredRecords.filter(l => l.date === date);
            const notes = (detected?.notes ?? []).filter(n => !allDayRecords.some(l => l.ref === n.ref) && (!statusFilter || n.suggestedStatus === statusFilter));
            const legacySummaries = detected?.notes.length ? allDayRecords.filter(isFolderSummary) : [];
            const imported = allDayRecords.some(isFolderSummary);
            const lastSavedAt = Math.max(0, ...allDayRecords.filter(isFolderSummary).map(l => l.createdAt));
            const extraFiles = imported && detected && !detected.notes.length ? detected.files.filter(f => (f.status === "M" || f.status === "A" || f.status === "?") && f.time > lastSavedAt) : [];
            const showFolder = !!detected && !imported && !detected.notes.length && detected.files.length > 0 && (!statusFilter || statusFilter === "unconfirmed");
            return (
              <article key={date} className="border-t border-line py-5">
                <header className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="font-semibold">{fmtDay(date)}</h3>
                    <p className="text-xs text-muted">{statusFilter ? `${dayRecords.length + notes.length + (showFolder ? 1 : 0)} รายการที่ตรงกับตัวกรอง` : `${dayRecords.filter(l => l.status === "done").length + notes.filter(n => n.suggestedStatus === "done").length}/${dayRecords.length + notes.length + (showFolder ? 1 : 0)} รายการเสร็จแล้ว`}</p>
                  </div>
                  <button className="btn btn-sm" onClick={() => date === latestDay ? focusQuickProgress() : setAdding(date)}>+ เพิ่มรายการ</button>
                </header>
                {extraFiles.length > 0 && (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber/30 bg-amber-soft px-3 py-2 text-sm">
                    <span>มีไฟล์ที่แก้เพิ่มหลังบันทึกครั้งล่าสุด <b className="font-mono">{extraFiles.length}</b> ไฟล์</span>
                    <button className="btn btn-sm" onClick={() => setDayNotes({ date, files: extraFiles, commits: [] })}>เพิ่มเป็นรายการ</button>
                  </div>
                )}
                <div className="space-y-3">
                  {PROJECT_LOG_GROUPS.filter(g => g.key !== "other").map(group => {
                    const groupRecords = dayRecords.filter(l => group.types.includes(l.type));
                    const groupNotes = notes.filter(n => group.types.includes(n.type));
                    if (statusFilter && !groupRecords.length && !groupNotes.length) return null;
                    return (
                      <section key={group.key} className="rounded-xl border border-line overflow-hidden">
                        <h4 className="bg-surface-2 px-3 py-2 text-sm font-semibold">{group.title}</h4>
                        {groupRecords.length || groupNotes.length ? (
                          <div className="divide-y divide-line">
                            {groupRecords.map(log => <ProgressRow key={log.id} log={log} folderTitle={detected?.suggestion} onOpen={setEditing} onStatus={changeStatus} disabled={savingStatus} />)}
                            {groupNotes.map(note => (
                              <div key={note.ref} className="flex flex-wrap items-start justify-between gap-2 px-3 py-3">
                                <div className="flex-1 min-w-[160px]">
                                  <p className="font-medium">{note.title}</p>
                                  <p className="text-xs text-muted mt-1">จากบันทึกการพัฒนา · {note.statusEvidence}</p>
                                </div>
                                <Pill map={LOG_STATUS} value={note.suggestedStatus} />
                                <button className="btn btn-sm" onClick={() => setImportRange({ from: date, to: date })}>บันทึก</button>
                              </div>
                            ))}
                          </div>
                        ) : <p className="px-3 py-2 text-xs text-muted">ยังไม่มีรายการที่บันทึก</p>}
                      </section>
                    );
                  })}
                  {(dayRecords.some(l => l.type === "other") || showFolder) && (
                    <section className="rounded-xl border border-line overflow-hidden">
                      <h4 className="bg-surface-2 px-3 py-2 text-sm font-semibold">รอระบุรายละเอียด</h4>
                      {dayRecords.filter(l => l.type === "other").map(log => <ProgressRow key={log.id} log={log} onOpen={setEditing} onStatus={changeStatus} disabled={savingStatus} />)}
                      {showFolder && detected && (
                        <div className="px-3 py-3 border-t border-line">
                          <div className="flex flex-wrap justify-between items-start gap-2">
                            <div className="flex-1 min-w-[160px]">
                              <p className="font-medium">{detected.suggestion}</p>
                              <p className="text-xs text-muted mt-1">พบการแก้ไข {detected.files.length} ไฟล์ · ยังไม่ได้บันทึก</p>
                            </div>
                            <Pill map={LOG_STATUS} value="unconfirmed" />
                            <button className="btn btn-sm btn-primary" onClick={() => setDayNotes({ date, files: detected.files, commits: detected.commits ?? [] })}>บันทึกว่าทำอะไรบ้าง</button>
                          </div>
                          <details className="mt-2 text-xs text-muted">
                            <summary className="cursor-pointer">ดูรายละเอียดไฟล์{detected.commits?.length ? ` และ commit (${detected.commits.length})` : ""}</summary>
                            <CommitList commits={detected.commits ?? []} />
                            <FileChangeList files={detected.files} projectId={id} />
                          </details>
                        </div>
                      )}
                    </section>
                  )}
                  {!statusFilter && legacySummaries.length > 0 && (
                    <details className="text-xs text-muted">
                      <summary className="cursor-pointer">บันทึกสรุปไฟล์เดิม ({legacySummaries.length})</summary>
                      {legacySummaries.map(log => <ProgressRow key={log.id} log={log} folderTitle={detected?.suggestion} onOpen={setEditing} onStatus={changeStatus} disabled={savingStatus} />)}
                    </details>
                  )}
                  {!statusFilter && detected && detected.files.length > 0 && (imported || detected.notes.length > 0) && (
                    <details className="text-xs text-muted">
                      <summary className="cursor-pointer">ไฟล์ที่มีการแก้ไข ({detected.files.length}){detected.commits?.length ? ` · commit ${detected.commits.length}` : ""}</summary>
                      <CommitList commits={detected.commits ?? []} />
                      <FileChangeList files={detected.files} projectId={id} />
                    </details>
                  )}
                </div>
              </article>
            );
          }) : <Empty title={loading ? "กำลังอ่านกิจกรรม..." : statusFilter ? "ไม่มีรายการสถานะที่เลือกในช่วงวันที่นี้" : "ยังไม่มีความคืบหน้าในช่วงวันที่นี้"} />}
        </section>
      ) : <Empty title="ยังไม่มีโปรเจกต์เว็บ" />}
      {dayNotes && <DayNotes projectId={id} date={dayNotes.date} files={dayNotes.files} commits={dayNotes.commits} onClose={() => setDayNotes(null)} />}
      {importRange && <CommitImport projects={projects} initialProjectId={id} initialFrom={importRange.from} initialTo={importRange.to} onClose={() => setImportRange(null)} />}
      {adding && <LogDialog defaultProjectId={id} defaultDate={adding} projects={projects} areas={uniq(records.map(l => l.area))} onClose={() => setAdding(null)} />}
      {editing && <LogDialog log={editing} projects={projects} areas={uniq(records.map(l => l.area))} onClose={() => setEditing(null)} />}
    </>
  );
}

function QuickProgress({ projectId, date, inputRef, onSaved }: {
  projectId: number;
  date: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState("");
  const [type, setType] = useState<LogType>("improve");
  const [status, setStatus] = useState<LogStatus>("wip");
  const [detail, setDetail] = useState("");
  const [showDetail, setShowDetail] = useState(false);
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    start(async () => {
      try {
        await saveLog({ date, projectId, title, area: "", type, status, detail, ref: "" });
        setTitle("");
        setDetail("");
        toast("บันทึกความคืบหน้าแล้ว");
        onSaved();
        inputRef.current?.focus();
      } catch (error) {
        toastError(error);
      }
    });
  }

  return (
    <form onSubmit={submit} className="mb-5 rounded-2xl border border-line bg-surface-2/60 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <h3 className="font-semibold">เพิ่มความคืบหน้า</h3>
        <span className="text-sm text-muted">{fmtDay(date)}</span>
      </div>
      <input ref={inputRef} className="input" aria-label="สิ่งที่ทำ" placeholder="วันนี้เพิ่มหรืออัปเดตอะไรบ้าง?" value={title} onChange={e => setTitle(e.target.value)} required />
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="min-w-[140px] flex-1 text-xs text-muted">ประเภท
          <select className="input mt-1" value={type} onChange={e => setType(e.target.value as LogType)}>
            {Object.entries(PROJECT_LOG_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="min-w-[120px] flex-1 text-xs text-muted">สถานะงาน
          <select className="input mt-1" value={status} onChange={e => setStatus(e.target.value as LogStatus)}>
            {Object.entries(LOG_STATUS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-ghost" onClick={() => setShowDetail(v => !v)}>{showDetail ? "ซ่อนรายละเอียด" : "+ รายละเอียด"}</button>
        <button type="submit" className="btn btn-primary" disabled={pending || !title.trim()}>{pending ? "กำลังบันทึก…" : "บันทึก"}</button>
      </div>
      {showDetail && <textarea className="input mt-3" value={detail} onChange={e => setDetail(e.target.value)} placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)" aria-label="รายละเอียดเพิ่มเติม" />}
    </form>
  );
}

function isFolderSummary(log: Log) {
  return log.detail.startsWith("ไฟล์ที่แก้:");
}

function ProgressRow({ log, folderTitle, onOpen, onStatus, disabled }: {
  log: Log;
  folderTitle?: string;
  onOpen: (log: Log) => void;
  onStatus: (log: Log, status: string) => void;
  disabled: boolean;
}) {
  const fromFolder = isFolderSummary(log);
  const legacyTitle = fromFolder && /^แก้ .+\.(?:py|tsx?|jsx?|md|html|css|json|cjs|sql)\b/i.test(log.title);
  return (
    <div className="flex flex-wrap items-start gap-3 px-3 py-3">
      <button className="text-left flex-1 min-w-[160px]" onClick={() => onOpen(log)}>
        <div className="font-medium">{legacyTitle ? (folderTitle || "สรุปการเปลี่ยนแปลงไฟล์") : log.title}</div>
        <span className="text-xs text-muted">{!legacyTitle && log.area ? log.area + " · " : ""}{PROJECT_LOG_TYPES[log.type]}</span>
        {log.detail && !fromFolder && <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{log.detail}</p>}
        {fromFolder && <p className="mt-1 text-xs text-muted">กิจกรรมจากโฟลเดอร์ · กดแก้ไขรายละเอียด</p>}
      </button>
      <select className="status-select" data-s={log.status} aria-label={"สถานะ " + log.title} value={log.status} disabled={disabled} onChange={e => onStatus(log, e.target.value)}>
        {Object.entries(LOG_STATUS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </div>
  );
}
