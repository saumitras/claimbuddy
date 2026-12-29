import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, readSession } from "@/lib/gate";

/** Sarvam reaches the agent and call-ended endpoints with each call's own secret token. Meta signs every WhatsApp message. */
const OPEN = ["/enter", "/api/session", "/api/session/code", "/api/session/sample", "/api/health", "/api/agent/", "/api/sarvam/", "/api/whatsapp"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (OPEN.some((p) => pathname === p || (p.endsWith("/") && pathname.startsWith(p)))) return NextResponse.next();
  if (await readSession(req.cookies.get(COOKIE)?.value)) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/enter";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/|icon|manifest|favicon).*)"] };
