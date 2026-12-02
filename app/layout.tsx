import type { Metadata } from "next";
import { IBM_Plex_Mono, Prompt } from "next/font/google";
import { cookies } from "next/headers";
import { softEnter } from "@/lib/auth";
import { Shell } from "@/components/Shell";
import { listCycles, listTopics, listWorkCategories } from "@/lib/db";
import { today } from "@/lib/dates";
import "./globals.css";

export const dynamic = "force-dynamic";

const body = Prompt({ weight: ["400", "500", "600", "700"], subsets: ["thai", "latin"], variable: "--f-body", display: "swap" });
const mono = IBM_Plex_Mono({ weight: ["400", "500"], subsets: ["latin"], variable: "--f-mono", display: "swap" });

export const metadata: Metadata = { title: "Track Task", description: "บันทึกงานประจำวัน หัวข้อที่คุยกับฝ่ายอื่น ความคืบหน้าโปรเจกต์เว็บ และงวดงานตรวจสอบรายเดือน" };

// Applies a saved light/dark choice before first paint so there is no flash.
const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("tt-theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t}catch(e){}})()`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const ctx = softEnter(await cookies()); // null on the login page: no shell there
  const t = today();
  const due = !ctx ? 0 : listTopics().filter((x) => (x.status === "open" || x.status === "waiting") && x.followUp && x.followUp <= t).length;
  return (
    <html lang="th" className={`${body.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        {ctx ? (
          <Shell me={ctx.me} viewing={ctx.viewing} categories={listWorkCategories()} cycles={listCycles()} dueCount={due}>{children}</Shell>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
