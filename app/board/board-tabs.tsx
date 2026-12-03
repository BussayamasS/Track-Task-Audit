import Link from "next/link";
import type { ReactNode } from "react";

/** Title of the shared page with its two parts as tabs right under it (and the page's buttons on the right). */
export function BoardHeader({ active, actions }: { active: "progress" | "board"; actions?: ReactNode }) {
  return (
    <header className="mb-6 print:mb-3">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h1 className="text-3xl leading-none font-extrabold tracking-tight text-ink sm:text-4xl">หน้ารวม</h1>
        {actions && <div className="flex flex-wrap gap-2 print:hidden">{actions}</div>}
      </div>
      <nav className="tabs print:hidden" aria-label="ส่วนของหน้ารวม">
        <Link href="/board" aria-current={active === "board" ? "page" : undefined}>โน้ตและงานที่แชร์</Link>
        <Link href="/board?tab=progress" aria-current={active === "progress" ? "page" : undefined}>ความคืบหน้าทุกคน</Link>
      </nav>
    </header>
  );
}
