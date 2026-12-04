import { allCategoryNames, allWorkProjectNames, allWorkOwnerNames } from "@/lib/progress";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { softEnter, listTeams, listUsers } from "@/lib/auth";
import { MentionProvider } from "@/components/MentionInput";
import { WorkSharingProvider } from "@/components/WorkShare";
import { sharedLogIds, sharedCycleIds, taskMembershipsOf } from "@/lib/shared";
import { Shell } from "@/components/Shell";
import { listCycles, listTopics, listWorkCategories } from "@/lib/db";
import { today } from "@/lib/dates";
import { getWallpaper } from "@/lib/wallpaper";
import { getAppearance } from "@/lib/appearance-store";
import { appearanceStyle } from "@/lib/appearance";
import type { CSSProperties } from "react";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: process.env.NODE_ENV === "development" ? "Track Task UAT" : "Track Task", description: "บันทึกงานประจำวัน หัวข้อที่คุยกับฝ่ายอื่น ความคืบหน้าโปรเจกต์เว็บ และงวดงานตรวจสอบรายเดือน" };

// Applies a saved light/dark choice before first paint so there is no flash.
const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("tt-theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t}catch(e){}})()`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const ctx = softEnter(await cookies()); // null on the login page: no shell there
  const wallpaper = ctx ? getWallpaper(ctx.me.id) : null;
  const appearance = ctx ? getAppearance(ctx.me.id) : null;
  const wallpaperStyle = wallpaper ? { "--custom-wallpaper": `url("/api/wallpaper?v=${wallpaper.updatedAt}")`, "--wallpaper-opacity": wallpaper.opacity / 100, "--wallpaper-blur": `${wallpaper.blur}px` } as CSSProperties : undefined;
  const people = ctx ? listUsers().map(({ id, name, username, emoji, avatarVer }) => ({ id, name, username, emoji, avatarVer })) : [];
  const teams = ctx ? listTeams().filter(t => t.memberIds.includes(ctx.me.id)) : [];
  const t = today();
  const due = !ctx ? 0 : listTopics().filter((x) => (x.status === "open" || x.status === "waiting") && x.followUp && x.followUp <= t).length;
  return (
    <html lang="th" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body data-wallpaper={wallpaper ? "custom" : undefined} data-appearance={appearance ? "custom" : undefined} style={{ ...wallpaperStyle, ...(appearance ? appearanceStyle(appearance) : {}) }}>
        {ctx ? (
          <MentionProvider people={people} teams={teams} me={ctx.me.id}><WorkSharingProvider canWrite={!ctx.viewing} me={ctx.me.id} teams={teams} logs={sharedLogIds(ctx.me.id)} cycles={sharedCycleIds(ctx.me.id)} linked={Object.fromEntries(taskMembershipsOf(ctx.me.id).map(m => [m.group, m.logId]))}><Shell isUat={process.env.NODE_ENV === "development"} projectOptions={allWorkProjectNames()} categoryOptions={allCategoryNames()} ownerOptions={allWorkOwnerNames()} people={people} me={ctx.me} viewing={ctx.viewing} categories={listWorkCategories()} cycles={listCycles()} dueCount={due}>{children}</Shell></WorkSharingProvider></MentionProvider>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
