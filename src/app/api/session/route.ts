import { cookies } from "next/headers";
import { COOKIE, validPasscode } from "@/lib/gate";
import { signIn } from "@/lib/server/who";

const tries: number[] = [];

export async function POST(req: Request) {
  const now = Date.now();
  while (tries.length && tries[0]! < now - 60_000) tries.shift();
  if (tries.length >= 10) return Response.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  const { passcode } = await req.json().catch(() => ({}));
  if (typeof passcode !== "string" || !(await validPasscode(passcode))) {
    tries.push(now);
    return Response.json({ error: "That passcode is not right." }, { status: 401 });
  }
  await signIn({ kind: "team" });
  return Response.json({ ok: true });
}

export async function DELETE() {
  (await cookies()).delete(COOKIE);
  return Response.json({ ok: true });
}
