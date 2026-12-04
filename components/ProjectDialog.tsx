"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { analyzeUpload, deleteProject, findRepos, saveProject } from "@/app/actions";
import { chooseFolderHandle, localFolderSupported, rememberLocalFolder, savedFolderBinding, scanLocalFolder, scanSelectedFiles } from "@/lib/local-folder";
import { PROJECT_COLORS, type Project } from "@/lib/types";
import type { DayActivity } from "@/lib/folder";
import { Field, FormFoot, Modal, Row, toast, toastError } from "./ui";

export function ProjectDialog({ project, userId, from, to, onSaved, onDeleted, onClose }: { project?: Project; userId: number; from: string; to: string; onSaved: (id: number, name: string | null, days?: (DayActivity & { logged: number })[]) => void; onDeleted: () => void; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [repos, setRepos] = useState<string[]>([]);
  const [mode, setMode] = useState<"local" | "server">(project?.repoPath ? "server" : "local");
  const [name, setName] = useState("");
  const [reusable, setReusable] = useState(false);
  const [selected, setSelected] = useState<File[] | null>(null);
  const [handle, setHandle] = useState<Awaited<ReturnType<typeof chooseFolderHandle>> | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [f, setF] = useState({ name: project?.name ?? "", kind: project?.kind ?? "own", color: project?.color ?? PROJECT_COLORS[0][0], repoPath: project?.repoPath ?? "", note: project?.note ?? "" });
  useEffect(() => {
    if (project) savedFolderBinding(userId, project.id).then(binding => { if (binding) { setName(binding.name); setReusable(binding.reusable); setMode("local"); } });
  }, [project, userId]);
  useEffect(() => { if (mode === "server") findRepos().then(setRepos).catch(() => setRepos([])); }, [mode]);
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });
  const choose = async () => {
    if (!localFolderSupported()) { input.current?.click(); return; }
    try { const folder = await chooseFolderHandle(); setHandle(folder); setSelected(null); setName(folder.name); }
    catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) toastError(error); }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      try {
        const id = await saveProject({ ...f, repoPath: mode === "server" ? f.repoPath : "", id: project?.id });
        let days: (DayActivity & { logged: number })[] | undefined;
        if (mode === "local" && (selected || handle)) {
          await rememberLocalFolder(userId, id, name, handle ?? undefined);
          try {
            const scan = selected ? await scanSelectedFiles(selected, from, to) : await scanLocalFolder(userId, id, from, to);
            days = await analyzeUpload(id, from, to, scan.files, scan.docs);
          } catch (error) { toastError(error); }
        } else if (mode === "server") await rememberLocalFolder(userId, id, "");
        toast("บันทึกโปรเจกต์แล้ว");
        onSaved(id, mode === "local" ? name || null : null, days);
        router.refresh(); onClose();
      } catch (error) { toastError(error); }
    });
  };
  const remove = () => start(async () => {
    try { await deleteProject(project!.id); await rememberLocalFolder(userId, project!.id, ""); onDeleted(); router.refresh(); onClose(); }
    catch (error) { toastError(error); }
  });
  return <Modal title={project ? "แก้ไขโปรเจกต์" : "เพิ่มโปรเจกต์เว็บ"} onClose={onClose}>
    <form onSubmit={submit} className="flex flex-col gap-3 px-5 py-4">
      <Field label="ชื่อโปรเจกต์" htmlFor="p_name"><input id="p_name" className="input" value={f.name} onChange={set("name")} required autoFocus /></Field>
      <Row><Field label="ประเภท" htmlFor="p_kind"><select id="p_kind" className="input" value={f.kind} onChange={set("kind")}><option value="own">ของเรา</option><option value="shared">ทำร่วมกัน</option></select></Field>
        <Field label="สี" htmlFor="p_color"><select id="p_color" className="input" value={f.color} onChange={set("color")}>{PROJECT_COLORS.map(([c,n]) => <option key={c} value={c}>{n}</option>)}</select></Field></Row>
      <Field label="แหล่งโฟลเดอร์" htmlFor="p_source"><select id="p_source" className="input" value={mode} onChange={e => setMode(e.target.value as "local" | "server")}><option value="local">เครื่องที่กำลังใช้งาน</option><option value="server">เครื่องเซิร์ฟเวอร์ (VM)</option></select></Field>
      {mode === "local" ? <div className="rounded-xl border border-line bg-surface-2 p-3 space-y-2"><button type="button" className="btn" onClick={choose}>{name ? "เปลี่ยนโฟลเดอร์" : "เลือกโฟลเดอร์"}</button>
        <input type="file" hidden ref={input} {...{ webkitdirectory: "", directory: "" }} multiple onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ""; if (files.length) { setSelected(files); setHandle(null); setName(files[0].webkitRelativePath.split("/")[0]); } }} />
        {name && <div className="flex flex-wrap items-center gap-2"><span className="pill pill-ok">{selected || handle ? "เลือกโฟลเดอร์แล้ว · กดบันทึก" : reusable ? "เชื่อมโฟลเดอร์แล้ว" : "บันทึกโฟลเดอร์แล้ว"}</span><p className="text-sm font-medium break-words">{name}</p></div>}
        <p className="text-xs text-muted">{localFolderSupported() ? "เลือกครั้งเดียว แล้วอัปเดตจากหน้าโปรเจกต์ได้" : "บน HTTP เบราว์เซอร์จะขอเลือกโฟลเดอร์อีกครั้งเมื่ออัปเดต"}</p>
      </div> : <Field label="โฟลเดอร์บน VM" htmlFor="p_repo"><select id="p_repo" className="input" value={f.repoPath} onChange={set("repoPath")}><option value="">เลือกโฟลเดอร์</option>{[...new Set([f.repoPath, ...repos].filter(Boolean))].map(r => <option key={r} value={r}>{r}</option>)}</select></Field>}
      <Field label="รายละเอียด" htmlFor="p_note"><textarea id="p_note" className="input" value={f.note} onChange={set("note")} /></Field>
      <FormFoot onCancel={onClose} onDelete={project ? remove : undefined} saving={pending} />
    </form>
  </Modal>;
}
