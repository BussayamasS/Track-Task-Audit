"use client";

import { Bell, BookOpen, ImageIcon, Pencil, Pin, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { NOTE_PHASES, splitTags, type Cycle, type Note, type NotePhase } from "@/lib/types";
import { AttachmentGallery } from "./Attachments";
import { Empty, Modal } from "./ui";

/** Read-only view of a note; editing is one button away. */
export function NoteDetail({ note, cycles, onEdit, onClose }: { note: Note; cycles: Cycle[]; onEdit: () => void; onClose: () => void }) {
  const remind = note.kind === "remind";
  const cycle = cycles.find((c) => c.id === note.cycleId);
  return (
    <Modal title={remind ? "เตือนตอนทำงวด" : "ความรู้"} onClose={onClose}>
      <div className="flex flex-col gap-4 px-5 py-5">
        <div className="rounded-3xl border border-line bg-accent-wash px-5 py-4">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            {note.pinned && <span className="pill pill-warn">ปักหมุด</span>}
            {remind ? (
              <>
                <span className="pill pill-brand">{NOTE_PHASES[note.phase || "during"]}</span>
                <span className="chip">{cycle ? "เฉพาะ " + cycle.label : "ทุกงวด"}</span>
              </>
            ) : (
              splitTags(note.tags).map((t) => <span key={t} className="chip">{t}</span>)
            )}
          </div>
          <h3 className="text-xl leading-snug font-bold break-words">{note.title}</h3>
        </div>
        {note.body ? <p className="px-1 leading-relaxed whitespace-pre-wrap">{note.body}</p> : <p className="px-1 text-sm text-muted">ยังไม่มีเนื้อหา กด “แก้ไข” เพื่อเพิ่มได้</p>}
        <AttachmentGallery type="note" ownerId={note.id} />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <span className="text-xs text-muted">แก้ไขล่าสุด {new Date(note.updatedAt).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={onClose}>ปิด</button>
            <button type="button" className="btn btn-primary" onClick={onEdit}><Pencil size={15} /> แก้ไข</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

const PHASES = Object.keys(NOTE_PHASES) as NotePhase[];

/** One reminder, short: pinned star, title, first lines, and whether it is for every cycle or one. */
export function ReminderCard({ note, cycles, onOpen }: { note: Note; cycles: Cycle[]; onOpen: (n: Note) => void }) {
  const cycle = cycles.find((c) => c.id === note.cycleId);
  return (
    <button type="button" onClick={() => onOpen(note)} className="row-hover flex w-full flex-col gap-1 rounded-2xl border border-line bg-surface px-3.5 py-3 text-left">
      <span className="flex items-start gap-2">
        {note.pinned && <Pin size={14} className="mt-1 shrink-0 text-amber" aria-label="ปักหมุด" />}
        <span className="min-w-0 flex-1 font-semibold break-words">{note.title}</span>
        {note.attachCount > 0 && <span className="inline-flex items-center gap-1 text-xs text-muted"><ImageIcon size={13} />{note.attachCount}</span>}
      </span>
      {note.body && <span className="line-clamp-2 text-sm whitespace-pre-wrap text-muted">{note.body}</span>}
      <span className="text-xs text-muted">{cycle ? "เฉพาะ " + cycle.label : "ทุกงวด"}</span>
    </button>
  );
}

/** Reminders grouped by when they matter: before, during and after the cycle. */
export function RemindersBoard({ notes, cycles, onOpen, onNew }: { notes: Note[]; cycles: Cycle[]; onOpen: (n: Note) => void; onNew: (phase: NotePhase) => void }) {
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {PHASES.map((p) => {
        const list = notes.filter((n) => (n.phase || "during") === p);
        return (
          <section key={p} className="panel flex flex-col gap-2.5">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold">{NOTE_PHASES[p]} <span className="font-mono text-sm font-normal text-muted">{list.length}</span></h2>
              <button className="btn btn-sm" onClick={() => onNew(p)}>+ เพิ่ม</button>
            </header>
            {list.length ? list.map((n) => <ReminderCard key={n.id} note={n} cycles={cycles} onOpen={onOpen} />) : <p className="rounded-xl border border-dashed border-line-2 px-3 py-4 text-center text-sm text-muted">ยังไม่มีเตือนในช่วงนี้</p>}
          </section>
        );
      })}
    </div>
  );
}

/** Knowledge notes: search, filter by tag, open a card to read. */
export function KnowledgeBoard({ notes, onOpen, onNew }: { notes: Note[]; onOpen: (n: Note) => void; onNew: () => void }) {
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const allTags = useMemo(() => {
    const c = new Map<string, number>();
    notes.forEach((n) => splitTags(n.tags).forEach((t) => c.set(t, (c.get(t) ?? 0) + 1)));
    return [...c.entries()].sort((a, b) => b[1] - a[1]);
  }, [notes]);
  const shown = notes.filter((n) => (!tag || splitTags(n.tags).includes(tag)) && (!q || [n.title, n.body, n.tags].join(" ").toLowerCase().includes(q.toLowerCase())));

  return (
    <>
      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-[1_1_240px]">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input className="input !pl-9" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาในหัวข้อ เนื้อหา แท็ก" aria-label="ค้นหาความรู้" />
        </div>
        <button className="btn btn-primary" onClick={onNew}>+ ความรู้ใหม่</button>
      </div>
      {allTags.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          <button type="button" className={`chip ${!tag ? "!border-brand !text-accent" : ""}`} onClick={() => setTag("")}>ทั้งหมด {notes.length}</button>
          {allTags.map(([t, n]) => <button key={t} type="button" className={`chip ${tag === t ? "!border-brand !text-accent" : ""}`} onClick={() => setTag(tag === t ? "" : t)}>{t} {n}</button>)}
        </div>
      )}
      {shown.length ? (
        <div className="grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
          {shown.map((n) => (
            <button key={n.id} type="button" onClick={() => onOpen(n)} className="flex min-w-0 flex-col gap-2 rounded-2xl border border-line bg-surface px-4 py-3.5 text-left transition-colors hover:border-line-2 hover:bg-accent-wash">
              <span className="flex items-start gap-2">
                <BookOpen size={16} className="mt-1 shrink-0 text-accent" />
                <span className="min-w-0 flex-1 font-semibold break-words">{n.title}</span>
                {n.pinned && <Pin size={14} className="mt-1 shrink-0 text-amber" aria-label="ปักหมุด" />}
              </span>
              {n.body && <span className="line-clamp-3 text-sm whitespace-pre-wrap text-muted">{n.body}</span>}
              <span className="flex flex-wrap items-center gap-1">
                {splitTags(n.tags).map((t) => <span key={t} className="chip">{t}</span>)}
                {n.attachCount > 0 && <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted"><ImageIcon size={13} />{n.attachCount}</span>}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <Empty title={notes.length ? "ไม่พบความรู้ตามที่ค้นหา" : "ยังไม่มีความรู้ที่เก็บไว้"}>
          {notes.length ? "ลองล้างคำค้นหาหรือเลือกแท็กอื่น" : "จดวิธีทำ ข้อสังเกต หรือเหตุผลที่ไม่อยากลืม แนบภาพแคปจอได้เลย"}
        </Empty>
      )}
    </>
  );
}

/** The reminders that apply to one cycle (every-cycle ones plus its own), shown right on the cycle so they get seen while working. */
export function CycleReminders({ notes, onOpen, onNew, onAll }: { notes: Note[]; onOpen: (n: Note) => void; onNew: () => void; onAll: () => void }) {
  return (
    <details className="mb-5 overflow-hidden rounded-2xl border border-amber/30 bg-amber-soft/50" open={notes.length > 0}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2.5 px-5 py-3.5 [&::-webkit-details-marker]:hidden">
        <span className="grid size-8 place-items-center rounded-xl bg-amber/15 text-amber"><Bell size={16} /></span>
        <span className="text-base font-bold">เตือนตอนทำงวดนี้</span>
        <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-xs text-muted">{notes.length}</span>
        <span className="ml-auto flex gap-1.5">
          <button type="button" className="btn btn-sm" onClick={(e) => { e.preventDefault(); onNew(); }}>+ เตือน</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={(e) => { e.preventDefault(); onAll(); }}>จัดการทั้งหมด</button>
        </span>
      </summary>
      {notes.length ? (
        <div className="grid gap-3 px-5 pb-5 md:grid-cols-3">
          {PHASES.map((p) => {
            const list = notes.filter((n) => (n.phase || "during") === p);
            return (
              <div key={p} className="flex flex-col gap-1.5 rounded-xl bg-surface/80 p-3">
                <div className="mb-0.5 flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted"><i className="size-2 rounded-full bg-amber" />{NOTE_PHASES[p]}<span className="font-mono font-normal">{list.length || ""}</span></div>
                {list.length ? (
                  <ul className="space-y-0.5">
                    {list.map((n) => (
                      <li key={n.id}>
                        <button type="button" onClick={() => onOpen(n)} className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-[.93rem] leading-snug hover:bg-accent-wash">
                          {n.pinned ? <Pin size={13} className="mt-1 shrink-0 text-amber" /> : <span className="mt-2 size-1.5 shrink-0 rounded-full bg-amber" />}
                          <span className="min-w-0 break-words">{n.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="px-2 py-1 text-xs text-faint">ไม่มี</p>}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="px-5 pb-5 text-sm text-muted">ยังไม่มีเตือน เพิ่มเรื่องที่อยากให้นึกถึงทุกครั้งที่ทำงวด เช่น ต้องเช็กอะไรก่อนกดแมทข้อมูล</p>
      )}
    </details>
  );
}
