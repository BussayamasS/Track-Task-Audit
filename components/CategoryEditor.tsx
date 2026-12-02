"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteCategory, saveCategory } from "@/app/actions";
import { PROJECT_COLORS, type WorkCategory } from "@/lib/types";
import { toast, toastError } from "./ui";

type Row = { key: string; id: number | null; name: string; color: string };

/** The work categories used to file general (non-web) entries. Rename, recolour, add or remove them freely. */
export function CategoryEditor({ categories, counts }: { categories: WorkCategory[]; counts: Record<number, number> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [rows, setRows] = useState<Row[]>(categories.map((c) => ({ key: "c" + c.id, id: c.id, name: c.name, color: c.color })));
  const [removed, setRemoved] = useState<number[]>([]);
  const [dirty, setDirty] = useState(false);
  const [ask, setAsk] = useState<string | null>(null);

  const patch = (key: string, p: Partial<Row>) => {
    setRows(rows.map((r) => (r.key === key ? { ...r, ...p } : r)));
    setDirty(true);
  };
  const remove = (r: Row) => {
    setRows(rows.filter((x) => x.key !== r.key));
    if (r.id != null) setRemoved([...removed, r.id]);
    setDirty(true);
    setAsk(null);
  };
  const add = () => {
    setRows([...rows, { key: "n" + Math.random().toString(36).slice(2, 8), id: null, name: "", color: PROJECT_COLORS[rows.length % PROJECT_COLORS.length][0] }]);
    setDirty(true);
  };

  const save = () =>
    start(async () => {
      try {
        for (const id of removed) await deleteCategory(id);
        for (const r of rows) {
          const orig = categories.find((c) => c.id === r.id);
          if (r.id == null ? r.name.trim() : orig && (orig.name !== r.name || orig.color !== r.color)) await saveCategory({ id: r.id ?? undefined, name: r.name, color: r.color });
        }
        toast("บันทึกหมวดงานแล้ว");
        setRemoved([]);
        setDirty(false);
        router.refresh();
      } catch (e) {
        toastError(e);
      }
    });

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted">หมวดสำหรับจัดงานทั่วไปที่ไม่ใช่งานแก้เว็บ จะเพิ่มหมวดใหม่ตอนบันทึกงานเลยก็ได้ ลบหมวดแล้วงานเดิมยังอยู่ แค่ไม่ผูกกับหมวด</p>
      {rows.map((r) => (
        <div key={r.key} className="flex items-center gap-2">
          <select className="input !w-14 shrink-0 !px-2 text-center" value={r.color} onChange={(e) => patch(r.key, { color: e.target.value })} aria-label={"สีของหมวด " + r.name} title="เลือกสี" style={{ color: r.color, fontWeight: 700, fontSize: "1.1rem", lineHeight: 1.2 }}>
            {PROJECT_COLORS.map(([c, n]) => <option key={c} value={c} style={{ color: c }} label={"● " + n}>●</option>)}
            {!PROJECT_COLORS.some(([c]) => c === r.color) && <option value={r.color} style={{ color: r.color }}>●</option>}
          </select>
          <input className="input min-w-0 flex-1" value={r.name} onChange={(e) => patch(r.key, { name: e.target.value })} placeholder="ชื่อหมวด" aria-label="ชื่อหมวด" />
          {r.id != null && <span className="w-14 shrink-0 text-right font-mono text-xs text-muted" title="จำนวนงานที่อยู่ในหมวดนี้">{counts[r.id] ?? 0} งาน</span>}
          {ask === r.key ? (
            <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(r)}>ยืนยันลบ</button>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm !px-1.5" onClick={() => (r.id == null || !(counts[r.id] ?? 0) ? remove(r) : setAsk(r.key))} aria-label={"ลบหมวด " + r.name}><Trash2 size={15} /></button>
          )}
        </div>
      ))}
      <div className="flex justify-between gap-2">
        <button type="button" className="btn btn-sm" onClick={add}>+ หมวดงาน</button>
        <button type="button" className="btn btn-primary btn-sm" disabled={!dirty || pending} onClick={save}>{pending ? "กำลังบันทึก…" : "บันทึกหมวดงาน"}</button>
      </div>
    </div>
  );
}
