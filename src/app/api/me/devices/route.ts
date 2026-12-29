import { signOutOthers, whoami } from "@/lib/server/who";

/** Signs this person out everywhere except here. */
export async function POST() {
  const who = await whoami();
  if (who?.kind !== "person") return Response.json({ error: "Sign in first." }, { status: 401 });
  await signOutOthers(who.phone);
  return Response.json({ ok: true });
}
