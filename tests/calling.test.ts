import { expect, it } from "vitest";
import { callNeeds } from "@/lib/case/calling";

it("says what is missing before the insurer can be phoned", () => {
  const c = { hospital: "City Care", insurer: "Bharat Health", letter: false };
  expect(callNeeds({ ...c, kind: "new" })).toBe("problem");
  expect(callNeeds({ ...c, kind: "stay" })).toBe("problem");
  expect(callNeeds({ ...c, kind: "discharge", insurer: "" })).toBe("insurer");
  expect(callNeeds({ ...c, kind: "discharge", hospital: "" })).toBe("hospital");
  expect(callNeeds({ ...c, kind: "discharge" })).toBeNull();
  expect(callNeeds({ ...c, kind: "rejected" })).toBe("letter");
  expect(callNeeds({ ...c, kind: "rejected", hospital: "", letter: true })).toBeNull();
});
