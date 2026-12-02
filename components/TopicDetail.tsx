"use client";

import { BellRing, CalendarDays, Layers, MessageCircleQuestion, MessageSquareReply, Pencil, UserRound, Users } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { fmtLong, fmtShort, today } from "@/lib/dates";
import { TOPIC_STATUS, type Cycle, type Topic } from "@/lib/types";
import { AttachmentGallery } from "./Attachments";
import { TopicDialog } from "./TopicDialog";
import { Modal, Pill } from "./ui";

const MOOD: Record<string, string> = {
  open: "ยังไม่ได้ถามเลย อย่าลืมไปถามนะ",
  waiting: "ถามไปแล้ว กำลังรอคำตอบอยู่",
  answered: "ได้คำตอบแล้ว เยี่ยมเลย",
  closed: "เรื่องนี้ปิดแล้ว สบายใจได้",
};
const TINT: Record<string, string> = { open: "var(--amber)", waiting: "var(--info)", answered: "var(--ok)", closed: "var(--faint)" };

function Tile({ icon, label, tint, children }: { icon: ReactNode; label: string; tint: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-surface-2 px-3.5 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${tint} 18%, transparent)`, color: tint }}>{icon}</span>
      <div className="min-w-0">
        <div className="text-xs text-muted">{label}</div>
        <div className="text-[.95rem] font-medium break-words text-ink">{children}</div>
      </div>
    </div>
  );
}
const none = (t: string) => <span className="font-normal text-muted">{t}</span>;

/** Read-only view of one topic. Editing happens in TopicDialog, opened from the button here. */
export function TopicDetail({ topic, cycles, onEdit, onClose }: { topic: Topic; cycles: Cycle[]; onEdit: () => void; onClose: () => void }) {
  const color = TINT[topic.status] ?? "var(--faint)";
  const cycle = cycles.find((c) => c.id === topic.cycleId);
  const item = cycle?.items.find((i) => i.id === topic.itemId);
  const live = topic.status === "open" || topic.status === "waiting";
  const overdue = live && !!topic.followUp && topic.followUp <= today();

  return (
    <Modal title="รายละเอียดหัวข้อ" onClose={onClose}>
      <div className="flex flex-col gap-4 px-5 py-5">
        <div className="rounded-3xl px-5 py-4" style={{ background: `color-mix(in srgb, ${color} 14%, var(--surface))`, border: `1px solid color-mix(in srgb, ${color} 30%, transparent)` }}>
          <div className="mb-2.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-sm font-semibold">
              <i className="size-2.5 rounded-full" style={{ background: color }} />
              {topic.dept || "ไม่ระบุฝ่าย"}
            </span>
            <Pill map={TOPIC_STATUS} value={topic.status} />
          </div>
          <h3 className="text-xl leading-snug font-bold break-words">{topic.title}</h3>
          <p className="mt-1 text-sm text-muted">{MOOD[topic.status] ?? ""}</p>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <Tile icon={<Users size={18} />} label="ฝ่ายที่คุยด้วย" tint="var(--brand)">{topic.dept || none("ไม่ระบุ")}</Tile>
          <Tile icon={<UserRound size={18} />} label="คนที่ติดต่อ" tint="var(--info)">{topic.contact || none("ไม่ระบุ")}</Tile>
          <Tile icon={<CalendarDays size={18} />} label="วันที่ถาม" tint="var(--ok)">{topic.date ? fmtLong(topic.date) : none("ไม่ระบุ")}</Tile>
          <Tile icon={<BellRing size={18} />} label="ถึงเวลาตามอีกครั้ง" tint={overdue ? "var(--bad)" : "var(--amber)"}>
            {topic.followUp ? <span className={overdue ? "text-bad" : ""}>{fmtLong(topic.followUp)}{overdue ? " · ถึงกำหนดแล้ว" : ""}</span> : none("ไม่ได้ตั้งไว้")}
          </Tile>
          <Tile icon={<Layers size={18} />} label="งวดที่เกี่ยวข้อง" tint="var(--amber)">
            {cycle ? <>{cycle.label}{item ? <span className="block text-sm font-normal text-muted">ขั้นตอน: {item.title}</span> : null}</> : none("ไม่ผูกกับงวด")}
          </Tile>
        </div>

        <div className="rounded-2xl border border-dashed border-line-2 px-4 py-3">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted"><MessageCircleQuestion size={14} /> สิ่งที่ถาม</div>
          {topic.question ? <p className="text-[.95rem] leading-relaxed whitespace-pre-wrap">{topic.question}</p> : <p className="text-sm text-muted">ยังไม่ได้จดคำถามไว้</p>}
        </div>
        <div className="rounded-2xl border border-dashed border-line-2 px-4 py-3" style={topic.answer ? { background: `color-mix(in srgb, var(--ok) 8%, transparent)` } : undefined}>
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted"><MessageSquareReply size={14} /> คำตอบ</div>
          {topic.answer ? <p className="text-[.95rem] leading-relaxed whitespace-pre-wrap">{topic.answer}</p> : <p className="text-sm text-muted">ยังไม่มีคำตอบ</p>}
        </div>

        {topic.updates.length > 0 && (
          <div className="rounded-2xl border border-line px-4 py-3">
            <div className="mb-2 text-xs font-semibold text-muted">ความคืบหน้าที่จดไว้</div>
            <ol className="flex flex-col gap-2">
              {[...topic.updates].reverse().map((u) => (
                <li key={u.id} className="flex gap-3 text-[.92rem]">
                  <span className="mt-0.5 shrink-0 font-mono text-xs text-muted">{fmtShort(u.at)}</span>
                  <span className="min-w-0 break-words whitespace-pre-wrap">{u.text}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        <AttachmentGallery type="topic" ownerId={topic.id} />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <span className="text-xs text-muted">
            จดไว้เมื่อ {new Date(topic.createdAt).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
          </span>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={onClose}>ปิด</button>
            <button type="button" className="btn btn-primary" onClick={onEdit}><Pencil size={15} /> แก้ไข</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Opening an existing topic shows the read-only details first; “แก้ไข” switches to the form. A new topic goes straight to the form. */
export function TopicPopup(props: ComponentProps<typeof TopicDialog>) {
  const [editing, setEditing] = useState(false);
  if (!props.topic || editing) return <TopicDialog {...props} />;
  return <TopicDetail topic={props.topic} cycles={props.cycles} onEdit={() => setEditing(true)} onClose={props.onClose} />;
}
