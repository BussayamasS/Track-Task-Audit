"use client";

import { createContext, useContext, useId, useRef, useState, type ReactNode, type TextareaHTMLAttributes } from "react";
import { Avatar } from "./Avatar";
import { namedOwner } from "@/lib/work-options";
import { mentionParts, type MentionAccount } from "@/lib/mentions";

export type MentionPerson = MentionAccount & { emoji: string; avatarVer: number };
type MentionTeam = { id: number; memberIds: number[] };
const MentionContext = createContext<{ people: MentionPerson[]; teams: MentionTeam[]; me: number }>({ people: [], teams: [], me: 0 });

export function MentionProvider({ people, teams, me, children }: { people: MentionPerson[]; teams: MentionTeam[]; me: number; children: ReactNode }) {
  return <MentionContext.Provider value={{ people, teams, me }}>{children}</MentionContext.Provider>;
}

export function MentionText({ text }: { text: string }) {
  const { people } = useContext(MentionContext);
  return <>{mentionParts(text, people).map((part, i) => part.person ? <span key={i} className="rounded-md bg-accent-soft px-1 font-semibold text-ink" title={`@${part.person.username}`}>@{part.person.name}</span> : <span key={i}>{part.text}</span>)}</>;
}

type Query = { start: number; end: number; text: string };
function activeQuery(value: string, caret: number): Query | null {
  const match = /(^|[\s(\[{"'“‘,:;!?])@([^\s@]*)$/u.exec(value.slice(0, caret));
  return match ? { start: caret - match[2].length - 1, end: caret, text: match[2] } : null;
}

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> & {
  value: string; onValueChange: (value: string) => void; teamId?: number | null; allowedOwners?: string; people?: MentionPerson[]; wrapperClassName?: string;
};

export function MentionInput({ value, onValueChange, teamId, allowedOwners, people: supplied, wrapperClassName = "", ...props }: Props) {
  const context = useContext(MentionContext);
  const memberIds = new Set(context.teams.filter(t => teamId == null || t.id === teamId).flatMap(t => t.memberIds));
  const people = (supplied ?? context.people.filter(p => teamId == null && allowedOwners !== undefined ? namedOwner(allowedOwners, p) : memberIds.has(p.id))).filter(p => p.id !== context.me);
  const input = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const [query, setQuery] = useState<Query | null>(null);
  const [active, setActive] = useState(0);
  const matches = query ? people.filter(p => p.name.toLowerCase().includes(query.text.toLowerCase()) || p.username.toLowerCase().includes(query.text.toLowerCase())).slice(0, 8) : [];
  const shown = !!query && matches.length > 0 && !props.disabled;
  const index = Math.min(active, Math.max(0, matches.length - 1));
  const update = (element: HTMLTextAreaElement) => {
    if (element.selectionStart !== element.selectionEnd) { setQuery(null); return; }
    const next = activeQuery(element.value, element.selectionStart);
    if (query?.text !== next?.text || query?.start !== next?.start) setActive(0);
    setQuery(next);
  };
  const choose = (person: MentionPerson) => {
    if (!query) return;
    const token = `@${person.username} `;
    const suffix = value.slice(query.end);
    const tail = suffix.match(/^[A-Za-z0-9._-]*/)?.[0].length ?? 0;
    const next = value.slice(0, query.start) + token + suffix.slice(tail);
    if (props.maxLength != null && next.length > props.maxLength) return;
    onValueChange(next);
    setQuery(null);
    requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(query.start + token.length, query.start + token.length); });
  };
  return <div className={`min-w-0 ${wrapperClassName}`}>
    <textarea {...props} ref={input} value={value} placeholder={props.placeholder ? `${props.placeholder} · พิมพ์ @ เพื่อแท็กสมาชิก` : "พิมพ์ @ เพื่อแท็กสมาชิก"} aria-autocomplete="list" aria-expanded={shown} aria-controls={shown ? id : undefined} aria-activedescendant={shown ? `${id}-${matches[index].id}` : undefined}
      onChange={e => { onValueChange(e.target.value); update(e.target); }}
      onSelect={e => update(e.currentTarget)} onBlur={e => { setQuery(null); props.onBlur?.(e); }}
      onKeyDown={e => {
        if (!shown || e.nativeEvent.isComposing) { props.onKeyDown?.(e); return; }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setActive((index + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length); }
        else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); choose(matches[index]); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setQuery(null); }
        else props.onKeyDown?.(e);
      }} />
    {shown && <div id={id} role="listbox" aria-label="เลือกสมาชิกที่ต้องการกล่าวถึง" className="mt-1 max-h-48 overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-md">
      {matches.map((person, i) => <button key={person.id} id={`${id}-${person.id}`} type="button" role="option" aria-selected={i === index} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${i === index ? "bg-accent-soft text-ink" : "text-ink hover:bg-sunk"}`} onMouseDown={e => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => choose(person)}><Avatar user={person} size={25} /><span className="min-w-0 flex-1 truncate font-medium">{person.name}</span><span className="max-w-32 truncate text-xs text-muted">@{person.username}</span></button>)}
    </div>}
  </div>;
}
