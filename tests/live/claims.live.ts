import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { isInPolicy, splitClauses } from "@/lib/claim/policy";
import { readPages, readPaper, sortClauses } from "@/lib/server/reader";
import { runCases, type Case, type P } from "./run";

const policy: Record<string, P> = {};
beforeAll(async () => {
  await Promise.all(["bharat", "sahyadri"].map(async (n) => {
    const pdf = readFileSync(`samples/policy-${n}.pdf`);
    const [paper, pages] = await Promise.all([readPaper(pdf, "application/pdf"), readPages(pdf, "application/pdf")]);
    policy[n] = { pages, rules: await sortClauses(splitClauses(pages)), fields: paper.fields, unsure: paper.unsure };
  }));
});

const B = "bharat", S = "sahyadri";
const CASES: Case[] = [
  // The insurer is wrong.
  [B, "The illness was present before the policy began and was not declared.", "4.1", { admitted: "18-11-2026" }, "not_declared", "strong"],
  [B, "Non-disclosure of material facts: the insured had a history of gall stones prior to policy inception which was suppressed in the proposal form.", "5.2", { admitted: "02 June 2026" }, "not_declared", "strong"],
  [B, "Claim for pre-existing hypertension falls within the waiting period of 36 months.", "4.1", { admitted: "10/05/2026" }, "ped_waiting", "strong"],
  [B, "Treatment of cataract is not payable during the first two years of the policy.", "4.2", { admitted: "05-04-2026", diagnosis: "Cataract, right eye" }, "specific_waiting", "strong"],
  [B, "Room rent charged is higher than your eligibility under the plan.", "3.2", { admitted: "18-11-2026", room: "8,000" }, "room_rent", "strong"],
  [S, "Hysterectomy has a waiting period of two years.", "3.2", { admitted: "12 June 2026", diagnosis: "Hysterectomy" }, "specific_waiting", "strong"],
  [S, "The operation is subject to a 24 month waiting period which has not been completed.", "3.2", { admitted: "01-03-2026", diagnosis: "Sinus surgery after a fractured nose", accident: "yes" }, "specific_waiting", "strong"],
  // It can be argued.
  [S, "You did not disclose thyroid disorder at the time of taking the policy.", null, { admitted: "01-09-2026", before: "no", declared: "none" }, "not_declared", "arguable"],
  [S, "The patient occupied a room above the permitted category. Claim is repudiated.", "2.4", { admitted: "01-09-2026", room: "6,500" }, "room_rent", "arguable"],
  [S, "The procedure falls under the two year waiting period.", "3.2", { admitted: "01-03-2026", diagnosis: "Dengue fever" }, "specific_waiting", "arguable"],
  // A paper is missing.
  [B, "The operation theatre notes were not submitted.", "7.3", { admitted: "18-11-2026" }, "papers_missing", "missing_paper"],
  [B, "Despite reminders, you have not sent the original prescriptions and the MRI report.", null, { admitted: "18-11-2026" }, "papers_missing", "missing_paper"],
  [S, "Indoor case papers and the first consultation letter are awaited; file closed for want of documents.", "6.2", { admitted: "18-11-2026" }, "papers_missing", "missing_paper"],
  // The insurer is right.
  [S, "Expenses for diabetes and its complications are excluded until the pre-existing disease waiting period is over.", "3.1", { admitted: "15-08-2026", diagnosis: "Diabetic foot infection" }, "ped_waiting", "insurer_right"],
  [S, "Surgery for piles is not covered in the first two years.", "3.2", { admitted: "20-01-2026", diagnosis: "Piles surgery", accident: "no" }, "specific_waiting", "insurer_right"],
  [S, "Varicose vein operation claimed within the waiting period of 2 years.", "3.2", { admitted: "09 June 2026", diagnosis: "Varicose veins, laser treatment", accident: "no" }, "specific_waiting", "insurer_right"],
  [S, "Kidney disease was known before the policy and was concealed from us.", null, { admitted: "15-08-2026", before: "yes", declared: "none" }, "not_declared", "insurer_right"],
  // We must ask, not guess.
  [S, "Heart disease existed before the policy was bought and this was not informed to us.", null, { admitted: "15-08-2026", declared: "none" }, "not_declared", "need_answer"],
  [S, "Removal of tonsils is excluded for the first two years.", "3.2", { admitted: "15-01-2026", diagnosis: "Tonsil removal" }, "specific_waiting", "need_answer"],
  // Outside what we can check.
  [B, "The treatment was for cosmetic purposes and is excluded.", "4.4", { admitted: "18-11-2026" }, "other", "cannot_check"],
  [B, "Hospitalisation was not medically necessary and could have been managed as an outpatient.", null, { admitted: "18-11-2026" }, "other", "cannot_check"],
  [S, "Intimation of the claim was received after 30 days.", null, { admitted: "18-11-2026" }, "other", "cannot_check"],
];

describe("policies", () => {
  it.each([[B, "01-04-2021", { ped_waiting: "4.1", specific_waiting: "4.2", moratorium: "5.2", room_rent: "3.2", claim_papers: "7.3" }], [S, "10 June 2024", { ped_waiting: "3.1", specific_waiting: "3.2", moratorium: "5.6", room_rent: "2.4", claim_papers: "6.2" }]] as const)("%s: finds the start date and the right clause for every rule", (n, since, want) => {
    const p = policy[n]!;
    expect(p.fields.covered_since).toBe(since);
    expect(Object.fromEntries(p.rules.map((r) => [r.rule, r.clause.number]))).toEqual(want);
    for (const r of p.rules) expect(isInPolicy(r.clause, p.pages)).toBe(true);
  });
});

describe("rejected claims", () => runCases("Known set", CASES, policy));
