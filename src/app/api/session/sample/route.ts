import { freshSamples } from "@/lib/server/samples";
import { signIn, whoami } from "@/lib/server/who";

/** Look around without signing in. Only the sample claims, and nothing can be changed. */
export async function POST() {
  await freshSamples();
  if (!(await whoami())) await signIn({ kind: "guest" });
  return Response.json({ ok: true });
}
