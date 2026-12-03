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

function ProjectDialog({ project, onClose }: { project?: Project; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [repos, setRepos] = useState<string[]>([]);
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
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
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
        </Field>
        <Field label="หมายเหตุ" htmlFor="p_note"><textarea id="p_note" className="input" value={f.note} onChange={set("note")} /></Field>
        <FormFoot onCancel={onClose} onDelete={project ? remove : undefined} saving={pending} />
      </form>
    </Modal>
  );
}

export function SettingsView({ appearance, wallpaper, projects, template, kinds, counts, dbPath, categories, catCounts }: { appearance: Appearance | null; wallpaper: Wallpaper | null; projects: Project[]; template: TemplateItem[]; kinds: CycleKind[]; counts: Record<number, number>; dbPath: string; categories: WorkCategory[]; catCounts: Record<number, number> }) {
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
      {dlg && <ProjectDialog project={dlg.project} onClose={() => setDlg(null)} />}
    </>
  );
}
