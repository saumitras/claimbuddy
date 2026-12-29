import { readFileSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { splitClauses } from "@/lib/claim/policy";
import { isListed, papersNamed, readPages, readPaper, reasonKind, sortClauses } from "@/lib/server/reader";

const FILES = ["health-card.jpg", "final-bill.jpg", "rejection-letter.jpg", "discharge-summary.pdf", "policy-bharat.pdf", "rejection-letter-imran.jpg", "policy-sahyadri.pdf"];
const type = (f: string) => (f.endsWith("pdf") ? "application/pdf" : "image/jpeg");

/** Reads the invented sample papers with the real models once, and keeps the result for the sample cases in the app. */
it("reads the sample papers", async () => {
  const papers = Object.fromEntries(await Promise.all(FILES.map(async (f) => [f, await readPaper(readFileSync(`samples/${f}`), type(f))] as const)));
  const policies = Object.fromEntries(await Promise.all(FILES.filter((f) => f.startsWith("policy")).map(async (f) => {
    const pages = await readPages(readFileSync(`samples/${f}`), type(f)), clauses = splitClauses(pages);
    return [f, { pages, clauses: clauses.length, rules: await sortClauses(clauses) }] as const;
  })));
  const reasons = Object.fromEntries(await Promise.all(([["rejection-letter.jpg", "policy-bharat.pdf"], ["rejection-letter-imran.jpg", "policy-sahyadri.pdf"]] as const).map(async ([l, p]) => {
    const all = splitClauses(policies[p]!.pages), listed = policies[p]!.rules.find((r) => r.rule === "specific_waiting")!.clause.text;
    return [l, await Promise.all(papers[l]!.reasons.map(async (r) => {
      const kind = await reasonKind(r.words), n = /\d+(?:\.\d+)*/.exec(r.clause ?? "")?.[0];
      return { kind, papers: kind === "papers_missing" ? await papersNamed(r.words) : [], clause: all.find((c) => c.number === n) ?? null, listed: kind === "specific_waiting" ? await isListed(papers[l]!.fields.diagnosis!, listed) : null };
    }))] as const;
  })));
  expect(reasons["rejection-letter.jpg"]!.map((r) => r.kind)).toEqual(["not_declared", "papers_missing"]);
  expect(reasons["rejection-letter-imran.jpg"]!.map((r) => r.kind)).toEqual(["specific_waiting"]);
  writeFileSync("samples/read.json", JSON.stringify({ papers, policies, reasons }, null, 1));
  for (const [f, p] of Object.entries(papers)) console.log(f, p.kind, JSON.stringify(p.fields), "unsure:", p.unsure.join(","));
});
