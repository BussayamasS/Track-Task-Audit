"use client";

import { MessageCircle, Pencil, Send, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveComment, removeComment } from "@/app/board-actions";
import { MentionInput } from "@/components/MentionInput";
import { Avatar } from "@/components/Avatar";
import { toastError } from "@/components/ui";
import type { Post } from "@/lib/shared";
import { NoteBody, type NotePerson } from "./note-editor";

export function NoteComments({ post, me, people, mentionPeople, canWrite, initialExpanded = false }: { post: Post; me: { id: number; isAdmin: boolean }; people: NotePerson[]; mentionPeople: NotePerson[]; canWrite: boolean; initialExpanded?: boolean }) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(initialExpanded);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<number | undefined>();
  const [pending, start] = useTransition();
  const reset = () => { setEditing(undefined); setDraft(""); };
  const send = () => start(async () => {
    try {
      await saveComment(post.id, draft, editing);
      reset();
      router.refresh();
    } catch (error) { toastError(error); }
  });
  const remove = (id: number) => {
    if (!window.confirm("ลบความคิดเห็นนี้?")) return;
    start(async () => {
      try {
        await removeComment(post.id, id);
        if (editing === id) reset();
        router.refresh();
      } catch (error) { toastError(error); }
    });
  };
  return <div className="mt-3 border-t border-line pt-2">
    <button type="button" className="btn btn-ghost btn-sm w-full !justify-start" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><MessageCircle size={16} /> ความคิดเห็น <span className="ml-auto rounded-full bg-surface px-2 py-0.5 text-xs font-semibold text-ink">{post.comments.length}</span></button>
    {expanded && <div className="mt-2 flex flex-col gap-3">
      {post.comments.length === 0 && <p className="text-xs text-muted">ยังไม่มีความคิดเห็น</p>}
      {post.comments.map(comment => {
        const author = people.find(p => p.id === comment.userId) ?? { id: comment.userId, name: "สมาชิก", emoji: "", avatarVer: 0 };
        return <div key={comment.id} className="flex items-start gap-2">
          <Avatar user={author} size={26} />
          <div className="min-w-0 flex-1 rounded-xl bg-surface px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs"><span className="font-semibold text-ink">{author.name}</span><span className="text-muted">{new Date(comment.createdAt).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{comment.updatedAt !== comment.createdAt && " · แก้ไขแล้ว"}</span></div>
            <NoteBody body={comment.body} />
            {canWrite && (comment.userId === me.id || me.isAdmin) && <div className="mt-1 flex gap-2 text-muted">
              {comment.userId === me.id && <button type="button" disabled={pending} className="btn btn-ghost btn-sm" onClick={() => { setEditing(comment.id); setDraft(comment.body); }}><Pencil size={12} /> แก้ไข</button>}
              <button type="button" disabled={pending} className="btn btn-ghost btn-sm" onClick={() => remove(comment.id)}><Trash2 size={12} /> ลบ</button>
            </div>}
          </div>
        </div>;
      })}
      {canWrite && <form className="flex flex-col gap-2" onSubmit={e => { e.preventDefault(); if (draft.trim() && !pending) send(); }}>
        <MentionInput people={mentionPeople} className="input bg-surface" rows={2} maxLength={2000} value={draft} disabled={pending} onValueChange={setDraft} aria-label="ความคิดเห็น" placeholder={editing !== undefined ? "แก้ไขความคิดเห็น..." : "เขียนความคิดเห็น..."} />
        <div className="flex justify-end gap-2">
          {editing !== undefined && <button type="button" className="btn btn-sm" onClick={reset} disabled={pending}>ยกเลิก</button>}
          <button type="submit" className="btn btn-primary btn-sm" disabled={pending || !draft.trim()}><Send size={14} /> {editing !== undefined ? "บันทึก" : "ส่ง"}</button>
        </div>
      </form>}
    </div>}
  </div>;
}
