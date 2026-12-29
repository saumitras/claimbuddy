import { db, ensureSchema } from "@/lib/server/db";

export async function GET() {
  try { await ensureSchema(); await db()`select 1`; return Response.json({ ok: true }); }
  catch { return Response.json({ ok: false }, { status: 503 }); }
}
export const dynamic = "force-dynamic";
