import "server-only";
import type { Door } from "@/lib/case/events";
import { differentPerson, tidyName, type Paper, type PaperKind } from "@/lib/chat/papers";
import { addEvent, getCase, type Case } from "./cases";
import { db } from "./db";
import { laterOf, type Kind } from "@/lib/case/kind";
import type { Names } from "./reader";

/** Papers and names reach a case the same way from WhatsApp and from the app. */
const COLUMN = { patientName: "patient_name", hospitalName: "hospital_name", insurerName: "insurer_name", claimNumber: "claim_number" } as const;

/** Adds names to the case. The family's own words win. A paper only fills what is still empty. */
export async function learn(c: Case, names: Names, fromPaper: boolean, door: Door): Promise<Names> {
  const changes: Names = {};
  for (const k of Object.keys(COLUMN) as (keyof typeof COLUMN)[]) {
    const v = names[k];
    if (!v || v === c[k] || (fromPaper && c[k])) continue;
    changes[k] = v;
    await db()`update cases set ${db()({ [COLUMN[k]]: v })} where id = ${c.id}`;
    c[k] = v;
  }
  if (Object.keys(changes).length) await addEvent(c.id, "ClaimBuddy", door, { type: "case.updated", changes, fromPaper });
  return changes;
}

export async function setKind(c: Case, kind: Kind, door: Door) {
  if (kind === c.kind || kind === "new") return;
  await db()`update cases set kind = ${kind} where id = ${c.id}`;
  c.kind = kind;
  await addEvent(c.id, "Family", door, { type: "kind.changed", to: kind });
}

export const saveFile = async (caseId: string, f: { data: Uint8Array; mime: string }): Promise<string> =>
  (await db()`insert into files (case_id, mime, data) values (${caseId}, ${f.mime}, ${Buffer.from(f.data)}) returning id`)[0]!.id;

/** Values we read clearly enough to use. */
export const clear = (p: Paper, k: string) => (p.fields[k] && !p.unsure.includes(k) ? p.fields[k]! : undefined);

/** A chemist, a lab or a clinic is not the hospital of the stay. */
const ELSEWHERE = new Set<PaperKind>(["receipt", "test_report", "prescription"]);

/** Saves one read paper to its case and takes the names from it. */
export async function keepPaper(caseId: string, x: { paper: Paper; data: Uint8Array; mime: string }, door: Door): Promise<{ fileId: string; case: Case }> {
  const fileId = await saveFile(caseId, x);
  await addEvent(caseId, "Family", door, { type: "paper.read", fileId, paper: x.paper });
  const c = (await getCase(caseId))!;
  const patient = clear(x.paper, "patient_name");
  // The letter that refuses a claim moves it on, whatever stage it was at. Everything already in it stays.
  if (x.paper.kind === "rejection_letter" && !(patient && differentPerson(patient, c.patientName))) await setKind(c, laterOf(c.kind, "rejected"), door);
  await learn(c, { patientName: patient && tidyName(patient), hospitalName: ELSEWHERE.has(x.paper.kind) ? undefined : clear(x.paper, "hospital_name"), insurerName: clear(x.paper, "insurer_name"), claimNumber: clear(x.paper, "claim_number") }, true, door);
  return { fileId, case: c };
}
