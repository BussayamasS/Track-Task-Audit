"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { saveDayNotes } from "@/app/actions";
import { fmtLong } from "@/lib/dates";
import type { FileChange } from "@/lib/folder";
import { LOG_STATUS, PROJECT_LOG_TYPES, type LogStatus, type LogType } from "@/lib/types";
import { DiffPeek, LinesChanged, WhereChips, hasLiveDiff } from "./FileChanges";
import { Modal, toast, toastError } from "./ui";

type Entry = { id: string; title: string; type: LogType; status: LogStatus };

/** Folder a file belongs to, as a short label: frontend/src/components/X.tsx -> frontend/components. */
function groupOf(file: string): string {
  const dirs = file.split("/").slice(0, -1).filter((s) => s.toLowerCase() !== "src");
  return dirs.length ? dirs.slice(0, 2).join("/") : "ไฟล์ระดับบนสุด";
}
const newId = () => Math.random().toString(36).slice(2, 8);
const STATUSES = Object.entries(LOG_STATUS).filter(([k]) => k !== "superseded");

/**
 * Say what the day's work was, in the user's own words, without waiting for a commit:
 * split the day into entries, give each a title / type / status, and choose which changed files (and which places in them) belong to it.
 * The first draft groups the files by folder; work still in progress defaults to "กำลังทำ".
 */
export function DayNotes({ projectId, date, files, commits = [], onClose }: {
  projectId: number;
  date: string;
  files: FileChange[];
  commits?: { short: string; subject: string }[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const initial = useMemo(() => {
    const groups = new Map<string, FileChange[]>();
    files.forEach((f) => groups.set(groupOf(f.path), [...(groups.get(groupOf(f.path)) ?? []), f]));
    const entries: Entry[] = [];
    const assign: Record<string, string> = {};
    groups.forEach((fl, g) => {
      const open = fl.some((f) => hasLiveDiff(f.status));
      const id = newId();
      entries.push({ id, title: "แก้ " + g, type: "improve", status: open ? "wip" : "done" });
      fl.forEach((f) => (assign[f.path] = id));
    });
    if (!entries.length) entries.push({ id: newId(), title: "", type: "improve", status: "wip" });
    return { entries, assign };
  }, [files]);
  const [entries, setEntries] = useState<Entry[]>(initial.entries);
  const [assign, setAssign] = useState<Record<string, string>>(initial.assign);

  const patch = (id: string, p: Partial<Entry>) => setEntries(entries.map((e) => (e.id === id ? { ...e, ...p } : e)));
  const remove = (id: string) => {
    setEntries(entries.filter((e) => e.id !== id));
    setAssign(Object.fromEntries(Object.entries(assign).map(([p, e]) => [p, e === id ? "" : e])));
  };
  const add = () => setEntries([...entries, { id: newId(), title: "", type: "improve", status: "wip" }]);
  const unassigned = files.filter((f) => !assign[f.path] || !entries.some((e) => e.id === assign[f.path]));

  const save = () =>
    start(async () => {
      try {
        const payload = entries
          .filter((e) => e.title.trim())
          .map((e) => {
            const mine = files.filter((f) => assign[f.path] === e.id);
            return {
              title: e.title, type: e.type, status: e.status, area: mine.length ? groupOf(mine[0].path) : "",
              files: mine.map((f) => ({ path: f.path, added: f.added ?? null, deleted: f.deleted ?? null, where: f.where ?? [] })),
            };
          });
        if (!payload.length) return toast("ใส่ชื่อรายการอย่างน้อย 1 รายการ", true);
        const n = await saveDayNotes(projectId, date, payload);
        toast(`บันทึกแล้ว ${n} รายการ`);
        router.refresh();
        onClose();
      } catch (e) {
        toastError(e);
      }
    });

  return (
    <Modal title={`วันนี้ทำอะไรบ้าง · ${fmtLong(date)}`} onClose={onClose} wide>
      <div className="flex flex-col gap-4 px-5 py-4">
        <p className="text-sm text-muted">
          แตกงานของวันนี้เป็นรายการ ตั้งชื่อเป็นภาษาของคุณเอง แล้วเลือกว่าแต่ละไฟล์เป็นของรายการไหน ไม่ต้องรอ commit
          ที่ร่างให้เป็นการจัดกลุ่มตามโฟลเดอร์ แก้หรือเพิ่มรายการได้ งานที่ยังทำไม่เสร็จใช้สถานะ “กำลังทำ”
        </p>
        {commits.length > 0 && (
          <div className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
            commit ของวันนี้: {commits.map((c) => `${c.short} ${c.subject}`).join(" · ")}
          </div>
        )}

        <div className="flex flex-col gap-3">
          {entries.map((e, i) => (
            <div key={e.id} className="rounded-2xl border border-line bg-surface-2/60 p-3">
              <div className="flex items-center gap-2">
                <span className="grid h-8 min-w-8 shrink-0 place-items-center rounded-lg border border-line-2 bg-transparent px-1.5 font-mono text-sm font-bold tabular-nums text-ink">{String(i + 1).padStart(2, "0")}</span>
                <input className="input" value={e.title} onChange={(ev) => patch(e.id, { title: ev.target.value })} placeholder="วันนี้ทำอะไร เช่น ปรับตารางผลตรวจให้เลื่อนบนมือถือ" aria-label={`ชื่อรายการ ${i + 1}`} />
                <button type="button" className="btn btn-ghost btn-sm !px-1.5" onClick={() => remove(e.id)} aria-label={`ลบรายการ ${i + 1}`}><Trash2 size={15} /></button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 sm:pl-10">
                <select className="input !w-auto" value={e.type} onChange={(ev) => patch(e.id, { type: ev.target.value as LogType })} aria-label="ประเภท">
                  {Object.entries(PROJECT_LOG_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <select className="input !w-auto" value={e.status} onChange={(ev) => patch(e.id, { status: ev.target.value as LogStatus })} aria-label="สถานะ">
                  {STATUSES.map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
                </select>
                <span className="text-xs text-muted">{files.filter((f) => assign[f.path] === e.id).length} ไฟล์</span>
              </div>
            </div>
          ))}
          <button type="button" className="btn btn-sm self-start" onClick={add}><Plus size={14} /> เพิ่มรายการ</button>
        </div>

        <div>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">ไฟล์ที่แก้ ({files.length}) · เลือกว่าอยู่ในรายการไหน</h3>
            {unassigned.length > 0 && <span className="pill pill-warn">ยังไม่เลือกรายการ {unassigned.length} ไฟล์ (จะไม่ถูกบันทึก)</span>}
          </div>
          <ul className="max-h-[38vh] space-y-2 overflow-auto pr-1 text-sm">
            {files.map((f) => (
              <li key={f.path} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-xl border border-line px-3 py-2">
                <span className="min-w-0 flex-1 font-mono text-[.82rem] break-all">{f.path}</span>
                <LinesChanged f={f} />
                <select className="input !w-auto !py-1 text-xs" value={assign[f.path] ?? ""} onChange={(ev) => setAssign({ ...assign, [f.path]: ev.target.value })} aria-label={"รายการของ " + f.path}>
                  <option value="">ไม่ระบุ</option>
                  {entries.map((e, i) => <option key={e.id} value={e.id}>{i + 1}. {e.title.slice(0, 28) || "(ยังไม่ตั้งชื่อ)"}</option>)}
                </select>
                {hasLiveDiff(f.status) && <DiffPeek projectId={projectId} path={f.path} status={f.status} />}
                <div className="w-full"><WhereChips where={f.where} /></div>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <button type="button" className="btn" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึกงานวันนี้"}</button>
        </div>
      </div>
    </Modal>
  );
}
