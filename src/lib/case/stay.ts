import type { Paper, PaperKind } from "@/lib/chat/papers";
import { differentPerson } from "@/lib/chat/papers";
import { say, type Say } from "@/lib/chat/say";
import { formatDate, parseDate } from "@/lib/claim/dates";
import type { CaseEvent } from "./events";
import { papersIn } from "./status";

/** What a claim will ask for, in the order a hospital stay produces it. */
export type Stage = "before" | "during" | "leaving";
export const STAGE: Record<Stage, string> = { before: "Before or at admission", during: "During the stay", leaving: "When leaving" };
export type Need = { kind: PaperKind; stage: Stage; name: Say; why: string; /** Not every stay has one. */ ifAny?: boolean };
export const NEEDS: Need[] = [
  { kind: "health_card", stage: "before", name: say("health card", "health card"), why: "The hospital's insurance desk asks for it first." },
  { kind: "policy", stage: "before", name: say("full policy, as a PDF", "पूरी policy की PDF"), why: "If the insurer refuses, we check its reason against the exact words." },
  { kind: "prescription", stage: "before", name: say("doctor's prescription or admission advice", "doctor का पर्चा या admission की सलाह"), why: "It shows why the admission was needed." },
  { kind: "approval_letter", stage: "during", name: say("insurer's approval letter", "insurer का approval letter"), why: "For a cashless stay. It says how much is approved.", ifAny: true },
  { kind: "test_report", stage: "during", name: say("test reports", "test reports"), why: "They support what the doctor found." },
  { kind: "receipt", stage: "during", name: say("medicine bills and payment receipts", "दवा के bill और payment की रसीदें"), why: "Anything without a bill is hard to claim." },
  { kind: "hospital_record", stage: "during", name: say("operation or case notes", "operation या case के notes"), why: "Insurers often ask for these later. The hospital's records desk gives copies.", ifAny: true },
  { kind: "discharge_summary", stage: "leaving", name: say("discharge summary", "discharge summary"), why: "It has the illness, the treatment and the dates." },
  { kind: "final_bill", stage: "leaving", name: say("final hospital bill", "hospital का final bill"), why: "Ask for the one with every charge listed." },
];

export type Kept = { need: Need; papers: { fileId: string; paper: Paper }[] };
export type Ready = { list: Kept[]; /** Papers most claims need: how many are here, and out of how many. */ have: number; of: number; next: Need | null; /** The stay is ending or over. */ leaving: boolean; count: number };

export function readyOf(events: CaseEvent[]): Ready {
  const papers = papersIn(events), list = NEEDS.map((need) => ({ need, papers: papers.filter((p) => p.paper.kind === need.kind).map(({ fileId, paper }) => ({ fileId, paper })) }));
  const main = list.filter((k) => !k.need.ifAny), missing = main.filter((k) => !k.papers.length);
  const leaving = main.some((k) => k.need.stage === "leaving" && k.papers.length > 0);
  const stages: Stage[] = leaving ? ["leaving", "before", "during"] : ["before", "during", "leaving"];
  const next = stages.flatMap((s) => missing.filter((k) => k.need.stage === s))[0]?.need ?? null;
  return { list, have: main.length - missing.length, of: main.length, next, leaving, count: papers.length };
}

/** Things insurers question that are easy to put right now, and hard later. */
export function worthChecking(events: CaseEvent[], now: Date): Say[] {
  const papers = papersIn(events), out: Say[] = [];
  const sure = (p: Paper, k: "patient_name" | "valid_to" | "admitted_on") => (p.fields[k] && !p.unsure.includes(k) ? p.fields[k]! : null);
  const card = papers.find((p) => p.paper.kind === "health_card")?.paper, name = card && sure(card, "patient_name");
  // The policy may be in the name of another member of the family, so it is not compared.
  const others = [...new Set(papers.flatMap(({ paper: p }) => { const n = p.kind === "policy" || p.kind === "health_card" ? null : sure(p, "patient_name"); return name && n && differentPerson(name, n) ? [n] : []; }))];
  if (others.length) out.push(say(`The health card is for ${name}, but a paper here names ${others.join(" and ")}. If it is the same patient, ask the hospital to correct the name. If not, it belongs in another claim.`, `Health card ${name} का है, लेकिन यहाँ एक paper पर ${others.join(", ")} लिखा है। मरीज़ वही है तो hospital से नाम ठीक करवाइए। अलग है तो यह दूसरे claim का paper है।`));
  const until = papers.filter((p) => p.paper.kind === "policy" || p.paper.kind === "health_card").map((p) => sure(p.paper, "valid_to")).map((s) => s && parseDate(s)).filter((d) => !!d).sort((a, b) => b.getTime() - a.getTime())[0];
  const admitted = papers.map((p) => sure(p.paper, "admitted_on")).map((s) => s && parseDate(s)).find((d) => !!d) ?? now;
  if (until && until.getTime() + 86_400_000 <= admitted.getTime()) out.push(say(`The policy papers here end on ${formatDate(until)}. If it was renewed, add the new one.`, `यहाँ रखी policy ${formatDate(until)} को खत्म हो चुकी है। Renew हुई है तो नई policy भेजिए।`));
  return out;
}
