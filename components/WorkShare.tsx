"use client";

import { createContext, useContext, useTransition, type ReactNode } from "react";
import { Share2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { setWorkShared, shareCycles } from "@/app/board-actions";
import { toast, toastError } from "./ui";

export type WorkTeam = { id: number; name: string; emoji: string; memberIds: number[] };
type Sharing = { canWrite: boolean; me: number; teams: WorkTeam[]; logs: number[]; cycles: number[]; linked: Record<string, number> };
const SharingContext = createContext<Sharing>({ canWrite: false, me: 0, teams: [], logs: [], cycles: [], linked: {} });

export function WorkSharingProvider({ children, ...value }: Sharing & { children: ReactNode }) {
  return <SharingContext.Provider value={value}>{children}</SharingContext.Provider>;
}

export const useWorkSharing = () => useContext(SharingContext);

export function WorkShareButton({ id, kind = "log", teamId, rootId, className = "btn btn-sm" }: { id: number; kind?: "log" | "cycle"; teamId?: number | null; rootId?: number | null; className?: string }) {
  const context = useWorkSharing();
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!context.canWrite || (teamId != null && !context.teams.some(t => t.id === teamId))) return null;
  const target = rootId ?? id;
  const shared = (kind === "cycle" ? context.cycles : context.logs).includes(target);
  return <button type="button" className={`${className} ${shared ? "text-accent" : ""}`} disabled={pending} aria-pressed={shared}
    onClick={() => start(async () => {
      try {
        if (kind === "cycle") await shareCycles([id], shared ? [] : [id]);
        else await setWorkShared(target, !shared);
        toast(shared ? "ยกเลิกแชร์แล้ว" : "แชร์งานแล้ว");
        router.refresh();
      } catch (error) { toastError(error); }
    })}><Share2 size={15} /> {shared ? "ยกเลิกแชร์" : rootId ? "แชร์งานหลัก" : "แชร์"}</button>;
}
