"use client";

import Link from "next/link";
import { useState } from "react";
import { TopicDialog } from "@/components/TopicDialog";
import { TopicCard, isDue, isOpenTopic } from "@/components/items";
import { Empty, PageHead, uniq } from "@/components/ui";
import { currentCycle } from "@/lib/cycle";
import type { Cycle, Topic } from "@/lib/types";

const GROUPS: [string, string, (x: Topic) => boolean][] = [
  ["active", "ยังค้าง", isOpenTopic],
  ["due", "ถึงกำหนดตาม", isDue],
  ["answered", "ได้คำตอบแล้ว", (x) => x.status === "answered"],
  ["closed", "ปิดแล้ว", (x) => x.status === "closed"],
  ["all", "ทั้งหมด", () => true],
];

export function TopicsView({ topics, cycles, cycleFilter }: { topics: Topic[]; cycles: Cycle[]; cycleFilter: number | null }) {
  const [dlg, setDlg] = useState<{ topic?: Topic } | null>(null);
  const [group, setGroup] = useState(cycleFilter ? "all" : "active");
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const cf = cycles.find((c) => c.id === cycleFilter);
  const depts = uniq(topics.map((x) => x.dept));

  let list = topics.filter(GROUPS.find((g) => g[0] === group)![2]);
  if (dept) list = list.filter((x) => x.dept === dept);
  if (cf) list = list.filter((x) => x.cycleId === cf.id);
  if (q) {
    const s = q.toLowerCase();
    list = list.filter((x) => [x.title, x.question, x.answer, x.dept, x.contact, ...x.updates.map((u) => u.text)].join(" ").toLowerCase().includes(s));
  }

  return (
    <>
      <PageHead title="หัวข้อที่คุยกับฝ่ายอื่น" sub="จดประเด็นที่ถาม คำตอบที่ได้ และวันที่ต้องตามต่อ">
        <button className="btn btn-primary" onClick={() => setDlg({})}>+ หัวข้อใหม่</button>
      </PageHead>
      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <div className="seg">
          {GROUPS.map(([k, l, f]) => (
            <button key={k} aria-pressed={group === k} onClick={() => setGroup(k)}>
              {l} <span className="font-mono">{topics.filter(f).length}</span>
            </button>
          ))}
        </div>
        <input className="input min-w-0 flex-[1_1_200px]" type="search" placeholder="ค้นหาในหัวข้อ คำถาม คำตอบ" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา" />
        <select className="input w-auto" value={dept} onChange={(e) => setDept(e.target.value)} aria-label="ฝ่าย">
          <option value="">ทุกฝ่าย</option>
          {depts.map((d) => <option key={d}>{d}</option>)}
        </select>
        {cf && <Link className="btn btn-sm" href="/topics">{cf.label} ✕</Link>}
      </div>
      {list.length ? (
        <div className="grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(320px,1fr))]">
          {list.map((x) => <TopicCard key={x.id} topic={x} cycles={cycles} onOpen={(topic) => setDlg({ topic })} />)}
        </div>
      ) : (
        <Empty title={topics.length ? "ไม่มีหัวข้อในกลุ่มนี้" : "ยังไม่มีหัวข้อ"}>
          {topics.length ? "ลองเลือกกลุ่มอื่นด้านบน" : "เช่น “ยอดงวด ต.ค. ไม่ตรงกับรายงานบัญชี” ถามฝ่ายบัญชี แล้วค่อยมาเติมคำตอบทีหลัง"}
        </Empty>
      )}
      {dlg && <TopicDialog topic={dlg.topic} cycles={cycles} depts={depts} defaultCycleId={cf?.id ?? currentCycle(cycles)?.id} onClose={() => setDlg(null)} />}
    </>
  );
}
