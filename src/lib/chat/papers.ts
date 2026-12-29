import { z } from "zod";

export const PaperKind = z.enum(["health_card", "final_bill", "discharge_summary", "rejection_letter", "policy", "prescription", "test_report", "receipt", "approval_letter", "hospital_record", "id_proof", "other", "unreadable"]);
export type PaperKind = z.infer<typeof PaperKind>;

export const FIELD = {
  title: "Heading",  patient_name: "Patient", insurer_name: "Insurer", tpa_name: "Claims handled by", policy_number: "Policy number", member_id: "Member ID",
  claim_number: "Claim number", hospital_name: "Hospital", valid_from: "Valid from", valid_to: "Valid to", admitted_on: "Admitted",
  discharged_on: "Discharged", bill_date: "Bill date", report_date: "Report date", letter_date: "Letter date", diagnosis: "Treated for", amount_total: "Bill total", amount_claimed: "Amount claimed",
  covered_since: "Covered since", sum_insured: "Sum insured", declared_illness: "Illnesses declared", room_rent: "Room rent a day", amount_approved: "Amount approved",
} as const;
export type Field = keyof typeof FIELD;
const KEYS = Object.keys(FIELD) as Field[];

export const Paper = z.object({
  kind: PaperKind,
  fields: z.record(z.string(), z.string()),
  /** Read, but not clearly. The family is asked to check these, and they never change the case. */
  unsure: z.array(z.string()),
  reasons: z.array(z.object({ words: z.string(), clause: z.string().nullable() })),
});
export type Paper = z.infer<typeof Paper>;

const text = (description: string) => ({ type: ["string", "null"], description });
export const PAPER_SCHEMA = {
  type: "object",
  properties: {
    kind: { type: "string", enum: PaperKind.options, description: "What this paper is. health_card is any card from a health insurer or a TPA, also when it says it is for identification only or prints its rules on the back. final_bill is the hospital's own bill for the whole stay. receipt is any other bill or proof of payment: medicines, tests, a deposit or a part payment. prescription is a doctor's prescription, consultation note or advice to admit. test_report is a lab, X-ray, scan or other test result. approval_letter is the insurer or TPA approving a cashless request in full or in part. hospital_record is a record made during the stay, such as operation notes, case papers or an admission form, but not the discharge summary. rejection_letter is only for a refusal. id_proof is an identity card from the government, such as Aadhaar, PAN, voter ID, driving licence or passport. unreadable is a photo too blurred or cut off to read. other is anything that is not about a health insurance claim." },
    title: text("The heading printed on the paper that says what it is, such as Complete Blood Count or Operation Notes. Not the name of a hospital or company"),
    patient_name: text("The patient or insured member, exactly as printed"), insurer_name: text("The insurance company"), tpa_name: text("The TPA or company handling claims"),
    policy_number: text("Policy number, only if it is printed as the policy number"), member_id: text("Member, card or ID number of the insured. If the card prints more than one, the TPA ID"), claim_number: text("Claim number"), hospital_name: text("Hospital name"),
    valid_from: text("Policy start date"), valid_to: text("Policy end date"), admitted_on: text("Date of admission"), discharged_on: text("Date of discharge, only if printed as such"),
    bill_date: text("Date of the bill"), report_date: text("Date of the test, report or prescription"), letter_date: text("Date of the letter"), diagnosis: text("Illness or treatment"),
    amount_total: text("Total of the bill, or the amount paid on a receipt"), amount_approved: text("Only in an approval letter: the amount approved"), amount_claimed: text("Amount claimed from the insurer"),
    covered_since: text("Only if printed: the date this member's cover first began with this insurer, such as first inception date, member since or date of first enrolment. Not the start of the current policy year"),
    sum_insured: text("Sum insured"), declared_illness: text("Only in a policy schedule: the pre-existing illnesses it lists as declared for the member. Write none if it says none or nil"),
    room_rent: text("Room rent charged for one single day, not the total"),
    reasons: {
      type: "array", description: "Only for a rejection letter: each reason the insurer gives",
      items: { type: "object", properties: { words: { type: "string", description: "The reason, in the letter's own words" }, clause: text("The policy clause number it quotes") }, required: ["words", "clause"] },
    },
  },
  required: ["kind", ...KEYS, "reasons"],
};

/** Aadhaar numbers are never kept, wherever they turn up. */
export const hideAadhaar = (s: string) => s.replace(/(?<![\d/-])\d{4}([ -]?)\d{4}\1\d{4}(?![\d/-])/g, "[number hidden]");

/** Below this we ask the family to check. The clear values on our sample papers all scored above 0.95. */
const CLEAR = 0.9;
const Extracted = z.object({
  result: z.object({ kind: PaperKind.catch("other"), reasons: z.array(z.object({ words: z.string(), clause: z.string().nullish() })).nullish() }).loose(),
  annotations: z.record(z.string(), z.unknown()).nullish(),
});

export function readExtracted(raw: unknown): Paper {
  const { result, annotations } = Extracted.parse(raw);
  if (result.kind === "id_proof" || result.kind === "unreadable") return { kind: result.kind, fields: {}, unsure: [], reasons: [] };
  const fields: Record<string, string> = {}, unsure: string[] = [];
  for (const k of KEYS) {
    const v = result[k];
    if (typeof v !== "string" || !v.trim() || (/^(null|n\/?a|none)$/i.test(v.trim()) && !(k === "declared_illness" && result.kind === "policy"))) continue;
    fields[k] = hideAadhaar(v.trim()).slice(0, 200);
    const c = (annotations?.[k] as { confidence?: unknown } | undefined)?.confidence;
    if (typeof c !== "number" || c < CLEAR) unsure.push(k);
  }
  if (fields.tpa_name === fields.insurer_name) delete fields.tpa_name;
  const reasons = result.kind === "rejection_letter" ? (result.reasons ?? []).slice(0, 8).map((r) => ({ words: hideAadhaar(r.words.trim()).slice(0, 400), clause: r.clause?.trim() || null })) : [];
  return { kind: result.kind, fields, unsure, reasons };
}

/** What to call a paper in a list: its own heading if it has a clear one, or else its kind. */
export const PAPER_NAME: Record<PaperKind, string> = {
  health_card: "Health card", final_bill: "Hospital bill", discharge_summary: "Discharge summary", rejection_letter: "Rejection letter", policy: "Policy", prescription: "Prescription",
  test_report: "Test report", receipt: "Bill or receipt", approval_letter: "Approval letter", hospital_record: "Hospital record", id_proof: "Identity card", other: "Other photo", unreadable: "Unreadable photo",
};
const TITLED = new Set<PaperKind>(["prescription", "test_report", "receipt", "hospital_record", "other"]);
export function titleOf(p: Paper): string {
  const t = TITLED.has(p.kind) && !p.unsure.includes("title") ? p.fields.title?.replace(/\s+/g, " ").trim() : null;
  return !t || t.length > 60 ? PAPER_NAME[p.kind] : /[a-z]/.test(t) ? t : t[0]! + t.slice(1).toLowerCase();
}

/** "Mr RAMESH KUMAR" and "Ramesh Kumar" are the same person. */
export function tidyName(s: string) {
  const plain = s.replace(/^(mr|mrs|ms|miss|shri|smt|dr|master|baby)\b\.?\s*/i, "").replace(/\s+/g, " ").trim();
  return /[a-z]/.test(plain) ? plain : plain.toLowerCase().replace(/(^|[\s.'-])\p{L}/gu, (x) => x.toUpperCase());
}
const words = (s: string) => tidyName(s).toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 1);
/** Same person if either first name appears in the other, so "Ramesh" and "Ramesh Kumar" match. */
export function differentPerson(a: string, b: string) {
  const x = words(a), y = words(b);
  return x.length > 0 && y.length > 0 && !x.includes(y[0]!) && !y.includes(x[0]!);
}
/** For a name we could not read clearly: a misread "Rameh" may still be Ramesh, but "Sunita" is not. */
export function surelyDifferent(a: string, b: string) {
  const x = words(a)[0], y = words(b)[0];
  return !!x && !!y && /^[a-z]+$/.test(x + y) && differentPerson(a, b) && distance(x, y) > 2;
}
function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) row = row.reduce<number[]>((out, up, j) => [...out, j ? Math.min(up + 1, out[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)) : i], []);
  return row[b.length]!;
}
export const sameNumber = (a: string, b: string) => a.replace(/\W/g, "").toLowerCase() === b.replace(/\W/g, "").toLowerCase();
