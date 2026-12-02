"use client";

import { ArrowDown, ArrowUp, ChevronDown, IndentDecrease, IndentIncrease, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addKind, deleteKind, renameKind, saveTemplate } from "@/app/actions";
import type { CycleKind, TemplateItem } from "@/lib/types";
import { toast, toastError } from "./ui";

type Row = { key: string; title: string; offset: string; level: number; dept: string; note: string; link: string; open: boolean };
const newKey = () => Math.random().toString(36).slice(2, 9);

/** Edits the checklist every new cycle starts with: order, nesting (indent), days from the cycle start, and detail text. */
let lastKind: number | null = null; // keeps the chosen kind when the editor reloads after a save

export function TemplateEditor({ template, kinds }: { template: TemplateItem[]; kinds: CycleKind[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const toRows = (kind: number): Row[] =>
    template.filter((t) => t.kindId === kind).map((t) => ({ key: String(t.id), title: t.title, offset: t.offset == null ? "" : String(t.offset), level: t.level, dept: t.dept, note: t.note, link: t.link, open: false }));
  const [kindId, setKindId] = useState(kinds.some((k) => k.id === lastKind) ? lastKind! : kinds[0]?.id ?? 1);
  const kind = kinds.find((k) => k.id === kindId);
  const [rows, setRows] = useState<Row[]>(() => toRows(kindId));
  const [dirty, setDirty] = useState(false);
  const change = (next: Row[]) => {
    setRows(next);
    setDirty(true);
  };
  const patch = (key: string, p: Partial<Row>) => change(rows.map((r) => (r.key === key ? { ...r, ...p } : r)));
  /** A line can sit at most one level below the line above it. */
  const maxLevel = (i: number) => (i === 0 ? 0 : Math.min(rows[i - 1].level + 1, 3));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = rows.slice();
    [next[i], next[j]] = [next[j], next[i]];
    change(next);
  };
  const indent = (i: number, d: -1 | 1) => {
    const level = rows[i].level + d;
    if (level < 0 || level > maxLevel(i)) return;
    patch(rows[i].key, { level });
  };

  const pickKind = (id: number) => {
    if (id === kindId) return;
    if (dirty && !window.confirm("มีการแก้ที่ยังไม่บันทึก ทิ้งการแก้แล้วสลับประเภท?")) return;
    lastKind = id;
    setKindId(id);
    setRows(toRows(id));
    setDirty(false);
  };
  const kindAction = (fn: () => Promise<unknown>, ok: string) =>
    start(async () => {
      try {
        await fn();
        toast(ok);
        router.refresh();
      } catch (e) {
        toastError(e);
      }
    });
  const newKind = () => {
    const name = window.prompt("ชื่อประเภทงวดใหม่ (เช่น M81)");
    if (!name?.trim()) return;
    const copy = window.confirm(`เริ่มจากคัดลอกขั้นตอนของ “${kind?.name}” ไหม?\nตกลง = คัดลอกมาแก้ต่อ · ยกเลิก = เริ่มจากว่างเปล่า`);
    kindAction(async () => { lastKind = await addKind(name, copy ? kindId : null); }, "สร้างประเภทงวดแล้ว");
  };

  const save = () =>
    start(async () => {
      try {
        await saveTemplate(kindId, rows.map((r) => ({ title: r.title, offset: r.offset.trim() === "" ? null : Number(r.offset), level: r.level, dept: r.dept, note: r.note, link: r.link })));
        toast("บันทึกแม่แบบแล้ว");
        setDirty(false);
        router.refresh();
      } catch (e) {
        toastError(e);
      }
    });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="seg flex-wrap" role="tablist" aria-label="ประเภทงวด">
          {kinds.map((k) => (
            <button key={k.id} type="button" role="tab" aria-selected={k.id === kindId} aria-pressed={k.id === kindId} onClick={() => pickKind(k.id)}>{k.name}</button>
          ))}
        </div>
        <button type="button" className="btn btn-sm" disabled={pending} onClick={newKind}>+ ประเภทงวดใหม่</button>
        <span className="ml-auto flex gap-1">
          <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => { const n = window.prompt("ชื่อประเภทงวด", kind?.name ?? ""); if (n?.trim()) kindAction(() => renameKind(kindId, n), "เปลี่ยนชื่อแล้ว"); }}>เปลี่ยนชื่อ</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={pending || kinds.length <= 1} onClick={() => { if (window.confirm(`ลบประเภทงวด “${kind?.name}” พร้อมแม่แบบของมัน?`)) kindAction(async () => { lastKind = null; await deleteKind(kindId); }, "ลบประเภทงวดแล้ว"); }}>ลบประเภทนี้</button>
        </span>
      </div>
      <p className="text-sm text-muted">
        รายการที่ถูกเติมให้งวดใหม่ของประเภท “{kind?.name}” เลื่อนลำดับด้วยลูกศร ย่อหน้าเพื่อให้เป็นรายการย่อยของรายการบน รายการจากแม่แบบไม่มีวันที่ ใส่วันเองในงวดเมื่อแน่ใจแล้ว
        การแก้แม่แบบไม่กระทบงวดที่สร้างไปแล้ว
      </p>
      <div className="flex max-h-[60vh] flex-col gap-1 overflow-y-auto pr-1">
        {rows.map((r, i) => (
          <div key={r.key} className="rounded-xl border border-line bg-surface-2/60 p-1.5" style={{ marginLeft: r.level * 18 }}>
            <div className="flex items-center gap-1">
              <input className="input !py-1.5" value={r.title} onChange={(e) => patch(r.key, { title: e.target.value })} aria-label="รายการ" placeholder="ชื่อรายการ" />
              <button type="button" className="btn btn-ghost btn-sm !px-1.5" onClick={() => patch(r.key, { open: !r.open })} aria-expanded={r.open} aria-label="รายละเอียด" title="รายละเอียด">
                <ChevronDown size={16} className={r.open ? "rotate-180" : ""} />
              </button>
            </div>
            <div className="mt-1 flex items-center gap-0.5 px-0.5 text-muted">
              <button type="button" className="btn btn-ghost btn-sm !px-1.5" onClick={() => move(i, -1)} disabled={i === 0} aria-label="เลื่อนขึ้น"><ArrowUp size={14} /></button>
              <button type="button" className="btn btn-ghost btn-sm !px-1.5" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label="เลื่อนลง"><ArrowDown size={14} /></button>
              <button type="button" className="btn btn-ghost btn-sm !px-1.5" onClick={() => indent(i, -1)} disabled={r.level === 0} aria-label="ลดระดับ"><IndentDecrease size={14} /></button>
              <button type="button" className="btn btn-ghost btn-sm !px-1.5" onClick={() => indent(i, 1)} disabled={r.level >= maxLevel(i)} aria-label="เป็นรายการย่อย"><IndentIncrease size={14} /></button>
              <button type="button" className="btn btn-ghost btn-sm ml-auto !px-1.5" onClick={() => change(rows.filter((x) => x.key !== r.key))} aria-label="ลบ"><Trash2 size={14} /></button>
            </div>
            {r.open && (
              <div className="mt-1.5 flex flex-col gap-1.5 px-0.5 pb-1">
                <input className="input !py-1.5" value={r.dept} onChange={(e) => patch(r.key, { dept: e.target.value })} placeholder="ฝ่ายที่เกี่ยวข้อง" aria-label="ฝ่ายที่เกี่ยวข้อง" />
                <textarea className="input" style={{ minHeight: 64 }} value={r.note} onChange={(e) => patch(r.key, { note: e.target.value })} placeholder="วิธีทำ / บันทึก" aria-label="วิธีทำ" />
                <input className="input !py-1.5 font-mono text-sm" value={r.link} onChange={(e) => patch(r.key, { link: e.target.value })} placeholder="ลิงก์หรือที่อยู่ไฟล์" aria-label="ลิงก์" />
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="flex justify-between gap-2">
        <button type="button" className="btn btn-sm" onClick={() => change([...rows, { key: newKey(), title: "", offset: "", level: rows.length ? rows[rows.length - 1].level : 0, dept: "", note: "", link: "", open: false }])}>+ รายการ</button>
        <button type="button" className="btn btn-primary btn-sm" disabled={!dirty || pending} onClick={save}>{pending ? "กำลังบันทึก…" : "บันทึกแม่แบบ"}</button>
      </div>
    </div>
  );
}
