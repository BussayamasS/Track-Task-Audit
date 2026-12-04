"use client";

import { AtSign, ImagePlus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MentionInput, MentionText, type MentionPerson } from "@/components/MentionInput";
import { mentionIds } from "@/lib/mentions";
import { Avatar } from "@/components/Avatar";
import { Field, Modal, toast } from "@/components/ui";
import type { NoteImage } from "@/lib/shared";

export type NotePerson = MentionPerson;
export type NoteTeam = { id: number; name: string; emoji: string; memberIds: number[] };
export type NoteDraft = { id?: number; title: string; body: string; category: string; pinned: boolean; isPrivate?: boolean; teamId: number | null; mentions: number[]; images: NoteImage[] };

export const noteImageUrl = (id: number) => `/api/board-notes/images/${id}`;

export function NoteBody({ body }: { body: string }) {
  return <p className="mt-2 whitespace-pre-wrap break-words text-[.95rem] leading-relaxed text-text">{body.split(/(https?:\/\/[^\s<>]+|www\.[^\s<>]+)/gi).map((part, i) => {
    if (i % 2 === 0) return <MentionText key={i} text={part} />;
    const url = part.replace(/[.,!?;:)]+$/, "");
    return <span key={i}><a className="break-all font-medium underline underline-offset-2" href={/^www\./i.test(url) ? `https://${url}` : url} target="_blank" rel="noopener noreferrer">{url}</a>{part.slice(url.length)}</span>;
  })}</p>;
}

function PendingImage({ file, onRemove }: { file: File; onRemove: () => void }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <Preview src={src} name={file.name} onRemove={onRemove} />;
}

function Preview({ src, name, onRemove }: { src: string; name: string; onRemove: () => void }) {
  return <div className="relative size-20 overflow-hidden rounded-xl border border-line bg-surface">
    {src && <img src={src} alt={name} className="size-full object-cover" />}
    <button type="button" className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-surface shadow" aria-label={`ลบภาพ ${name}`} onClick={onRemove}><X size={14} /></button>
  </div>;
}

export function NoteEditor({ initial, categories, people, teams, me, pending, onClose, onSave }: { initial: NoteDraft; categories: string[]; people: NotePerson[]; teams: NoteTeam[]; me: number; pending: boolean; onClose: () => void; onSave: (form: FormData) => void }) {
  const [note, setNote] = useState(() => ({ ...initial, mentions: initial.mentions.filter(id => !mentionIds(initial.body, people).includes(id)) }));
  const [files, setFiles] = useState<File[]>([]);
  const [search, setSearch] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const members = (teamId: number | null, isPrivate = note.isPrivate) => people.filter(p => !isPrivate && p.id !== me && (teamId == null || teams.find(t => t.id === teamId)?.memberIds.includes(p.id)));
  const available = members(note.teamId).filter(p => !note.mentions.includes(p.id) && p.name.toLowerCase().includes(search.toLowerCase().replace(/^@/, "")));
  const addImages = (incoming: File[]) => {
    if (incoming.some(f => !["image/png", "image/jpeg", "image/gif", "image/webp"].includes(f.type) || f.size > 12 * 1024 * 1024)) return toast("ใช้ภาพ PNG, JPG, GIF หรือ WebP ขนาดไม่เกิน 12 MB ต่อภาพ", true);
    if (note.images.length + files.length + incoming.length > 8 || [...files, ...incoming].reduce((n, f) => n + f.size, 0) > 24 * 1024 * 1024) return toast("แนบได้ไม่เกิน 8 ภาพ รวม 24 MB ต่อโน้ต", true);
    setFiles(prev => [...prev, ...incoming]);
  };
  const save = () => {
    const form = new FormData();
    form.set("note", JSON.stringify({ ...note, mentions: [...new Set([...note.mentions, ...mentionIds(note.body, members(note.teamId))])], keepImages: note.images.map(i => i.id) }));
    for (const file of files) form.append("image", file);
    onSave(form);
  };
  return <Modal title={note.id ? "แก้ไขโน้ต" : "เขียนโน้ต"} onClose={onClose}>
    <div className="flex flex-col gap-3 px-5 py-5" onPaste={e => {
      const items = Array.from(e.clipboardData.files).filter(f => f.type.startsWith("image/"));
      if (items.length) { e.preventDefault(); addImages(items); }
    }}>
      <Field label="หัวข้อ" htmlFor="bt"><input id="bt" className="input" value={note.title} onChange={e => setNote({ ...note, title: e.target.value })} maxLength={200} autoFocus /></Field>
      <Field label="หมวดหมู่โน้ต" htmlFor="note-category"><select id="note-category" className="input" value={note.category} onChange={e => setNote({ ...note, category: e.target.value })}><option value="">ไม่ระบุหมวดหมู่</option>{categories.map(category => <option key={category} value={category}>{category}</option>)}</select></Field>
      <Field label="รายละเอียด" htmlFor="bb">{note.isPrivate ? <textarea id="bb" className="input note-composer" style={{ minHeight: 160 }} value={note.body} onChange={e => setNote({ ...note, body: e.target.value })} maxLength={5000} placeholder="บันทึกไว้สำหรับตัวเอง" /> : <MentionInput id="bb" people={members(note.teamId)} className="input note-composer" style={{ minHeight: 160 }} value={note.body} onValueChange={body => setNote({ ...note, body })} maxLength={5000} placeholder="เขียนข้อความ หรือวางลิงก์ได้เลย" />}</Field>
      <div className="flex flex-col gap-2 rounded-2xl border border-dashed border-line-2 p-3" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); addImages(Array.from(e.dataTransfer.files)); }}>
        <div className="flex flex-wrap gap-2">
          {note.images.map(img => <Preview key={img.id} src={noteImageUrl(img.id)} name={img.filename} onRemove={() => setNote({ ...note, images: note.images.filter(i => i.id !== img.id) })} />)}
          {files.map((file, i) => <PendingImage key={`${file.name}-${i}-${file.lastModified}`} file={file} onRemove={() => setFiles(prev => prev.filter((_, j) => i !== j))} />)}
        </div>
        <div className="flex flex-wrap items-center gap-2"><button type="button" className="btn btn-sm" onClick={() => fileInput.current?.click()}><ImagePlus size={16} /> แนบภาพ</button><span className="text-xs text-muted">ลากภาพมาวาง หรือ Ctrl+V</span></div>
        <input ref={fileInput} type="file" className="hidden" multiple accept="image/png,image/jpeg,image/gif,image/webp" onChange={e => { addImages(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      </div>
      <Field label="ใครสามารถเห็นโน้ตนี้" htmlFor="bw"><select id="bw" className="input" value={note.isPrivate ? "private" : note.teamId ?? ""} onChange={e => {
        const isPrivate = e.target.value === "private";
        const teamId = !isPrivate && e.target.value ? Number(e.target.value) : null;
        setNote({ ...note, isPrivate, teamId, mentions: note.mentions.filter(id => members(teamId, isPrivate).some(p => p.id === id)) });
      }}><option value="">ทุกคน</option><option value="private">🔒 เฉพาะฉัน</option>{teams.map(t => <option key={t.id} value={t.id}>เฉพาะทีม {t.emoji} {t.name}</option>)}</select></Field>
      {!note.isPrivate && <div className="flex flex-col gap-2">
        <label className="lbl flex items-center gap-1" htmlFor="note-mention"><AtSign size={15} /> แท็กคน</label>
        <div className="flex flex-wrap gap-1.5">{note.mentions.map(id => {
          const p = people.find(person => person.id === id);
          return p && <span key={id} className="flex items-center gap-1.5 rounded-full bg-accent-soft py-1 pl-1 pr-2 text-sm"><Avatar user={p} size={20} /> @{p.name}<button type="button" onClick={() => setNote({ ...note, mentions: note.mentions.filter(x => x !== id) })} aria-label={`ลบแท็ก ${p.name}`}><X size={13} /></button></span>;
        })}</div>
        <input id="note-mention" className="input" placeholder="ค้นหาชื่อสมาชิก" value={search} onChange={e => setSearch(e.target.value)} />
        {available.length > 0 && <div className="flex max-h-32 flex-wrap gap-1.5 overflow-auto">{available.map(p => <button type="button" key={p.id} className="btn btn-sm" onClick={() => { setNote({ ...note, mentions: [...note.mentions, p.id] }); setSearch(""); }}><Avatar user={p} size={20} /> {p.name}</button>)}</div>}
      </div>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={note.pinned} onChange={e => setNote({ ...note, pinned: e.target.checked })} /> ปักหมุดโน้ตนี้</label>
      <div className="flex justify-end gap-2 border-t border-line pt-3"><button type="button" className="btn" onClick={onClose} disabled={pending}>ยกเลิก</button><button type="button" className="btn btn-primary" disabled={pending || !note.title.trim()} onClick={save}>{pending ? "กำลังบันทึก..." : "บันทึก"}</button></div>
    </div>
  </Modal>;
}
