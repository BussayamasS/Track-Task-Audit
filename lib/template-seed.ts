import { REVIEW_TOPICS } from "./types";
// Starting checklist for a monthly M9 cycle, built from PM-AUDIT-Dashboard:
//  - the 11 checks behind the blue-red table (lib/checklist.py ITEMS)
//  - the 13 reports sent each month, in sending order (lib/report_checklist_store.py REPORTS)
// Offsets are days from the cycle start and are a first guess; edit them in Settings.
export interface SeedItem {
  title: string;
  offset: number | null;
  level: number;
  dept?: string;
  note?: string;
  link?: string;
}

const CHECKS: [string, string][] = [
  ["R05 Unmatch", "รายการจาก R05 ที่หาคู่ในดาต้าเบสไม่เจอ (Matched_Status = Unmatched_CSV_Only)"],
  ["ไม่เข้าเงื่อนไข", "รายการที่ match แล้ว แต่ไม่เข้าถังใดเลย (ไม่ใช่ MEMBER / NONMEMBER / NORMAL / ILLEGAL / RED / GOV / CORP / INTER / NONCHARGE / NOISE / REJECT)"],
  ["Compensate", "รายการที่ SettleType = COMPENSATE"],
  ["RealFee ว่าง", "รายการที่ match แล้ว ไม่ใช่รถยกเว้น และ match_real_fee ว่าง"],
  ["RealClass ว่าง", "รายการที่ match แล้ว และ match_real_vehicleClass ว่าง"],
  ["Class ไม่ตรง", "รายการที่ match แล้ว และประเภทรถฝั่ง R05 ไม่ตรงกับ match_real_vehicleClass"],
  ["RealClass ไม่ตรง RealFee", "รายการที่ match แล้ว ค่า match_real_fee ไม่ตรงกับราคาของ match_real_vehicleClass (C1=30 / C2=50 / C3=70) ไม่รวมรถยกเว้น / R7 Noise / R10 รถลาก"],
  ["Noise ไม่เป็น 0 บาท", "รายการที่เข้าถัง NOISE แต่มี match_real_fee ไม่เป็น 0"],
  ["Noncharge ไม่เป็น 0 บาท", "รายการที่เข้าถัง NONCHARGE แต่มี match_real_fee ไม่เป็น 0"],
  ["R10 ไม่เป็น 0 บาท", "รายการที่ R = R10 รถลาก (ถัง ILLEGAL) แต่มี match_real_fee ไม่เป็น 0"],
  ["DB Unmatch", "รายการที่มีอยู่แค่ฝั่งดาต้าเบส (Matched_Status = Unmatched_SQL_Only) ไม่ใช่ REJECT/DELETE และไม่ใช่ COMPENSATE (นับในข้อ 3 อยู่แล้ว)"],
];

// The checks of "prepare the data before the cycle" are the review topics themselves, so a check line and its
// rounds of results (saved in cycle_reviews by topic) share one title.
const NOTE_OF: Record<string, number> = {
  "R05 Unmatch": 0, "ไม่อยู่ในเงื่อนไข": 1, "Compensate": 2, "RealFee ว่าง": 3, "RealClass ว่าง": 4,
  "Class ไม่ตรง — Class ต่าง": 5, "RealClass ไม่สัมพันธ์กับ RealFee": 6, "Noise มีค่าผ่านทาง": 7, "Noncharge มีค่าผ่านทาง": 8, "R10 มีค่าผ่านทาง": 9, "DB Unmatch": 10,
};
export const CHECK_ITEMS: SeedItem[] = REVIEW_TOPICS.map((title): SeedItem => ({ title, offset: null, level: 2, note: title in NOTE_OF ? CHECKS[NOTE_OF[title]][1] : "" }));
export const OLD_CHECK_TITLES: string[] = CHECKS.map(([t]) => t);
/** The 11 checks the template uses (a merged 13-topic version was tried and taken back; v8 undoes it). */
export const OLD_CHECK_ITEMS: SeedItem[] = CHECKS.map(([title, note]): SeedItem => ({ title, offset: null, level: 2, note }));
/** Old check title in a cycle's checklist -> the review topic that replaces it (the others keep their title). */
export const CHECK_RENAMES: Record<string, string> = {
  "ไม่เข้าเงื่อนไข": "ไม่อยู่ในเงื่อนไข",
  "Class ไม่ตรง": "Class ไม่ตรง — Class ต่าง",
  "RealClass ไม่ตรง RealFee": "RealClass ไม่สัมพันธ์กับ RealFee",
  "Noise ไม่เป็น 0 บาท": "Noise มีค่าผ่านทาง",
  "Noncharge ไม่เป็น 0 บาท": "Noncharge มีค่าผ่านทาง",
  "R10 ไม่เป็น 0 บาท": "R10 มีค่าผ่านทาง",
};
export const OLD_CHECK_PARENT = "ตรวจสอบงวด (เช็คลิสต์ตรวจรายการ)";
export const CHECK_PARENT = "เตรียมข้อมูลก่อนงวด (เช็คลิสต์ตรวจรายการ)";

const REPORTS: [string, string][] = [
  ["RAD M9-08-01", "นำไฟล์ Excel ชื่อ สรุป_จำนวนตอบโต้กับทีม Audit ประจำเดือน ที่เขาส่งให้ในห้องรูปกระต่าย เทียบกับรายงานในเว็บ DOH หน้า SLA 08-03"],
  ["RAD M9-07-03", "นำ match file ที่คลีนแล้วให้เขาไปกรอกข้อมูลเพื่อส่งมาให้เราทำ (manual) แล้วกรอกตัวเลขลง Word เพื่อออก PDF"],
  ["RAD M9-02-01", "นำไฟล์ตามสายทางในไฟล์กลางวางได้เลย"],
  ["RAD M9-02 Payment", "ออกจากเว็บ Settlement RAD03 ชำระค่าผ่านทาง และตรวจสอบตัวเลขรายวันจาก Closs Check ถ้าตรงหมดแล้ววางได้เลย"],
  ["RAD M9-07-01 สรุปรายได้รอบเดือน", "ออกจากเว็บ Settlement RAD02 สรุปรายการรับชำระรายวัน และตรวจสอบตัวเลขกับ 09-02 รายวัน ถ้าตรงหมดแล้ววางได้เลย"],
  ["RAD M9-08-04", "หลังจากเขาวางรายงาน R13 ให้ สามารถออกจากเว็บ Closs Check แล้ววางได้เลย"],
  ["RAD M9-01 จำนวนรถและรายได้พึงได้ (ตส.ทล.9-01)", "ออกจาก PM-AUDIT-Dashboard ที่หน้า PDF Report 3.1 รายวัน / 3.2 Download หลายวัน"],
  ["RAD M9-01-01 (ตส.ทล.9-01-01)", "ออกจาก PM-AUDIT-Dashboard ที่หน้า PDF Report 3.3 รายงาน ตส.ทล.9-01-01"],
  ["ไฟล์มุมแดงน้ำเงิน", "ออกจาก PM-AUDIT-Dashboard ที่หน้า 2. มุมแดงน้ำเงิน"],
  ["เอกสารแนบเพิ่มเติม รายงานรถลาก", "ออกจาก PM-AUDIT-Dashboard ที่หน้า PDF Report 3.4 รายงานรถลากรายเดือน"],
  ["เอกสารแนบเพิ่มเติม รายงานคลาสต่าง", "ออกจาก PM-AUDIT-Dashboard ที่หน้า PDF Report 3.5 รายงานคลาสต่าง (R05 vs Database Fee)"],
  ["RAD M9-07-02", "นำ match file ที่คลีนแล้วให้เขาไปกรอกข้อมูลเพื่อส่งมาให้เราทำ (manual) แล้วกรอกตัวเลขลง Word เพื่อออก PDF"],
  ["RAD M9-07 การกระทบยอด (manual)", "ทำ manual"],
];

/** Titles of the report lines: these can keep dated notes about what was changed in a report. */
export const REPORT_TITLES: string[] = REPORTS.map(([t]) => t);

/** The template before the timeline version, kept so an unedited copy of it can be swapped for the new one. */
export const PREV_M9_TITLES: string[] = [
  "ส่งข้อมูลตรวจล่วงหน้า", "เตรียมข้อมูล / ดึงรายงานงวด", "ตรวจสอบงวด (เช็คลิสต์ตรวจรายการ)",
  ...CHECKS.map(([t]) => t), "สรุปประเด็นที่ต้องถามฝ่ายอื่น", "ส่งรายงานประจำเดือน", ...REPORTS.map(([t]) => t), "ปิดงวด / ส่งผลตรวจ",
];

const rep = (title: string) => REPORTS.find(([t]) => t.startsWith(title))!;
const reportItems = (titles: string[]): SeedItem[] => titles.map((t) => ({ title: rep(t)[0], offset: null, level: 1, note: rep(t)[1] }));

// Day-by-day flow of one cycle between our Audit team, SPF and the Highways Department (กรมทางหลวง).
// Offset = day number - 1, counted from the cycle start (day 1 = start). The flow is approximate and differs a little each cycle.
// Lane in the title (A = Audit, S = SPF, D = กรม); dept = who else is involved. Hand-offs (1)-(10) are written in the notes.
export const TIMELINE_SEED: SeedItem[] = [
  { title: "ส่งข้อมูลตรวจล่วงหน้า", offset: -5, level: 0 },
  { title: "เตรียมข้อมูล / ดึงรายงานงวด", offset: -1, level: 0, note: "ดึง R05 และดาต้าเบส แล้วกดแมทข้อมูลใน PM-AUDIT-Dashboard (หน้า 1. Match Data)" },

  { title: "A1 ตรวจสอบรายการสิ้นเดือน", offset: 0, level: 0, note: "วันที่ 1 · รอทีม Operation ตรวจสอบข้อมูล" },
  { title: "S1 ดึงรายงานชดเชย", offset: 0, level: 0, dept: "SPF", note: "วันที่ 1 · ① SPF → Audit วางไฟล์ชดเชย เบิกคืน 200 · ② SPF → กรม รายงานชดเชย เบิกคืน 200" },
  { title: "D1 กรมทางหลวงรับรายงาน", offset: 0, level: 0, dept: "กรมทางหลวง", note: "วันที่ 1 · รับรายงานชดเชยจาก SPF" },

  { title: "A2 ตรวจสอบข้อมูลและทำรายงานส่ง SPF", offset: 1, level: 0, dept: "SPF", note: "วันที่ 2–5 · ส่งให้ SPF · ③ วันที่ 5 Audit ↔ SPF ตรวจข้อมูลและออกรายงาน RAD 02-01, 07-01, 07-03, 08-01" },
  ...reportItems(["RAD M9-07-03", "RAD M9-08-01", "RAD M9-02 Payment", "RAD M9-02-01", "RAD M9-07-01"]),

  { title: "S2 ดึงรายงาน Transaction", offset: 3, level: 0, dept: "SPF", note: "วันที่ 4–6 · ตรวจความถูกต้อง นำส่งกรม / Audit · ④ วันที่ 6 SPF → Audit ดึงรายงาน Transaction ต่างๆ · ⑤ วันที่ 6 SPF → กรม รายงาน Transaction" },
  { title: "ตรวจสอบข้อมูลรายงานจาก A2", offset: null, level: 1 },
  { title: "D2 กรมทางหลวงรับรายงาน Transaction จาก SPF", offset: 3, level: 0, dept: "กรมทางหลวง", note: "วันที่ 4–6" },

  { title: "A3 ชนข้อมูล / ส่งตรวจสอบ", offset: 5, level: 0, dept: "SPF", note: "วันที่ 6–12 · ⑥ วันที่ 12 Audit → SPF ส่งตรวจข้อมูล" },
  { title: "Dispute paid", offset: null, level: 1 },
  { title: "คลาสต่าง", offset: null, level: 1 },
  { title: "รถลาก", offset: null, level: 1 },
  { title: "ข้อมูลที่ผิดปกติ", offset: null, level: 1 },
  { title: OLD_CHECK_PARENT, offset: null, level: 1, note: "ตัวเลขแต่ละข้อดูจากหน้า 2. มุมแดงน้ำเงิน และหน้า 2.1–2.10 ใน PM-AUDIT-Dashboard ใส่จำนวนที่พบในช่อง ผลที่ได้" },
  ...OLD_CHECK_ITEMS,

  { title: "S3 ตรวจสอบและชี้แจงคลาส", offset: 5, level: 0, dept: "SPF", note: "วันที่ 6–12 · ระหว่างบริษัทฯ และทีม Audit · ทุกวันจันทร์ของทุกสัปดาห์ตรวจข้อมูลรถลาก การชดเชย และคลาสต่าง ระหว่าง SPF กับ Audit" },

  { title: "A4 ทยอยส่งเอกสารประกอบการตรวจสอบ", offset: 12, level: 0, dept: "SPF", note: "วันที่ 13–15 · ⑦ วันที่ 12 SPF → Audit ยืนยันข้อมูล · ⑧ วันที่ 15 Audit → SPF ออกรายงาน RAD 08-04, 01, 01-01, 01-02, 01-03, 07-02, 07 และมุมน้ำเงินแดง" },
  ...reportItems(["RAD M9-08-04", "ไฟล์มุมแดงน้ำเงิน", "RAD M9-01 จำนวนรถ", "RAD M9-01-01", "เอกสารแนบเพิ่มเติม รายงานรถลาก", "เอกสารแนบเพิ่มเติม รายงานคลาสต่าง", "RAD M9-07-02", "RAD M9-07 การกระทบยอด"]),
  { title: "S4 ตรวจสอบเอกสาร ตส. และส่งให้กรมทางหลวง", offset: 12, level: 0, dept: "SPF", note: "วันที่ 13–15 · ⑨ วันที่ 15 SPF → กรม ส่งตรวจสอบเอกสาร" },
  { title: "D3 กรมทางหลวงตรวจสอบเอกสาร", offset: 14, level: 0, dept: "กรมทางหลวง", note: "วันที่ 15–17 · เอกสาร ตส. จาก SPF · ⑩ วันที่ 17 กรม → SPF ตรวจสอบเอกสารเรียบร้อย" },
  { title: "A5 ทำสไลด์ ส่งงาน", offset: 15, level: 0, note: "วันที่ 16" },
  { title: "S5 นัดประชุม ตส.", offset: 15, level: 0, dept: "SPF", note: "วันที่ 16–18" },
];

/** The checklist the template had before the timeline version (checks and reports as direct lines under their step). This is the template again. */
export const PRE_GROUP = "เตรียมข้อมูลก่อนงวด";
export const REPORT_GROUP = "ส่งรายงานประจำเดือน";
export const CLASSIC_SEED: SeedItem[] = [
  { title: "ส่งข้อมูลตรวจล่วงหน้า", offset: -5, level: 0 },
  { title: PRE_GROUP, offset: null, level: 1, note: "ตรวจข้อมูลแต่ละหัวข้อก่อนส่ง บันทึกผลได้หลายรอบ (กดไอคอนคลิปบอร์ดที่หัวข้อ)" },
  ...CHECK_ITEMS,
  { title: "เตรียมข้อมูล / ดึงรายงานงวด", offset: -1, level: 0, note: "ดึง R05 และดาต้าเบส แล้วกดแมทข้อมูลใน PM-AUDIT-Dashboard (หน้า 1. Match Data)" },
  { title: OLD_CHECK_PARENT, offset: 0, level: 0, note: "ตัวเลขแต่ละข้อดูจากหน้า 2. มุมแดงน้ำเงิน และหน้า 2.1–2.10 ใน PM-AUDIT-Dashboard ใส่จำนวนที่พบในช่อง ผลที่ได้" },
  ...CHECKS.map(([title, note]): SeedItem => ({ title, offset: null, level: 1, note })),
  { title: "สรุปประเด็นที่ต้องถามฝ่ายอื่น", offset: 2, level: 0 },
  { title: "ส่งรายงานประจำเดือน", offset: 3, level: 0, note: "เรียงตามลำดับที่ต้องส่ง (จาก Checklist การส่งรายงาน ใน PM-AUDIT-Dashboard)" },
  ...REPORTS.map(([title, note]): SeedItem => ({ title, offset: null, level: 1, note })),
  { title: "ปิดงวด / ส่งผลตรวจ", offset: 5, level: 0 },
];
export const TEMPLATE_SEED: SeedItem[] = CLASSIC_SEED;

/** The five flat steps this app first shipped with; a template still equal to this has never been edited. */
export const OLD_DEFAULT_TITLES = ["ส่งข้อมูลตรวจล่วงหน้า", "เตรียมข้อมูล / ดึงรายงานงวด", "เริ่มตรวจสอบงวด", "สรุปประเด็นที่ต้องถามฝ่ายอื่น", "ปิดงวด / ส่งผลตรวจ"];
