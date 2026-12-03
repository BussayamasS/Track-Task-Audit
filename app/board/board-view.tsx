"use client";

import { Check, ChevronLeft, ChevronRight, Flag, Flame, FolderKanban, Layers, Pencil, Pin, PinOff, Share2, StickyNote, Trash2, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { pinPost, removePost, shareCycles, shareWork } from "@/app/board-actions";
import { Avatar } from "@/components/Avatar";
import { Tile } from "@/components/WorkDetail";
import { BoardHeader } from "./board-tabs";
import { NoteBody, NoteEditor, noteImageUrl, type NoteDraft, type NoteTeam } from "./note-editor";
import { Empty, Field, Modal, Pill, toast, toastError } from "@/components/ui";
import { addDays, fmtLong, fmtShort, monday, today } from "@/lib/dates";
import type { Post } from "@/lib/shared";
import { ITEM_STATUS, LOG_STATUS, PRIORITY } from "@/lib/types";

type Person = { id: number; name: string; emoji: string; avatarVer: number };
type Mine = { id: number; title: string; date: string; status: string; category: string; shared: boolean };
type MyCycle = { id: number; label: string; kind: string; done: number; total: number; shared: boolean };

const NOTE_TONES = ["peach", "lavender", "mint", "yellow", "rose", "blue"];
const ITEM_DOT: Record<string, string> = { done: "var(--ok)", wip: "var(--info)", waiting: "var(--amber)" };
const STATUS_DOT: Record<string, string> = { done: "var(--ok)", wip: "var(--amber)", blocked: "var(--bad)", paused: "var(--bad)", asking: "var(--info)" };

const when = (ms: number) => new Date(ms).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

type TeamLite = NoteTeam;

export function BoardView({ me, canWrite, people, posts, teams, mine, myCycles }: { me: { id: number; isAdmin: boolean }; canWrite: boolean; people: Person[]; posts: Post[]; teams: TeamLite[]; mine: Mine[]; myCycles: MyCycle[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<unknown>, ok?: string, after?: () => void) =>
    start(async () => {
      try {
        await fn();
        if (ok) toast(ok);
        after?.();
        router.refresh();
      } catch (e) {
        toastError(e);
      }
    });
  const who = (id: number): Person => people.find((p) => p.id === id) ?? { id, name: "ผู้ใช้ที่ถูกลบ", emoji: "", avatarVer: 0 };

  const [week, setWeek] = useState(monday(today()));
  const thisWeek = monday(today());
  const weekPosts = posts.filter((p) => p.kind === "update" && p.week === week);
  const byPerson = useMemo(() => {
    const m = new Map<number, Post[]>();
    for (const p of weekPosts) m.set(p.userId, [...(m.get(p.userId) ?? []), p]);
    for (const list of m.values()) list.sort((a, b) => a.date.localeCompare(b.date));
    return [...m.entries()].sort((a, b) => (a[0] === me.id ? -1 : b[0] === me.id ? 1 : who(a[0]).name.localeCompare(who(b[0]).name, "th")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekPosts.length, week, posts]);
  const [noteFilter, setNoteFilter] = useState<"all" | number>("all");
  const [taggedOnly, setTaggedOnly] = useState(false);
  const allNotes = posts.filter((p) => p.kind === "note" || p.kind === "notice");
  const notes = allNotes.filter((p) => (noteFilter === "all" || p.teamId === noteFilter) && (!taggedOnly || p.mentions.includes(me.id)));
  const teamName = (id: number | null) => { const t = teams.find((x) => x.id === id); return t ? `${t.emoji} ${t.name}`.trim() : "ทีม"; };
  const hasTeamNotes = allNotes.some((p) => p.teamId != null);
  const cyclePosts = posts.filter((p) => p.kind === "cycle");
  const [openCycle, setOpenCycle] = useState<Post | null>(null); // the shared cycle whose checklist is shown
  const [cChecked, setCChecked] = useState<Set<number>>(new Set());

  const [open, setOpen] = useState<Post | null>(null); // the shared work whose details are shown
  const [share, setShare] = useState(false);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [note, setNote] = useState<NoteDraft | null>(null);
  const openShare = () => {
    setChecked(new Set(mine.filter((m) => m.shared).map((m) => m.id)));
    setCChecked(new Set(myCycles.filter((c) => c.shared).map((c) => c.id)));
    setShare(true);
  };
  const toggleCycle = (id: number) => setCChecked((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggle = (id: number) => setChecked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const dates = [...new Set(mine.map((m) => m.date))].sort((a, b) => b.localeCompare(a));
  const mayChange = (p: Post) => p.userId === me.id || me.isAdmin;

  const total = weekPosts.length;
  const doneN = weekPosts.filter((p) => p.status === "done").length;

  return (
    <>
      <BoardHeader
        active="board"
        actions={canWrite ? (
          <>
            <button type="button" className="btn" onClick={() => setNote({ title: "", body: "", pinned: false, teamId: typeof noteFilter === "number" ? noteFilter : null, mentions: [], images: [] })}><StickyNote size={16} /> เขียนโน้ต</button>
            <button type="button" className="btn btn-primary" onClick={openShare}><Share2 size={16} /> แชร์งานของฉัน</button>
          </>
        ) : undefined}
      />
      {!canWrite && <p className="mb-4 rounded-xl bg-amber-soft px-3 py-2 text-sm">กำลังดูงานของคนอื่นอยู่ กลับไปที่งานของคุณก่อนจึงจะแชร์หรือเขียนโน้ตได้</p>}

      <section className="mb-8" aria-label="โน้ต">
        <h2 className="mb-3 flex flex-wrap items-center gap-2 text-lg font-bold text-ink">โน้ต <span className="rounded-full bg-sunk px-2 py-0.5 text-xs font-semibold text-muted">{notes.length}</span></h2>
        {(teams.length > 0 || hasTeamNotes) && (
          <div className="seg mb-3 flex-wrap" role="tablist" aria-label="กรองโน้ต">
            {([["all", "ทั้งหมด"], ...teams.map((t) => [t.id, `${t.emoji} ${t.name}`.trim()] as [number, string])] as [("all" | number), string][]).map(([k, label]) => (
              <button key={String(k)} type="button" role="tab" aria-pressed={noteFilter === k} aria-selected={noteFilter === k} onClick={() => setNoteFilter(k)}>{label}</button>
            ))}
          </div>
        )}
        <button type="button" className={`btn btn-sm mb-3 ${taggedOnly ? "btn-primary" : ""}`} aria-pressed={taggedOnly} onClick={() => setTaggedOnly(!taggedOnly)}> @ แท็กฉัน ({allNotes.filter(p => p.mentions.includes(me.id)).length})</button>
        {notes.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-line-2 px-6 py-8 text-center text-sm text-muted"><div className="mx-auto mb-3 grid size-12 rotate-[-6deg] place-items-center rounded-xl border border-accent-soft bg-accent-soft text-ink shadow-sm" aria-hidden="true"><StickyNote size={24} strokeWidth={1.6} /></div>ยังไม่มีโน้ต{canWrite ? " กด “เขียนโน้ต” เพื่อบอกให้ทุกคนรู้" : ""}</div>
        ) : (
          <div className="columns-1 gap-5 pt-3 sm:columns-2 xl:columns-3">
            {notes.map((p) => {
              const a = who(p.userId);
              const tone = NOTE_TONES[p.id % NOTE_TONES.length];
              return (
                <article
                  key={p.id}
                  className="board-note relative mb-6 break-inside-avoid px-5 pt-7 pb-4 text-ink"
                  data-tone={tone}
                >
                  <span className="board-note-tape" aria-hidden="true" />
                  {p.pinned && <span className="board-note-pin absolute -top-2.5 right-4 grid size-7 place-items-center rounded-full shadow" title="ปักหมุด" style={{ background: "var(--brand)", color: "var(--brand-on)" }}><Pin size={13} aria-label="ปักหมุด" /></span>}
                  <h3 className="pr-3 text-[1.1rem] leading-snug font-bold break-words">{p.title}</h3>
                  {p.body && <NoteBody body={p.body} />}
                  {p.images.length > 0 && <div className="mt-3 grid grid-cols-2 gap-2">
                    {p.images.map(img => <a key={img.id} href={noteImageUrl(img.id)} target="_blank" rel="noopener noreferrer" className={p.images.length === 1 ? "col-span-2" : ""}><img src={noteImageUrl(img.id)} alt={img.filename} loading="lazy" className="max-h-52 w-full rounded-xl border border-line object-contain bg-surface" /></a>)}
                  </div>}
                  {p.mentions.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{p.mentions.map(id => {
                    const person = people.find(person => person.id === id);
                    return person && <span key={id} className={`inline-flex items-center gap-1 rounded-full border border-line px-2 py-1 text-xs font-medium ${id === me.id ? "bg-accent-soft text-ink" : "bg-surface text-text"}`}><Avatar user={person} size={18} /> @{person.name}</span>;
                  })}</div>}
                  <div className="board-note-footer mt-4 flex flex-wrap items-center gap-2 border-t pt-3 text-xs text-muted">
                    <Avatar user={a} size={22} /> <span className="truncate font-medium text-text">{a.name}</span>
                    {p.teamId != null && <span className="chip shrink-0" title="เห็นเฉพาะคนในทีมนี้">{teamName(p.teamId)}</span>}
                    <span className="ml-auto shrink-0">{when(p.updatedAt)}</span>
                  </div>
                  {canWrite && mayChange(p) && (
                    <div className="board-note-actions mt-2 flex flex-wrap gap-1">
                      <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => run(() => pinPost(p.id, !p.pinned))}>{p.pinned ? <PinOff size={14} /> : <Pin size={14} />} {p.pinned ? "เลิกปักหมุด" : "ปักหมุด"}</button>
                      {p.userId === me.id && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNote({ id: p.id, title: p.title, body: p.body, pinned: p.pinned, teamId: p.teamId, mentions: p.mentions, images: p.images })}><Pencil size={14} /> แก้</button>}
                      <button type="button" className="btn btn-ghost btn-sm ml-auto" disabled={pending} onClick={() => { if (window.confirm("ลบโน้ตนี้?")) run(() => removePost(p.id), "ลบแล้ว"); }}><Trash2 size={14} /> ลบ</button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section aria-label="งานประจำสัปดาห์">
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="text-lg font-bold text-ink">งานที่แชร์</h2>
          <div className="flex items-center gap-1 rounded-full bg-sunk p-1">
            <button type="button" className="btn btn-ghost btn-sm !rounded-full !px-2" onClick={() => setWeek(addDays(week, -7))} aria-label="สัปดาห์ก่อน"><ChevronLeft size={16} /></button>
            <span className="min-w-36 px-1 text-center text-sm font-semibold text-ink">{fmtShort(week)} – {fmtShort(addDays(week, 6))}</span>
            <button type="button" className="btn btn-ghost btn-sm !rounded-full !px-2" onClick={() => setWeek(addDays(week, 7))} disabled={week >= thisWeek} aria-label="สัปดาห์ถัดไป"><ChevronRight size={16} /></button>
          </div>
          {week !== thisWeek && <button type="button" className="btn btn-sm" onClick={() => setWeek(thisWeek)}>กลับสัปดาห์นี้</button>}
          <span className="text-sm text-muted">{byPerson.length} คน · {total} รายการ · เสร็จ {doneN}</span>
        </div>
        {byPerson.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-line-2 px-6 py-10 text-center text-sm text-muted">{canWrite ? "ยังไม่มีใครแชร์งานในสัปดาห์นี้ กด “แชร์งานของฉัน” เพื่อเป็นคนแรก" : "ยังไม่มีใครแชร์งานในสัปดาห์นี้"}</div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {byPerson.map(([uid, list]) => {
              const a = who(uid);
              const done = list.filter((p) => p.status === "done").length;
              return (
                <article key={uid} className="glass rounded-3xl p-5" style={{ boxShadow: "var(--shadow-card)" }}>
                  <div className="flex items-center gap-3">
                    <Avatar user={a} size={44} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold text-ink">{a.name}{uid === me.id && <span className="ml-1.5 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent">คุณ</span>}</div>
                      <div className="text-xs text-muted">เสร็จ {done} จาก {list.length} รายการ</div>
                    </div>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-sunk" aria-hidden="true">
                    <div className="h-full rounded-full bg-ok" style={{ width: `${(done / list.length) * 100}%` }} />
                  </div>
                  <ul className="mt-3 flex flex-col">
                    {list.map((p) => (
                      <li key={p.id} className="border-t border-line first:border-t-0">
                        <button type="button" className="flex w-full items-start gap-3 rounded-xl px-1.5 py-2.5 text-left transition-colors hover:bg-surface-2" onClick={() => setOpen(p)}>
                          <i className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: STATUS_DOT[p.status] ?? "var(--faint)" }} title={LOG_STATUS[p.status as keyof typeof LOG_STATUS]?.[0] ?? p.status} />
                          <span className="min-w-0 flex-1">
                            <span className={"block font-medium break-words " + (p.status === "done" ? "text-muted" : "text-ink")}>{p.title}</span>
                            <span className="mt-0.5 block text-xs text-muted">
                              {p.category || "ไม่ระบุหมวด"}{p.kids.length > 0 ? ` · งานย่อย ${p.kids.filter((k) => k.status === "done").length}/${p.kids.length}` : ""}
                            </span>
                          </span>
                          <span className="shrink-0 pt-0.5 text-xs text-muted">{fmtShort(p.date)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {cyclePosts.length > 0 && (
        <section className="mt-8" aria-label="งวดงานที่แชร์">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-ink">งวดงาน <span className="rounded-full bg-sunk px-2 py-0.5 text-xs font-semibold text-muted">{cyclePosts.length}</span></h2>
          <div className="grid gap-5 lg:grid-cols-2">
            {cyclePosts.map((p) => {
              const a = who(p.userId);
              const done = p.kids.filter((k) => k.status === "done").length;
              return (
                <button key={p.id} type="button" onClick={() => setOpenCycle(p)} className="glass rounded-3xl p-5 text-left transition-colors hover:border-line-2" style={{ boxShadow: "var(--shadow-card)" }}>
                  <div className="flex items-center gap-3">
                    <Avatar user={a} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold text-ink">{p.title}</div>
                      <div className="truncate text-xs text-muted">{a.name}{p.userId === me.id ? " (คุณ)" : ""}{p.category ? ` · ${p.category}` : ""}</div>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-ink">{done}/{p.kids.length}</span>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-sunk" aria-hidden="true">
                    <div className="h-full rounded-full bg-ok" style={{ width: p.kids.length ? `${(done / p.kids.length) * 100}%` : 0 }} />
                  </div>
                  <div className="mt-2 text-xs text-accent">ดูรายการทั้งหมด</div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {openCycle && (
        <Modal title="งวดงาน" onClose={() => setOpenCycle(null)} wide>
          <div className="flex flex-col gap-4 px-5 py-5">
            <div className="rounded-3xl border border-line bg-surface-2 px-5 py-4">
              <h3 className="text-xl leading-snug font-bold break-words">{openCycle.title}</h3>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
                <Avatar user={who(openCycle.userId)} size={22} /> {who(openCycle.userId).name}
                {openCycle.category && <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-semibold text-text">{openCycle.category}</span>}
                <span>เสร็จ {openCycle.kids.filter((k) => k.status === "done").length} จาก {openCycle.kids.length} รายการ</span>
              </div>
            </div>
            <ul className="flex max-h-[55vh] flex-col overflow-y-auto pr-1">
              {openCycle.kids.map((k, i) => (
                <li key={i} className="flex items-start gap-3 border-t border-line py-2 first:border-t-0" style={{ paddingLeft: (k.level ?? 0) * 18 }}>
                  <i className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: ITEM_DOT[k.status] ?? "var(--faint)" }} title={ITEM_STATUS[k.status as keyof typeof ITEM_STATUS]?.[0] ?? k.status} />
                  <span className="min-w-0 flex-1">
                    <span className={"block break-words " + (k.status === "done" ? "text-muted" : "text-ink") + ((k.level ?? 0) === 0 ? " font-medium" : "")}>{k.title}</span>
                    {(k.dept || k.result) && <span className="mt-0.5 block text-xs text-muted break-words">{[k.dept, k.result].filter(Boolean).join(" · ")}</span>}
                  </span>
                  <span className="shrink-0 pt-0.5 text-xs text-muted">{k.date ? fmtShort(k.date) : ""}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <span className="text-xs text-muted">อัปเดตล่าสุด {when(openCycle.updatedAt)}</span>
              <div className="flex gap-2">
                {canWrite && mayChange(openCycle) && <button type="button" className="btn" disabled={pending} onClick={() => run(() => removePost(openCycle.id), "เลิกแชร์แล้ว (งวดงานของคุณยังอยู่)", () => setOpenCycle(null))}><Share2 size={14} /> เลิกแชร์</button>}
                <button type="button" className="btn btn-primary" onClick={() => setOpenCycle(null)}>ปิด</button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {open && (
        <Modal title="รายละเอียดงาน" onClose={() => setOpen(null)}>
          <div className="flex flex-col gap-4 px-5 py-5">
            <div className="rounded-3xl border border-line bg-surface-2 px-5 py-4">
              <div className="mb-2.5 flex flex-wrap items-center gap-2">
                {open.category && <span className="inline-flex items-center rounded-full bg-surface px-3 py-1 text-sm font-semibold">{open.category}</span>}
                <Pill map={LOG_STATUS} value={open.status} />
                {PRIORITY[open.extra.priority ?? ""] && <span className="rounded-full px-3 py-1 text-sm font-bold text-[#111]" style={{ background: PRIORITY[open.extra.priority ?? ""][1] }}>{PRIORITY[open.extra.priority ?? ""][0]}</span>}
              </div>
              <h3 className="text-xl leading-snug font-bold break-words">{open.title}</h3>
              <div className="mt-2 flex items-center gap-2 text-sm text-muted">
                <Avatar user={who(open.userId)} size={22} /> {who(open.userId).name} · {fmtShort(open.date)}
              </div>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Tile icon={<Layers size={18} />} label="หมวด" tint="var(--amber)">{open.category || <span className="font-normal text-muted">ไม่ระบุ</span>}</Tile>
              <Tile icon={<FolderKanban size={18} />} label="Project" tint="var(--info)">{open.extra.project || <span className="font-normal text-muted">ไม่ระบุ</span>}</Tile>
              <Tile icon={<Users size={18} />} label="เจ้าของ" tint="var(--brand)">{open.extra.owners || <span className="font-normal text-muted">ไม่ระบุ</span>}</Tile>
              <Tile icon={<Flame size={18} />} label="ความสำคัญ" tint={PRIORITY[open.extra.priority ?? ""]?.[1] ?? "var(--faint)"}>{PRIORITY[open.extra.priority ?? ""]?.[0] ?? <span className="font-normal text-muted">ไม่ระบุ</span>}</Tile>
              <Tile icon={<Flag size={18} />} label="Target date" tint="var(--amber)">{open.extra.targetDate ? fmtLong(open.extra.targetDate) : <span className="font-normal text-muted">ไม่ระบุ</span>}</Tile>
              <Tile icon={<Check size={18} />} label="Date done" tint="var(--ok)">{open.extra.doneDate ? fmtLong(open.extra.doneDate) : <span className="font-normal text-muted">ยังไม่เสร็จ</span>}</Tile>
            </div>
            <div className="rounded-2xl border border-dashed border-line-2 px-4 py-3">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted"><StickyNote size={14} /> รายละเอียด</div>
              {open.body ? <p className="text-[.95rem] leading-relaxed whitespace-pre-wrap break-words">{open.body}</p> : <p className="text-sm text-muted">เจ้าของงานยังไม่ได้ใส่รายละเอียด</p>}
            </div>
            <div className="rounded-2xl border border-line px-4 py-3">
              <div className="mb-1.5 text-xs font-semibold text-muted">ความคืบหน้า ({open.extra.updates?.length ?? 0})</div>
              {open.extra.updates?.length ? (
                <ul className="flex flex-col gap-2">
                  {open.extra.updates.map((u, i) => (
                    <li key={i} className="flex gap-3 text-sm"><span className="shrink-0 font-mono font-semibold text-ink">{fmtShort(u.at)}</span><span className="min-w-0 break-words whitespace-pre-wrap text-ink">{u.text}</span></li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted">ยังไม่มีความคืบหน้า</p>}
            </div>
            {open.kids.length > 0 && (
              <div className="rounded-2xl border border-line px-4 py-3">
                <div className="mb-1.5 text-xs font-semibold text-muted">งานย่อย ({open.kids.filter((k) => k.status === "done").length}/{open.kids.length} เสร็จ)</div>
                <ul className="flex flex-col gap-1.5">
                  {open.kids.map((k, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm">
                      <Pill map={LOG_STATUS} value={k.status} />
                      <span className="min-w-0 flex-1 break-words">{k.title}</span>
                      <span className="shrink-0 text-xs text-muted">{fmtShort(k.date)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <span className="text-xs text-muted">อัปเดตล่าสุด {when(open.updatedAt)}</span>
              <div className="flex gap-2">
                {canWrite && mayChange(open) && <button type="button" className="btn" disabled={pending} onClick={() => run(() => removePost(open.id), "เลิกแชร์แล้ว (งานในบันทึกของคุณยังอยู่)", () => setOpen(null))}><Share2 size={14} /> เลิกแชร์</button>}
                <button type="button" className="btn btn-primary" onClick={() => setOpen(null)}>ปิด</button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {share && (
        <Modal title="เลือกงานที่จะแชร์ไปหน้ารวม" onClose={() => setShare(false)}>
          <div className="flex flex-col gap-3 px-5 py-5">
            <p className="text-sm text-muted">แสดงงานของคุณ 4 สัปดาห์ล่าสุด ติ๊กงานที่อยากให้ทุกคนเห็น เอาติ๊กออกเพื่อเอางานนั้นออกจากหน้ารวม แก้งานในบันทึกงานทีหลังแล้วหน้ารวมจะอัปเดตตามเอง</p>
            {myCycles.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-semibold text-muted">งวดงาน (แชร์ทั้งรายการตรวจ อัปเดตตามเอง)</div>
                <div className="flex max-h-40 flex-col gap-1 overflow-y-auto pr-1">
                  {myCycles.map((c) => (
                    <label key={c.id} className="flex cursor-pointer items-start gap-2 rounded-xl border border-line bg-surface-2/60 px-3 py-2">
                      <input type="checkbox" className="mt-1" checked={cChecked.has(c.id)} onChange={() => toggleCycle(c.id)} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium break-words">{c.label}</span>
                        <span className="text-xs text-muted">{c.kind ? c.kind + " · " : ""}เสร็จ {c.done}/{c.total}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            {mine.length === 0 ? (
              <Empty title="ยังไม่มีบันทึกงานใน 4 สัปดาห์ล่าสุด" />
            ) : (
              <div className="flex max-h-[55vh] flex-col gap-3 overflow-y-auto pr-1">
                {dates.map((d) => (
                  <div key={d}>
                    <div className="mb-1 text-xs font-semibold text-muted">{fmtShort(d)}</div>
                    <div className="flex flex-col gap-1">
                      {mine.filter((m) => m.date === d).map((m) => (
                        <label key={m.id} className="flex cursor-pointer items-start gap-2 rounded-xl border border-line bg-surface-2/60 px-3 py-2">
                          <input type="checkbox" className="mt-1" checked={checked.has(m.id)} onChange={() => toggle(m.id)} />
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium break-words">{m.title}</span>
                            <span className="text-xs text-muted">{m.category || "ไม่ระบุหมวด"} · {LOG_STATUS[m.status as keyof typeof LOG_STATUS]?.[0] ?? m.status}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <button type="button" className="btn" onClick={() => setShare(false)}>ยกเลิก</button>
              <button type="button" className="btn btn-primary" disabled={pending || (mine.length === 0 && myCycles.length === 0)} onClick={() => run(async () => { await shareWork(mine.map((m) => m.id), [...checked]); await shareCycles(myCycles.map((c) => c.id), [...cChecked]); }, "อัปเดตหน้ารวมแล้ว", () => setShare(false))}>บันทึก</button>
            </div>
          </div>
        </Modal>
      )}

      {note && <NoteEditor initial={note} people={people} teams={teams} me={me.id} pending={pending} onClose={() => setNote(null)} onSave={form => run(async () => {
        const response = await fetch("/api/board-notes", { method: "POST", body: form });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Unable to save note");
      }, "บันทึกโน้ตแล้ว", () => setNote(null))} />}
    </>
  );
}
