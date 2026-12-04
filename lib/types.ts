export type ProjectKind = "own" | "shared";
export type LogType = "feature" | "fix" | "improve" | "ui" | "data" | "deploy" | "review" | "other";
export type LogStatus = "done" | "wip" | "blocked" | "unconfirmed" | "superseded" | "notstarted" | "paused" | "asking";
export type TopicStatus = "open" | "waiting" | "answered" | "closed";

export interface Project {
  id: number;
  name: string;
  kind: ProjectKind;
  color: string;
  repoPath: string;
  note: string;
  sort: number;
}

export interface Log {
  id: number;
  date: string; // YYYY-MM-DD
  projectId: number | null;
  teamId?: number | null;
  area: string;
  type: LogType;
  title: string;
  detail: string;
  status: LogStatus;
  ref: string;
  categoryId: number | null; // general work only: the user's own work category (area holds its name too)
  minutes: number | null; // time spent, optional
  cycleId: number | null; // the monthly cycle this work belongs to, optional
  parentId: number | null; // general work only: the big task this is a subtask of (one level)
  targetDate: string; // when it should be finished ("" = none)
  doneDate: string; // the day it was finished ("" = not yet)
  project: string; // the project it belongs to, free text (e.g. a contract code)
  owners: string; // who is responsible, free text ("Arm, Aomsin")
  priority: string; // "" | "urgent" | "important" | "low"
  updates: LogUpdate[]; // dated progress lines, newest first
  attachCount: number; // images attached
  createdAt: number;
  updatedAt: number;
}

/** One dated line of progress on a piece of work ("2026-10-21: waiting for the dev team"). */
export interface LogUpdate {
  id: number;
  logId: number;
  at: string; // YYYY-MM-DD
  text: string;
}

export type AttachmentOwner = "log" | "topic" | "item" | "note";

export type NoteKind = "remind" | "know";
export type NotePhase = "before" | "during" | "after";

/** A reminder to look at while doing a cycle, or a piece of knowledge worth keeping. */
export interface Note {
  id: number;
  kind: NoteKind;
  title: string;
  body: string;
  phase: NotePhase | ""; // reminders: when in the cycle it matters
  cycleId: number | null; // reminders: null = shows in every cycle; knowledge: optional link to a cycle
  tags: string; // knowledge: comma separated
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
  attachCount: number;
}

export const NOTE_PHASES: Record<NotePhase, string> = {
  before: "ก่อนเริ่มงวด",
  during: "ระหว่างทำงวด",
  after: "ปิดงวด / ส่งรายงาน",
};

export const splitTags = (s: string) => [...new Set(s.split(/[,，\n]/).map((t) => t.trim()).filter(Boolean))];

/** An image attached to a work entry, a topic or a checklist line. The file itself lives in data/attachments. */
export interface Attachment {
  id: number;
  ownerType: AttachmentOwner;
  ownerId: number;
  filename: string;
  mime: string;
  size: number;
  createdAt: number;
}

/** A kind of work the user defines themselves (check data, coordinate, meeting, report ...). */
export interface WorkCategory {
  id: number;
  name: string;
  color: string;
  sort: number;
}

export interface TopicUpdate {
  id: number;
  topicId: number;
  at: string;
  text: string;
}

export interface Topic {
  id: number;
  title: string;
  dept: string;
  contact: string;
  date: string;
  question: string;
  answer: string;
  status: TopicStatus;
  followUp: string;
  cycleId: number | null;
  itemId: number | null; // the cycle checklist line this topic is blocking or about
  attachCount: number; // images attached
  createdAt: number;
  updatedAt: number;
  updates: TopicUpdate[];
}

export type ItemStatus = "todo" | "wip" | "waiting" | "done" | "skip";

/** One line of a cycle's checklist. Items are stored flat in order; `level` 0..2 makes the tree
 *  (an item's children are the items right after it with a deeper level). */
export interface CycleItem {
  id: number;
  cycleId: number;
  level: number;
  title: string;
  date: string;
  status: ItemStatus;
  dept: string; // who it depends on / hands off to
  result: string; // outcome: counts, amounts, what was found
  note: string;
  link: string; // file path or URL
  tplOffset: number | null; // days from the cycle start when it came from the template, so dates follow once the start is set
  attachCount: number; // images attached
  createdAt: number | null; // when a person added the line (not set for lines that came from the template)
  updatedAt: number | null; // last time the line was changed (status or fields); null for lines older than this column
  sort: number;
}

/** A kind of cycle (M9, M81 ...): each has its own step template. */
export interface CycleKind {
  id: number;
  name: string;
}

export interface Cycle {
  id: number;
  kindId: number;
  month: string; // YYYY-MM of the data audited; the cycle is named after it and worked the month after
  label: string;
  preDate: string;
  startDate: string;
  endDate: string;
  note: string;
  groupKey: string; // set when the cycle is worked together with teammates (each keeps a copy, the checklist is kept in step)
  items: CycleItem[];
}

export interface TemplateItem {
  id: number;
  kindId: number;
  title: string;
  offset: number | null; // days from the cycle start; null = no date of its own
  level: number;
  dept: string;
  note: string;
  link: string;
  sort: number;
}

export interface Commit {
  hash: string;
  short: string;
  date: string;
  author: string;
  subject: string;
  body: string;
  files: string[];
  area: string;
  alreadyLogged: boolean;
}

export const LOG_TYPES: Record<LogType, string> = {
  feature: "ฟีเจอร์ใหม่",
  fix: "แก้บั๊ก",
  improve: "ปรับปรุง",
  ui: "หน้าจอ/UI",
  data: "ข้อมูล/DB",
  deploy: "Deploy/ตั้งค่า",
  review: "ตรวจสอบงาน",
  other: "อื่นๆ",
};

export type Tone = "ok" | "info" | "warn" | "bad" | "muted";

export const LOG_STATUS: Record<LogStatus, [string, Tone]> = {
  unconfirmed: ["ยังไม่ยืนยัน", "muted"],
  superseded: ["ถูกเปลี่ยน / ยกเลิก", "muted"],
  done: ["เสร็จสมบูรณ์", "ok"],
  wip: ["กำลังดำเนินการ", "warn"],
  blocked: ["ติดปัญหา", "bad"],
  notstarted: ["ยังไม่เริ่ม", "muted"],
  paused: ["หยุดก่อน", "bad"],
  asking: ["กำลังสอบถาม", "info"],
};
/** How important / urgent a task is: label and colour (a vivid colour on purpose, it has to be seen at a glance). */
export const PRIORITY: Record<string, [string, string]> = {
  urgent: ["ด่วน", "#ef4444"],
  important: ["สำคัญ", "#f59e0b"],
  low: ["ไม่ด่วน", "#38bdf8"],
};
export const PRIORITY_RANK: Record<string, number> = { urgent: 0, important: 1, low: 2 };
/** The statuses of the Weekly sheet, in the order they are offered for ordinary work (the older ones stay for project logs and old entries). */
export const WORK_STATUS: LogStatus[] = ["notstarted", "wip", "paused", "asking", "done"];
/** The ones offered when editing: the sheet's set, plus the entry's own status when it is one of the older ones. */
export const workStatusFor = (current?: string): LogStatus[] => (current && !WORK_STATUS.includes(current as LogStatus) && current in LOG_STATUS ? [...WORK_STATUS, current as LogStatus] : WORK_STATUS);

export const ITEM_STATUS: Record<ItemStatus, [string, Tone]> = {
  todo: ["ยังไม่เริ่ม", "muted"],
  wip: ["กำลังทำ", "info"],
  waiting: ["รอฝ่ายอื่น", "warn"],
  done: ["เสร็จ", "ok"],
  skip: ["ข้าม", "muted"],
};

export const TOPIC_STATUS: Record<TopicStatus, [string, Tone]> = {
  open: ["ยังไม่ได้ถาม", "warn"],
  waiting: ["รอคำตอบ", "info"],
  answered: ["ได้คำตอบแล้ว", "ok"],
  closed: ["ปิดแล้ว", "muted"],
};

export const PROJECT_COLORS: [string, string][] = [
  ["#5f7a3f", "เขียวมอส"],
  ["#b0623a", "ดินเผา"],
  ["#c08a2a", "เหลืองอมน้ำตาล"],
  ["#3f7f78", "เขียวน้ำทะเล"],
  ["#7a6a4f", "น้ำตาลทราย"],
  ["#8a5a6a", "ม่วงดิน"],
];

export interface CycleReview {
  id: number; cycleId: number; topic: string; date: string; count: number | null;
  status: ItemStatus; result: string; note: string; link: string;
}
export const REVIEW_TOPICS = [
  "R05 Unmatch", "ไม่อยู่ในเงื่อนไข", "Compensate", "รถลาก", "Class ไม่ตรง — Class ต่าง", "Class ไม่ตรง — Web Paid",
  "RealClass ไม่สัมพันธ์กับ RealFee", "RealFee ว่าง", "RealClass ว่าง",
  "Noise มีค่าผ่านทาง", "Noncharge มีค่าผ่านทาง", "R10 มีค่าผ่านทาง", "DB Unmatch"
];

/** Old saved rounds used "Class ไม่ตรง" before it was split in two. */
export const reviewTopic = (topic: string) => (topic === "Class ไม่ตรง" ? "Class ไม่ตรง — Class ต่าง" : topic);

// Plain labels for progress in a web project. Existing log types remain valid.
export const PROJECT_LOG_TYPES: Record<LogType, string> = {
  feature: "เพิ่มใหม่",
  improve: "อัปเดต / ปรับปรุง",
  fix: "แก้ไขปัญหา",
  ui: "ปรับหน้าตาเว็บ",
  data: "ปรับข้อมูล",
  deploy: "ตั้งค่า / นำขึ้นใช้งาน",
  review: "ทดสอบ / ตรวจสอบ",
  other: "รอระบุรายละเอียด",
};
export const PROJECT_LOG_GROUPS = [
  { key: "feature", title: "สิ่งที่เพิ่มใหม่", types: ["feature"] },
  { key: "update", title: "สิ่งที่อัปเดต / ปรับปรุง", types: ["improve", "ui", "data", "fix", "deploy"] },
  { key: "review", title: "การทดสอบ / ตรวจสอบ", types: ["review"] },
  { key: "other", title: "รอระบุรายละเอียด", types: ["other"] },
];
