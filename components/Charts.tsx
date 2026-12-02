"use client";

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { addDays, fmtShort, monday, today } from "@/lib/dates";
import type { Log, Project, WorkCategory } from "@/lib/types";

const axis = { fontSize: 12, fill: "var(--muted)" };
const tip = { contentStyle: { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }, cursor: { fill: "var(--sunk)" } };

export function WeeklyChart({ logs, projects, weeks = 12 }: { logs: Log[]; projects: Project[]; weeks?: number }) {
  const start = addDays(monday(today()), -7 * (weeks - 1));
  const data = Array.from({ length: weeks }, (_, i) => {
    const from = addDays(start, i * 7);
    const to = addDays(from, 6);
    const row: Record<string, string | number> = { week: fmtShort(from) };
    projects.forEach((p) => (row[p.name] = logs.filter((l) => l.projectId === p.id && l.date >= from && l.date <= to).length));
    row["อื่นๆ"] = logs.filter((l) => l.projectId == null && l.date >= from && l.date <= to).length;
    return row;
  });
  const hasOther = data.some((d) => Number(d["อื่นๆ"]) > 0);
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="week" tick={axis} tickLine={false} axisLine={{ stroke: "var(--line)" }} interval="preserveStartEnd" />
          <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
          <Tooltip {...tip} />
          {projects.map((p, i) => (
            <Bar key={p.id} dataKey={p.name} stackId="a" fill={p.color} radius={i === projects.length - 1 && !hasOther ? [3, 3, 0, 0] : 0} />
          ))}
          {hasOther && <Bar dataKey="อื่นๆ" stackId="a" fill="var(--muted)" radius={[3, 3, 0, 0]} />}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AreaChart({ logs, days = 90 }: { logs: Log[]; days?: number }) {
  const from = addDays(today(), -days + 1);
  const counts = new Map<string, number>();
  logs.filter((l) => l.date >= from && l.area).forEach((l) => counts.set(l.area, (counts.get(l.area) ?? 0) + 1));
  const data = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([area, n]) => ({ area, n }));
  if (!data.length) return <p className="py-10 text-center text-sm text-muted">ยังไม่มีข้อมูลส่วนของเว็บใน {days} วันล่าสุด</p>;
  return (
    <div style={{ height: 36 + data.length * 30 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 0 }}>
          <CartesianGrid horizontal={false} stroke="var(--line)" />
          <XAxis type="number" allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="area" width={130} tick={axis} tickLine={false} axisLine={false} />
          <Tooltip {...tip} formatter={(v) => [v, "รายการ"]} />
          <Bar dataKey="n" fill="var(--brand)" radius={[0, 3, 3, 0]} barSize={16} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const NO_CATEGORY = "ไม่ระบุหมวด";
export const CYCLE_WORK = "งวดงาน"; // work done on the cycle pages, shown beside the categories
const catName = (l: Log, categories: WorkCategory[]) => categories.find((c) => c.id === l.categoryId)?.name ?? (l.area || NO_CATEGORY);

/** Entries per week, stacked by work category. */
export function CategoryWeeklyChart({ logs, categories, cycleDays = [], weeks = 12 }: { logs: Log[]; categories: WorkCategory[]; cycleDays?: string[]; weeks?: number }) {
  const start = addDays(monday(today()), -7 * (weeks - 1));
  const names = [...new Set([...categories.map((c) => c.name), ...logs.map((l) => catName(l, categories)), ...(cycleDays.length ? [CYCLE_WORK] : [])])];
  const data = Array.from({ length: weeks }, (_, i) => {
    const from = addDays(start, i * 7);
    const to = addDays(from, 6);
    const row: Record<string, string | number> = { week: fmtShort(from) };
    names.forEach((n) => (row[n] = (logs.filter((l) => l.date >= from && l.date <= to && catName(l, categories) === n).length) + (n === CYCLE_WORK ? cycleDays.filter((d) => d >= from && d <= to).length : 0)));
    return row;
  });
  const used = names.filter((n) => data.some((d) => Number(d[n]) > 0));
  const color = (n: string) => categories.find((c) => c.name === n)?.color ?? (n === CYCLE_WORK ? "var(--info)" : "var(--faint)");
  return (
    <div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="week" tick={axis} tickLine={false} axisLine={{ stroke: "var(--line)" }} interval="preserveStartEnd" />
            <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
            <Tooltip {...tip} />
            {used.map((n, i) => (
              <Bar key={n} dataKey={n} stackId="a" fill={color(n)} radius={i === used.length - 1 ? [3, 3, 0, 0] : 0} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted">
        {used.map((n) => (
          <span key={n} className="inline-flex items-center gap-1.5"><i className="inline-block size-2.5 rounded-[2px]" style={{ background: color(n) }} />{n}</span>
        ))}
      </div>
    </div>
  );
}

/** Where the work went by category, counted in entries (time spent is rarely filled in, so it is not used). */
export function CategoryShare({ logs, categories, cycleDays = [], days = 30 }: { logs: Log[]; categories: WorkCategory[]; cycleDays?: string[]; days?: number }) {
  const from = addDays(today(), -days + 1);
  const recent = logs.filter((l) => l.date >= from);
  const sums = new Map<string, number>();
  recent.forEach((l) => {
    const n = catName(l, categories);
    sums.set(n, (sums.get(n) ?? 0) + 1);
  });
  const cycleN = cycleDays.filter((d) => d >= from).length;
  if (cycleN) sums.set(CYCLE_WORK, cycleN);
  const data = [...sums.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, v]) => ({ name, v }));
  if (!data.length) return <p className="py-10 text-center text-sm text-muted">ยังไม่มีงานใน {days} วันล่าสุด</p>;
  return (
    <div style={{ height: 36 + data.length * 30 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 0 }}>
          <CartesianGrid horizontal={false} stroke="var(--line)" />
          <XAxis type="number" allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="name" width={120} tick={axis} tickLine={false} axisLine={false} />
          <Tooltip {...tip} formatter={(v) => [v, "รายการ"]} />
          <Bar dataKey="v" radius={[0, 3, 3, 0]} barSize={16}>
            {data.map((d) => <Cell key={d.name} fill={categories.find((c) => c.name === d.name)?.color ?? (d.name === CYCLE_WORK ? "var(--info)" : "var(--faint)")} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
