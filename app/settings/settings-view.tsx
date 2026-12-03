"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteProject, exportAll, findRepos, saveProject } from "@/app/actions";
import { Empty, Field, FormFoot, Modal, PageHead, ProjTag, Row, toast, toastError } from "@/components/ui";
import { today } from "@/lib/dates";
import { PROJECT_COLORS, type CycleKind, type Project, type TemplateItem, type WorkCategory } from "@/lib/types";
import { TemplateEditor } from "@/components/TemplateEditor";
import { CategoryEditor } from "@/components/CategoryEditor";
import { WallpaperSettings } from "@/components/WallpaperSettings";
import type { WallpaperSettings as Wallpaper } from "@/lib/wallpaper";
import { AppearanceSettings } from "@/components/AppearanceSettings";
import type { Appearance } from "@/lib/appearance";
import { localFolderSupported, pickLocalFolder, savedFolderName } from "@/lib/local-folder";

const UPLOAD_DOC_FILES = ["readme.md", "readme.txt", "readme", "handoff.md", "project-handoff.md", "changelog.md", "claude.md"];

function readAsText(file: File): Promise<string> {
  return new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result ?? ""));
    r.onerror = () => fail(r.error);
    r.readAsText(file);
  });
}

function ProjectDialog({ project, userId, onClose }: { project?: Project; userId: number; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [repos, setRepos] = useState<string[]>([]);
  const [uploadName, setUploadName] = useState("");
  const [localOk, setLocalOk] = useState(false);
  const [localName, setLocalName] = useState<string | null>(null);
  const [f, setF] = useState({
    name: project?.name ?? "",
    kind: project?.kind ?? "own",
    color: project?.color ?? PROJECT_COLORS[0][0],
    repoPath: project?.repoPath ?? "",
    note: project?.note ?? "",
  });
  useEffect(() => {
    findRepos().then(setRepos).catch(() => setRepos([]));
  }, []);
  useEffect(() => { setLocalOk(localFolderSupported()); }, []);
  useEffect(() => {
    if (!project?.id) return;
    let on = true;
    savedFolderName(userId, project.id).then((n) => { if (on) setLocalName(n); });
    return () => { on = false; };
  }, [userId, project?.id]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  async function pickThisMachine() {
    if (!project?.id) return;
    try {
      setLocalName(await pickLocalFolder(userId, project.id));
      toast("ผูกโฟลเดอร์ในเครื่องนี้แล้ว หน้า \"โปรเจกต์เว็บ\" จะอ่านความคืบหน้าจากเครื่องนี้ต่อไป");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      toastError(e);
    }
  }
  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    const folderName = files[0].webkitRelativePath?.split("/")[0];
    try {
      const doc =
        files.find((file) => UPLOAD_DOC_FILES.includes(file.name.toLowerCase())) ??
        files.find((file) => /\.(md|txt)$/i.test(file.name)) ??
        (files.length === 1 ? files[0] : null);
      if (doc) {
        const text = await readAsText(doc);
        setUploadName(folderName ? `${folderName} (${doc.name})` : doc.name);
        setF((prev) => ({ ...prev, note: prev.note ? `${prev.note}\n\n--- ${doc.name} ---\n${text}` : text }));
        toast("ดึงข้อความจากไฟล์ที่อัปโหลดใส่ช่องหมายเหตุแล้ว แก้ไขเพิ่มเติมได้");
      } else {
        // No readme-like file in the folder — at least record which folder this was, so the add still succeeds.
        const label = folderName ?? "ไฟล์ที่อัปโหลด";
        setUploadName(`${label} (ไม่พบไฟล์ README, ${files.length} ไฟล์)`);
        setF((prev) => ({ ...prev, note: prev.note ? `${prev.note}\n\nโฟลเดอร์โปรเจกต์ (อัปโหลดจากเครื่องนี้): ${label}` : `โฟลเดอร์โปรเจกต์ (อัปโหลดจากเครื่องนี้): ${label}` }));
        toast(`ไม่พบไฟล์ README แต่บันทึกชื่อโฟลเดอร์ "${label}" ไว้ในหมายเหตุแล้ว`);
      }
    } catch (err) {
      toastError(err);
    }
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      try {
        await saveProject({ ...f, id: project?.id });
        toast("บันทึกแล้ว");
        router.refresh();
        onClose();
      } catch (err) {
        toastError(err);
      }
    });
  };
  const remove = () =>
    start(async () => {
      await deleteProject(project!.id);
      toast("ลบโปรเจกต์แล้ว บันทึกงานเดิมยังอยู่ แต่จะไม่ระบุโปรเจกต์");
      router.refresh();
      onClose();
    });
  return (
    <Modal title={project ? "แก้ไขโปรเจกต์" : "เพิ่มโปรเจกต์"} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3 px-5 py-4" autoComplete="off">
        <Field label="ชื่อ" htmlFor="p_name"><input id="p_name" className="input" value={f.name} onChange={set("name")} required autoFocus /></Field>
        <Row>
          <Field label="ประเภท" htmlFor="p_kind">
            <select id="p_kind" className="input" value={f.kind} onChange={set("kind")}>
              <option value="own">เว็บของเรา</option>
              <option value="shared">รวมกับทีมอื่น</option>
            </select>
          </Field>
          <Field label="สี" htmlFor="p_color">
            <select id="p_color" className="input" value={f.color} onChange={set("color")}>
              {PROJECT_COLORS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
            </select>
          </Field>
        </Row>
        <Field label="โฟลเดอร์โปรเจกต์ในเครื่อง" htmlFor="p_repo">
          <input id="p_repo" className="input font-mono text-sm" list="tt-repos" value={f.repoPath} onChange={set("repoPath")} placeholder="เลือกจากรายการ หรือวาง path เต็ม" />
          <datalist id="tt-repos">{repos.map((r) => <option key={r} value={r} />)}</datalist>
          {repos.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1.5">
              {repos.map((r) => (
                <button key={r} type="button" className={`btn btn-sm ${f.repoPath === r ? "!border-brand text-accent" : ""}`} onClick={() => setF({ ...f, repoPath: r })}>
                  {r.split(/[\\/]/).pop()}
                </button>
              ))}
            </div>
          )}
          <p className="mt-1.5 text-xs text-muted">
            รายการข้างบนอ่านจากดิสก์ของเครื่องที่รันเซิร์ฟเวอร์ (โฟลเดอร์ใน D:\PM) ถ้าเปิดหน้านี้จากเครื่องอื่น ให้เว้นช่องนี้ว่างแล้วใช้ตัวเลือกด้านล่างแทน:
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {localOk && project?.id ? (
              <button type="button" className="btn btn-sm" onClick={pickThisMachine}>
                {localName ? `เปลี่ยนโฟลเดอร์ในเครื่องนี้ (${localName})` : "เลือกโฟลเดอร์ในเครื่องนี้ (อ่านสด)"}
              </button>
            ) : localOk ? (
              <span className="text-xs text-muted">บันทึกโปรเจกต์นี้ก่อน แล้วกด &quot;แก้ไข&quot; อีกครั้งเพื่อเชื่อมโฟลเดอร์ในเครื่องนี้แบบอ่านสด</span>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <label className="btn btn-sm cursor-pointer">
              หรืออัปโหลดโฟลเดอร์ครั้งเดียว
              {/* @ts-expect-error -- non-standard attribute, Chromium/Firefox only */}
              <input type="file" className="hidden" webkitdirectory="" directory="" multiple onChange={handleUpload} />
            </label>
            <label className="btn btn-sm cursor-pointer">
              หรืออัปโหลดไฟล์ README
              <input type="file" className="hidden" accept=".md,.txt,.rst,.adoc" onChange={handleUpload} />
            </label>
            {uploadName && <span className="text-xs text-muted">ดึงข้อมูลจาก: {uploadName}</span>}
          </div>
          {localOk && localName && <p className="mt-1 text-xs text-ok">เชื่อมโฟลเดอร์ในเครื่องนี้แล้ว: {localName} — ไปอ่านความคืบหน้าต่อได้ที่หน้า &quot;โปรเจกต์เว็บ&quot;</p>}
        </Field>
        <Field label="หมายเหตุ" htmlFor="p_note"><textarea id="p_note" className="input" value={f.note} onChange={set("note")} /></Field>
        <FormFoot onCancel={onClose} onDelete={project ? remove : undefined} saving={pending} />
      </form>
    </Modal>
  );
}

export function SettingsView({ userId, appearance, wallpaper, projects, template, kinds, counts, dbPath, categories, catCounts }: { userId: number; appearance: Appearance | null; wallpaper: Wallpaper | null; projects: Project[]; template: TemplateItem[]; kinds: CycleKind[]; counts: Record<number, number>; dbPath: string; categories: WorkCategory[]; catCounts: Record<number, number> }) {
  const [dlg, setDlg] = useState<{ project?: Project } | null>(null);
  const download = async () => {
    try {
      const json = await exportAll();
      const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `track-task-${today()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toastError(e);
    }
  };
  return (
    <>
      <PageHead title="ตั้งค่า" sub="โปรเจกต์เว็บ หมวดงานทั่วไป แม่แบบขั้นตอนของงวดงาน และการสำรองข้อมูล" />
      <AppearanceSettings initial={appearance} wallpaper={wallpaper} />
      <WallpaperSettings initial={wallpaper} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className="panel">
          <header className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">โปรเจกต์</h2>
            <button className="btn btn-sm" onClick={() => setDlg({})}>+ เพิ่ม</button>
          </header>
          {projects.length ? (
            projects.map((p) => (
              <button key={p.id} type="button" onClick={() => setDlg({ project: p })} className="flex w-full flex-col gap-1 row-hover px-3 py-3 text-left">
                <div className="flex flex-wrap items-center gap-2.5">
                  <ProjTag project={p} />
                  <span className="chip">{p.kind === "shared" ? "ร่วมกับทีมอื่น" : "ของเรา"}</span>
                  <span className="ml-auto font-mono text-xs text-muted">{counts[p.id] ?? 0} บันทึก</span>
                </div>
                {p.repoPath ? <span className="ref self-start">{p.repoPath}</span> : <span className="text-sm text-amber">ยังไม่ได้ตั้งโฟลเดอร์ (ต้องตั้งก่อนจึงจะดึงงานจากโฟลเดอร์ได้)</span>}
                {p.note && <span className="text-sm text-muted">{p.note}</span>}
              </button>
            ))
          ) : (
            <Empty title="ยังไม่มีโปรเจกต์">เพิ่มเว็บที่ดูแลอยู่ เช่น เว็บหลัก และเว็บที่รวมกับทีมอื่น</Empty>
          )}
        </section>
        <section className="panel">
          <header className="mb-1"><h2 className="text-lg font-bold">หมวดงานทั่วไป</h2></header>
          <CategoryEditor key={categories.map((c) => c.id + c.name + c.color).join(",")} categories={categories} counts={catCounts} />
        </section>
        <section className="panel">
          <header className="mb-1"><h2 className="text-lg font-bold">แม่แบบขั้นตอนงวด</h2></header>
          <TemplateEditor key={kinds.map((k) => k.id + k.name).join(",") + "|" + template.map((t) => t.id).join(",")} template={template} kinds={kinds} />
        </section>
        <section className="panel">
          <header className="mb-2"><h2 className="text-lg font-bold">สำรองข้อมูล</h2></header>
          <p className="text-sm text-muted">ข้อมูลทั้งหมดอยู่ในไฟล์เดียว และอยู่ใน OneDrive จึงสำรองให้อัตโนมัติ</p>
          <p className="ref my-2 inline-block">{dbPath}</p>
          <div><button className="btn" onClick={download}>ดาวน์โหลด JSON</button></div>
        </section>
      </div>
      {dlg && <ProjectDialog project={dlg.project} userId={userId} onClose={() => setDlg(null)} />}
    </>
  );
}
