"use client";

import { useMemo, useState } from "react";
import { addDays, fmtFull, fmtShort, monday, today, ymd } from "@/lib/dates";
import { LOG_STATUS, TOPIC_STATUS, type Log, type Project, type Topic } from "@/lib/types";
import { Field, Modal, Row, toast } from "./ui";

export function buildReport(logs: Log[], topics: Topic[], projects: Project[], from: string, to: string, pid: string) {
  const ls = logs
    .filter((l) => l.date >= from && l.date <= to && (!pid || String(l.projectId) === pid))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  const out = [`สรุปงาน ${fmtShort(from)} – ${fmtFull(to)}`, ""];
  const byP = new Map<string, Log[]>();
  ls.forEach((l) => {
    const group = l.projectId != null ? String(l.projectId) : l.teamId != null ? "team" : "personal";
    byP.set(group, [...(byP.get(group) ?? []), l]);
  });
  byP.forEach((items, k) => {
    out.push("■ " + (k === "team" ? "งานทีม" : k === "personal" ? "งานส่วนตัว" : projects.find((p) => String(p.id) === k)?.name ?? "โปรเจกต์"));
    const areas = new Map<string, Log[]>();
    items.forEach((l) => areas.set(l.area || "ทั่วไป", [...(areas.get(l.area || "ทั่วไป") ?? []), l]));
    areas.forEach((al, a) => {
      out.push("  " + a);
      al.forEach((l) => out.push(`   - ${l.parentId ? `[${logs.find((x) => x.id === l.parentId)?.title ?? "งานย่อย"}] ` : ""}${l.title}${l.status !== "done" ? ` (${LOG_STATUS[l.status][0]})` : ""}${l.minutes ? ` [${l.minutes} นาที]` : ""}`));
    });
    out.push("");
  });
  if (!ls.length) out.push("(ไม่มีบันทึกงานในช่วงนี้)", "");
  const tp = topics.filter((x) => {
    const u = ymd(new Date(x.updatedAt));
    return (u >= from && u <= to) || (x.date >= from && x.date <= to);
  });
  if (tp.length) {
    out.push("■ ประเด็นที่ประสานกับฝ่ายอื่น");
    tp.forEach((x) => {
      out.push(`   - ${x.title}${x.dept ? ` [${x.dept}]` : ""}: ${TOPIC_STATUS[x.status][0]}`);
      if (x.answer) out.push(`     คำตอบ: ${x.answer.replace(/\n/g, " ")}`);
    });
    out.push("");
  }
  const pending = logs.filter((l) => l.status !== "done" && l.date <= to && (!pid || String(l.projectId) === pid));
  if (pending.length) {
    out.push("■ งานที่ยังค้าง");
    pending.forEach((l) => out.push(`   - ${l.parentId ? `[${logs.find((x) => x.id === l.parentId)?.title ?? "งานย่อย"}] ` : ""}${l.title} (${LOG_STATUS[l.status][0]})`));
  }
  return out.join("\n").trim();
}

export function ReportDialog({ logs, topics, projects, onClose }: { logs: Log[]; topics: Topic[]; projects: Project[]; onClose: () => void }) {
  const t = today();
  const [from, setFrom] = useState(monday(t));
  const [to, setTo] = useState(t);
  const [pid, setPid] = useState("");
  const text = useMemo(() => buildReport(logs, topics, projects, from, to, pid), [logs, topics, projects, from, to, pid]);
  const quick = (k: string) => {
    if (k === "week") { setFrom(monday(t)); setTo(t); }
    if (k === "last") { const e = addDays(monday(t), -1); setFrom(monday(e)); setTo(e); }
    if (k === "month") { setFrom(t.slice(0, 8) + "01"); setTo(t); }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast("คัดลอกแล้ว");
    } catch {
      toast("คัดลอกไม่ได้ ลองเลือกข้อความแล้วกด Ctrl+C", true);
    }
  };
  return (
    <Modal title="สรุปเพื่ออัปเดตงาน" onClose={onClose} wide>
      <div className="flex flex-col gap-3 px-5 py-4">
        <Row>
          <Field label="ตั้งแต่" htmlFor="r_from"><input id="r_from" className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="ถึง" htmlFor="r_to"><input id="r_to" className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="โปรเจกต์" htmlFor="r_p">
            <select id="r_p" className="input" value={pid} onChange={(e) => setPid(e.target.value)}>
              <option value="">ทั้งหมด</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        </Row>
        <div className="seg self-start">
          <button type="button" onClick={() => quick("week")}>สัปดาห์นี้</button>
          <button type="button" onClick={() => quick("last")}>สัปดาห์ที่แล้ว</button>
          <button type="button" onClick={() => quick("month")}>เดือนนี้</button>
        </div>
        <textarea readOnly className="input min-h-72 font-mono text-[.82rem] whitespace-pre" value={text} aria-label="ข้อความสรุป" />
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <button type="button" className="btn" onClick={onClose}>ปิด</button>
          <button type="button" className="btn btn-primary" onClick={copy}>คัดลอกข้อความ</button>
        </div>
      </div>
    </Modal>
  );
}
