import "server-only";
import { claimFacts } from "@/lib/claim/check";
import { papersIn } from "@/lib/case/status";
import { isInPolicy, splitClauses } from "@/lib/claim/policy";
import { addEvent, getEvents } from "./cases";
import { db } from "./db";
import { getFile } from "./files";
import { isListed, papersNamed, readPages, reasonKind, sortClauses } from "./reader";

const pagesOf = async (fileId: string) => (await db()`select page, text from policy_pages where file_id = ${fileId} order by page`) as unknown as { page: number; text: string }[];

/** Reads a new policy or rejection letter in depth. Run it after papers are added. It only does what has not been done yet. */
export async function analyse(caseId: string): Promise<void> {
  let events = await getEvents(caseId);
  const papers = papersIn(events);
  const read = (fileId: string) => events.some((e) => e.body.type === "policy.read" && e.body.fileId === fileId);

  const policy = papers.find((p) => p.paper.kind === "policy");
  if (policy && !read(policy.fileId)) {
    const file = await getFile(policy.fileId);
    const pages = file ? await readPages(file.data, file.mime) : [];
    for (const p of pages) await db()`insert into policy_pages (file_id, page, text) values (${policy.fileId}, ${p.page}, ${p.text}) on conflict do nothing`;
    const clauses = splitClauses(pages);
    const rules = (await sortClauses(clauses)).filter((r) => isInPolicy(r.clause, pages));
    await addEvent(caseId, "ClaimBuddy", "system", { type: "policy.read", fileId: policy.fileId, pages: pages.length, clauses: clauses.length, rules });
    events = await getEvents(caseId);
  }

  const letter = papers.find((p) => p.paper.kind === "rejection_letter");
  if (!letter?.paper.reasons.length) return;
  const last = events.findLast((e) => e.body.type === "letter.read" && e.body.fileId === letter.fileId);
  const policyRead = events.findLast((e) => e.body.type === "policy.read");
  const illnessKnown = events.findLast((e) => e.body.type === "paper.read" && !!e.body.paper.fields.diagnosis);
  // Read again when the policy or the illness has become known since.
  if (last && last.id > Math.max(policyRead?.id ?? 0, illnessKnown?.id ?? 0)) return;

  const pages = policyRead?.body.type === "policy.read" ? await pagesOf(policyRead.body.fileId) : [];
  const clauses = splitClauses(pages);
  const specific = policyRead?.body.type === "policy.read" ? policyRead.body.rules.find((r) => r.rule === "specific_waiting")?.clause : undefined;
  const illness = claimFacts(events).diagnosis?.value;
  const reasons = await Promise.all(letter.paper.reasons.map(async (r) => {
    const kind = await reasonKind(r.words);
    const number = /\d+(?:\.\d+)*/.exec(r.clause ?? "")?.[0];
    return {
      kind, papers: kind === "papers_missing" ? await papersNamed(r.words) : [],
      clause: (number && clauses.find((c) => c.number === number)) || null,
      listed: kind === "specific_waiting" && specific && illness ? await isListed(illness, specific.text) : null,
    };
  }));
  await addEvent(caseId, "ClaimBuddy", "system", { type: "letter.read", fileId: letter.fileId, reasons });
}
