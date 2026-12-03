import { cookies } from "next/headers";
import { enter, listTeams } from "@/lib/auth";
import { getNoteImage } from "@/lib/shared";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  let me;
  try { ({ me } = enter(await cookies())); } catch { return new Response(null, { status: 401 }); }
  const id = Number((await params).id);
  const image = Number.isSafeInteger(id) && id > 0 ? getNoteImage(id) : undefined;
  if (!image || (image.team_id != null && image.user_id !== me.id && !me.isAdmin && !listTeams().find(t => t.id === image.team_id)?.memberIds.includes(me.id))) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image.bytes), { headers: { "Content-Type": image.mime, "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
}
