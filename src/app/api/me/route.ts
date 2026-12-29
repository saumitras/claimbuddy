import { cookies } from "next/headers";
import { z } from "zod";
import { COOKIE } from "@/lib/gate";
import { deleteAccount, OnACall, whatGoes } from "@/lib/server/account";
import { agree, whoami } from "@/lib/server/who";

/** The first step for a new person: their name, and a yes to us reading what they add. Later, a new name. */
export async function POST(req: Request) {
  const who = await whoami();
  if (who?.kind !== "person") return Response.json({ error: "Sign in first." }, { status: 401 });
  const input = z.object({ name: z.string().trim().min(2).max(80) }).safeParse(await req.json().catch(() => null));
  if (!input.success) return Response.json({ error: "Write your name, at least two letters." }, { status: 400 });
  await agree(who.phone, input.data.name);
  return Response.json({ ok: true });
}

/** Deletes the account and every claim only they can act on. The page shows the list first and asks twice. */
export async function DELETE(req: Request) {
  const who = await whoami();
  if (who?.kind !== "person") return Response.json({ error: "Sign in first." }, { status: 401 });
  const sure = z.object({ claims: z.array(z.string()).max(500) }).safeParse(await req.json().catch(() => null));
  // A claim may have been added since the page was opened. Never delete one they were not shown.
  const shown = sure.success ? sure.data.claims : null, goes = (await whatGoes(who.phone)).gone;
  if (!shown || goes.length !== shown.length || goes.some((c) => !shown.includes(c.id))) return Response.json({ error: "Your claims have changed since you opened this page. Reload it and look again." }, { status: 409 });
  try { await deleteAccount(who.phone); }
  catch (e) {
    if (e instanceof OnACall) return Response.json({ error: "We are on a call about one of your claims. Wait until it ends." }, { status: 409 });
    throw e;
  }
  (await cookies()).delete(COOKIE);
  return Response.json({ ok: true });
}
