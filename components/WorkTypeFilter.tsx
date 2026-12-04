"use client";

import type { Log } from "@/lib/types";

export type WorkType = "all" | "team" | "general";
export function matchesWorkType(log: Log, value: WorkType) {
  return value === "all" || (value === "team" ? log.teamId != null : log.teamId == null);
}

export function WorkTypeFilter({ value, onChange, logs, extraGeneral = 0 }: { value: WorkType; onChange: (value: WorkType) => void; logs: Log[]; extraGeneral?: number }) {
  const team = logs.filter(log => log.teamId != null).length;
  const general = logs.length - team + extraGeneral;
  const choices: { id: WorkType; label: string; count: number }[] = [
    { id: "all", label: "ทั้งหมด", count: team + general },
    { id: "team", label: "งานทีม", count: team },
    { id: "general", label: "งานส่วนตัว", count: general },
  ];
  return <div className="seg flex-wrap" role="group" aria-label="ประเภทงาน">
    {choices.map(choice => <button key={choice.id} type="button" aria-pressed={value === choice.id} onClick={() => onChange(choice.id)}>{choice.label} <span className="ml-1 font-mono text-xs font-semibold">{choice.count}</span></button>)}
  </div>;
}
