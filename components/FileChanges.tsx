"use client";

import { useState } from "react";
import { fetchFileDiff } from "@/app/actions";
import type { FileChange } from "@/lib/folder";
import { toastError } from "./ui";

const STATUS: Record<string, [string, string]> = {
  M: ["แก้ไข", "bg-info-soft text-info"],
  A: ["เพิ่ม", "bg-ok-soft text-ok"],
  "?": ["ไฟล์ใหม่", "bg-ok-soft text-ok"],
  C: ["commit", "bg-accent-soft text-accent"],
  T: ["แก้ก่อน commit", "bg-sunk text-muted"],
};
/** Files that can still show a diff against the last commit. */
export const hasLiveDiff = (status?: string) => status === "M" || status === "A" || status === "?";

/** "+12 −3" for a file, or nothing when the count is unknown (binary / very large file). */
export function LinesChanged({ f }: { f: Pick<FileChange, "added" | "deleted"> }) {
  if (f.added == null) return null;
  return (
    <span className="font-mono text-xs whitespace-nowrap">
      <span className="text-ok">+{f.added}</span> <span className="text-bad">−{f.deleted ?? 0}</span>
    </span>
  );
}

/** Where in the file the edits are: the function / class / section names git found. */
export function WhereChips({ where }: { where?: string[] }) {
  if (!where?.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {where.map((w) => <span key={w} className="chip !font-mono !text-[.7rem]" title={w}>{w.length > 46 ? w.slice(0, 46) + "…" : w}</span>)}
    </span>
  );
}

/** The changed lines of one file, loaded when asked for. */
export function DiffPeek({ projectId, path, status }: { projectId: number; path: string; status?: string }) {
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    if (text != null) return setText(null);
    setBusy(true);
    try {
      setText(await fetchFileDiff(projectId, path, status ?? "M"));
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" className="text-xs text-accent hover:underline" onClick={toggle} disabled={busy}>{busy ? "กำลังโหลด…" : text != null ? "ซ่อน" : "ดูที่แก้"}</button>
      {text != null && (
        <pre className="mt-1 max-h-72 w-full overflow-auto rounded-xl border border-line bg-surface-2 p-2.5 text-[.72rem] leading-snug whitespace-pre-wrap break-all">
          {text.split("\n").map((l, i) => (
            <span key={i} className={`block ${l.startsWith("+") && !l.startsWith("+++") ? "bg-ok-soft text-ok" : l.startsWith("-") && !l.startsWith("---") ? "bg-bad-soft text-bad" : l.startsWith("@@") ? "text-info" : "text-muted"}`}>{l || " "}</span>
          ))}
        </pre>
      )}
    </>
  );
}

/** One line per changed file: how it changed, its path, lines moved, where in the file, and (with a project) the diff itself. */
export function FileChangeList({ files, withTime = false, projectId }: { files: FileChange[]; withTime?: boolean; projectId?: number }) {
  return (
    <ul className="mt-2 space-y-2">
      {files.map((f) => {
        const [label, cls] = STATUS[f.status ?? ""] ?? [null, ""];
        return (
          <li key={f.path} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            {label && <span className={`rounded-md px-1.5 py-px text-[.7rem] font-semibold ${cls}`}>{label}</span>}
            {withTime && <span className="font-mono text-xs opacity-70">{new Date(f.time).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}</span>}
            <span className="min-w-0 flex-1 font-mono break-all">{f.path}</span>
            <LinesChanged f={f} />
            {projectId && hasLiveDiff(f.status) && <DiffPeek projectId={projectId} path={f.path} status={f.status} />}
            <div className="w-full"><WhereChips where={f.where} /></div>
          </li>
        );
      })}
    </ul>
  );
}

/** Commits made that day, with their messages. */
export function CommitList({ commits }: { commits: { short: string; subject: string }[] }) {
  if (!commits.length) return null;
  return (
    <ul className="mt-2 space-y-1">
      {commits.map((c) => (
        <li key={c.short} className="flex items-baseline gap-2">
          <span className="ref">{c.short}</span>
          <span className="min-w-0 flex-1 break-words">{c.subject}</span>
        </li>
      ))}
    </ul>
  );
}
