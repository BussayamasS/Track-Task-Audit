import { HeaderNotification } from "@/components/HeaderNotification";
import Link from "next/link";
import type { ReactNode } from "react";

/** Title of the shared page with navigation for each section. */
export function BoardHeader({ active, actions }: { active: "progress" | "notes" | "shared"; actions?: ReactNode }) {
  return (
    <header className="mb-6 print:mb-3">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h1 className="text-3xl leading-none font-extrabold tracking-tight text-ink sm:text-4xl">Workspace</h1>
        <div className={`items-center flex-wrap gap-2 print:hidden ${actions ? "flex" : "hidden lg:flex"}`}>{actions}<HeaderNotification /></div>
      </div>
      <nav className="tabs print:hidden" aria-label="ส่วนของWorkspace">
        <Link href="/board" aria-current={active === "notes" ? "page" : undefined}>โน้ต</Link>
        <Link href="/board?tab=shared" aria-current={active === "shared" ? "page" : undefined}>งานที่แชร์</Link>
        <Link href="/board?tab=progress" aria-current={active === "progress" ? "page" : undefined}>งานทีม</Link>
      </nav>
    </header>
  );
}
