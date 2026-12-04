"use client";

import { CalendarRange, ClipboardList, Cog, LayoutDashboard, LayoutGrid, LogOut, MessagesSquare, Route, FolderCode, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { Cycle, WorkCategory } from "@/lib/types";
import { emojify } from "@/lib/emoji";
import type { WorkPerson } from "./WorkDetail";
import { HeaderNotificationProvider } from "./HeaderNotification";
import { NotificationButton, NotificationModal, useNotificationCenter } from "./NotificationCenter";
import { WorkDialog } from "./WorkDialog";
import { ThemeToggle } from "./ThemeToggle";
import { PetCompanion } from "./PetCompanion";
import { Toaster, toastError } from "./ui";
import { Avatar } from "./Avatar";
import type { User } from "@/lib/auth";
import { logout, stopViewing } from "@/app/auth-actions";
import { useRouter } from "next/navigation";

const GROUPS: { label: string; items: { href: string; label: string; icon: LucideIcon }[] }[] = [
  { label: "ส่วนกลาง", items: [{ href: "/board", label: "Workspace", icon: LayoutGrid }] },
  {
    label: "งานของฉัน",
    items: [
      { href: "/", label: "วันนี้", icon: LayoutDashboard },
      { href: "/projects", label: "โปรเจกต์เว็บ", icon: FolderCode },
      { href: "/log", label: "งานของฉัน", icon: ClipboardList },
    ],
  },
  {
    label: "ประสานงาน",
    items: [
      { href: "/topics", label: "หัวข้อที่คุย", icon: MessagesSquare },
      { href: "/cycles", label: "งวดงาน", icon: CalendarRange },
    ],
  },
  { label: "ระบบ", items: [{ href: "/team", label: "ทีม", icon: Users }, { href: "/settings", label: "ตั้งค่า", icon: Cog }] },
];

export function Shell({ children, categories, cycles, dueCount, me, viewing, people, projectOptions, categoryOptions, ownerOptions, isUat = false }: { isUat?: boolean; children: ReactNode; categories: WorkCategory[]; cycles: Cycle[]; dueCount: number; me: User; viewing: User | null; people: WorkPerson[]; projectOptions: string[]; categoryOptions: string[]; ownerOptions: string[] }) {
  const notifications = useNotificationCenter(me.id);
  const path = usePathname();
  const router = useRouter();
  const leaveView = async () => {
    try {
      await stopViewing();
      router.push("/");
      router.refresh();
    } catch (e) {
      toastError(e);
    }
  };
  const [quick, setQuick] = useState(false);
  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (!viewing && (e.key === "n" || e.key === "N") && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(el.tagName) && !document.querySelector('[role="dialog"]')) {
        e.preventDefault();
        setQuick(true);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [viewing]);

  // Text copied from a chat app carries emoji as "(cat)", "(warm heart)" ... turn those back into emoji when pasting into any text field.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target;
      const field = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && ["text", "search", ""].includes(el.type)) ? el : null;
      if (!field || e.clipboardData?.files.length) return; // images are handled by the attachment field
      const text = e.clipboardData?.getData("text/plain") ?? "";
      const out = emojify(text);
      if (out === text) return;
      e.preventDefault();
      if (document.execCommand("insertText", false, out)) return; // keeps undo and fires the input event React listens to
      const start = field.selectionStart ?? field.value.length;
      const end = field.selectionEnd ?? start;
      const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(field, field.value.slice(0, start) + out + field.value.slice(end));
      field.setSelectionRange(start + out.length, start + out.length);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  const Badge = ({ href }: { href: string }) =>
    href === "/topics" && dueCount > 0 ? (
      <span className="ml-auto rounded-full bg-bad-soft px-2 font-mono text-xs text-bad" title="ถึงกำหนดตาม">{dueCount}</span>
    ) : null;

  return (
    <div className="min-h-screen lg:flex">
      {/* Floating sidebar (desktop) */}
      <aside className="workspace-sidebar sticky top-3 m-3 hidden h-[calc(100dvh-24px)] w-60 shrink-0 flex-col lg:flex">
        <div className="flex h-[84px] items-center gap-3 px-4">
          <div className="brand-mark flex size-9 shrink-0 items-center justify-center rounded-xl"><Route size={18} /></div>
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5 text-[17px] font-bold text-ink">Track Task {isUat && <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[10px] font-semibold text-amber">UAT</span>}</div>
            <div className="mt-1 text-[12.5px] text-muted">บันทึกงานและงวดตรวจสอบ</div>
          </div>
        </div>
        <nav aria-label="เมนูหลัก" className="flex-1 space-y-5 overflow-y-auto px-3 py-3">
          {GROUPS.map((g) => (
            <div key={g.label}>
              <div className="mb-2 px-3 text-[13px] font-semibold tracking-wide text-faint">{g.label}</div>
              <div className="space-y-0.5">
                {g.items.map(({ href, label, icon: Icon }) => (
                  <Link key={href} href={href} className="nav-link" aria-current={isActive(href) ? "page" : undefined}>
                    <Icon size={18} className="shrink-0" />
                    {label}
                    <Badge href={href} />
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="space-y-2 px-3 pb-3">
          <ThemeToggle />
          <div className="flex items-center gap-2 rounded-2xl bg-surface-2 px-3 py-2.5">
            <Link href="/profile" className="flex min-w-0 flex-1 items-center gap-2.5 leading-tight" title="แก้โปรไฟล์">
              <Avatar user={me} size={36} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-ink">{me.name}</span>
                <span className="block truncate text-xs text-muted">{me.bio || (me.isAdmin ? "แอดมิน" : "ผู้ใช้")}</span>
              </span>
            </Link>
            <button type="button" className="btn btn-ghost btn-sm !px-2" title="ออกจากระบบ" aria-label="ออกจากระบบ" onClick={() => logout()}><LogOut size={16} /></button>
          </div>
          <div className="rounded-2xl bg-surface-2 px-4 py-3 text-[13px] leading-relaxed text-muted">
            กด <kbd className="rounded border border-line-2 bg-surface px-1.5 font-mono text-xs">N</kbd> เพื่อบันทึกงานเร็ว
          </div>
        </div>
      </aside>

      {/* Top bar (phone / tablet) */}
      <header className="sticky top-0 z-30 flex items-center gap-2 overflow-x-auto border-b border-line glass-topbar px-4 py-2.5 lg:hidden">
        <div className="brand-mark flex size-8 shrink-0 items-center justify-center rounded-[10px]"><Route size={16} /></div>
        <nav aria-label="เมนูหลัก" className="flex gap-1">
          {GROUPS.flatMap((g) => g.items).map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className="nav-link !px-3 !py-2" aria-current={isActive(href) ? "page" : undefined}>
              <Icon size={16} />
              {label}
              <Badge href={href} />
            </Link>
          ))}
        </nav>
        <NotificationButton center={notifications} compact />
        <button type="button" className="btn btn-ghost btn-sm ml-auto shrink-0 !px-2" title="ออกจากระบบ" aria-label="ออกจากระบบ" onClick={() => logout()}><LogOut size={16} /></button>
      </header>

      <main className="min-w-0 flex-1 px-4 pt-5 pb-20 lg:px-8 lg:pt-8">
        {viewing && (
          <div role="status" className="sticky top-2 z-20 mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line-2 bg-amber-soft px-4 py-2.5 text-sm text-ink shadow-sm">
            <Avatar user={viewing} size={28} />
            <span className="min-w-0 flex-1">กำลังดูงานของ <b>{viewing.name}</b> (ดูอย่างเดียว แก้ไม่ได้)</span>
            <button type="button" className="btn btn-sm" onClick={leaveView}>กลับไปงานของฉัน</button>
          </div>
        )}
        <HeaderNotificationProvider button={<NotificationButton center={notifications} compact />}><div className="w-full">{children}</div></HeaderNotificationProvider>
      </main>
      {quick && <WorkDialog defaultOwner={me.name} people={people} projectOptions={projectOptions} categoryOptions={categoryOptions} ownerOptions={ownerOptions} categories={categories} cycles={cycles} onClose={() => setQuick(false)} />}
      <NotificationModal center={notifications} people={people} />
      <PetCompanion userId={me.id} />
      <Toaster />
    </div>
  );
}
