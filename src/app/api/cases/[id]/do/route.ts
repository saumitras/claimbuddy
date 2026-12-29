import { randomUUID } from "node:crypto";
import { z } from "zod";
import { FactKey, LetterKind, Network } from "@/lib/case/events";
import { LIMITS, MOST, NETWORK_NAME, sizeOn, socialOf } from "@/lib/case/social";
import { parseDate, parseRupees, todayInIndia } from "@/lib/claim/dates";
import { indianMobile } from "@/lib/phone";
import { writeLetter } from "@/lib/claim/letters";
import { laterOf } from "@/lib/case/kind";
import { papersIn } from "@/lib/case/status";
import { setKind } from "@/lib/server/intake";
import { addEvent, getCalls, getCase, getEvents } from "@/lib/server/cases";
import { houndNeeds, MayNotRing, phonesFor, setHound } from "@/lib/server/calls";
import { db } from "@/lib/server/db";
import { refuse, whoami } from "@/lib/server/who";

/** The small things a family does in a case. Each one becomes an event on its timeline. */
const Input = z.discriminatedUnion("do", [
  z.object({ do: z.literal("fact"), key: FactKey, value: z.string().trim().min(1).max(200) }),
  z.object({ do: z.literal("letter"), kind: LetterKind }),
  z.object({ do: z.literal("letter.edit"), letterId: z.string().max(60), text: z.string().trim().min(20).max(20_000) }),
  z.object({ do: z.literal("letter.sent"), letterId: z.string().max(60), on: z.iso.date() }),
  z.object({ do: z.literal("outcome"), result: z.enum(["paid", "part_paid", "refused"]), amount: z.string().max(20).optional() }),
  z.object({ do: z.literal("kind"), kind: z.enum(["stay", "discharge", "rejected"]) }),
  z.object({ do: z.enum(["paper.have", "paper.not"]), name: z.string().trim().min(1).max(200), fileId: z.uuid() }),
  z.object({ do: z.literal("hound"), on: z.boolean(), phone: z.number().int().min(0).default(0) }),
  z.object({ do: z.literal("social.limit"), hours: z.number().int().positive() }),
  z.object({ do: z.enum(["social.saved", "social.posted"]), network: Network, text: z.string().trim().min(20).max(3000) }),
  z.object({ do: z.literal("person.add"), name: z.string().trim().min(1).max(80), phone: z.string().max(20), role: z.enum(["approve", "view"]) }),
  z.object({ do: z.literal("person.remove"), id: z.uuid() }),
]);
const bad = (error: string) => Response.json({ error }, { status: 400 });
const CHOICES: Partial<Record<FactKey, string[]>> = { had_before: ["yes", "no", "not_sure"], accident: ["yes", "no"] };

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const no = await refuse(id, "approve");
  if (no) return no;
  const input = Input.safeParse(await req.json().catch(() => null));
  if (!input.success) return bad("Something is missing. Check what you filled in.");
  const d = input.data, now = new Date();
  const made = async (letterId: string) => (await getEvents(id)).findLast((e) => e.body.type === "letter.made" && e.body.letterId === letterId)?.body;
  switch (d.do) {
    case "fact": {
      let value = d.value;
      const allowed = CHOICES[d.key];
      if (allowed && !allowed.includes(value)) return bad("Choose one of the answers.");
      if (d.key === "covered_since" || d.key === "admitted_on") {
        const at = parseDate(value);
        if (!at || at.toISOString().slice(0, 10) > todayInIndia(now)) return bad("Give a date that has already passed, like 1 Apr 2021.");
        value = at.toISOString().slice(0, 10);
      } else if (!allowed) { const n = parseRupees(value); if (!n) return bad("Give an amount in rupees."); value = String(n); }
      await addEvent(id, "Family", "app", { type: "fact.told", key: d.key, value });
      return Response.json({ ok: true });
    }
    case "letter": {
      const c = (await getCase(id))!, letterId = randomUUID();
      await addEvent(id, "ClaimBuddy", "app", { type: "letter.made", letterId, kind: d.kind, text: writeLetter(d.kind, c, await getEvents(id), now), edited: false, fromFiles: true });
      return Response.json({ letterId });
    }
    case "letter.edit": case "letter.sent": {
      const old = await made(d.letterId);
      if (old?.type !== "letter.made") return Response.json({ error: "This letter does not exist." }, { status: 404 });
      if (d.do === "letter.edit") await addEvent(id, "Family", "app", { ...old, text: d.text, edited: true });
      else {
        if (d.on > todayInIndia(now)) return bad("Choose today or an earlier day.");
        await addEvent(id, "Family", "app", { type: "letter.sent", letterId: d.letterId, kind: old.kind, on: d.on });
      }
      return Response.json({ ok: true });
    }
    case "outcome":
      await addEvent(id, "Family", "app", { type: "outcome.told", result: d.result, amount: d.result === "refused" ? null : parseRupees(d.amount) });
      return Response.json({ ok: true });
    case "kind": {
      const c = (await getCase(id))!, on = laterOf(c.kind, d.kind) === d.kind;
      // Going back is only for a tap that was a mistake.
      if (!on && (d.kind !== "stay" || (await getCalls(id)).length || papersIn(await getEvents(id)).some((p) => p.paper.kind === "rejection_letter"))) return bad("We have already started on this claim, so it cannot go back.");
      await setKind(c, d.kind, "app");
      return Response.json({ ok: true });
    }
    case "hound": {
      if (!d.on) { await setHound(id, null, "app"); return Response.json({ ok: true }); }
      const need = houndNeeds((await getCase(id))!, await getEvents(id)), who = await whoami();
      if (need) return bad({ problem: "Hound mode is for a claim that is stuck or rejected.", letter: "Add the rejection letter first.", insurer: "Tell us which insurer it is first." }[need]);
      const to = phonesFor(who?.kind === "person" ? who.phone : null)[d.phone]?.to;
      if (!to) return bad("Choose a phone number.");
      try { await setHound(id, { to }, "app"); } catch (e) { if (e instanceof MayNotRing) return bad(e.message); throw e; }
      return Response.json({ ok: true });
    }
    case "social.limit": {
      const { kind } = (await getCase(id))!;
      if ((kind !== "discharge" && kind !== "rejected") || !LIMITS[kind].includes(d.hours)) return bad("Choose one of the times.");
      await addEvent(id, "Family", "app", { type: "social.limit", hours: d.hours });
      return Response.json({ ok: true });
    }
    case "social.saved": case "social.posted": {
      const c = (await getCase(id))!, s = socialOf(c.kind, c, await getEvents(id), now);
      if (s.state !== "ready" && (s.state !== "counting" || d.do === "social.posted")) return bad(s.state === "counting" ? "The insurer still has time to answer." : "There is nothing to post for this claim now.");
      if (sizeOn(d.network, d.text) > MOST[d.network]) return bad(`This is too long for ${NETWORK_NAME[d.network]}.`);
      await addEvent(id, "Family", "app", { type: d.do, network: d.network, text: d.text });
      return Response.json({ ok: true });
    }
    case "paper.have": case "paper.not": {
      if (!papersIn(await getEvents(id)).some((p) => p.fileId === d.fileId)) return bad("This paper is no longer in the claim.");
      await addEvent(id, "Family", "app", { type: d.do, name: d.name, fileId: d.fileId });
      return Response.json({ ok: true });
    }
    case "person.remove": {
      const who = await whoami();
      const [m] = await db()`select phone, name from members where case_id = ${id} and id = ${d.id}`;
      if (!m) return Response.json({ error: "This person is no longer in the case." }, { status: 404 });
      if (who?.kind === "person" && who.phone === m.phone) return bad("You cannot remove yourself.");
      await db()`delete from members where case_id = ${id} and id = ${d.id}`;
      await db()`update people set case_id = null where phone = ${m.phone} and case_id = ${id}`;
      await addEvent(id, "Family", "app", { type: "member.removed", name: m.name });
      return Response.json({ ok: true });
    }
    case "person.add": {
      const phone = indianMobile(d.phone);
      if (!phone) return bad("Give a 10-digit Indian mobile number.");
      await db().begin(async (sql) => {
        await sql`insert into people (phone) values (${phone}) on conflict do nothing`;
        await sql`insert into members (case_id, phone, name, role) values (${id}, ${phone}, ${d.name}, ${d.role}) on conflict (case_id, phone) do update set name = excluded.name, role = excluded.role`;
      });
      await addEvent(id, "Family", "app", { type: "member.added", name: d.name, role: d.role });
      return Response.json({ ok: true });
    }
  }
}
