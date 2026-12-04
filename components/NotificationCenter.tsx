"use client";

import { Bell, CheckCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "./Avatar";
import { Modal, toastError } from "./ui";
import type { NotificationItem } from "@/lib/notifications";
import type { WorkPerson } from "./WorkDetail";

type Inbox = { items: NotificationItem[]; unread: number };
const LABELS = { note_mention: "แท็กคุณในโน้ต", comment_mention: "แท็กคุณในความคิดเห็น", progress_mention: "แท็กคุณในความคืบหน้า", assignment: "มอบหมายงานให้คุณ" };

export function useNotificationCenter(userId: number) {
  const router = useRouter();
  const [inbox, setInbox] = useState<Inbox>({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const load = async () => {
    const token = ++sequence.current;
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (response.ok) { const data: Inbox = await response.json(); if (token === sequence.current) setInbox(data); }
    } catch { /* try again on the next refresh */ }
  };
  useEffect(() => {
    setInbox({ items: [], unread: 0 });
    setOpen(false);
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 15000);
    window.addEventListener("focus", load);
    return () => { ++sequence.current; window.clearInterval(timer); window.removeEventListener("focus", load); };
  }, [userId]);
  const mark = async (id?: number) => {
    setBusy(true);
    const token = ++sequence.current;
    try {
      const response = await fetch("/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(id == null ? { all: true } : { id }) });
      if (!response.ok) throw new Error("ไม่สามารถอัปเดตการแจ้งเตือนได้");
      const data: Inbox = await response.json();
      if (token === sequence.current) setInbox(data);
    } catch (error) { toastError(error); } finally { setBusy(false); }
  };
  return { inbox, open, busy, show: () => { setOpen(true); void load(); }, close: () => setOpen(false), markAll: () => mark(), select: async (item: NotificationItem) => { if (item.readAt == null) await mark(item.id); setOpen(false); router.push(`${item.href}&open=${Date.now()}`); } };
}
type Center = ReturnType<typeof useNotificationCenter>;

export function NotificationButton({ center, compact = false }: { center: Center; compact?: boolean }) {
  return <button className={compact ? "btn shrink-0 !px-3" : "nav-link w-full"} type="button" onClick={center.show} aria-label={`การแจ้งเตือน ${center.inbox.unread} รายการยังไม่ได้อ่าน`}><Bell size={18} className="shrink-0" />{!compact && "แจ้งเตือน"}{center.inbox.unread > 0 && <span className={`${compact ? "" : "ml-auto"} rounded-full bg-bad-soft px-2 py-0.5 font-mono text-xs font-bold text-bad`}>{center.inbox.unread > 99 ? "99+" : center.inbox.unread}</span>}</button>;
}

export function NotificationModal({ center, people }: { center: Center; people: WorkPerson[] }) {
  if (!center.open) return null;
  return <Modal title="การแจ้งเตือน" onClose={center.close}>
    <div className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2"><span className="text-sm text-muted">ยังไม่ได้อ่าน {center.inbox.unread} รายการ</span><button type="button" className="btn btn-sm" disabled={center.busy || !center.inbox.unread} onClick={() => void center.markAll()}><CheckCheck size={15} /> อ่านทั้งหมด</button></div>
      <div className="max-h-[65vh] space-y-2 overflow-y-auto">
        {center.inbox.items.map(item => { const person = people.find(p => p.id === item.actorId) ?? { id: item.actorId, name: item.actorName, emoji: "", avatarVer: 0 }; return <button key={item.id} type="button" disabled={center.busy} className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors hover:border-accent ${item.readAt == null ? "border-accent-soft bg-accent-soft/40" : "border-line bg-surface"}`} onClick={() => void center.select(item)}>
          <Avatar user={person} size={36} /><span className="min-w-0 flex-1"><span className="block text-sm"><b>{item.actorName}</b> {LABELS[item.kind]}</span><span className="mt-1 block break-words font-medium text-ink">{item.title}</span><span className="mt-1 block text-xs text-muted">{new Date(item.createdAt).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></span>{item.readAt == null && <i className="mt-2 size-2 shrink-0 rounded-full bg-accent" />}
        </button>; })}
        {!center.inbox.items.length && <div className="py-10 text-center text-sm text-muted"><Bell size={26} className="mx-auto mb-3 opacity-60" />ยังไม่มีการแจ้งเตือน</div>}
      </div>
    </div>
  </Modal>;
}
