"use client";

import { ChevronDown, Plus, Check } from "lucide-react";
import { useId, useRef, useState, type InputHTMLAttributes } from "react";
import { optionKey, sameOption, uniqueOptions } from "@/lib/work-options";

type ChoiceProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange" | "onBlur" | "onKeyDown"> & {
  options: string[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  onCommit?: (value: string) => void;
  onConfirm?: (value: string) => void;
  wrapperClassName?: string;
  optionColors?: { name: string; color: string }[];
};

export function workOptionColor(name: string, colors: { name: string; color: string }[]) {
  const saved = colors.find(option => sameOption(option.name, name))?.color;
  if (saved && /^#[0-9a-f]{6}$/i.test(saved)) return saved;
  const palette = ["#4385bd", "#c18c20", "#9570b9", "#d65c60", "#69a451", "#548da0", "#b36f9b"];
  const hash = [...optionKey(name)].reduce((sum, char) => sum + char.codePointAt(0)!, 0);
  return palette[hash % palette.length];
}
export const workOptionTint = (color: string) => ({ backgroundColor: `color-mix(in srgb, ${color} 24%, var(--surface))`, color: "var(--ink)" });

/** Searchable dropdown that accepts a new value as well as existing options. */
export function WorkChoice({ options, value, defaultValue = "", onValueChange, onCommit, onConfirm, wrapperClassName = "", className = "input", optionColors, ...props }: ChoiceProps) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const committed = useRef(defaultValue);
  const [draft, setDraft] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [active, setActive] = useState(-1);
  const text = value ?? draft;
  const all = uniqueOptions(options);
  const visible = filtering ? all.filter(option => optionKey(option).includes(optionKey(text))) : all;
  const newValue = text.trim() && !all.some(option => sameOption(option, text)) ? text.trim() : "";
  const choices = [...visible.map(option => ({ value: option, isNew: false })), ...(newValue ? [{ value: newValue, isNew: true }] : [])];


  const selectedColor = optionColors && all.some(option => sameOption(option, text)) ? workOptionColor(text, optionColors) : undefined;

  function update(next: string) {
    if (value === undefined) setDraft(next);
    onValueChange?.(next);
  }

  function commit(next: string) {
    if (onCommit && !sameOption(committed.current, next)) {
      committed.current = next;
      onCommit(next);
    }
  }

  function choose(next: string) {
    update(next);
    setOpen(false);
    setActive(-1);
    commit(next);
    onConfirm?.(next);
  }

  function show() {
    setOpen(true);
    setFiltering(false);
    setActive(-1);
  }

  return (
    <div className={`relative min-w-0 ${wrapperClassName}`}>
      <div className="relative">
        <input
          {...props}
          ref={input}
          className={`${className} !w-full !pr-9`}
          value={text}
          style={selectedColor && !open ? { ...props.style, ...workOptionTint(selectedColor) } : props.style}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          onFocus={show}
          onChange={e => {
            update(e.target.value);
            setFiltering(true);
            setOpen(true);
            setActive(-1);
          }}
          onBlur={() => {
            setOpen(false);
            commit(text.trim());
          }}
          onKeyDown={e => {
            if (e.key === "Escape" && open) {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              return;
            }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (!open) show();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setActive(i => choices.length ? (i < 0 ? (step > 0 ? 0 : choices.length - 1) : (i + step + choices.length) % choices.length) : -1);
            } else if (e.key === "Enter" && (open || onCommit || onConfirm)) {
              e.preventDefault();
              choose(active >= 0 ? choices[active]?.value ?? text.trim() : text.trim());
            }
          }}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={props.disabled}
          className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-xl text-muted hover:text-ink"
          aria-label={open ? "ปิดตัวเลือก" : "เปิดตัวเลือก"}
          onMouseDown={e => e.preventDefault()}
          onClick={() => {
            if (open) setOpen(false);
            else {
              input.current?.focus();
              show();
            }
          }}
        >
          <ChevronDown size={15} className={open ? "rotate-180" : ""} />
        </button>
      </div>
      {open && !props.disabled && (
        <div className="absolute z-30 mt-1 w-full min-w-40 overflow-hidden rounded-xl border border-line-2 bg-surface shadow-xl" id={listId} role="listbox">
          <div className="max-h-56 overflow-y-auto p-1">
            {choices.length ? choices.map((choice, i) => (
              <div
                key={choice.value}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={!choice.isNew && sameOption(text, choice.value)}
                className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink ${active === i ? "bg-accent-wash" : "hover:bg-surface-2"}`}
                onMouseEnter={() => setActive(i)}
                onMouseDown={e => e.preventDefault()}
                onClick={() => choose(choice.value)}
              >
                {choice.isNew && <Plus size={14} className="shrink-0 text-muted" />}
                <span className="min-w-0 flex-1 break-words">{optionColors && !choice.isNew ? <span className="inline-block max-w-full rounded-lg px-2 py-1 text-sm font-medium leading-snug" style={workOptionTint(workOptionColor(choice.value, optionColors))}>{choice.value}</span> : choice.isNew ? `เพิ่ม “${choice.value}”` : choice.value}</span>
                {!choice.isNew && sameOption(text, choice.value) && <Check size={14} className="shrink-0" />}
              </div>
            )) : <p className="px-3 py-2 text-sm text-muted">พิมพ์ค่าใหม่เพื่อเพิ่มตัวเลือก</p>}
          </div>
        </div>
      )}
    </div>
  );
}
