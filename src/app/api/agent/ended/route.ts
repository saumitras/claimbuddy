import { z } from "zod";
import { callEnded } from "@/lib/server/calls";

const Input = z.object({ call_token: z.string().min(20).max(100) });

export async function POST(req: Request) {
  const input = Input.safeParse(await req.json().catch(() => null));
  if (!input.success) return Response.json({ ok: false }, { status: 400 });
  await callEnded(input.data.call_token);
  return Response.json({ ok: true });
}
