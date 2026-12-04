"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { applyTemplate, deleteCycle, joinTeamCycle, leaveSharedCycle, saveCycle } from "@/app/actions";
import type { TeamCycle } from "@/lib/cycle-group";
import { monthLabel, prevMonth, today } from "@/lib/dates";
import type { Cycle, CycleKind, TemplateItem } from "@/lib/types";
import { Field, FormFoot, Modal, Row, toast, toastError } from "./ui";
import { WorkShareButton } from "./WorkShare";

export function CycleDialog({ cycle, kinds, template, teamCycles = [], sharedWith = [], onClose }: { cycle?: Cycle | null; kinds: CycleKind[]; template: TemplateItem[]; teamCycles?: TeamCycle[]; sharedWith?: { id: number; name: string }[]; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // A cycle is named after the month of the data it checks (November) and is worked early the month after (December).
  // Until mid-month the cycle in play is last month's; from the 15th on it is this month's, due early next month.
  const t = today();
  const mo = Number(t.slice(8)) >= 15 ? t.slice(0, 7) : prevMonth(t);
  const [autoMonth, setAutoMonth] = useState(!cycle);
  const [autoLabel, setAutoLabel] = useState(!cycle);
  const [fromTemplate, setFromTemplate] = useState(true);
  const [kindId, setKindId] = useState(cycle?.kindId ?? kinds[0]?.id ?? 1);
  const templateCount = template.filter((x) => x.kindId === kindId).length;
  // with several kinds the name carries the kind: "M81 พฤศจิกายน 2569"; with one it stays "งวด พฤศจิกายน 2569"
  const nameFor = (month: string, kid: number) => {
    const kn = kinds.find((k) => k.id === kid)?.name;
    return kinds.length > 1 && kn ? `${kn} ${monthLabel(month).replace(/^งวด\s*/, "")}` : monthLabel(month);
  };
  const [f, setF] = useState({
    month: cycle?.month ?? mo,
    label: cycle?.label ?? nameFor(mo, cycle?.kindId ?? kinds[0]?.id ?? 1),
    preDate: cycle?.preDate ?? "",
    startDate: cycle?.startDate ?? "",
    endDate: cycle?.endDate ?? "",
    note: cycle?.note ?? "",
  });
  /** Change the data month and refresh the name while it is still on automatic. */
  const withMonth = (next: typeof f, month: string) => ({ ...next, month, label: autoLabel ? nameFor(month, kindId) : next.label });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      try {
        await saveCycle({ ...f, id: cycle?.id, kindId, fromTemplate: !cycle && fromTemplate });
        toast("บันทึกงวดแล้ว");
        router.refresh();
        onClose();
      } catch (err) {
        toastError(err);
      }
    });
  };
  const remove = () =>
    start(async () => {
      await deleteCycle(cycle!.id);
      toast("ลบงวดแล้ว");
      router.refresh();
      onClose();
    });
  const [join, setJoin] = useState("");
  const joinNow = () => {
    const [o, c] = join.split(":").map(Number);
    if (!o || !c) return;
    start(async () => {
      try {
        await joinTeamCycle(o, c);
        toast("เข้าร่วมงวดแล้ว รายการตรวจจะอัปเดตตามกัน");
        router.refresh();
        onClose();
      } catch (err) {
        toastError(err);
      }
    });
  };
  const leave = () =>
    start(async () => {
      try {
        await leaveSharedCycle(cycle!.id);
        toast("ออกจากงวดร่วมแล้ว (ยังเก็บงวดนี้ไว้ในของคุณ)");
        router.refresh();
        onClose();
      } catch (err) {
        toastError(err);
      }
    });
  const addMissing = () =>
    start(async () => {
      try {
        await applyTemplate(cycle!.id);
        toast("เติมรายการจากแม่แบบแล้ว");
        router.refresh();
      } catch (err) {
        toastError(err);
      }
    });

  return (
    <Modal title={cycle ? "แก้ไขงวด" : "งวดใหม่"} onClose={onClose}>
      {cycle && <div className="mx-5 mt-4"><WorkShareButton id={cycle.id} kind="cycle" /></div>}
      {!cycle && teamCycles.length > 0 && (
        <div className="mx-5 mt-4 flex flex-col gap-2 rounded-xl border border-line bg-surface-2 px-3.5 py-3 text-sm">
          <span className="font-semibold text-ink">ทำงวดเดียวกับเพื่อนร่วมทีม</span>
          <span className="text-muted">เลือกงวดที่เพื่อนสร้างไว้ จะได้รายการตรวจชุดเดียวกัน ตามที่เพื่อนทำไว้ตอนนี้ แล้วใครแก้อะไร อีกคนก็เห็นตาม</span>
          <div className="flex flex-wrap gap-2">
            <select className="input min-w-0 flex-1" value={join} onChange={(e) => setJoin(e.target.value)} aria-label="งวดของเพื่อนร่วมทีม">
              <option value="">— เลือกงวด —</option>
              {teamCycles.map((t) => <option key={t.ownerId + ":" + t.cycleId} value={t.ownerId + ":" + t.cycleId}>{t.label} · {t.ownerName} · เสร็จ {t.done}/{t.total}</option>)}
            </select>
            <button type="button" className="btn btn-primary" disabled={pending || !join} onClick={joinNow}>เข้าร่วม</button>
          </div>
          <span className="text-xs text-muted">หรือสร้างงวดของคุณเองด้านล่างตามปกติ</span>
        </div>
      )}
      {cycle && sharedWith.length > 0 && (
        <div className="mx-5 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 px-3.5 py-3 text-sm">
          <span>ทำร่วมกับ <b className="text-ink">{sharedWith.map((p) => p.name).join(", ")}</b> <span className="text-muted">รายการตรวจอัปเดตตามกัน</span></span>
          <button type="button" className="btn btn-sm" disabled={pending} onClick={() => { if (window.confirm("ออกจากงวดร่วม? งวดนี้ยังอยู่ในของคุณ แต่จะไม่อัปเดตตามเพื่อนอีก")) leave(); }}>ออกจากงวดร่วม</button>
        </div>
      )}
      <form onSubmit={submit} className="flex flex-col gap-3 px-5 py-4" autoComplete="off">
        {kinds.length > 1 && (
          <Field label="ประเภทงวด" htmlFor="c_kind">
            <select id="c_kind" className="input" value={kindId}
              onChange={(e) => { const k = Number(e.target.value); setKindId(k); if (!cycle && autoLabel) setF({ ...f, label: nameFor(f.month, k) }); }}>
              {kinds.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
            </select>
          </Field>
        )}
        <Row>
          <Field label="งวดเดือน (เดือนของข้อมูลที่ตรวจ)" htmlFor="c_month">
            <input id="c_month" className="input" type="month" value={f.month} required
              onChange={(e) => { setAutoMonth(false); if (e.target.value) setF(withMonth(f, e.target.value)); }} />
          </Field>
          <Field label="ชื่องวด" htmlFor="c_label">
            <input id="c_label" className="input" value={f.label} required onChange={(e) => { setAutoLabel(false); setF({ ...f, label: e.target.value }); }} />
          </Field>
        </Row>
        <p className="-mt-1 text-sm text-muted">
          งวดตั้งชื่อตามเดือนของข้อมูลที่ตรวจ ส่วนวันที่ด้านล่างคือวันที่ทำงานจริง เช่น เริ่ม 3 ธ.ค. คือ “งวด พฤศจิกายน” ใส่วันเริ่มงวดแล้วระบบเลือกเดือนให้ แก้เองได้
          ถ้ายังไม่ชัวร์เรื่องวัน สร้างงวดไว้ก่อนแล้วค่อยกลับมาเติมทีหลังได้ รายการที่มาจากแม่แบบจะยังไม่มีวันที่ ใส่เองทีหลังเมื่อแน่ใจ
        </p>
        <Row>
          <Field label="ส่งตรวจล่วงหน้า" htmlFor="c_pre"><input id="c_pre" className="input" type="date" value={f.preDate} onChange={set("preDate")} /></Field>
          <Field label="วันเริ่มงวดจริง" htmlFor="c_start">
            <input id="c_start" className="input" type="date" value={f.startDate}
              onChange={(e) => {
                const v = e.target.value;
                // Work started in early December checks November's data.
                const next = { ...f, startDate: v };
                setF(autoMonth && v ? withMonth(next, prevMonth(v)) : next);
              }} />
          </Field>
          <Field label="ปิดงวด" htmlFor="c_end"><input id="c_end" className="input" type="date" value={f.endDate} onChange={set("endDate")} /></Field>
        </Row>
        <Field label="หมายเหตุ" htmlFor="c_note"><textarea id="c_note" className="input" value={f.note} onChange={set("note")} placeholder="เช่น งวดนี้เลื่อนเพราะวันหยุดยาว" /></Field>
        {!cycle ? (
          <label className="flex items-start gap-2.5 rounded-xl bg-accent-wash px-3.5 py-3 text-sm">
            <input type="checkbox" className="mt-1" checked={fromTemplate} onChange={(e) => setFromTemplate(e.target.checked)} disabled={!templateCount} />
            <span>
              เริ่มด้วยรายการจากแม่แบบ <span className="text-muted">({templateCount} รายการ: ขั้นตอนหลัก เช็คลิสต์ตรวจ และรายงานที่ต้องส่ง)</span>
              <span className="block text-muted">เพิ่ม ลบ หรือแก้แต่ละรายการได้ในหน้างวดงาน และแก้แม่แบบได้ที่หน้าตั้งค่า</span>
            </span>
          </label>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-2 px-3.5 py-3 text-sm text-muted">
            <span>เพิ่มรายการที่ยังขาดจากแม่แบบ (ไม่แตะรายการที่มีอยู่แล้ว)</span>
            <button type="button" className="btn btn-sm" onClick={addMissing} disabled={pending || !templateCount}>เติมจากแม่แบบ</button>
          </div>
        )}
        <FormFoot onCancel={onClose} onDelete={cycle ? remove : undefined} saving={pending} />
      </form>
    </Modal>
  );
}
