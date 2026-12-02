// Date helpers working on local "YYYY-MM-DD" strings (no timezone drift).
const pad = (n: number) => String(n).padStart(2, "0");

export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const isDate = (s?: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
export const today = () => ymd(new Date());
export const addDays = (s: string, n: number) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const diffDays = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5);
export const monday = (s: string) => {
  const d = parse(s);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return ymd(d);
};

/** "YYYY-MM" of the month before the given date. A cycle started in early December checks November's data. */
export const prevMonth = (s: string) => {
  const d = parse(s);
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return ymd(d).slice(0, 7);
};

const th = (s: string | null | undefined, o: Intl.DateTimeFormatOptions) =>
  isDate(s) ? parse(s).toLocaleDateString("th-TH", o) : "–";

export const fmtShort = (s?: string | null) => th(s, { day: "numeric", month: "short" });
export const fmtDay = (s?: string | null) => th(s, { weekday: "short", day: "numeric", month: "short", year: "2-digit" });
export const fmtLong = (s?: string | null) => th(s, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const fmtFull = (s?: string | null) => th(s, { day: "numeric", month: "short", year: "numeric" });
export const monthName = (mo?: string | null) =>
  mo && /^\d{4}-\d{2}$/.test(mo) ? parse(mo + "-01").toLocaleDateString("th-TH", { month: "long", year: "numeric" }) : "";
export const monthLabel = (mo: string) => (monthName(mo) ? "งวด " + monthName(mo) : "งวดงาน");
