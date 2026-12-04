"use client";

import { exportAll } from "@/app/actions";
import { PageHead, toastError } from "@/components/ui";
import { today } from "@/lib/dates";
import { type CycleKind, type TemplateItem, type WorkCategory } from "@/lib/types";
import { TemplateEditor } from "@/components/TemplateEditor";
import { CategoryEditor } from "@/components/CategoryEditor";
import { WallpaperSettings } from "@/components/WallpaperSettings";
import type { WallpaperSettings as Wallpaper } from "@/lib/wallpaper";
import { AppearanceSettings } from "@/components/AppearanceSettings";
import type { Appearance } from "@/lib/appearance";

export function SettingsView({ appearance, wallpaper, template, kinds, dbPath, categories, catCounts }: { appearance: Appearance | null; wallpaper: Wallpaper | null; template: TemplateItem[]; kinds: CycleKind[]; dbPath: string; categories: WorkCategory[]; catCounts: Record<number, number> }) {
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
      <PageHead title="ตั้งค่า" sub="โปรเจกต์เว็บ หมวดงานส่วนตัวและงานทีม แม่แบบขั้นตอนของงวดงาน และการสำรองข้อมูล" />
      <AppearanceSettings initial={appearance} wallpaper={wallpaper} />
      <WallpaperSettings initial={wallpaper} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className="panel">
        <header className="mb-1"><h2 className="text-lg font-bold">หมวดงานส่วนตัวและงานทีม</h2></header>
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
    </>
  );
}
