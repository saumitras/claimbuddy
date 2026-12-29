import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { readPaper } from "@/lib/server/reader";

/** A card printed by a TPA: two numbers, "for identification purpose only", and rules that name voter ID and passport. */
it.concurrent.each([1, 2, 3, 4, 5])("reads a TPA card, not an identity card (%i)", async () => {
  const p = await readPaper(readFileSync("samples/health-card-tpa.jpg"), "image/jpeg");
  console.log(JSON.stringify(p));
  expect(p.kind).toBe("health_card");
  expect(p.fields).toMatchObject({ patient_name: "Meena Suresh Joshi", member_id: "SHK5-0099120446" });
  expect(p.fields.insurer_name).toMatch(/Bharat Health/); expect(p.fields.tpa_name).toMatch(/Sahayak/);
  // "Valid From" is not proof of how long they have been covered, and no policy number is printed.
  expect(p.fields.covered_since).toBeUndefined(); expect(p.fields.policy_number).toBeUndefined();
}, 100_000);
