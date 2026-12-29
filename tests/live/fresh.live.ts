import { beforeAll, describe, expect, it } from "vitest";
import { isInPolicy, splitClauses } from "@/lib/claim/policy";
import { sortClauses } from "@/lib/server/reader";
import { runCases, type Case, type P } from "./run";

/**
 * A check on claims the prompts were never adjusted for. The answers were written down before the first run.
 * Do not tune a prompt on these. Write new ones instead.
 */
const TEXT = `2.1 Scope of cover
We will pay reasonable and customary charges for hospitalisation of the Insured Person for at least 24 consecutive hours during the Policy Period.
2.2 Hospital accommodation
Room, boarding and nursing expenses are payable up to Rs. 5,000 per day. Where a higher category of room is taken, associated medical expenses shall be reduced in proportion.
2.3 Ambulance
Road ambulance is payable up to Rs. 2,000 per hospitalisation.
3.1 Pre-Existing Diseases (Code Excl01)
Expenses related to the treatment of a Pre-Existing Disease and its direct complications shall be excluded until the expiry of 24 months of continuous coverage after the date of inception of the first policy with us.
In case of enhancement of Sum Insured the exclusion shall apply afresh to the extent of the increase.
3.2 Specified disease or procedure waiting period (Code Excl02)
Expenses related to the listed conditions, surgeries or treatments shall be excluded until the expiry of 12 months of continuous coverage after the date of inception of the first policy with us. This exclusion shall not be applicable for claims arising due to an accident. The listed conditions are: hernia of all types; hydrocele; benign prostatic hypertrophy; stones in the urinary system; knee and hip joint replacement; deviated nasal septum.
3.3 First thirty days (Code Excl03)
Expenses related to the treatment of any illness within 30 days from the first policy commencement date shall be excluded except claims arising due to an accident.
3.4 Cosmetic or plastic surgery (Code Excl08)
Expenses for cosmetic surgery are excluded unless necessary after an accident, burns or cancer.
4.1 Notification of claim
Notice shall be given within 48 hours of an emergency admission.
4.2 Documents to be submitted
The claim shall be supported by the duly filled claim form, discharge summary, itemised bills with receipts, and pathology and radiology reports.
4.3 Fraud
If any claim is found to be fraudulent all benefits under this policy shall be forfeited.
4.4 Moratorium
After completion of sixty continuous months under the policy no look back shall be applied, and no policy or claim shall be contestable by the insurer on grounds of non-disclosure or misrepresentation, except on grounds of established fraud.`;
const K = "konkan", policy: Record<string, P> = {};
beforeAll(async () => {
  const pages = [{ page: 1, text: TEXT }];
  policy[K] = { pages, rules: await sortClauses(splitClauses(pages)), fields: { covered_since: "15/07/2024", sum_insured: "3,00,000", declared_illness: "Hypertension" }, unsure: [] };
  policy.old = { ...policy[K]!, fields: { covered_since: "01 Feb 2020", sum_insured: "3,00,000", declared_illness: "Nil" } };
});
const CASES: Case[] = [
  ["old", "On scrutiny of the records, it is observed that the insured is a known case of COPD since 2018, which was not revealed while proposing for insurance. The claim stands repudiated.", null, { admitted: "12-03-2026", diagnosis: "COPD" }, "not_declared", "strong"],
  ["old", "Misrepresentation of health status at inception. We regret our inability to admit the claim.", "4.4", { admitted: "01-02-2025" }, "not_declared", "strong"],
  ["old", "Misrepresentation of health status at inception. We regret our inability to admit the claim.", "4.4", { admitted: "31-01-2025", before: "no" }, "not_declared", "arguable"],
  [K, "Ailment is PED and the stipulated period under Excl01 is not completed.", "3.1", { admitted: "20-07-2026", diagnosis: "Hypertensive crisis" }, "ped_waiting", "strong"],
  [K, "Ailment is PED and the stipulated period under Excl01 is not completed.", "3.1", { admitted: "10-07-2026", diagnosis: "Hypertensive crisis" }, "ped_waiting", "insurer_right"],
  [K, "Inguinal hernia repair is inadmissible as per Excl02 during the initial period of cover.", "3.2", { admitted: "02-08-2025", diagnosis: "Inguinal hernia" }, "specific_waiting", "strong"],
  [K, "Ureteric stone removal is inadmissible as per Excl02 during the initial period of cover.", "3.2", { admitted: "02-02-2025", diagnosis: "Ureteric calculus", accident: "no" }, "specific_waiting", "insurer_right"],
  [K, "The surgery undergone is subject to a first year exclusion.", "3.2", { admitted: "02-02-2025", diagnosis: "Appendectomy for acute appendicitis" }, "specific_waiting", "arguable"],
  [K, "Total knee replacement is not covered in year one.", "3.2", { admitted: "02-02-2025", diagnosis: "Total knee replacement" }, "specific_waiting", "need_answer"],
  [K, "Kindly note that the histopathology report and the implant sticker have not been furnished in spite of our letters.", "4.2", { admitted: "02-08-2026" }, "papers_missing", "missing_paper"],
  [K, "The file is being closed as mandatory documents were not received.", "4.2", { admitted: "02-08-2026" }, "papers_missing", "arguable"],
  [K, "You had opted for a deluxe room which is beyond your entitlement of Rs 5,000 per day, hence the claim is denied.", "2.2", { admitted: "02-08-2026", room: "7,500" }, "room_rent", "arguable"],
  [K, "You had opted for a room which is beyond your entitlement.", "2.2", { admitted: "02-08-2026", room: "4,800" }, "room_rent", "strong"],
  [K, "The admission was mainly for investigation and evaluation and no active line of treatment was given.", null, { admitted: "02-08-2026" }, "other", "cannot_check"],
  [K, "The hospital is on our excluded providers list.", null, { admitted: "02-08-2026" }, "other", "cannot_check"],
  [K, "Policy was not in force on the date of admission as the renewal premium was not received.", null, { admitted: "02-08-2026" }, "other", "cannot_check"],
];

it("finds the right clause for every rule in a policy it has not seen", () => {
  expect(Object.fromEntries(policy[K]!.rules.map((r) => [r.rule, r.clause.number]))).toEqual({ ped_waiting: "3.1", specific_waiting: "3.2", moratorium: "4.4", room_rent: "2.2", claim_papers: "4.2" });
  for (const r of policy[K]!.rules) expect(isInPolicy(r.clause, policy[K]!.pages)).toBe(true);
});
describe("claims it has not seen", () => runCases("Fresh set", CASES, policy));
