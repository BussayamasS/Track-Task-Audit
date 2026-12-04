"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setWorkTeam } from "@/app/actions";
import { useWorkSharing } from "./WorkShare";
import { toast, toastError } from "./ui";

export function WorkTypeToggle({ logId, teamId }: { logId: number; teamId?: number | null }) {
  const { canWrite, teams } = useWorkSharing();
  const router = useRouter();
  const [choosing, setChoosing] = useState(false);
  const [selected, setSelected] = useState("");
  const [pending, start] = useTransition();
  const isTeam = teamId != null;
  const currentTeam = teams.find(t => t.id === teamId);
  if (!canWrite || (isTeam && !currentTeam)) return <span className={isTeam ? "pill pill-info" : "chip"}>{isTeam ? "งานทีม" : "งานส่วนตัว"}</span>;
  const change = (target: number | null) => start(async () => {
    try {
      await setWorkTeam(logId, target);
      setChoosing(false);
      toast(target == null ? "เปลี่ยนเป็นงานส่วนตัวแล้ว" : "เปลี่ยนเป็นงานทีมแล้ว");
      router.refresh();
    } catch (error) { toastError(error); }
  });
  return <div className="relative flex flex-col items-start gap-1 print:hidden">
    <div className="seg !p-0.5 whitespace-nowrap" role="group" aria-label="ประเภทงาน">
      <button type="button" aria-pressed={!isTeam && !choosing} disabled={pending} onClick={() => { if (isTeam) change(null); else setChoosing(false); }}>งานส่วนตัว</button>
      <button type="button" aria-pressed={isTeam || choosing} disabled={pending || !teams.length} title={currentTeam?.name ?? "เลือกทีมที่รับผิดชอบ"} onClick={() => { if (isTeam) return; if (teams.length === 1) change(teams[0].id); else setChoosing(true); }}>งานทีม</button>
    </div>
    {choosing && <div className="flex flex-wrap items-center gap-1 rounded-xl border border-line bg-surface p-2">
      <select className="input !w-auto !py-1" aria-label="เลือกทีม" value={selected} disabled={pending} onChange={e => setSelected(e.target.value)}><option value="">เลือกทีม</option>{teams.map(t => <option key={t.id} value={t.id}>{t.emoji} {t.name}</option>)}</select>
      <button type="button" className="btn btn-sm" disabled={pending} onClick={() => setChoosing(false)}>ยกเลิก</button>
      <button type="button" className="btn btn-primary btn-sm" disabled={pending || !selected} onClick={() => change(Number(selected))}>บันทึก</button>
    </div>}
  </div>;
}
