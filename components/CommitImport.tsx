"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { fetchCommits, fetchFolderActivity, importCommits } from "@/app/actions";
import { addDays, fmtDay, today } from "@/lib/dates";
import type { DayActivity } from "@/lib/folder";
import { CommitList, FileChangeList } from "./FileChanges";
import { LOG_STATUS, PROJECT_LOG_TYPES, type Commit, type LogStatus, type LogType, type Project } from "@/lib/types";
import { Field, Modal, Row, toast, toastError } from "./ui";

type Pick = { on: boolean; title: string; area: string; type: LogType; status: LogStatus };
type Day = DayActivity & { logged: number };

/** Guess a log type from a conventional-commit style subject. */
function guessType(s: string): LogType {
  const t = s.toLowerCase();
  if (/^(fix|bug|hotfix)|แก้บั๊ก/.test(t)) return "fix";
  if (/^(feat|add)|เพิ่ม/.test(t)) return "feature";
  if (/^(style|ui)|หน้าจอ/.test(t)) return "ui";
  if (/^(refactor|perf|chore|improve)|ปรับ/.test(t)) return "improve";
  if (/^(ci|build|deploy|config)/.test(t)) return "deploy";
  if (/(sql|migration|db|database)/.test(t)) return "data";
  return "other";
}
const clean = (s: string) => s.replace(/^\w+(\([^)]*\))?!?:\s*/, "");
const withLines = (f: { path: string; added?: number | null; deleted?: number | null }) => (f.added == null ? f.path : `${f.path} (+${f.added} −${f.deleted ?? 0})`);
const dayDetail = (d: Day) =>
  [
    ...(d.commits?.length ? ["commit:", ...d.commits.map((c) => `- ${c.short} ${c.subject}`), ""] : []),
    "ไฟล์ที่แก้:", ...d.files.slice(0, 30).map(withLines), ...(d.files.length > 30 ? [`… และอีก ${d.files.length - 30} ไฟล์`] : []),
  ].join("\n");

function PickFields({ p, upd, withStatus }: { p: Pick; upd: (x: Partial<Pick>) => void; withStatus?: boolean }) {
  return (
    <>
      <input className="input" value={p.title} onChange={(e) => upd({ title: e.target.value })} aria-label="ทำอะไร" placeholder="สรุปสั้นๆ ว่าทำอะไร" />
      <div className={`grid gap-2 ${withStatus ? "grid-cols-[minmax(0,1fr)_auto_auto]" : "grid-cols-[minmax(0,1fr)_auto]"}`}>
        <input className="input" value={p.area} onChange={(e) => upd({ area: e.target.value })} placeholder="ส่วนของเว็บ" aria-label="ส่วนของเว็บ" />
        <select className="input" value={p.type} onChange={(e) => upd({ type: e.target.value as LogType })} aria-label="ประเภท">
          {Object.entries(PROJECT_LOG_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {withStatus && (
          <select className="input" value={p.status} onChange={(e) => upd({ status: e.target.value as LogStatus })} aria-label="สถานะ">
            {Object.entries(LOG_STATUS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
          </select>
        )}
      </div>
    </>
  );
}

export function CommitImport({ projects, onClose, initialProjectId, initialFrom, initialTo, localDays }: { localDays?: Day[]; projects: Project[]; onClose: () => void; initialProjectId?: number; initialFrom?: string; initialTo?: string }) {
  const router = useRouter();
  const withDir = localDays ? projects.filter(p => p.id === initialProjectId) : projects.filter((p) => p.repoPath);
  const [pid, setPid] = useState<number | "">(initialProjectId ?? withDir[0]?.id ?? "");
  const [from, setFrom] = useState(initialFrom ?? addDays(today(), -6));
  const [to, setTo] = useState(initialTo ?? today());
  const [mine, setMine] = useState(true);
  const [days, setDays] = useState<Day[] | null>(null);
  const [notePicks, setNotePicks] = useState<Record<string, Pick>>({});
  const [dayPicks, setDayPicks] = useState<Record<string, Pick>>({});
  const [commits, setCommits] = useState<Commit[]>([]);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [loading, startLoad] = useTransition();
  const [saving, startSave] = useTransition();
  const [error, setError] = useState("");

  const load = () => {
    if (!pid) return;
    setError("");
    startLoad(async () => {
      try {
        const ds = localDays ? localDays.filter(d => d.date >= from && d.date <= to) : await fetchFolderActivity(Number(pid), from, to);
        setDays(ds);
        setDayPicks(Object.fromEntries(ds.map((d) => [d.date, { on: !d.logged && !d.notes.length && d.files.length > 0, title: d.suggestion, area: d.areas[0]?.area ?? "", type: "other" as LogType, status: "unconfirmed" as LogStatus }])));
        setNotePicks(Object.fromEntries(ds.flatMap(d => d.notes.map(n => [
          n.ref, { on: !n.logged, title: n.saved?.title ?? n.title, area: n.saved?.area ?? "", type: n.saved?.type ?? n.type, status: n.saved?.status ?? n.suggestedStatus },
        ]))));
      } catch (e) {
        setDays(null);
        setError(e instanceof Error ? e.message : "อ่านโฟลเดอร์ไม่สำเร็จ");
      }
      const cs = localDays ? [] : await fetchCommits(Number(pid), from, to, mine).catch(() => [] as Commit[]);
      setCommits(cs);
      setPicks(Object.fromEntries(cs.map((c) => [c.hash, { on: false, title: clean(c.subject), area: c.area, type: guessType(c.subject), status: "unconfirmed" as LogStatus }])));
    });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [pid, from, to, mine]);

  const chosenDays = (days ?? []).filter((d) => dayPicks[d.date]?.on && dayPicks[d.date].title.trim());
  const chosenCommits = commits.filter((c) => picks[c.hash]?.on);
  const chosenNotes = (days ?? []).flatMap(d => d.notes
    .filter(n => notePicks[n.ref]?.on && notePicks[n.ref].title.trim())
    .map(n => ({ date: d.date, note: n })));
  const total = chosenDays.length + chosenNotes.length + chosenCommits.length;
  const selectDays = (on: boolean) => {
    setDayPicks(current => Object.fromEntries((days ?? []).map(d => [
      d.date, { ...current[d.date], on: on && !d.logged && !d.notes.length && d.files.length > 0 },
    ])));
    setNotePicks(current => Object.fromEntries((days ?? []).flatMap(d => d.notes.map(n => [
      n.ref, { ...current[n.ref], on: on && !n.logged },
    ]))));
  };
  const selectSavedNotes = () => {
    setNotePicks(current => Object.fromEntries((days ?? []).flatMap(d => d.notes.map(n => [
      n.ref, { ...current[n.ref], on: n.logged },
    ]))));
    setDayPicks(current => Object.fromEntries(Object.entries(current).map(([key, p]) => [key, { ...p, on: false }])));
  };
  const setSelectedStatus = (status: LogStatus) => {
    const change = (current: Record<string, Pick>) => Object.fromEntries(Object.entries(current).map(([key, p]) => [key, p.on ? { ...p, status } : p]));
    setDayPicks(change);
    setNotePicks(change);
    setPicks(change);
  };
  const selectCommits = (on: boolean) => {
    setPicks(current => Object.fromEntries(commits.map(c => [
      c.hash, { ...current[c.hash], on: on && !c.alreadyLogged },
    ])));
  };

  const save = () =>
    startSave(async () => {
      try {
        const items = [
          ...chosenNotes.map(({ date, note }) => ({ ...notePicks[note.ref], date, ref: note.ref, detail: note.detail || "จากบันทึกการพัฒนา (Changelog)" })),
          ...chosenDays.map((d) => ({ ...dayPicks[d.date], date: d.date, ref: "", detail: dayDetail(d) })),
          ...chosenCommits.map((c) => ({ ...picks[c.hash], date: c.date, ref: c.short, detail: c.body })),
        ];
        const n = await importCommits(Number(pid), items);
        toast(`บันทึก ${n} รายการแล้ว`);
        router.refresh();
        onClose();
      } catch (e) {
        toastError(e);
      }
    });

  return (
    <Modal title="ดึงงานจากโฟลเดอร์โปรเจกต์" onClose={onClose} wide>
      <div className="flex flex-col gap-3 px-5 py-4">
        {!withDir.length ? (
          <div className="empty"><b>ยังไม่ได้ตั้งโฟลเดอร์โปรเจกต์</b>ไปที่หน้าตั้งค่า แก้โปรเจกต์ แล้วใส่โฟลเดอร์ที่ทำงานอยู่</div>
        ) : (
          <>
            <Row>
              <Field label="โปรเจกต์" htmlFor="g_p">
                <select id="g_p" className="input" value={pid} onChange={(e) => setPid(Number(e.target.value))}>
                  {withDir.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
              <Field label="ตั้งแต่" htmlFor="g_from"><input id="g_from" className="input" type="date" value={from} disabled={!!localDays} onChange={(e) => setFrom(e.target.value)} /></Field>
              <Field label="ถึง" htmlFor="g_to"><input id="g_to" className="input" type="date" value={to} disabled={!!localDays} onChange={(e) => setTo(e.target.value)} /></Field>
            </Row>
            <p className="text-sm text-muted">ระบบรวมไฟล์ที่แก้ในโฟลเดอร์ (ไม่นับไฟล์ที่ .gitignore ข้ามไว้) เป็นวันละ 1 รายการ แก้ข้อความให้ตรงกับงานที่ทำ แล้วกดบันทึก</p>
            <p className="text-sm text-muted">สถานะหมายถึงงานส่วนนั้นเสร็จหรือยัง ระบบใช้ผลจากบันทึกการพัฒนา และแก้สถานะเองได้ทั้งรายการใหม่และรายการที่บันทึกแล้ว</p>
            {error && <div className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{error}</div>}
            {loading && <p className="text-sm text-muted">กำลังอ่านโฟลเดอร์…</p>}

            {!loading && days && days.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button className="btn btn-sm" type="button" onClick={() => selectDays(true)}>เลือกทั้งหมดที่ยังไม่บันทึก</button>
                <button className="btn btn-sm" type="button" onClick={() => selectDays(false)}>ยกเลิกเลือกทั้งหมด</button>
                <button className="btn btn-sm" type="button" onClick={selectSavedNotes}>เลือกรายการที่บันทึกแล้ว</button>
                <select className="input w-auto" aria-label="เปลี่ยนสถานะรายการที่เลือก" value="" disabled={!total} onChange={e => { if (e.target.value) setSelectedStatus(e.target.value as LogStatus); }}>
                  <option value="">เปลี่ยนสถานะที่เลือก</option>
                  {Object.entries(LOG_STATUS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
                </select>
                <span className="text-sm text-muted">เลือก {chosenDays.length + chosenNotes.length} รายการ</span>
              </div>
            )}
            {!loading && days && (
              <div className="flex max-h-[52vh] flex-col gap-2 overflow-auto pr-1">
                {!days.length && <div className="empty"><b>ไม่มีไฟล์ที่แก้ในช่วงนี้</b>ลองขยายช่วงวันที่</div>}
                {days.map((d) => {
                  const p = dayPicks[d.date];
                  const upd = (x: Partial<Pick>) => setDayPicks({ ...dayPicks, [d.date]: { ...p, ...x } });
                  return (
                    <div key={d.date} className="space-y-2">
                    {d.notes.length > 0 && <div className="rounded-lg border border-line p-3">
                      <h3 className="text-sm font-semibold mb-2">{fmtDay(d.date)} · จากบันทึกการพัฒนา</h3>
                      <div className="space-y-3">
                        {d.notes.map(n => {
                          const note = notePicks[n.ref];
                          if (!note) return null;
                          return <div key={n.ref} className="flex items-start gap-2 border-t border-line pt-2">
                            <input type="checkbox" className="mt-2" checked={note.on} onChange={e => setNotePicks(current => ({...current, [n.ref]: {...note, on: e.target.checked}}))} aria-label={n.title}/>
                            <div className="flex-1 min-w-0 space-y-2">
                              {n.logged && <span className="pill pill-ok">บันทึกแล้ว · แก้ไขได้</span>}
                              {n.detail && <p className="whitespace-pre-wrap text-sm text-muted">{n.detail}</p>}
                              <p className="text-xs text-muted">{n.statusEvidence}</p>
                              <PickFields p={note} upd={change => setNotePicks(current => ({...current, [n.ref]: {...note, ...change, on: true}}))} withStatus />
                            </div>
                          </div>;
                        })}
                      </div>
                    </div>}
                    {d.files.length > 0 && <div className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-lg border border-line p-3 ${p.on ? "" : "opacity-60"}`}>
                      <input type="checkbox" className="mt-1.5" checked={p.on} onChange={(e) => upd({ on: e.target.checked })} aria-label={"เลือกวันที่ " + d.date} />
                      <div className="flex min-w-0 flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
                          <b className="font-display">{fmtDay(d.date)}</b>
                          <span className="font-mono text-xs text-muted">{d.files.length} ไฟล์</span>
                          <span className="text-xs text-muted">{d.areas.slice(0, 4).map((a) => `${a.area} (${a.n})`).join(" · ")}</span>
                          {d.logged > 0 && <span className="pill pill-ok">บันทึกวันนี้แล้ว {d.logged} รายการ</span>}
                        </div>
                        <PickFields p={p} upd={upd} withStatus />
                        <details className="text-xs text-muted">
                          <summary className="cursor-pointer select-none">ดูไฟล์ที่แก้{d.commits?.length ? ` และ commit (${d.commits.length})` : ""}</summary>
                          <div className="max-h-48 overflow-auto">
                            <CommitList commits={d.commits ?? []} />
                            <FileChangeList files={d.files} withTime projectId={Number(pid) || undefined} />
                          </div>
                        </details>
                      </div>
                    </div>}
                    </div>
                  );
                })}

                {commits.length > 0 && (
                  <details className="rounded-lg border border-dashed border-line p-3">
                    <summary className="cursor-pointer select-none text-sm font-medium">commit ใน git ช่วงนี้ ({commits.length}) <span className="font-normal text-muted">ใช้เมื่ออยากบันทึกแยกตาม commit</span></summary>
                    <label className="mt-2 flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
                      เฉพาะ commit ของฉัน
                    </label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button className="btn btn-sm" type="button" onClick={() => selectCommits(true)}>เลือกทั้งหมดที่ยังไม่บันทึก</button>
                      <button className="btn btn-sm" type="button" onClick={() => selectCommits(false)}>ยกเลิกเลือกทั้งหมด</button>
                    </div>
                    <div className="mt-2 flex flex-col gap-2">
                      {commits.map((c) => {
                        const p = picks[c.hash];
                        const upd = (x: Partial<Pick>) => setPicks({ ...picks, [c.hash]: { ...p, ...x } });
                        return (
                          <div key={c.hash} className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-lg border border-line p-3 ${p.on ? "" : "opacity-60"}`}>
                            <input type="checkbox" className="mt-1.5" checked={p.on} onChange={(e) => upd({ on: e.target.checked })} aria-label={"เลือก " + c.short} />
                            <div className="flex min-w-0 flex-col gap-2">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                                <span className="ref">{c.short}</span>
                                <span className="font-mono">{fmtDay(c.date)}</span>
                                <span>{c.files.length} ไฟล์</span>
                                {c.alreadyLogged && <span className="pill pill-ok">บันทึกไว้แล้ว</span>}
                              </div>
                              <PickFields p={p} upd={upd} withStatus />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </details>
                )}
              </div>
            )}
          </>
        )}
        <div className="mt-1 flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <button type="button" className="btn" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn btn-primary" disabled={!total || saving} onClick={save}>
            {saving ? "กำลังบันทึก…" : `บันทึก ${total} รายการ`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
