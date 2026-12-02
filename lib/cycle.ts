import { addDays, diffDays, fmtShort, today } from "./dates";
import type { Cycle, CycleItem } from "./types";

export function cycleWindow(c: Cycle): [string, string] {
  const ws = c.preDate || c.startDate;
  const we = c.endDate || (c.startDate ? addDays(c.startDate, 10) : "");
  return [ws, we];
}

/** The cycle in progress today, else the next one coming, else the latest. */
export function currentCycle(cycles: Cycle[]): Cycle | null {
  const t = today();
  const cs = cycles.filter((c) => c.startDate).sort((a, b) => a.startDate.localeCompare(b.startDate));
  for (const c of cs) {
    const [ws, we] = cycleWindow(c);
    if (ws <= t && t <= we) return c;
  }
  const upcoming = cs.find((c) => cycleWindow(c)[0] > t);
  if (upcoming) return upcoming;
  // A cycle created before its dates are known counts as current when it is newer than the last dated one.
  const undated = cycles.filter((c) => !c.startDate).sort((a, b) => b.month.localeCompare(a.month))[0];
  const lastDated = cs[cs.length - 1];
  if (undated && (!lastDated || undated.month > lastDated.month)) return undated;
  return lastDated ?? undated ?? null;
}

export function cycleState(c: Cycle): { big: string; text: string; warn: boolean } {
  const t = today();
  if (!c.startDate) return { big: "–", text: "ยังไม่กำหนดวันเริ่มงวด", warn: false };
  if (c.preDate && t < c.preDate)
    return { big: "D-" + diffDays(t, c.startDate), text: `อีก ${diffDays(t, c.preDate)} วันถึงวันส่งตรวจล่วงหน้า`, warn: false };
  if (t < c.startDate) {
    const n = diffDays(t, c.startDate);
    return { big: "D-" + n, text: `อีก ${n} วันเริ่มงวดจริง`, warn: n <= 3 };
  }
  if (!c.endDate || t <= c.endDate)
    return {
      big: "วันที่ " + (diffDays(c.startDate, t) + 1),
      text: c.endDate ? `ของงวด · ปิดงวดอีก ${diffDays(t, c.endDate)} วัน` : "ของงวด",
      warn: true,
    };
  return { big: "ปิดแล้ว", text: `ปิดงวดเมื่อ ${fmtShort(c.endDate)}`, warn: false };
}

/* ---------- checklist tree (items are flat, in order; a deeper level means "child of the item above") ---------- */

/** Index just past the last descendant of items[i]. */
export function subtreeEnd(items: CycleItem[], i: number): number {
  let j = i + 1;
  while (j < items.length && items[j].level > items[i].level) j++;
  return j;
}

/** Done / total over the lines that have no children (skipped lines are left out). For one line, over its own subtree. */
export function progress(items: CycleItem[], from = 0, to = items.length): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (let i = from; i < to; i++) {
    const leaf = i === items.length - 1 || items[i + 1].level <= items[i].level;
    if (!leaf || items[i].status === "skip") continue;
    total++;
    if (items[i].status === "done") done++;
  }
  return { done, total };
}

export const isClosed = (s: CycleItem["status"]) => s === "done" || s === "skip";
