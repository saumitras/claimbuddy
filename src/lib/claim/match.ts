import { titleOf, type Paper, type PaperKind } from "@/lib/chat/papers";

/** "Operation theatre notes" and a paper headed "Operation notes" are the same thing. We only suggest it. The family says if it is right. */
const MEANS: [RegExp, PaperKind][] = [
  [/discharge/i, "discharge_summary"], [/\b(approval|authori[sz]ation)\b/i, "approval_letter"],
  [/prescri|consult|admission advice|advice for admission|doctor'?s? (note|advice)/i, "prescription"],
  [/operat|theat(re|er)|\bOT\b|surg|case (paper|sheet|note|record|file)|\bICP\b|indoor|in-?patient|progress|nursing|treatment (sheet|chart|record)/i, "hospital_record"],
  [/receipt|payment|pharmacy|medicine|chemist/i, "receipt"], [/\bbills?\b|invoice|break-?\s?up/i, "final_bill"],
  [/report|x-?ray|\bscan|\bMRI\b|\bCT\b|\blab|investigation|patholog|ultrasound|sonograph|\bUSG\b|\bECG\b|biopsy|histo/i, "test_report"],
  [/health card|insurance card|e-?card/i, "health_card"], [/policy/i, "policy"],
];
/** One stay has one of each of these, so the kind alone is enough. */
const ONE = new Set<PaperKind>(["discharge_summary", "final_bill", "health_card", "policy", "prescription", "approval_letter"]);
const PLAIN = new Set("the a an of and or for from with all any copy copies original signed stamped attested duly paper papers document documents report reports note notes record records sheet hospital patient patient's bill bills receipt receipts test tests medical detailed relevant required".split(" "));
const words = (s: string) => s.toLowerCase().replace(/x-?\s?ray/g, "xray").split(/[^a-z']+/).filter((w) => w.length > 1 && !PLAIN.has(w));
const same = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 5 && a.slice(0, 5) === b.slice(0, 5));

export function mayBe(name: string, papers: { fileId: string; paper: Paper }[]): { fileId: string; title: string } | null {
  const kind = MEANS.find(([r]) => r.test(name))?.[1], asked = words(name);
  let best: { score: number; fileId: string; title: string } | null = null;
  for (const { fileId, paper } of papers) {
    if (paper.kind === "rejection_letter") continue;
    const title = paper.fields.title ?? "", shared = asked.filter((w) => words(title).some((t) => same(w, t))).length;
    const right = paper.kind === kind, fits = right ? ONE.has(paper.kind) || !asked.length || shared > 0 : shared >= 2;
    const score = shared * 2 + (right ? 1 : 0);
    if (fits && score > (best?.score ?? 0)) best = { score, fileId, title: titleOf(paper) };
  }
  return best && { fileId: best.fileId, title: best.title };
}
