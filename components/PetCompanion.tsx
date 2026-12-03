"use client";

import { Check, PawPrint, Pencil, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { petImageUrl, type CustomPet } from "@/lib/pet-types";
import { CustomPetEditor } from "./CustomPetEditor";

const PETS = [
  { id: "bunny", name: "โมจิ", kind: "กระต่ายชมพู" },
  { id: "cat", name: "ลูน่า", kind: "แมวลาเวนเดอร์" },
  { id: "bear", name: "คุกกี้", kind: "หมีคาราเมล" },
  { id: "duck", name: "พุดดิ้ง", kind: "เป็ดสีเหลือง" },
] as const;
type PetId = typeof PETS[number]["id"];
type Choice = PetId | "off" | `custom:${number}`;
const customKey = (id: number): Choice => `custom:${id}`;

export function celebratePet() {
  window.dispatchEvent(new Event("tt-pet-celebrate"));
}

/** Original pastel characters made of layered shapes, shared by the walker and picker. */
function PetArt({ kind }: { kind: PetId }) {
  return <span className={`pet-art pet-${kind}`} aria-hidden="true">
    <span className="pet-shadow" />
    <span className="pet-tail" />
    <span className="pet-foot pet-foot-left" /><span className="pet-foot pet-foot-right" />
    <span className="pet-body"><span className="pet-belly" /></span>
    <span className="pet-arm pet-arm-left" /><span className="pet-arm pet-arm-right" />
    <span className="pet-ear pet-ear-left" /><span className="pet-ear pet-ear-right" />
    <span className="pet-head">
      <span className="pet-eye pet-eye-left" /><span className="pet-eye pet-eye-right" />
      <span className="pet-blush pet-blush-left" /><span className="pet-blush pet-blush-right" />
      <span className="pet-mouth" />
    </span>
  </span>;
}

export function PetCompanion({ userId }: { userId: number }) {
  const [choice, setChoice] = useState<Choice>("off");
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [reaction, setReaction] = useState("");
  const [customPets, setCustomPets] = useState<CustomPet[]>([]);
  const [editor, setEditor] = useState<CustomPet | "new" | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const storageKey = `tt-pet-${userId}`;

  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(storageKey); } catch { /* unavailable storage */ }
    const savedChoice = saved === "off" || (saved && /^custom:\d+$/.test(saved)) ? saved as Choice : PETS.find(p => p.id === saved)?.id ?? "bunny";
    setChoice(savedChoice);
    setCustomPets([]);
    setLoading(true);
    setLoadError("");
    const controller = new AbortController();
    fetch("/api/pets", { cache: "no-store", signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error("โหลดตัวละครส่วนตัวไม่ได้");
      const pets = await response.json() as CustomPet[];
      setCustomPets(pets);
      if (savedChoice.startsWith("custom:") && !pets.some(p => customKey(p.id) === savedChoice)) setChoice(current => current === savedChoice ? "bunny" : current);
    }).catch(error => { if (!controller.signal.aborted) setLoadError(error.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    setReady(true);
    return () => { controller.abort(); if (timer.current) clearTimeout(timer.current); };
  }, [storageKey]);

  function react(message: string) {
    if (timer.current) clearTimeout(timer.current);
    setReaction(message);
    timer.current = setTimeout(() => setReaction(""), 2600);
  }

  useEffect(() => {
    const celebrate = () => react("เก่งมาก! ♡");
    window.addEventListener("tt-pet-celebrate", celebrate);
    return () => window.removeEventListener("tt-pet-celebrate", celebrate);
  }, []);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); setEditor(null); } };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [open]);

  const select = (next: Choice) => {
    setChoice(next);
    setReaction("");
    if (timer.current) clearTimeout(timer.current);
    try { localStorage.setItem(storageKey, next); } catch { /* unavailable storage */ }
    setOpen(false);
    setEditor(null);
  };
  const remove = async (pet: CustomPet) => {
    if (!window.confirm(`ลบตัวละคร ${pet.name} ใช่ไหม?`)) return;
    try {
      const response = await fetch(`/api/pets/${pet.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("ลบตัวละครไม่ได้");
      setCustomPets(prev => prev.filter(p => p.id !== pet.id));
      if (choice === customKey(pet.id)) select("bunny");
    } catch (e) { setLoadError(e instanceof Error ? e.message : "ลบตัวละครไม่ได้"); }
  };
  if (!ready) return null;
  const selected = PETS.find(p => p.id === choice);
  const custom = customPets.find(p => customKey(p.id) === choice);
  const selectedName = selected?.name ?? custom?.name;

  return <div className="pet-companion">
    {selectedName && <div className="pet-track" style={{ "--pet-size": `${custom?.size ?? 76}px` } as CSSProperties} aria-label="สัตว์เลี้ยงในเว็บ">
      <div key={choice} className={`pet-walker ${reaction ? "pet-reacting" : ""} ${open ? "pet-walker-paused" : ""}`}>
        {reaction && <span className="pet-bubble" role="status">{reaction}</span>}
        <button type="button" className="pet-interact" onClick={event => { if (event.detail > 0) event.currentTarget.blur(); react(["รักนะ ♡", "สู้ ๆ นะ!", "พักบ้างนะ ♡"][Math.floor(Math.random() * 3)]); }} aria-label={`เล่นกับ ${selectedName}`} title={`เล่นกับ ${selectedName}`}>
          <span className="pet-motion">{selected ? <PetArt kind={selected.id} /> : custom && <img src={petImageUrl(custom)} className={`pet-custom-image pet-custom-${custom.motion}`} alt="" />}</span>
        </button>
      </div>
    </div>}
    {open && <section className="pet-picker" aria-label="เลือกสัตว์เลี้ยง">
      <div className="mb-3 flex items-center justify-between gap-2"><h2 className="font-bold text-ink">{editor ? "สร้างตัวละคร" : "เพื่อนตัวจิ๋ว"}</h2><button type="button" className="btn btn-ghost btn-sm !p-1.5" onClick={() => { setOpen(false); setEditor(null); }} aria-label="ปิด"><X size={17} /></button></div>
      {editor ? <CustomPetEditor pet={editor === "new" ? null : editor} onCancel={() => setEditor(null)} onSave={pet => {
        setCustomPets(prev => [...prev.filter(p => p.id !== pet.id), pet]);
        select(customKey(pet.id));
      }} /> : <>
      <div className="grid grid-cols-2 gap-2">
        {PETS.map(p => <button type="button" key={p.id} onClick={() => select(p.id)} aria-pressed={choice === p.id} className={`pet-option ${choice === p.id ? "pet-option-active" : ""}`}>
          {choice === p.id && <Check className="absolute right-2 top-2 text-accent" size={16} />}
          <PetArt kind={p.id} />
          <span className="text-sm font-semibold text-ink">{p.name}</span><span className="text-xs text-muted">{p.kind}</span>
        </button>)}
      </div>
      <div className="mt-4 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">ตัวละครของฉัน</h3><button type="button" className="btn btn-sm" disabled={loading} onClick={() => setEditor("new")}><Plus size={15} /> เพิ่ม</button></div>
      {loading && <p className="mt-2 text-xs text-muted">กำลังโหลด...</p>}
      {loadError && <p role="alert" className="mt-2 text-xs text-bad">{loadError}</p>}
      <div className="mt-2 grid grid-cols-2 gap-2">{customPets.map(p => <div className={`pet-option ${choice === customKey(p.id) ? "pet-option-active" : ""}`} key={p.id}>
        <button type="button" className="w-full" aria-pressed={choice === customKey(p.id)} onClick={() => select(customKey(p.id))}><img src={petImageUrl(p)} className="pet-custom-thumbnail" alt="" /><span className="block truncate text-sm font-semibold text-ink">{p.name}</span>{choice === customKey(p.id) && <Check size={15} className="absolute right-2 top-2 text-accent" />}</button>
        <div className="flex gap-1"><button type="button" className="btn btn-ghost btn-sm !p-1.5" onClick={() => setEditor(p)} aria-label={`แก้ไข ${p.name}`}><Pencil size={14} /></button><button type="button" className="btn btn-ghost btn-sm !p-1.5" onClick={() => remove(p)} aria-label={`ลบ ${p.name}`}><Trash2 size={14} /></button></div>
      </div>)}</div>
      <button className="btn mt-3 w-full" type="button" onClick={() => select("off")} aria-pressed={choice === "off"}>ซ่อนสัตว์เลี้ยง</button>
      </>}
    </section>}
    <button type="button" className="pet-launcher" aria-label="เลือกสัตว์เลี้ยง" title="เลือกสัตว์เลี้ยง" aria-expanded={open} onClick={() => setOpen(v => !v)}><PawPrint size={21} /></button>
  </div>;
}
