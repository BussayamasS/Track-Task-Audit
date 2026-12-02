import { ymd } from "./dates";
import type { Cycle, CycleReview, Note } from "./types";

/**
 * Work done on the cycle pages, as one entry per (thing, day), for counting it next to ordinary work entries.
 * A checklist line counts on the day it was added, the day it was last changed (while it is not "not started"),
 * and the day a person dated it (when it is not "not started"); rounds of checks count on their date,
 * reminder / knowledge notes on the day they were written.
 */
export function cycleWorkDays(cycles: Cycle[], reviews: CycleReview[], notes: Note[]): string[] {
  const out: string[] = [];
  for (const c of cycles) {
    for (const i of c.items) {
      const days = new Set<string>();
      if (i.createdAt != null) days.add(ymd(new Date(i.createdAt)));
      if (i.status !== "todo") {
        if (i.updatedAt != null) days.add(ymd(new Date(i.updatedAt)));
        if (i.date) days.add(i.date);
      }
      out.push(...days);
    }
  }
  for (const r of reviews) if (r.date) out.push(r.date);
  for (const n of notes) out.push(ymd(new Date(n.createdAt)));
  return out;
}
