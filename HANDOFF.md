# HANDOFF — Track Task

เอกสารสำหรับ AI/คนที่รับช่วงต่อ อ่านจบแล้วควรทำงานต่อได้โดยไม่ต้องเดา
สถานะ ณ 30 พ.ย. 2026 · ผู้ใช้เขียนภาษาไทย ตอบเป็นไทย · ถ้าโค้ดกับเอกสารนี้ขัดกัน เชื่อโค้ด

## 1. เว็บนี้คืออะไร

เว็บส่วนตัว (ใช้คนเดียว รันในเครื่อง) ของผู้ดูแลเว็บองค์กร 2 โปรเจกต์ ที่ต้องทำงานตรวจสอบรายเดือน (M-Flow สาย **M9**) และคุยกับฝ่ายอื่นด้วย ใช้:

1. **บันทึกงานรายวัน** ว่าแก้อะไรในเว็บไหน ไว้เอาไปอัปเดตงาน
2. **หัวข้อที่คุยกับฝ่ายอื่น** ปัญหา คำตอบที่ได้ วันที่ต้องตาม ไม่ให้ลืม
3. **งวดงาน** timeline และเช็คลิสต์ย่อยของงานตรวจรายเดือน

โปรเจกต์ที่ติดตาม (ตั้งในหน้า ตั้งค่า): `Dispute Project` (`..\Jane\Dispute Project`) และ `M-Flow Audit Training` (โฟลเดอร์ใน SharePoint/OneDrive ชื่อ `mflow-audit-training - Edit`) โปรเจกต์ที่สามเสร็จแล้วและรวมกับเว็บทีมอื่น จึงไม่ติดตาม
เว็บที่เป็นต้นทางของเช็คลิสต์งวด: `..\Jane\PM-AUDIT-Dashboard` (Streamlit; ดู `PROJECT_GUIDE.md` และ `lib/checklist.py`, `lib/report_checklist_store.py` ในนั้น)

## 2. Stack และวิธีรัน

Next.js 15 (App Router, server actions) · React 19 · TypeScript · Tailwind CSS 4 · SQLite ผ่าน `node:sqlite` (มากับ Node 22.13+, เครื่องนี้ Node 26) · Recharts · lucide-react · ฟอนต์ Prompt + IBM Plex Mono (next/font/google)

```powershell
npm install        # ครั้งแรก
npm run dev        # http://localhost:8093  (หรือ start.bat)
npx tsc --noEmit   # ตรวจ type (ยังไม่มี test อัตโนมัติ)
```

ข้อควรระวังของเครื่องนี้ (เจอมาแล้ว):
- **dev ต้องใช้ Turbopack** (`next dev --turbopack` ตั้งไว้ใน package.json แล้ว) webpack dev ทำให้ JS ฝั่งเบราว์เซอร์พัง (`Uncaught SyntaxError`) เพราะ path โฟลเดอร์มีภาษาไทย
- แก้ `lib/db.ts` (schema/migration) แล้ว **ต้อง restart dev server** เพราะ connection เปิดครั้งเดียวและเก็บใน `globalThis`
- บางครั้ง Turbopack ไม่รับ CSS ที่เพิ่งแก้ (ยังเสิร์ฟสีเก่า) ให้ restart dev server
- DB เป็นไฟล์เดียว `data/track-task.db` อยู่ใน OneDrive ตั้ง `journal_mode = DELETE` (ไม่ใช้ WAL) เพื่อไม่ให้มีไฟล์ -wal/-shm ชนกับ OneDrive อย่ารันสอง process เขียนพร้อมกัน
- DB เปิดแบบ lazy (Proxy ใน db.ts) เพราะตอน `next build` มีหลาย worker โหลดโมดูล ถ้าเปิดตอน import จะ "database is locked"
- `next build` เคยผ่านตอนต้นโปรเจกต์ แต่ **ยังไม่ได้รันซ้ำหลังแก้ล่าสุด** (ตอนนี้ตรวจแค่ `tsc --noEmit` กับลองในเบราว์เซอร์ผ่าน dev server) ใช้งานจริงใช้ dev server

## 3. สิ่งที่ทำเสร็จแล้ว

| หน้า | ทำอะไรได้ |
|---|---|
| **วันนี้** `/` | การ์ดสรุป 3 ใบ · แถบ timeline ของงวดปัจจุบัน (ขั้นตอนหลัก, ติ๊กเสร็จได้) · งานวันนี้ · งานค้าง · หัวข้อที่ต้องตาม · แถบเตือนถ้าวันนี้แก้ไฟล์แล้วยังไม่บันทึกงาน |
| **บันทึกงาน** `/log` | กราฟงานต่อสัปดาห์แยกโปรเจกต์ + ส่วนของเว็บที่แก้บ่อย · ค้นหา/กรอง · ปุ่ม "สรุปเพื่ออัปเดตงาน" (สร้างข้อความตามช่วงวัน คัดลอกได้) · ปุ่ม "ดึงจากโฟลเดอร์" |
| **หัวข้อที่คุย** `/topics` | ฝ่าย คนที่คุย คำถาม คำตอบ สถานะ วันตามต่อ ความคืบหน้าเป็นรายการ ผูกกับงวดและรายการในงวดได้ · ป้ายเตือนที่เมนูเมื่อถึงกำหนดตาม |
| **งวดงาน** `/cycles` | งวดรายเดือน + เช็คลิสต์ซ้อนกันหลายชั้น (ดูหัวข้อ 5) |
| **ตั้งค่า** `/settings` | โปรเจกต์ (ชื่อ สี โฟลเดอร์ repo) · แก้แม่แบบเช็คลิสต์ของงวด · ดาวน์โหลด JSON สำรอง |

อื่นๆ: ปุ่มลัด `N` บันทึกงานเร็ว · โหมดสว่าง/มืด (ปุ่มล่างเมนูซ้าย, เก็บใน localStorage `tt-theme`, ใช้ `data-theme` บน `<html>`) · เลย์เอาต์ใช้ได้บนมือถือ (เมนูกลายเป็นแถบบน)

### "ดึงจากโฟลเดอร์" (`lib/folder.ts`, `components/CommitImport.tsx`)
ผู้ใช้ **ทำในเครื่องก่อนแล้วค่อยขึ้น git** จึงไม่พึ่ง commit: ดูวันที่แก้ไขล่าสุด (mtime) ของไฟล์ในโฟลเดอร์โปรเจกต์ (ใช้ `git ls-files --cached --others --exclude-standard` เพื่อไม่นับสิ่งที่ .gitignore ข้าม) รวมเป็นวันละ 1 รายการ เดา "ส่วนของเว็บ" จากโฟลเดอร์ที่แก้มากสุด (`guessArea` ใน `lib/git.ts`) ผู้ใช้แก้ข้อความแล้วบันทึก มีส่วน commit แยก (ซ่อนอยู่ใน `<details>`) เป็นทางเลือก
ข้อจำกัด: mtime เก็บแค่ครั้งล่าสุด ไฟล์ที่แก้หลายวันจะไปอยู่วันล่าสุดวันเดียว
ผู้ใช้ **ไม่ต้องการ** การอ่านประวัติแชท Claude Code/Codex (เคยทำแล้วลบทิ้งตามคำขอ อย่าเพิ่มกลับโดยไม่ถาม)

## 4. กฎของงวดงาน (สำคัญ ผู้ใช้แก้ความเข้าใจผมมาหลายรอบ)

- **งวดตั้งชื่อตามเดือนของข้อมูลที่ตรวจ** เช่น "งวด พฤศจิกายน 2569" = ข้อมูลเดือน พ.ย. ซึ่งลงมือทำ **ต้นเดือน ธ.ค.** (ตรวจล่วงหน้าบางส่วนปลาย พ.ย.) วันเริ่มงวดจริงไม่แน่นอน แล้วแต่งวด
- ในฟอร์ม `cycles.month` = เดือนของข้อมูล (`YYYY-MM`); ใส่วันเริ่มงวดแล้วระบบเลือกเดือน = เดือนก่อนวันเริ่ม (`prevMonth`) และตั้งชื่อ `monthLabel` ให้ ผู้ใช้แก้เองได้ (state `autoMonth`/`autoLabel` กันไม่ให้เขียนทับ)
- ค่าเริ่มต้นก่อนใส่วัน: วันนี้ < วันที่ 15 → เดือนที่แล้ว, ≥ 15 → เดือนนี้ (ตัวเลข 15 เป็นการกะของผม)
- **วันที่ทุกช่องไม่บังคับ** ผู้ใช้ "ยังไม่ชัวร์" ให้สร้างงวดไว้ก่อนแล้วกลับมาเติมได้ งวดไม่มีวันขึ้นป้าย "ยังไม่กำหนดวัน"
- งวดปัจจุบัน (`currentCycle` ใน `lib/cycle.ts`): งวดที่ช่วงวันครอบวันนี้ → งวดที่ใกล้จะมา → งวดที่ยังไม่มีวันแต่เดือนใหม่กว่างวดที่มีวันล่าสุด → งวดล่าสุด
- **ขอบเขตตอนนี้ = M9 เท่านั้น** (ผู้ใช้สั่ง) ยังไม่มีชุด M81

## 5. โมเดลข้อมูล (`lib/db.ts`, `lib/types.ts`)

ตาราง: `projects`, `logs`, `topics`, `topic_updates`, `cycles`, `milestones`, `template_items`, `settings`
(`settings` ยังไม่ถูกใช้ มี `getSetting/setSetting` เตรียมไว้)

- **`milestones` = รายการเช็คลิสต์ของงวด** ชื่อตารางเป็นของเก่า (เดิมเป็น milestone แบนๆ) ไม่ได้เปลี่ยนชื่อเพื่อเลี่ยง migration ที่เสี่ยง แต่ในโค้ดเรียก `CycleItem` / `cycle.items`
  คอลัมน์: `level` (0..3), `title`, `date`, `status` (todo|wip|waiting|done|skip), `dept`, `result`, `note`, `link`, `tpl_offset`, `sort` (+ `done` เก่า ไม่ใช้แล้ว)
  **เก็บแบน เรียงตาม `sort`; ต้นไม้เกิดจาก `level`** — ลูกของรายการ = รายการถัดไปที่ level ลึกกว่า (`subtreeEnd`, `progress` ใน `lib/cycle.ts`) ความคืบหน้านับเฉพาะ "ใบ" (ไม่มีลูก) ที่ไม่ใช่ `skip`
- **`template_items`** แม่แบบ: `title`, `offset`+`dated` (วันจากวันเริ่มงวด, `dated=0` = ไม่มีวันของตัวเอง), `level`, `dept`, `note`, `link`, `sort`
  seed ใน `lib/template-seed.ts`: ขั้นตอนหลัก 6 ขั้น + เช็คลิสต์ตรวจ 11 ข้อ (ใต้ "ตรวจสอบงวด") + รายงานส่ง 13 ฉบับ (ใต้ "ส่งรายงานประจำเดือน") ดึงจาก PM-AUDIT-Dashboard ค่า `offset` ของขั้นตอนหลัก (-5, -1, 0, +2, +3, +5) **เป็นค่าที่ผมกะเอง ผู้ใช้ยังไม่ยืนยัน**
- สร้างงวดใหม่ติ๊ก "เริ่มด้วยรายการจากแม่แบบ" → `addTemplateItems` คัดลอกแม่แบบ ใส่วัน = วันเริ่มงวด + offset ถ้ามีวันเริ่ม ถ้าไม่มี `date=''` แต่เก็บ `tpl_offset` ไว้ → ตอนบันทึกงวดที่มีวันเริ่มภายหลัง `fillItemDates` เติมเฉพาะรายการที่ `date=''`
- "เติมจากแม่แบบ" ในฟอร์มแก้ไขงวด = `applyTemplate` เพิ่มเฉพาะรายการที่ยังไม่มี (จับคู่ level+title) ไม่แตะของเดิม
- `topics.item_id` ผูกหัวข้อกับรายการในงวด (ลบรายการ → เคลียร์ `item_id`)
- **Migration** ใช้ `PRAGMA user_version` (ตอนนี้ = 1, ฟังก์ชัน `migrate` ใน db.ts) การเปลี่ยน schema ใหม่ให้เพิ่ม v2 ต่อท้าย ห้ามแก้ v1 DB ที่มีข้อมูลผู้ใช้จริง **ทำสำเนา `data/track-task.db` ก่อนเสมอ**
- ลำดับใน `listCycles`: `month DESC, start_date DESC`

ข้อมูลจริงของผู้ใช้ในไฟล์ DB: มีงวด "พฤศจิกายน 2569" (id 1, ส่งตรวจล่วงหน้า 16 พ.ย., ยังไม่มีวันเริ่ม, **ยังไม่มีรายการย่อย** ผู้ใช้ต้องกด "แก้ไขงวด → เติมจากแม่แบบ" เอง) กับโปรเจกต์ 2 ตัว **อย่าลบข้อมูลในไฟล์นี้ตอนทดสอบ** ใช้ข้อมูลจำลองแล้วลบเฉพาะของที่สร้างเอง

## 6. โค้ดอยู่ตรงไหน

```
app/
  layout.tsx            ฟอนต์, สคริปต์ธีมก่อน paint, ดึง projects/areas/due count ให้ Shell
  page.tsx + today-view.tsx        หน้า วันนี้
  log/                  บันทึกงาน (+ กราฟ)
  topics/               หัวข้อที่คุย (รับ ?cycle=ID กรองตามงวด)
  cycles/               งวดงาน (cycles-view.tsx = ต้นไม้เช็คลิสต์ + dialogs)
  settings/             ตั้งค่า
  actions.ts            server actions ทั้งหมด (CRUD, ดึงโฟลเดอร์/commit, export) ฝั่ง client เรียกแล้ว router.refresh()
  globals.css           design tokens + คลาส component (.btn .panel .pill .seg .nav-link .stat .cycle-card .strip .ms .status-select)
components/
  Shell.tsx             เมนูซ้ายลอย / แถบบนบนมือถือ, ปุ่ม N
  LogDialog, TopicDialog, CycleDialog, ItemDialog, ReportDialog, CommitImport (ดึงจากโฟลเดอร์), TemplateEditor
  items.tsx             LogRow, TopicCard, CycleStrip, useToggleItem
  ui.tsx                Modal, Field, Pill, toast, PageHead ฯลฯ
lib/
  db.ts  types.ts  dates.ts (ทุกอย่างใช้ string "YYYY-MM-DD" ท้องถิ่น ไม่ใช้ UTC)  cycle.ts  folder.ts  git.ts  template-seed.ts  util.ts
legacy/track-task.html  เวอร์ชันแรกบน claude.ai (เลิกใช้)
```

## 7. ดีไซน์

ยึดตามเว็บ Audit Discussion ของผู้ใช้ (localhost:3000): ฟอนต์ Prompt, เมนูซ้ายลอยมุมโค้ง, การ์ดมุมโค้งใหญ่ แต่ **ผู้ใช้สั่งเป็นสีเขียวเอิร์ธโทน** (เขียวมอส `#5f7a3f` บนพื้นสีกระดาษอุ่น, ดินเผา/ocher สำหรับเตือน, เขียวน้ำทะเลสำหรับ "กำลังทำ")
- สีทั้งหมดเป็น CSS variable ใน `globals.css` (`:root` + `prefers-color-scheme: dark` + `[data-theme]`) แล้วแมปเป็น Tailwind ผ่าน `@theme inline` ใช้ `bg-surface`, `text-muted`, `text-accent` ฯลฯ ห้ามใส่สีตายตัวในคอมโพเนนต์
- `--brand` = สีสำหรับพื้น/ปุ่ม, `--accent` = สีตัวหนังสือที่อ่านชัด (ลิงก์ เมนูที่เลือก)
- เนื้อหาเต็มความกว้างข้างเมนู (ผู้ใช้ไม่ชอบ max-width ตรงกลาง)
- ข้อความ UI เป็นภาษาไทย กระชับ บอกสิ่งที่จะเกิด

## 8. ยังไม่ทำ / ข้อเสนอต่อ

- **เลื่อนลำดับรายการในงวดเอง** (ในแม่แบบทำได้แล้ว ใน `TemplateEditor`; ในหน้างวดยังไม่มี เพิ่ม/ลบ/แก้ได้เท่านั้น)
- ชุด **M81** (ผู้ใช้ให้เอาแค่ M9 ก่อน ถามอีกครั้งว่าจะเป็นงวดแยกหรือเช็คลิสต์แยกในงวดเดียว)
- **ผู้ใช้บอกว่าจะอธิบายรายละเอียดงวดเพิ่ม** ("มีอะไรย่อยๆ อีกเยอะ") โครงรองรับเพิ่มระดับ/ช่องได้ ฟังคำอธิบายก่อนแล้วปรับแม่แบบ `template-seed.ts` และฟิลด์ใน `ItemDialog`
- วันกำหนด/ผู้รับผิดชอบของรายงานแต่ละฉบับ (ใน PM-AUDIT-Dashboard ก็ยังไม่มี)
- ช่องผลที่ได้ (`result`) เป็นข้อความอิสระ ถ้าผู้ใช้อยากเทียบตัวเลขเดือนต่อเดือน ค่อยแยกเป็นตัวเลข
- ไม่มี login/สิทธิ์ (ใช้คนเดียวในเครื่อง) ไม่มี test อัตโนมัติ ไม่ใช่ git repo (ถ้าจะเริ่มให้ ignore `node_modules`, `.next`, `data/*.db*` ตาม `.gitignore` ที่มีอยู่)

## 9. วิธีทำงานกับผู้ใช้คนนี้

- ลองเปิดดูผลจริงในเบราว์เซอร์ก่อนบอกว่าเสร็จ และรายงานตามจริงว่าทดสอบอะไรแล้วหรือยัง
- ผู้ใช้ชี้ภาพหน้าจอเมื่อเลย์เอาต์ไม่ถูกใจ แก้ตรงจุดนั้น
- เมื่อเข้าใจกติกางานผิด (เช่น การตั้งชื่องวด) ผู้ใช้จะแก้สั้นๆ ให้ถามยืนยันกติกาก่อนลงมือถ้าไม่ชัด
- ทดสอบด้วยข้อมูลจำลองได้ แต่ต้องลบทิ้งเฉพาะของที่สร้างเอง

## Track Task: แยกงานทั่วไป / โปรเจกต์เว็บ / งวด M9 (30 พ.ย. 2026)

- /log และบันทึกด่วน N ใช้สำหรับงานทั่วไป (project_id = NULL); หมวดงานกรอกเองได้
- /projects สำหรับดูไฟล์ที่แก้ไขตาม mtime ของโฟลเดอร์ และบันทึกความคืบหน้าแยกตาม project_id
- /cycles เลือกเดือนข้อมูล เพิ่มประวัติการตรวจสอบก่อนงวดได้หลายครั้งต่อหัวข้อ โดยจำนวนเป็น optional ไม่ผูกกับวิธีตรวจหรือ Oper
- cycle_reviews เชื่อม cycle_id; ใช้ผลตรวจและสถานะที่ผู้ใช้กรอกเอง ยังไม่เชื่อม PM-AUDIT-Dashboard จริง
- การสร้างตารางใช้ SCHEMA ใน lib/db.ts ต้อง restart dev server หากเปิดอยู่


## หมวดงานทั่วไป (1 ธ.ค. 2026)

ผู้ใช้บอกว่า "งานที่ทำวันนี้" ไม่ควรผูกกับงานเว็บ เพราะมีงานอื่นเยอะ จึงทำให้ยืดหยุ่น:
- ตาราง `work_categories` (id, name, color, sort) **ผู้ใช้กำหนดเองทั้งหมด** seed เริ่มต้น 7 หมวด (ตรวจสอบข้อมูล, ประสานงาน, ประชุม, จัดทำรายงาน, วิเคราะห์ข้อมูล, เอกสาร/ธุรการ, อื่นๆ) จัดการที่หน้า ตั้งค่า (`CategoryEditor`) หรือสร้างหมวดใหม่ตอนบันทึกงานเลย (`+ หมวดใหม่` ใน `WorkDialog`)
- `logs` เพิ่ม `category_id`, `minutes` (เวลาที่ใช้ ไม่บังคับ), `cycle_id` (ผูกกับงวด ไม่บังคับ) — migration v2 (`user_version = 2`)
- `logs.area` ของงานทั่วไป **เก็บชื่อหมวดซ้ำไว้ด้วย** (denormalize) เพื่อให้ตัวกรอง/รายงานเดิมที่อ่าน `area` ยังใช้ได้ เปลี่ยนชื่อหมวดแล้ว `saveCategory` อัปเดต `area` ตาม ลบหมวด → `category_id = NULL` แต่ข้อความ `area` ยังอยู่
- แยกทางชัดเจน: งานทั่วไป (`project_id IS NULL`) ใช้ `WorkDialog` + `saveWork` (หน้า วันนี้, บันทึกงาน, ปุ่ม N) ส่วนความคืบหน้าโปรเจกต์เว็บ (`project_id` ไม่ว่าง) ยังใช้ `LogDialog` + `saveLog` ที่หน้า `/projects` เหมือนเดิม ห้ามเอามาปนกัน
- `/log` กรองตามหมวด กราฟเป็น "งานต่อสัปดาห์แยกตามหมวด" กับ "เวลา/จำนวนตามหมวด 30 วัน" (`CategoryWeeklyChart`, `CategoryShare` ใน `components/Charts.tsx`) หัววันแสดงเวลารวม สรุปเพื่ออัปเดตงานใส่ `[x นาที]`
- ไฟล์หลายตัวในโปรเจกต์เป็น **CRLF** (บรรทัดจบแบบ Windows) ถ้าเขียนสคริปต์แก้ไฟล์ด้วยข้อความหลายบรรทัด ต้องรองรับทั้ง LF/CRLF
- `.claude/launch.json` มี config `track-task-test` (พอร์ต 3101) ไว้เปิด dev server ตัวที่สองเพื่อทดสอบ/รัน migration ตอนที่ผู้ใช้เปิดตัวหลักที่พอร์ต 8093 อยู่ **แก้ `lib/db.ts` แล้วเซิร์ฟเวอร์ที่เปิดค้างอยู่ต้อง restart** ไม่งั้น migration ไม่รันและหน้าเว็บ 500


## แนบรูป (1 ธ.ค. 2026)

แนบรูปได้กับ 3 อย่าง: งานทั่วไป (`log`), หัวข้อที่คุย (`topic`), รายการเช็คลิสต์ของงวด (`item`)
- **วิธีแนบ**: แคปหน้าจอแล้ว Ctrl+V ตอนเปิดฟอร์มอยู่ (ดักที่ `document` ใน `AttachmentField`, ไม่แตะการวางข้อความ) หรือลากไฟล์มาวาง หรือกด "เลือกรูป"
- **เก็บที่ไหน**: ไฟล์รูปอยู่ `data/attachments/<id>.<png|jpg|gif|webp>` ส่วน metadata อยู่ตาราง `attachments` (owner_type, owner_id, filename, mime, size) ตารางสร้างใน `SCHEMA` (`CREATE IF NOT EXISTS`) ไม่ได้ผ่าน user_version
- **API** (`app/api/attachments`): `GET ?type=&id=` รายการ · `POST` multipart (type, id, file) · `GET /[id]` ตัวรูป (`?download=1` ให้ดาวน์โหลด) · `DELETE /[id]` เซิร์ฟเวอร์ตรวจประเภทรูปจาก magic bytes ไม่เชื่อ mime ที่เบราว์เซอร์ส่งมา จำกัด 12 MB รับเฉพาะ PNG/JPEG/GIF/WebP
- **entry ใหม่ยังไม่มี id**: รูปที่วางเก็บใน state `staged` แล้วอัปโหลดหลังบันทึก (`saveWork/saveTopic/saveItem` คืนค่า id ให้) entry ที่มีอยู่แล้วอัปโหลดทันที
- ลบ log/topic/รายการ/งวด จะลบรูปทั้งแถวและไฟล์ด้วย (`purgeAttachments` ใน `lib/db.ts`) ลบรูปทีละรูปมีขั้นยืนยัน "ลบ?"
- `attachCount` อยู่ใน `Log`, `Topic`, `CycleItem` (นับในคิวรีเดียวต่อรายการ) ใช้แสดงไอคอนรูปในรายการ; หน้ารายละเอียดงาน (`WorkDetail`) มีแกลเลอรีและตัวดูรูปใหญ่ (`Viewer`, Esc ปิดเฉพาะตัวดูรูป)
- **ข้อควรระวัง**: ปุ่ม "ดาวน์โหลด JSON" ในหน้าตั้งค่า **ไม่รวมไฟล์รูป** (มีแค่ข้อมูล) สำรองรูปต้องคัดลอกโฟลเดอร์ `data/attachments` (ซึ่งอยู่ใน OneDrive อยู่แล้ว) ยังไม่ได้ทำการลบรูปกำพร้าที่ไฟล์ค้างถ้าโปรเซสดับกลางทาง


## หน้าโปรเจกต์เว็บ: ให้ตามโฟลเดอร์ทัน (1 ธ.ค. 2026)

ผู้ใช้รู้สึกว่าหน้า `/projects` "ไม่ stable ไม่อัปเดตตามที่แก้" ตอนกด "อัปเดตจากโฟลเดอร์" สิ่งที่ตรวจพบและแก้แล้วใน `app/projects/projects-view.tsx`:
- วันที่ "ถึง" ค้างอยู่ที่วันที่ตอนเปิดหน้า (ข้ามเที่ยงคืนแล้วกิจกรรมวันใหม่ไม่ถูกนับ) → ตอนนี้ `to` ตามวันนี้ (`followToday`) จนกว่าผู้ใช้จะเลือกวันอื่นเอง
- หน้าอ่านโฟลเดอร์ใหม่เองเมื่อกลับมาที่แท็บ (focus/visibility, ห่างจากครั้งก่อน >15 วินาที) และทุก 1 นาทีขณะเปิดอยู่ พร้อม `router.refresh()` มีป้าย "ตรวจล่าสุด HH:MM:SS"
- ปุ่ม "อัปเดตจากโฟลเดอร์" ตอบกลับด้วย toast ว่าไฟล์/รายการจากบันทึกพัฒนาเปลี่ยนเท่าไร หรือ "ไม่มีการเปลี่ยนแปลงใหม่" (เดิมเงียบ)
- ตอนโหลดซ้ำยังแสดงผลสแกนครั้งก่อนของโปรเจกต์เดิมไว้ ไม่ว่างแล้วกระพริบ (กรองตามช่วงวันที่ในฝั่ง client)
- การ์ดสถานะแยก "จำนวนที่บันทึกแล้ว" กับ "+n รอบันทึก" (เดิมรวมกัน ตัวเลขเลยไม่ตรงกับรายการที่บันทึกจริง)

**ข้อจำกัดที่ยังไม่แก้ (รอผู้ใช้ยืนยันว่าตรงกับที่เจอไหม):**
- ตัวเลือกวันของไฟล์ใช้ mtime ล่าสุดอย่างเดียว ไฟล์ที่แก้หลายวันจะไปอยู่วันล่าสุดวันเดียว (Dispute Project: มีไฟล์ mtime พร้อมกัน 95 ไฟล์ตอน 30 พ.ย. 16:15 ทั้งที่ CHANGELOG มีงานหลายวันก่อนหน้า)
- ถ้าแก้โค้ดโดยไม่เขียน CHANGELOG.md ระบบเห็นแค่ "พบการแก้ไข N ไฟล์" ชื่อรายการเป็นการสรุปจากชื่อไฟล์ (`plainArea`) ไม่ได้บอกว่าแก้อะไร
- "อัปเดตจากโฟลเดอร์" ปรับเฉพาะสถานะของรายการที่ `unconfirmed` เท่านั้น (ตั้งใจ เพื่อไม่เขียนทับสถานะที่ผู้ใช้เลือกเอง) รายการที่บันทึกไปแล้วไม่ตามการแก้ CHANGELOG ภายหลัง และถ้าแก้หัวข้อ `###` ใน CHANGELOG `ref` (hash ของหัวข้อ) จะเปลี่ยนและกลายเป็นรายการใหม่
- แนวทางที่เสนอ: ใช้ `git status`/`git diff --numstat` บอกไฟล์ที่ต่างจาก HEAD จริงพร้อม +/− บรรทัด และ `git log` ของแต่ละวันเป็นหัวข้อ เพราะ commit เก็บวันที่ไว้ถาวร


## อ่านงานจาก git (1 ธ.ค. 2026) — ตอบเคส "แก้โค้ดแต่ไม่ได้เขียน CHANGELOG"

`folderActivity(dir, from, to, projectId?)` ใน `lib/folder.ts` ถ้าโฟลเดอร์เป็น git repo ที่มี commit แล้วจะไปทาง `gitActivity` (ไม่ใช่ mtime ล้วนอีกต่อไป); ถ้าไม่ใช่ git หรือยังไม่มี HEAD ใช้เส้นทางเดิม (mtime)
- **ไฟล์ที่ต่างจาก HEAD จริง** (`workingDelta` ใน `lib/gitchanges.ts`: `git status --porcelain=v1 -z` + `git diff HEAD --numstat`) พร้อมจำนวนบรรทัดเพิ่ม/ลบ ไฟล์ที่แค่ถูก touch แต่เนื้อหาเท่าเดิมไม่นับ ไฟล์ใหม่นับบรรทัดเอง (ข้ามไฟล์ไบนารี/เกิน 1 MB) ไฟล์ที่ถูกลบยังไม่แสดง
- **วันที่ของไฟล์ที่ยังไม่ commit** ยังใช้ mtime แต่มี **journal** (`file_journal` ใน `lib/db.ts`, key = project+path+day): ทุกครั้งที่สแกนจะบันทึกสิ่งที่เห็น ไฟล์ที่แก้ซ้ำวันหลังจึงไม่ทำให้วันก่อนหายอีก (เฉพาะช่วงที่เปิดแอปและสแกนอยู่ — หน้า /projects สแกนเองตอนกลับมาที่แท็บและทุก 1 นาที ย้อนหลังก่อนมี journal กู้ไม่ได้)
- **commit ของแต่ละวัน** (`commitsByDay`: `git log --all --no-merges --numstat`) ใช้ข้อความ commit เป็นชื่อรายการของวัน และแสดงรายการ commit กับไฟล์ที่แตะ git เก็บวันที่ถาวร
- ชื่อรายการที่เสนอ (`describeDay`): ข้อความ commit ก่อน ตามด้วย "ยังไม่ commit: ไฟล์ใหญ่สุด (+a −d)" ถ้าไม่มีทั้งสองใช้ `plainArea` เดิม
- UI: `components/FileChanges.tsx` (`FileChangeList`, `CommitList`) ใช้ในหน้า /projects และหน้าต่างนำเข้า; รายละเอียดที่บันทึกเก็บ commit + ไฟล์พร้อม (+/−)
- `DayActivity.commits` และ `FileChange.status/added/deleted` เป็นฟิลด์เสริม (optional) ของโครงเดิม
- ยังเหลือ: ไฟล์ที่ถูกลบ, รายการที่บันทึกไปแล้วไม่ตามการแก้ CHANGELOG ภายหลัง, วันของงานที่ยังไม่ commit ก่อนเริ่มมี journal


## บันทึก "วันนี้ทำอะไรบ้าง" ตอนยังไม่ commit (1 ธ.ค. 2026)

ผู้ใช้ทำงานในเครื่องก่อนแล้วค่อย commit จึงอยากระบุเองว่าวันนี้ทำอะไร แก้ตรงไหน โดยไม่ต้องรอ commit:
- **แก้ตรงไหน**: `workingDelta` อ่าน hunk header ของ `git diff HEAD -U0` (`hunkContexts` ใน `lib/gitchanges.ts`) ได้ชื่อฟังก์ชัน/คลาส/ส่วนที่แต่ละไฟล์ถูกแก้ เก็บใน `FileChange.where` แสดงเป็นชิป (`WhereChips`) และเก็บใน journal ด้วย (`file_journal.where_json`, migration v3, `user_version = 3`) ผลขึ้นกับ driver ของ git (ค่าเริ่มต้นเอาบรรทัดชิดซ้ายล่าสุด; HTML/CSS มักไม่มี)
- **ดู diff**: ปุ่ม "ดูที่แก้" (`DiffPeek` ใน `components/FileChanges.tsx`) เรียก server action `fetchFileDiff` → `fileDiff` ตรวจว่า path อยู่ในโฟลเดอร์โปรเจกต์ ตัดที่ 400 บรรทัด
- **`components/DayNotes.tsx`** ("วันนี้ทำอะไรบ้าง"): แตกวันเป็นหลายรายการ แต่ละรายการมีชื่อ (ภาษาผู้ใช้) ประเภท สถานะ และเลือกว่าแต่ละไฟล์อยู่รายการไหน ร่างแรกจัดกลุ่มตามโฟลเดอร์ (`groupOf`) งานที่ยังไม่ commit ค่าเริ่มต้นเป็น "กำลังทำ" บันทึกผ่าน `saveDayNotes` (1 รายการ = 1 แถว `logs`, `detail` ขึ้นต้น `ไฟล์ที่แก้:` เหมือนเดิมเพื่อให้ `isFolderSummary` จำได้ ตามด้วยบรรทัด `- path (+a −d) · ตรงไหน`) ไฟล์ที่เลือก "ไม่ระบุ" จะไม่ถูกบันทึก
- ปุ่มอยู่ที่แถบเครื่องมือหน้า `/projects` ("วันนี้ทำอะไรบ้าง (N ไฟล์)") และในการ์ด "พบการแก้ไข N ไฟล์" ของแต่ละวัน
- **ไฟล์ที่แก้หลังบันทึก**: วันที่บันทึกไปแล้วจะขึ้นแถบเหลือง "มีไฟล์ที่แก้เพิ่มหลังบันทึกครั้งล่าสุด" เมื่อมีไฟล์ที่ mtime ใหม่กว่า `createdAt` ของรายการสรุปจากโฟลเดอร์ล่าสุดของวันนั้น (ไม่ใช้ได้กับวันที่มี CHANGELOG notes เพราะหน้าเดิมซ่อนสรุปไฟล์ไว้)


## แก้: งานที่บันทึกในเครื่องก่อน commit ต้องไม่หายจากประวัติ (1 ธ.ค. 2026)

ตรวจ M-Flow Audit Training พบว่าการอ่านแบบ "ต่างจาก HEAD + commit" ทำให้วันทำงานเก่าหายไป (ไฟล์ที่แก้ 18–23 ก.ย. ถูก commit วันที่ 29 ก.ย. จึงไม่ต่างจาก HEAD แล้ว) แก้ใน `gitActivity` (`lib/folder.ts`) ขั้นที่ 4: ไฟล์ที่ git ติดตามและไม่ต่างจาก HEAD จะนับเป็นสถานะ `T` ("แก้ก่อน commit", วันที่ตาม mtime ของไฟล์) เมื่อ mtime ไม่ใหม่กว่า commit ล่าสุดที่แตะไฟล์นั้น (+2 นาที) — ไฟล์ที่ถูกแค่ touch ทีหลัง (เนื้อหาเท่าเดิม เช่น OneDrive sync) ยังถูกตัดทิ้ง ใช้ `lastCommitTimes`/`trackedFiles` ใน `lib/gitchanges.ts` และ `T` ไม่มีปุ่มดู diff (`hasLiveDiff` ใช้กับ M/A/? เท่านั้น) หน้า /projects มีปุ่มช่วง 30 วัน / 3 เดือน / 1 ปี
สรุปแหล่งข้อมูลของหน้า /projects ตอนนี้: git (status/diff/log) + journal + วันที่ไฟล์ของงานที่ commit ภายหลัง + CHANGELOG.md ถ้ามี; โฟลเดอร์ที่ไม่ใช่ git ใช้วันที่ไฟล์ล้วน


## อ่านบันทึกงานจากไฟล์โน้ตอื่น (1 ธ.ค. 2026)

โปรเจกต์ที่ไม่มี `CHANGELOG.md` (เช่น M-Flow Audit Training) ใช้หัวข้อ `##`/`###` ที่มีวันที่ `YYYY-MM-DD` ใน `PROJECT-HANDOFF.md`, `HANDOFF.md`, `HANDOFF_UPDATE.md`, `CLAUDE.md` เป็นรายการ "จากบันทึกการพัฒนา" (`datedHeadingNotes` ใน `lib/folder.ts`; ข้ามหัวข้อที่เป็นสแนปช็อตสถานะ เช่น "as of", "pending", "file map") ref ใช้รูปแบบ `changelog:<วันที่>:<hash>` เดียวกับ CHANGELOG เพื่อให้ระบบจำรายการที่บันทึกแล้วได้ ถ้ามี CHANGELOG.md จะใช้ไฟล์นั้นอย่างเดียว


## โน้ตในหน้างวดงาน: เตือน + ความรู้ (1 ธ.ค. 2026)

หน้า `/cycles` มีแท็บ "งวดและรายการ / เตือนตอนทำงวด / ความรู้" (`components/NotesBoard.tsx`, `NoteDialog.tsx`, ตาราง `notes` ใน `SCHEMA` ไม่ผ่าน user_version):
- **เตือนตอนทำงวด** (`kind=remind`): มี `phase` (before/during/after) และ `cycle_id` (NULL = แสดงทุกงวด) แสดงใน 3 คอลัมน์ และเป็นแผง `CycleReminders` ในการ์ดงวดแต่ละงวด (เตือนทุกงวด + เฉพาะงวดนั้น) ก่อนส่วน "เตรียมข้อมูลก่อนงวด"
- **ความรู้** (`kind=know`): `tags` คั่นด้วยจุลภาค ค้นหาและกรองตามแท็กได้ การ์ดเปิดดูแบบอ่านอย่างเดียวก่อน (`NoteDetail`) แล้วกดแก้ไข
- ทั้งสองแนบรูปได้ (`AttachmentOwner` เพิ่ม `note`, API `TABLE.note = notes`) ลบโน้ตลบรูปด้วย; ลบงวด → เตือนเฉพาะงวดนั้นถูกลบ ส่วนความรู้แค่ตัด `cycle_id`
- ปักหมุด (`pinned`) ขึ้นบนสุดของลิสต์ (เรียง `pinned DESC, updated_at DESC`)


## วางอีโมจิจากแอปแชท (1 ธ.ค. 2026)

แอปแชท (Pond/Teams/Skype) คัดลอกอีโมจิมาเป็นชื่อในวงเล็บ เช่น `(cat)`, `(warm heart)`, `(cross mark)` ไม่ใช่ตัวอีโมจิ (ฐานข้อมูลเก็บอีโมจิจริงได้ปกติ) `lib/emoji.ts` มีตารางชื่อ→อีโมจิ (`emojify`) และ `components/Shell.tsx` ดัก `paste` ทั้งแอปในช่อง textarea / input ข้อความ: ถ้าข้อความที่วางมีชื่อที่รู้จักจะแทรกเป็นอีโมจิแทน (ผ่าน `execCommand("insertText")` เพื่อให้ React เห็นการเปลี่ยนและ undo ได้) วงเล็บภาษาไทยและชื่อที่ไม่รู้จักไม่แตะ ถ้าเจอชื่อใหม่ที่ไม่ขึ้น ให้เพิ่มใน `RAW` ของไฟล์นั้น ไม่ได้แปลงตอนแสดงผล แปลงตอนวางเท่านั้น


## งานใหญ่ + งานย่อย (หน้า "วันนี้" / บันทึกงาน)
- งานทั่วไป (`logs.project_id IS NULL`) มีงานย่อยได้ 1 ชั้น: คอลัมน์ `logs.parent_id` (migration v4) งานย่อยคือ log ปกติที่ชี้ไปที่งานใหญ่
- `saveWork` ตรวจ parent (ต้องมีจริง เป็นงานทั่วไป ไม่ใช่งานย่อยเอง ไม่ใช่ตัวเอง และงานที่มีงานย่อยอยู่แล้วเป็นงานย่อยของคนอื่นไม่ได้) `addSubtask(parentId,title)` เพิ่มบรรทัดเร็ว ๆ (วันนี้ หมวด/งวดเดียวกับงานใหญ่ สถานะ wip) `deleteLog` ลบงานย่อยและรูปแนบตามไปด้วย
- UI: `components/Subtasks.tsx` (ติ๊กเสร็จ, แถบความคืบหน้า, ช่องพิมพ์เพิ่ม) ใช้ในหน้า วันนี้ และใน `WorkDetail`; `LogRow` รับ `parentTitle`/`kidStats`; `WorkDialog` มีช่อง "เป็นงานย่อยของงานใหญ่"; รายงานสรุปใส่ชื่องานใหญ่นำหน้างานย่อย
- หลังอัปเดต ต้องรีสตาร์ท dev server หนึ่งครั้ง (migration รันตอนเปิด DB)


## เทมเพลตงวด = ไทม์ไลน์ Audit / SPF / กรมทางหลวง (วันที่ 1–18)
- `lib/template-seed.ts` เขียนใหม่ตามภาพไทม์ไลน์ที่ผู้ใช้ให้: ขั้น A1–A5 (ทีม Audit), S1–S5 (SPF), D1–D3 (กรมทางหลวง) offset = เลขวัน − 1 นับจากวันเริ่มงวด ชื่อขั้นขึ้นต้นด้วยรหัสสาย ช่อง dept = ฝ่ายอื่นที่เกี่ยวข้อง จุดส่งต่อ ①–⑩ ในภาพเขียนไว้ในหมายเหตุของขั้นนั้น
- รายงาน RAD ที่เดิมอยู่รวมกัน แยกไปอยู่ใต้ A2 (ส่ง SPF วัน 2–5) และ A4 (ทยอยส่งวัน 13–15) เช็คลิสต์ 11 ข้อเดิมอยู่ใต้ A3 ขั้น "ตรวจสอบงวด" (ระดับ 2)
- ไทม์ไลน์เป็นแค่โดยประมาณ แต่ละงวดไม่เป๊ะ แก้ได้ที่ ตั้งค่า > เทมเพลตงวด
- migration v5: ถ้าเทมเพลตยังตรงกับชุดเดิม (`PREV_M9_TITLES`) ที่ไม่เคยถูกแก้ จะถูกแทนที่ด้วยชุดใหม่ ถ้าผู้ใช้แก้เองแล้วจะไม่แตะ งวดที่มีอยู่แล้วไม่ถูกเปลี่ยน ใช้ปุ่มเติมจากเทมเพลตในงวดนั้นเพื่อเพิ่มขั้นใหม่


## รวม "เตรียมข้อมูลก่อนงวด" เข้าเช็คลิสต์
- เลิกใช้กล่อง `ReviewPanel` แยก ตอนนี้ 13 หัวข้อตรวจ (`REVIEW_TOPICS`) เป็นรายการระดับ 2 ใต้ "เตรียมข้อมูลก่อนงวด (เช็คลิสต์ตรวจรายการ)" ในเช็คลิสต์ของงวด (ใต้ A3) ชื่อรายการเท่ากับหัวข้อตรวจ จึงจับคู่กับรอบที่บันทึกใน `cycle_reviews` ด้วยชื่อ (`reviewTopic()` ใน `lib/types.ts`)
- แถวที่มีรอบตรวจจะแสดง "ตรวจล่าสุด วันที่ · จำนวน · n รอบ" และมีปุ่มไอคอนบันทึกรอบตรวจ เปิด `ReviewDialog` (ดูรอบทั้งหมด เพิ่ม แก้ ลบ) ส่วน `OrphanReviews` แสดงรอบที่หัวข้อไม่อยู่ในเช็คลิสต์ของงวดนั้น ข้อมูลไม่หาย
- migration v6 เปลี่ยนแม่แบบ (11 ข้อเดิมเป็น 13 หัวข้อ) ถ้ายังไม่ถูกแก้ v7 ทำแบบเดียวกันกับรายการของงวดที่มีอยู่แล้ว (เปลี่ยนชื่อตาม `CHECK_RENAMES` และเพิ่มหัวข้อที่ขาด)


## แก้ไข: ยกเลิกการรวม "เตรียมข้อมูลก่อนงวด" เข้าเช็คลิสต์ + โน้ตการแก้รายงาน
- ผู้ใช้ขอให้กลับไปแบบเดิม: กล่อง `ReviewPanel` "เตรียมข้อมูลก่อนงวด" กลับมาแยกเหมือนเดิม หัวข้อ "ดำเนินงวดจริงและจัดทำรายงาน" กลับมา เช็คลิสต์ตรวจในแม่แบบกลับเป็น 11 ข้อ (migration v8 ย้อนของ v6/v7 ทั้งแม่แบบและรายการในงวดที่มีอยู่)
- เพิ่มอย่างเดียว: บรรทัดรายงานในเช็คลิสต์ (ชื่ออยู่ใน `REPORT_TITLES` ของ `lib/template-seed.ts`) มีปุ่มไอคอนคลิปบอร์ด เปิด `ReportNotesDialog` เพื่อจดว่าแก้รายงานส่วนไหนไปบ้าง แยกตามวัน เก็บใน `cycle_reviews` โดย topic = ชื่อรายงาน (กล่องเตรียมข้อมูลก่อนงวดกรองหัวข้อพวกนี้ออก) แถวจะแสดง "แก้ล่าสุด วันที่: ข้อความ · n ครั้ง"


## แม่แบบงวดกลับเป็นแบบคลาสสิก (ยกเลิกไทม์ไลน์ Audit/SPF/กรม ในเช็คลิสต์)
- ผู้ใช้ขอให้เช็คลิสต์กลับเป็นแบบเดิมที่ทำไว้ก่อน: `CLASSIC_SEED` ใน `lib/template-seed.ts` (ส่งข้อมูลตรวจล่วงหน้า, เตรียมข้อมูล, ตรวจสอบงวด + 11 ข้อ, สรุปประเด็น, ส่งรายงานประจำเดือน + 13 รายงาน, ปิดงวด) เป็น `TEMPLATE_SEED` อีกครั้ง ส่วนชุดไทม์ไลน์เก็บไว้ชื่อ `TIMELINE_SEED` (ไม่ได้ใช้แล้ว ใช้ตรวจจับใน migration)
- migration v9: แม่แบบที่ยังตรงกับชุดไทม์ไลน์จะถูกแทนที่ รายการในงวดที่มีอยู่ ลบเฉพาะบรรทัดไทม์ไลน์ที่ยังไม่เคยแตะ (สถานะยังไม่เริ่ม ไม่มีผล ไม่มีรูป ไม่มีหัวข้อผูก) แล้วเติมรายการแบบคลาสสิกที่ขาด วันที่คำนวณจากวันเริ่มงวด
- โน้ตการแก้รายงานยังอยู่ (รายงานคือรายการใต้ "ส่งรายงานประจำเดือน")


## เตรียมข้อมูลก่อนงวด = งานย่อยของ "ส่งข้อมูลตรวจล่วงหน้า" + แท็บเช็คลิสต์รายงาน
- ผู้ใช้ขอ: เลิกกล่อง `ReviewPanel` แยก ย้าย 13 หัวข้อตรวจ (`REVIEW_TOPICS`) มาเป็นรายการย่อยในเช็คลิสต์ ใต้ "ส่งข้อมูลตรวจล่วงหน้า" > "เตรียมข้อมูลก่อนงวด" (ระดับ 2, ชื่อกลุ่มคือ `PRE_GROUP`) แถวหัวข้อตรวจกดไอคอนคลิปบอร์ดเปิด `ReviewDialog` บันทึกได้หลายรอบ (cycle_reviews จับคู่ด้วยชื่อ ผ่าน `reviewTopic()`) แถวแสดง "ตรวจล่าสุด วันที่ · จำนวน · n รอบ" ถ้าลบหัวข้อออก รอบเดิมยังเห็นในแถบ `OrphanReviews`
- ทุกแถวในงวดมีปุ่มถังขยะ (ลบพร้อมรายการย่อย มี confirm) และปุ่ม + เพิ่มรายการย่อย ปุ่ม "เพิ่มรายการ" ท้ายรายการเพิ่มระดับบนสุด
- ในแท็บ "งวดและรายการ" มีแท็บย่อย "ขั้นตอนของงวด" / "เช็คลิสต์รายงาน n/m" รายงานคือกลุ่ม `REPORT_GROUP` ("ส่งรายงานประจำเดือน") ที่แยกไปอยู่อีกแท็บ
- migration v10: แม่แบบที่ยังเป็นแบบคลาสสิกที่ไม่ได้แก้ จะเพิ่มกลุ่มและ 13 หัวข้อ ส่วนงวดที่มีอยู่จะแทรกใต้ "ส่งข้อมูลตรวจล่วงหน้า" ถ้ายังไม่มี


## รายการจากแม่แบบไม่มีวันที่เดา
- ผู้ใช้บอกว่าวันที่ในแม่แบบยังไม่ชัวร์ ชัวร์เฉพาะวันที่ลงเองในงวด (ส่งตรวจล่วงหน้า / เริ่มงวด / ปิดงวด และวันที่ที่พิมพ์ในรายการ) ตอนนี้ `addTemplateItems` ไม่ใส่วันที่และไม่เก็บ `tpl_offset` และเลิก `fillItemDates` ช่อง "วัน" ในตัวแก้แม่แบบ (ตั้งค่า) ถูกซ่อน (ข้อมูล offset เดิมในตารางยังอยู่แต่ไม่ถูกใช้)
- migration v11 ล้างวันที่ที่ระบบเดาไว้ (วันที่ที่ยังเท่ากับวันเริ่มงวด + offset) ส่วนวันที่ที่ผู้ใช้พิมพ์เองและวันที่ของงวดไม่แตะ


## "งานที่ทำวันนี้" รวมงานในงวด และบอกว่าเป็นงวดงานหรือไม่
- หน้าวันนี้ (`app/today-view.tsx`) ส่วน "งานที่ทำวันนี้" รวมงานทั่วไปกับงานในหน้างวดงานเข้าด้วยกัน ทุกแถวมีป้ายบอกชนิด: "งวดงาน" (ชมพูเขียว) หรือ "ไม่ใช่งวดงาน" บันทึกงานทั่วไปที่เลือกงวดไว้ (`cycleId`) นับเป็นงวดงานด้วย
- งานในงวดที่ขึ้น: (1) รายการในเช็คลิสต์ที่ถูกแก้วันนี้และสถานะไม่ใช่ "ยังไม่เริ่ม" ใช้คอลัมน์ใหม่ `milestones.updated_at` (migration v12 ตั้งค่าตอนเปลี่ยนสถานะ ติ๊กเสร็จ หรือบันทึกรายการ) รายการที่ทำก่อนมีคอลัมน์นี้จะไม่ขึ้น (2) รอบตรวจ/โน้ตการแก้รายงานใน `cycle_reviews` ที่วันที่ตรงกับวันนี้ กดแถวไปหน้างวดงาน
- ตัวเลข "งานที่ทำวันนี้" รวมทั้งสองประเภท
- เพิ่มเติม (migration v13): `milestones.created_at` ตั้งตอนที่คนเพิ่มรายการเองใน `saveItem` (รายการจากแม่แบบไม่ตั้ง) งานงวดที่ขึ้นใน "งานที่ทำวันนี้" ตอนนี้รวม: รายการที่เพิ่มวันนี้ ("เพิ่มวันนี้"), รายการที่กำหนดวันที่เป็นวันนี้ ("กำหนดวันนี้"), รายการที่แก้วันนี้, รอบตรวจ/โน้ตการแก้รายงานของวันนี้ และโน้ตเตือน/ความรู้ที่เพิ่มวันนี้ (`notes` ส่งเข้า `TodayView`)


## Accounts, login and looking at other people's work

- **One database per person.** `data/auth.db` holds accounts (`users`, `sessions`; passwords are scrypt-hashed, session tokens stored as SHA-256, cookie `tt_session`, 30 days). Each person's work is `data/users/<id>/track-task.db` with images in `data/users/<id>/attachments`. Every one of them is created, migrated and seeded (same 44-line M9 template, categories, projects) the first time it is opened, so queries never need a `user_id` filter and one person's rows cannot leak into another's. `TRACK_TASK_DATA` env var moves the whole data folder (used for tests).
- **First run:** no accounts → `/login` shows "create the admin". That account becomes user 1 and *copies* the old `data/track-task.db` + `data/attachments` into `data/users/1/` (the old files stay as a backup).
- **Request context:** `lib/auth.ts` keeps `{ me, viewing }` in an AsyncLocalStorage. `db` in `lib/db.ts` is still the lazy Proxy but now resolves the handle from that context and throws when there is none. The context must be entered **directly** as the first line of every entry point (`enterPage(await cookies())` in pages, `enter(await cookies(), true)` in actions, `softEnter` in the layout); calling it through an awaited helper does not carry over (`enterWith` only reaches the calling function). A new page/action/route that forgets this throws "ยังไม่ได้เข้าสู่ระบบ" instead of falling back to someone's data.
- **Viewing others (read-only):** cookie `tt_view=<userId>`. While set, `db` is a `readOnly: true` connection to that person's file, so even a missed guard cannot write; actions call `enter(..., true)` which refuses with a Thai message, and the attachment routes do the same. Banner in `components/Shell.tsx`. Everyone who is signed in may view everyone (decided with the user).
- **Accounts are created by an admin** on `/team` (temporary password, `must_change` forces a change at first login; admin can reset passwords and remove accounts - the folder is moved to `data/removed-users/`, not deleted). 5 wrong passwords for a name → 1 minute lock (in memory).
- **Admin-only:** reading folders/git of the server machine (`fetchCommits`, `fetchFolderActivity`, `fetchFileDiff`, `findRepos`, and saving a project's `repoPath`). Today's folder reminder is skipped while viewing someone.
- `middleware.ts` redirects anyone without a `tt_session` cookie to `/login` (APIs get 401); real validation happens in `lib/auth.ts`.
- Sharing with colleagues: the app runs on the VM (`npm run build` then `npm run start`, host `0.0.0.0`, port 8093); others open `http://172.17.80.133:8093`. Allow the port in Windows Firewall. The cookie is not `Secure` (plain http on the LAN); put it behind https if it is ever exposed beyond the LAN. The auth page `/login` is the only public route.

## Profiles

- `users` (data/auth.db) gained `bio`, `emoji`, `avatar_ver`, `avatar_mime` (added on open if missing). The photo is stored as `data/users/<id>/avatar.bin`; `/api/avatar/<id>` serves it to any signed-in user (POST/DELETE only touch the caller's own). The browser crops to a centred 256px square JPEG before upload (server limit 1 MB, PNG/JPEG/WebP sniffed).
- No photo → `components/Avatar.tsx` shows the chosen cute emoji (`lib/avatar.ts`, 12 choices) on a pastel circle picked by id, or the name's first letter.
- Edit on `/team#profile` (name, short status text, emoji, photo). Shown in the sidebar chip, team cards and the "viewing" banner.

## Project folder on the visitor's own computer (when the server is a VM)

- Server-side folder/git reading (`repoPath`) stays admin-only and reads the *server's* disk. For everyone else the Projects page offers "เลือกโฟลเดอร์ในเครื่องฉัน" / "อัปเดตจากโฟลเดอร์ในเครื่อง" (only for projects with no `repoPath`; Chrome/Edge only, `showDirectoryPicker`).
- `lib/local-folder.ts` (browser): keeps the chosen folder handle in IndexedDB (`tt-folders`, key `userId:projectId`; the browser re-asks permission once per browser session), walks it (skips node_modules/.git/.next/dot-dirs/logs, max 30000 files), keeps files whose last-saved local day is in the range, and reads CHANGELOG / HANDOFF-type notes files (<= 600 KB).
- `analyzeUpload` (app/actions.ts) takes `{path, day, time}[]` + the notes text and returns the same `DayActivity` view as the server scan via `uploadActivity` in `lib/folder.ts` (areas, suggestion, dated CHANGELOG/HANDOFF headings with status guesses). `documentedChanges` now takes a `Reader` instead of a directory. Days are computed in the browser's timezone.
- Limits: no git commits and no line-level diffs (the browser has no previous version), no background polling; the "นำเข้ากิจกรรม" dialog is still server-folder only, the day's entries are saved through the existing "บันทึกวันนี้" button.

## Topic detail view

Clicking an existing topic (Today, Topics, Cycles) now opens `components/TopicDetail.tsx` (read-only, same look as `WorkDetail`: coloured header by status, tiles for dept / contact / dates / follow-up (red when due) / cycle + step, question, answer, progress notes, images). "แก้ไข" switches to `TopicDialog`. `TopicPopup` is the wrapper the three pages use; a new topic still opens the form directly.

## Teams

- `data/auth.db` has `teams (id, name unique, emoji)` and `team_members (team_id, user_id)` (created on open; cascade on delete). A person can be in several teams. Only admins create / rename / delete teams and set members (`addTeam`, `editTeam`, `removeTeam`, `saveTeamMembers` in `app/auth-actions.ts`; `listTeams` etc. in `lib/auth.ts`).
- Teams are for grouping only: `/team` shows a filter bar (ทุกคน / each team / ยังไม่มีทีม), team chips on each person's card, and an admin "จัดการทีม" panel (tap a name to add / remove). Viewing rights are unchanged (everyone signed in can view everyone, read-only).

## Kinds of cycle (M9, M81 ...) - migration v14

- The app is no longer fixed to M9. Each person's database has `cycle_kinds (id, name, sort)`; `cycles.kind_id` and `template_items.kind_id` (default 1). Migration v14 creates kind 1 = "M9" and puts everything that existed under it; a fresh database gets the same M9 kind + template.
- Each kind has its own step template (`listTemplate()` returns all kinds' rows with `kindId`; `addTemplateItems` uses the cycle's kind). Settings -> template editor has kind tabs, "+ ประเภทงวดใหม่" (optionally copies the current kind's steps), rename, delete (refused while cycles of that kind exist or when it is the last kind). Actions: `addKind`, `renameKind`, `deleteKind`, `saveTemplate(kindId, items)`, `saveCycle({kindId})`.
- Cycle dialog: kind picker (when more than one kind); with several kinds the auto name becomes "<kind> <month>" (e.g. "M81 พฤศจิกายน 2569"). Cycles page: kind filter tabs + kind chip on each cycle; Today shows one "current cycle" card per kind. Nav/page titles say "งวดงาน".
- The M9-only extras (report notes tab, rounds of checks) are still keyed by item titles (`REPORT_GROUP`, `REVIEW_TOPICS`), so they only appear for lines with those exact titles; other kinds are plain checklists.

## งวดงานนับเป็นงานในภาพรวม
- หน้า บันทึกงาน > ภาพรวม (กราฟรายสัปดาห์ + สัดส่วน 30 วัน) นับงานในหน้างวดงานเป็นหมวด "งวดงาน" (สีฟ้า) ด้วย
- กฎการนับอยู่ที่ `lib/cycle-work.ts` (`cycleWorkDays`): รายการที่เพิ่ม/เปลี่ยนสถานะ/ลงวันที่, รอบตรวจ, โน้ต
- กราฟสัดส่วน 30 วันนับเป็น "จำนวนรายการ" เสมอ ไม่ใช้นาที เพราะส่วนใหญ่ไม่ได้ระบุเวลาที่ใช้

## หน้ารวม (/board) และงานร่วม
- เก็บใน `data/shared.db` แยกจากฐานของแต่ละคน (`lib/shared.ts`, ตาราง `posts`, migration เพิ่มอย่างเดียว) เพราะต้องข้ามผู้ใช้และไม่ผูกกับไฟล์ของใคร
- งานรายวันที่แชร์เป็น *สำเนา* (title/detail/status/category/date) เก็บ `source_log_id` เพื่ออัปเดตซ้ำ/เอาออก; unique (user_id, source_log_id)
- ประเภทโพสต์: `update` (งานที่แชร์), `note`, `notice`; สัปดาห์ = วันจันทร์ (`week`)
- สิทธิ์: ทุกคนที่ล็อกอินอ่านได้; เจ้าของแก้/ลบ/เอาออกของตัวเอง; แอดมินลบและปักหมุดได้ทุกโพสต์; ขณะกำลังดูงานคนอื่นเขียนไม่ได้ (`enter(..., true)`)
- ลบบัญชี → ลบโพสต์ของบัญชีนั้นด้วย (`deletePostsOf`)
- Actions: `app/board-actions.ts` (shareWork, postNote, removePost, pinPost)
- ไฟล์ `README.md` มีขั้นตอนหลัง pull บน VM และ "บันทึกการเปลี่ยนแปลง" ต้องอัปเดตทุกครั้งที่แก้
- ซิงก์อัตโนมัติ: `refresh()` ใน app/actions.ts เรียก `resyncShared` (lib/share-sync.ts) หลังทุกการแก้ไข สำเนาที่ต่างจากต้นฉบับจะถูกอัปเดต; ต้นฉบับถูกลบ = สำเนาคงอยู่
- งานย่อยของงานที่แชร์: เก็บเป็น JSON ในคอลัมน์ `posts.kids` (shared.db v2) ผ่าน `toShared()` ใน lib/share-sync.ts; งานย่อยไม่โผล่ในรายการเลือกแชร์ ไปพร้อมงานหลัก
- ธีมมินิมอล: โทเคนสีใน app/globals.css เป็นเทากลาง (--brand = หมึกดำ/ขาวในโหมดมืด, --brand-on อยู่บน --brand); ไม่มีไล่สี; สีที่เหลือมีความหมายเท่านั้น (ok/bad/amber/info) และสีหมวดงานของผู้ใช้
- แชร์งวดงาน: posts.kind = 'cycle', คอลัมน์ source_cycle_id (shared.db v3), kids = รายการตรวจ (title/status/date/level/dept/result) ผ่าน `cycleToShared()`; `resyncShared` อัปเดตสำเนาทุกครั้งที่แก้งวด; action `shareCycles` ใน app/board-actions.ts

## งวดร่วม (lib/cycle-group.ts)
- แต่ละคนมีสำเนางวดของตัวเองใน DB ของตัวเอง ผูกกันด้วย `cycles.group_key` + `milestones.sync_key` (DB ส่วนตัว v15) และตาราง `cycle_members` ใน shared.db (v4)
- `refresh()` ใน app/actions.ts เรียก `pushAll(me)` หลังทุกการแก้: คัดลอกรายการตรวจของงวดร่วมไปยังสำเนาของสมาชิกคนอื่น (เพิ่ม/ลบ/แก้ ใครใหม่กว่าด้วย updated_at ชนะ; เสมอ = ผู้แก้ชนะ)
- ซิงก์: รายการตรวจ (title, level, date, status, dept, result, note, link, sort) · ไม่ซิงก์: วันที่และโน้ตของตัวงวด, รอบตรวจ, โน้ตเตือน, รูปแนบของรายการ, หัวข้อที่คุย
- เข้าร่วมได้เฉพาะงวดของคนในทีมเดียวกัน (`teammateIds`); `joinCycle` คัดลอกงวด+รายการ (ประเภทงวดที่ยังไม่มีจะถูกสร้างพร้อมแม่แบบ); `leaveCycle` ออกจากกลุ่ม; ลบงวดจะออกจากกลุ่มก่อน; เหลือคนเดียวกลุ่มจะถูกยุบ
- `writeHandle` ใน lib/db.ts ตรวจและ migrate ซ้ำถ้า handle ที่ค้างอยู่เก่ากว่าโค้ด (กัน error `no column` ตอนเซิร์ฟเวอร์ไม่ได้รีสตาร์ต)

## Release verification — 3 Dec 2026

- Personal DB schema v23; shared DB schema v8; migrations run transactionally and reject a schema newer than the code.
- Shared snapshot sync now runs after owner/cycle propagation and reads the correct account database for edits from the central board.
- `npm run verify` checks the main server-action workflows with disposable data; `scripts/check-data-migration.cjs` migrates only a copy of the specified data directory.
- `npm run verify:http` starts a production build on a disposable loopback port and checks page rendering and key HTTP endpoints.
- Server update and restart use `update-server.ps1` and `start-server.ps1`; the checkout is only fast-forwarded after a staged release passes all checks. Actual data is kept at the original absolute TRACK_TASK_DATA location. TRACK_TASK_REPO_ROOT preserves project-folder discovery.
- Build no longer depends on fetching Google Fonts; use locally installed Prompt/IBM Plex Mono with Thai system font fallbacks.

## โน้ต: เมนู "โปรเจกต์เว็บ" (/projects) ยังใช้งานได้ไม่เต็มที่ (4 ธ.ค. 2026)

เมนูนี้ยังอยู่ในช่วงทดลอง (UAT) มีข้อจำกัดดังนี้ งานทั่วไปและหน้ารวมไม่ได้รับผลกระทบ

- **อ่านโฟลเดอร์/git ได้เฉพาะเครื่องที่รันเว็บ และเฉพาะแอดมิน**: การตั้งโฟลเดอร์โปรเจกต์ (`repoPath`) และ "อัปเดตจากโฟลเดอร์ / นำเข้ากิจกรรม" อ่านดิสก์ของเครื่องเซิร์ฟเวอร์ ถ้าเซิร์ฟเวอร์เป็น VM จะไม่เห็นโฟลเดอร์ในเครื่องผู้ใช้ และบน VM ต้องมีโฟลเดอร์โปรเจกต์อยู่จริงที่ path เดียวกัน (path ในเครื่องพัฒนาไม่ติดไปกับ git เพราะอยู่ใน `data/`)
- **ผู้ใช้ทั่วไปใช้ "เลือกโฟลเดอร์ในเครื่องฉัน"**: ใช้ได้เฉพาะ Chrome/Edge (`showDirectoryPicker`) ต้องอนุญาตสิทธิ์ใหม่ทุกครั้งที่เปิดเบราว์เซอร์ ไม่มีข้อมูล git commit และ diff ระดับบรรทัด ไม่ตรวจซ้ำอัตโนมัติ และปุ่ม "นำเข้ากิจกรรม" ยังใช้ได้กับโฟลเดอร์ฝั่งเซิร์ฟเวอร์เท่านั้น
- **วันที่ของไฟล์ไม่แม่นยำ**: โฟลเดอร์ที่ไม่ใช่ git ใช้วันที่แก้ไขไฟล์ล่าสุด (mtime) ไฟล์ที่แก้หลายวันจะไปอยู่วันล่าสุดวันเดียว ไฟล์ที่ถูกลบไม่แสดง และ "ส่วนของเว็บที่แก้" เป็นการเดาจากชื่อโฟลเดอร์
- **ข้อความสรุปต้องตรวจเอง**: ชื่อรายการและสถานะที่ระบบเดามาจาก commit / CHANGELOG / HANDOFF อาจไม่ตรงกับงานจริง ต้องแก้ก่อนกดบันทึก "อัปเดตจากโฟลเดอร์" ปรับสถานะเฉพาะรายการที่ยังเป็น "ยังไม่ยืนยัน" รายการที่บันทึกแล้วไม่ตามการแก้ CHANGELOG ภายหลัง และถ้าแก้หัวข้อ `###` ใน CHANGELOG จะกลายเป็นรายการใหม่
- **ยังเป็นระบบแยกจากงานทั่วไป**: ความคืบหน้าโปรเจกต์เว็บ (`project_id` ไม่ว่าง) ไม่ซิงก์ระหว่างผู้ใช้ ไม่มีหลายเจ้าของ/ความสำคัญ และไม่อยู่ในหน้ารวมแท็บ "ความคืบหน้าทุกคน" (แท็บนั้นแสดงเฉพาะงานทั่วไป)
- **ข้อมูลโปรเจกต์ตั้งในหน้าตั้งค่า**: ชื่อ สี และโฟลเดอร์ ต้องตั้งซ้ำบนแต่ละเครื่อง ถ้าไม่ได้คัดลอก `data/` ไปด้วย
