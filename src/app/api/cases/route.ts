import { z } from "zod";
import { openCase } from "@/lib/server/cases";
import { db } from "@/lib/server/db";
import { notAgreed, profile, whoami } from "@/lib/server/who";

const name = z.string().trim().max(120);
const Input = z.object({
  kind: z.enum(["stay", "discharge", "rejected"]), patientName: name.min(2), hospitalName: name, insurerName: name.min(2),
  claimNumber: z.string().trim().max(60).optional(), summary: z.string().trim().max(2000).optional(),
}).refine((x) => x.kind !== "discharge" || x.hospitalName.length >= 2);

export async function POST(req: Request) {
  const who = await whoami();
  if (!who || who.kind === "guest") return Response.json({ error: "Sign in to start a case." }, { status: 403 });
  const wait = await notAgreed();
  if (wait) return wait;
  const input = Input.safeParse(await req.json().catch(() => null));
  if (!input.success) return Response.json({ error: "Fill in the patient, hospital and insurer." }, { status: 400 });
  const d = input.data;
  const id = await openCase({
    title: `${d.patientName}, ${d.insurerName}`, kind: d.kind, patientName: d.patientName, hospitalName: d.hospitalName,
    insurerName: d.insurerName, claimNumber: d.claimNumber || null, language: "hi-IN",
  }, d.summary || (d.kind === "stay" ? "Keeping the papers of a hospital stay ready." : d.kind === "discharge" ? "Discharge is waiting for the insurer's approval." : "The insurer rejected the claim."));
  if (who.kind === "person") await db()`insert into members (case_id, phone, name) values (${id}, ${who.phone}, ${(await profile(who.phone)).name}) on conflict do nothing`;
  return Response.json({ id });
}
