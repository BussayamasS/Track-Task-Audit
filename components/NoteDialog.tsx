"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteNote, saveNote } from "@/app/actions";
import { uploadImages } from "@/lib/attach-client";
import { NOTE_PHASES, splitTags, type Cycle, type Note, type NoteKind, type NotePhase } from "@/lib/types";
import { AttachmentField } from "./Attachments";
import { Field, FormFoot, Modal, Row, toast, toastError } from "./ui";

const KINDS: [NoteKind, string, string][] = [
  ["remind", "เตือนตอนทำงวด", "สิ่งที่ต้องนึกถึงหรือเช็กตอนทำงวด"],
  ["know", "ความรู้", "วิธีทำ ข้อสังเกต เหตุผล ที่อยากเก็บไว้เปิดดู"],
];

/** Add or edit a note: a reminder for doing a cycle, or a piece of knowledge. Images can be pasted straight in. */
export function NoteDialog({ note, defaultKind = "remind", defaultCycleId, cycles, tags, onClose }: {
  note?: Note | null;
  defaultKind?: NoteKind;
  defaultCycleId?: number | null;
  cycles: Cycle[];
  tags: string[]; // tags already in use, as suggestions
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [staged, setStaged] = useState<File[]>([]);
  const [f, setF] = useState({
    kind: (note?.kind ?? defaultKind) as NoteKind,
    title: note?.title ?? "",
    body: note?.body ?? "",
    phase: (note?.phase || "during") as NotePhase,
    cycleId: note ? (note.cycleId ? String(note.cycleId) : "") : defaultCycleId ? String(defaultCycleId) : "",
    tags: note?.tags ?? "",
    pinned: note?.pinned ?? false,
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const remind = f.kind === "remind";
  const current = splitTags(f.tags);
  const addTag = (t: string) => setF({ ...f, tags: [...new Set([...current, t])].join(", ") });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      try {
        const id = await saveNote({ ...f, id: note?.id, cycleId: f.cycleId ? Number(f.cycleId) : null });
        if (staged.length) {
          const errors = await uploadImages("note", id, staged);
          if (errors.length) toast(errors[0], true);
        }
        toast("บันทึกโน้ตแล้ว");
        router.refresh();
        onClose();
      } catch (err) {
        toastError(err);
      }
    });
  };
  const remove = () =>
    start(async () => {
      await deleteNote(note!.id);
      toast("ลบโน้ตแล้ว");
      router.refresh();
      onClose();
    });

  return (
    <Modal title={note ? "แก้ไขโน้ต" : "โน้ตใหม่"} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3.5 px-5 py-4" autoComplete="off">
        <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="ประเภทโน้ต">
          {KINDS.map(([k, label, hint]) => (
            <button
              key={k} type="button" aria-pressed={f.kind === k} onClick={() => setF({ ...f, kind: k })}
              className={`rounded-2xl border px-3.5 py-2.5 text-left transition-colors ${f.kind === k ? "border-brand bg-accent-soft" : "border-line-2 hover:bg-surface-2"}`}
            >
              <div className="font-semibold">{label}</div>
              <div className="text-xs text-muted">{hint}</div>
            </button>
          ))}
        </div>

        <Field label="หัวข้อ" htmlFor="n_title">
          <input id="n_title" className="input" value={f.title} onChange={set("title")} required autoFocus placeholder={remind ? "เช่น ตรวจว่าไฟล์ R05 ครบทุกวันก่อน match" : "เช่น วิธีดูว่ารายการไหนเป็นรถลาก"} />
        </Field>

        {remind ? (
          <Row>
            <Field label="ช่วงไหนของงวด" htmlFor="n_phase">
              <select id="n_phase" className="input" value={f.phase} onChange={set("phase")}>
                {Object.entries(NOTE_PHASES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="แสดงใน" htmlFor="n_cycle">
              <select id="n_cycle" className="input" value={f.cycleId} onChange={set("cycleId")}>
                <option value="">ทุกงวด (เตือนซ้ำทุกเดือน)</option>
                {cycles.map((c) => <option key={c.id} value={c.id}>เฉพาะ {c.label}</option>)}
              </select>
            </Field>
          </Row>
        ) : (
          <Field label="แท็ก (คั่นด้วยจุลภาค)" htmlFor="n_tags">
            <input id="n_tags" className="input" value={f.tags} onChange={set("tags")} placeholder="เช่น R05, รถลาก, คลาสรถ" />
            {tags.filter((t) => !current.includes(t)).length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {tags.filter((t) => !current.includes(t)).slice(0, 12).map((t) => <button key={t} type="button" className="chip hover:text-ink" onClick={() => addTag(t)}>+ {t}</button>)}
              </div>
            )}
          </Field>
        )}

        <Field label={remind ? "รายละเอียด / สิ่งที่ต้องทำ" : "เนื้อหา"} htmlFor="n_body">
          <textarea id="n_body" className="input" style={{ minHeight: 150 }} value={f.body} onChange={set("body")} placeholder={remind ? "เขียนเป็นข้อๆ ก็ได้" : "อธิบายให้ตัวเองอ่านแล้วเข้าใจเมื่อกลับมาเปิดอีกที"} />
        </Field>

        <AttachmentField type="note" ownerId={note?.id} staged={staged} setStaged={setStaged} />

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.pinned} onChange={(e) => setF({ ...f, pinned: e.target.checked })} />
          ปักหมุดไว้บนสุด
        </label>
        <FormFoot onCancel={onClose} onDelete={note ? remove : undefined} saving={pending} />
      </form>
    </Modal>
  );
}
