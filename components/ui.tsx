"use client";

import { HeaderNotification } from "./HeaderNotification";
import { useEffect, useState, type ReactNode } from "react";
import type { Project, Tone } from "@/lib/types";

/* ---------- toast ---------- */
export function toast(message: string, error = false) {
  window.dispatchEvent(new CustomEvent("tt-toast", { detail: { message, error } }));
}
export function toastError(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  toast(msg && msg.length < 200 ? msg : "ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", true);
}
export function Toaster() {
  const [t, setT] = useState<{ message: string; error: boolean } | null>(null);
  useEffect(() => {
    let h: ReturnType<typeof setTimeout>;
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail;
      setT(d);
      clearTimeout(h);
      h = setTimeout(() => setT(null), d.error ? 5000 : 2200);
    };
    window.addEventListener("tt-toast", on);
    return () => window.removeEventListener("tt-toast", on);
  }, []);
  if (!t) return null;
  return (
    <div
      role="status"
      className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] rounded-lg px-4 py-2 text-sm shadow-lg ${t.error ? "bg-bad text-[var(--bad-on)]" : "bg-ink text-bg"}`}
    >
      {t.message}
    </div>
  );
}

/* ---------- small pieces ---------- */
export function Pill({ map, value }: { map: Record<string, [string, Tone]>; value: string }) {
  const [label, tone] = map[value] ?? ["–", "muted"];
  return <span className={`pill ${tone === "muted" ? "" : "pill-" + tone}`}>{label}</span>;
}

export function ProjTag({ project }: { project?: Project | null }) {
  if (!project) return <span className="text-[.8rem] font-semibold text-muted whitespace-nowrap">ไม่ระบุโปรเจกต์</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-[.8rem] font-semibold whitespace-nowrap">
      <i className="inline-block size-2 rounded-[2px]" style={{ background: project.color }} />
      {project.name}
    </span>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children}
    </div>
  );
}

export function Field({ label, htmlFor, children, className = "" }: { label: string; htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col gap-1 min-w-0 ${className}`}>
      <label className="lbl" htmlFor={htmlFor}>{label}</label>
      {children}
    </div>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">{children}</div>;
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
      <div>
        <h1 className="text-[1.75rem]">{title}</h1>
        {sub && <p className="text-muted mt-1">{sub}</p>}
      </div>
      <div className={`items-center flex-wrap gap-2 ${children ? "flex" : "hidden lg:flex"}`}>{children}<HeaderNotification /></div>
    </div>
  );
}

/* ---------- modal ---------- */
export function Modal({ title, onClose, children, wide = false, fit = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean | "xl"; fit?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div
      className={`glass-dialog-overlay fixed inset-0 z-50 flex justify-center px-3 ${fit ? "items-center overflow-hidden py-3 sm:py-5" : "items-start overflow-y-auto py-6"}`} style={{ background: "var(--scrim)" }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-label={title} className={`w-full ${fit ? "flex max-h-[calc(100dvh-1.5rem)] max-w-[880px] flex-col overflow-hidden sm:max-h-[calc(100dvh-2.5rem)]" : wide === "xl" ? "max-w-6xl" : wide ? "max-w-3xl" : "max-w-2xl"} glass-dialog rounded-3xl border`} style={{ boxShadow: "var(--shadow-pop)" }}>
        <header className="flex shrink-0 items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="ปิด">✕</button>
        </header>
        {children}
      </div>
    </div>
  );
}

/** Footer for a modal form: delete (with inline confirm) on the left, cancel + save on the right. */
export function FormFoot({ onCancel, onDelete, saving, saveLabel = "บันทึก" }: { onCancel: () => void; onDelete?: () => void; saving?: boolean; saveLabel?: string }) {
  const [ask, setAsk] = useState(false);
  if (ask && onDelete)
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bad-soft px-3 py-2 text-bad">
        ลบรายการนี้ถาวร กู้คืนไม่ได้
        <span className="flex gap-2">
          <button type="button" className="btn btn-sm" onClick={() => setAsk(false)}>ไม่ลบ</button>
          <button type="button" className="btn btn-sm btn-danger" onClick={onDelete}>ยืนยันลบ</button>
        </span>
      </div>
    );
  return (
    <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4 mt-1">
      {onDelete ? <button type="button" className="btn btn-danger" onClick={() => setAsk(true)}>ลบ</button> : <span />}
      <div className="flex gap-2 ml-auto">
        <button type="button" className="btn" onClick={onCancel}>ยกเลิก</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "กำลังบันทึก…" : saveLabel}</button>
      </div>
    </div>
  );
}

export const uniq = (a: string[]) => [...new Set(a.filter(Boolean))].sort((x, y) => x.localeCompare(y, "th"));
