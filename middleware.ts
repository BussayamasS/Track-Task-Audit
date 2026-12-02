import { NextResponse, type NextRequest } from "next/server";

/**
 * First gate: anyone without a session cookie is sent to /login (APIs get 401).
 * The cookie is only checked for presence here; every page, action and route validates it against the accounts database.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/login" || req.cookies.get("tt_session")) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico|webp)$).*)"] };
