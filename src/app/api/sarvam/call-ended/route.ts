import { settleCalls } from "@/lib/server/calls";
import { db, ensureSchema } from "@/lib/server/db";

/** Only a nudge. The result itself is read from Sarvam's records. */
export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  await ensureSchema();
  const [known] = await db()`select 1 from calls where token = ${token}`;
  if (!known) return new Response(null, { status: 404 });
  await settleCalls().catch((e) => console.error("settle after webhook failed:", e.message));
  return new Response(null, { status: 204 });
}
