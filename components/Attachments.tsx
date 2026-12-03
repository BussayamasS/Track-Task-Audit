"use client";

import { Download, ImagePlus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deleteImage, isImageFile, uploadImages } from "@/lib/attach-client";
import type { Attachment, AttachmentOwner } from "@/lib/types";
import { toast } from "./ui";

/** Load the saved images of one entry. */
export function useAttachments(type: AttachmentOwner, ownerId?: number | null) {
  const [items, setItems] = useState<Attachment[]>([]);
  const reload = useCallback(async () => {
    if (!ownerId) return setItems([]);
    try {
      const r = await fetch(`/api/attachments?type=${type}&id=${ownerId}`, { cache: "no-store" });
      if (r.ok) setItems(await r.json());
    } catch {
      /* the thumbnails just stay as they were */
    }
  }, [type, ownerId]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { items, reload };
}

type Shot = { key: string; src: string; name: string; download?: string };

/** Full-size viewer over everything else: arrows move between images, Esc or a click outside closes it. */
function Viewer({ shots, start, onClose }: { shots: Shot[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") setI((n) => Math.min(n + 1, shots.length - 1));
      else if (e.key === "ArrowLeft") setI((n) => Math.max(n - 1, 0));
      else return;
      e.stopPropagation(); // keep a dialog underneath open
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [shots.length, onClose]);
  const s = shots[i];
  if (!s) return null;
  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-3 p-4" style={{ background: "rgba(10,14,8,.82)" }} onMouseDown={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true" aria-label="ดูรูป">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={s.src} alt={s.name} className="max-h-[78vh] max-w-[94vw] rounded-2xl bg-surface object-contain shadow-2xl" />
      <div className="flex flex-wrap items-center justify-center gap-2 rounded-full bg-surface px-3 py-1.5 text-sm shadow-lg">
        <span className="max-w-[40vw] truncate text-muted">{s.name}</span>
        {shots.length > 1 && <span className="font-mono text-xs text-muted">{i + 1}/{shots.length}</span>}
        {s.download && <a href={s.download} className="btn btn-sm" download><Download size={14} /> บันทึกรูป</a>}
        <button type="button" className="btn btn-sm" onClick={onClose}>ปิด</button>
      </div>
    </div>
  );
}

function Thumb({ src, name, onOpen, onRemove, confirming }: { src: string; name: string; onOpen: () => void; onRemove?: () => void; confirming?: boolean }) {
  return (
    <div className="group relative size-[84px] shrink-0 overflow-hidden rounded-2xl border border-line bg-surface-2">
      <button type="button" onClick={onOpen} className="block size-full" aria-label={"ดูรูป " + name}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={name} className="size-full object-cover transition-transform group-hover:scale-105" />
      </button>
      {onRemove && (
        <button
          type="button" onClick={onRemove} aria-label={confirming ? "ยืนยันลบรูป" : "ลบรูป " + name}
          className={`absolute top-1 right-1 grid h-6 place-items-center rounded-full px-1.5 text-xs font-semibold shadow ${confirming ? "bg-bad text-[var(--bad-on)]" : "bg-surface/90 text-muted opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}`}
        >
          {confirming ? "ลบ?" : <X size={13} />}
        </button>
      )}
    </div>
  );
}

/**
 * Add images to an entry: paste a screenshot (Ctrl+V anywhere in the dialog), drop files, or pick them.
 * An entry that already exists uploads straight away; a new one keeps the images in `staged` until it is saved.
 */
export function AttachmentField({ type, ownerId, staged, setStaged }: { type: AttachmentOwner; ownerId?: number | null; staged: File[]; setStaged: (f: File[]) => void }) {
  const router = useRouter();
  const { items, reload } = useAttachments(type, ownerId);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [viewAt, setViewAt] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  const stagedRef = useRef(staged);
  stagedRef.current = staged;

  const add = useCallback(
    async (files: File[]) => {
      const images = files.filter(isImageFile);
      if (!images.length) return toast("วางได้เฉพาะรูปภาพ", true);
      if (!ownerId) return setStaged([...stagedRef.current, ...images]);
      setBusy(true);
      const errors = await uploadImages(type, ownerId, images);
      setBusy(false);
      if (errors.length) toast(errors[0], true);
      else toast(images.length > 1 ? `แนบรูปแล้ว ${images.length} รูป` : "แนบรูปแล้ว");
      await reload();
      router.refresh();
    },
    [ownerId, type, reload, router, setStaged],
  );

  // Ctrl+V while this dialog is open: take screenshots / copied images from the clipboard, leave text paste alone.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter(isImageFile);
      if (!files.length) return;
      e.preventDefault();
      add(files);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [add]);

  const previews = useMemo(() => staged.map((f) => ({ key: f.name + f.size + f.lastModified, src: URL.createObjectURL(f), name: f.name })), [staged]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.src)), [previews]);

  const remove = async (id: number) => {
    if (confirm !== id) return setConfirm(id);
    setConfirm(null);
    if (await deleteImage(id)) {
      toast("ลบรูปแล้ว");
      await reload();
      router.refresh();
    } else toast("ลบรูปไม่สำเร็จ", true);
  };

  const shots: Shot[] = [
    ...items.map((a) => ({ key: "a" + a.id, src: `/api/attachments/${a.id}`, name: a.filename, download: `/api/attachments/${a.id}?download=1` })),
    ...previews,
  ];

  return (
    <div className="flex flex-col gap-2">
      <span className="lbl">รูปภาพ</span>
      <div
        className={`flex flex-col gap-2.5 rounded-2xl border border-dashed px-3.5 py-3 transition-colors ${drag ? "border-brand bg-accent-wash" : "border-line-2 bg-surface-2/50"}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add([...e.dataTransfer.files]); }}
      >
        {shots.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {items.map((a, n) => (
              <Thumb key={a.id} src={`/api/attachments/${a.id}`} name={a.filename} onOpen={() => setViewAt(n)} onRemove={() => remove(a.id)} confirming={confirm === a.id} />
            ))}
            {previews.map((p, n) => (
              <Thumb key={p.key} src={p.src} name={p.name} onOpen={() => setViewAt(items.length + n)} onRemove={() => setStaged(staged.filter((_, j) => j !== n))} />
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <ImagePlus size={18} className="shrink-0" />
          <span>{busy ? "กำลังอัปโหลด…" : <>แคปหน้าจอแล้วกด <kbd className="rounded border border-line-2 bg-surface px-1.5 font-mono text-xs">Ctrl</kbd> + <kbd className="rounded border border-line-2 bg-surface px-1.5 font-mono text-xs">V</kbd> วางได้เลย หรือลากรูปมาวาง</>}</span>
          <button type="button" className="btn btn-sm ml-auto" onClick={() => pick.current?.click()} disabled={busy}>เลือกรูป</button>
          <input ref={pick} type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} />
        </div>
        {!ownerId && staged.length > 0 && <p className="text-xs text-muted">รูปจะถูกแนบเมื่อกดบันทึก</p>}
      </div>
      {viewAt != null && <Viewer shots={shots} start={viewAt} onClose={() => setViewAt(null)} />}
    </div>
  );
}

/** Read-only strip of an entry's images, for the detail view. Shows nothing when there are none. */
export function AttachmentGallery({ type, ownerId }: { type: AttachmentOwner; ownerId: number }) {
  const { items } = useAttachments(type, ownerId);
  const [viewAt, setViewAt] = useState<number | null>(null);
  if (!items.length) return null;
  const shots: Shot[] = items.map((a) => ({ key: "a" + a.id, src: `/api/attachments/${a.id}`, name: a.filename, download: `/api/attachments/${a.id}?download=1` }));
  return (
    <div className="rounded-2xl border border-dashed border-line-2 px-4 py-3">
      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted"><ImagePlus size={14} /> รูปภาพ ({items.length}) · กดเพื่อดูใหญ่</div>
      <div className="flex flex-wrap gap-2">
        {items.map((a, n) => <Thumb key={a.id} src={`/api/attachments/${a.id}`} name={a.filename} onOpen={() => setViewAt(n)} />)}
      </div>
      {viewAt != null && <Viewer shots={shots} start={viewAt} onClose={() => setViewAt(null)} />}
    </div>
  );
}
