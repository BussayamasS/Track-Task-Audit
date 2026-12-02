/* eslint-disable @next/next/no-img-element */
/** Round profile picture: the uploaded photo, or a cute emoji on a pastel circle (colour picked from the account id). */
const PASTELS = ["#f6d9d3", "#f8e6c2", "#dfeccb", "#cfeadf", "#d3e3f3", "#e3d9f3", "#f3d6e6", "#e9e4cf"];

export function Avatar({ user, size = 40 }: { user: { id: number; name: string; emoji: string; avatarVer: number }; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.55 };
  if (user.avatarVer > 0)
    return <img src={`/api/avatar/${user.id}?v=${user.avatarVer}`} alt="" width={size} height={size} style={style} className="shrink-0 rounded-full object-cover ring-2 ring-surface" />;
  return (
    <span aria-hidden style={{ ...style, background: PASTELS[user.id % PASTELS.length] }} className="flex shrink-0 select-none items-center justify-center rounded-full leading-none ring-2 ring-surface">
      {user.emoji || (user.name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}
