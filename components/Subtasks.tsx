"use client";

import { celebratePet } from "@/components/PetCompanion";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { addSubtask, setLogStatus } from "@/app/actions";
import { fmtShort, today } from "@/lib/dates";
import type { Log } from "@/lib/types";
import { fmtMinutes } from "./items";
import { toastError } from "./ui";

export const subtaskStats = (kids: Log[]) => ({ done: kids.filter((k) => k.status === "done").length, total: kids.length });

/**
 * The subtasks of a big task: a tickable checklist with a progress bar and a one-line "add subtask" box.
 * A task with no subtasks yet only shows the small "+ งานย่อย" button, so any task can grow into a big one.
 */
export function Subtasks({ parent, kids, onOpen }: { parent: Log; kids: Log[]; onOpen: (l: Log) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [showAll, setShowAll] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const t = today();

  const { done, total } = subtaskStats(kids);
  const sorted = [...kids].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  // a long list hides what is already finished, except what was finished today
  const long = sorted.length > 6 && !showAll;
  const visible = long ? sorted.filter((k) => k.status !== "done" || k.date === t) : sorted;

  const toggle = (k: Log) =>
    start(async () => {
      try {
        await setLogStatus(k.id, k.status === "done" ? "wip" : "done");
        if (k.status !== "done") celebratePet();
        router.refresh();
      } catch (e) {
        toastError(e);
      }
    });
  const add = () => {
    const v = title.trim();
    if (!v || pending) return;
    start(async () => {
      try {
        await addSubtask(parent.id, v);
        setTitle("");
        router.refresh();
        input.current?.focus(); // keep going: the next subtask can be typed straight away
      } catch (e) {
        toastError(e);
      }
    });
  };

  return (
    <div className={kids.length || adding ? "mt-1 mb-2 ml-5 border-l-2 border-line-2 pl-3" : "ml-3 -mt-1 mb-1"}>
      {total > 0 && (
        <div className="mb-1.5 flex items-center gap-2 text-xs text-muted">
          <span className="font-semibold">งานย่อย {done}/{total}</span>
          <span className="h-1.5 w-24 overflow-hidden rounded-full bg-sunk"><i className="block h-full bg-ok" style={{ width: `${Math.round((done / total) * 100)}%` }} /></span>
          {done === total && <span className="pill pill-ok">ครบแล้ว</span>}
        </div>
      )}
      {visible.length > 0 && (
        <ul className="space-y-0.5">
          {visible.map((k) => (
            <li key={k.id} className="group flex items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-accent-wash">
              <input type="checkbox" className="mt-1.5 size-4 shrink-0 cursor-pointer" checked={k.status === "done"} onChange={() => toggle(k)} disabled={pending} aria-label={"เสร็จแล้ว: " + k.title} />
              <button type="button" onClick={() => onOpen(k)} className="min-w-0 flex-1 text-left">
                <span className={`break-words ${k.status === "done" ? "text-muted line-through decoration-1" : ""}`}>{k.title}</span>
                {k.status === "blocked" && <span className="ml-2 pill pill-bad">ติดปัญหา</span>}
              </button>
              <span className="mt-0.5 flex shrink-0 items-center gap-2 font-mono text-xs text-muted">
                {k.minutes ? fmtMinutes(k.minutes) : null}
                {k.date !== t && fmtShort(k.date)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {long && (
        <button type="button" className="mt-1 ml-1.5 text-xs text-accent hover:underline" onClick={() => setShowAll(true)}>
          แสดงที่เสร็จแล้วอีก {sorted.length - visible.length} รายการ
        </button>
      )}
      {adding ? (
        <div className="mt-1 flex items-center gap-1.5">
          <input
            ref={input} autoFocus className="input !py-1.5" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="พิมพ์งานย่อยแล้วกด Enter"
            aria-label={"งานย่อยของ " + parent.title} readOnly={pending}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); add(); }
              if (e.key === "Escape") { e.stopPropagation(); setAdding(false); setTitle(""); }
            }}
          />
          <button type="button" className="btn btn-sm" onClick={add} disabled={pending || !title.trim()}>เพิ่ม</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAdding(false); setTitle(""); }}>เสร็จ</button>
        </div>
      ) : (
        <button type="button" className="mt-0.5 inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs text-muted hover:bg-sunk hover:text-ink" onClick={() => setAdding(true)}>
          <Plus size={13} /> งานย่อย
        </button>
      )}
    </div>
  );
}
