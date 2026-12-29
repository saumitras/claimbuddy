import { papersIn } from "@/lib/case/status";
import { bundle } from "@/lib/claim/bundle";
import { getCase, getEvents } from "@/lib/server/cases";
import { getFile } from "@/lib/server/files";
import { refuse } from "@/lib/server/who";

/** All papers of a claim as one PDF, to hand to the insurer or the Ombudsman. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, no = await refuse(id, "view");
  if (no) return no;
  const c = (await getCase(id))!, papers = papersIn(await getEvents(id));
  const sheets = (await Promise.all(papers.map(async ({ fileId, at, paper }) => { const f = await getFile(fileId); return f && f.caseId === id ? [{ paper, at, mime: f.mime, data: new Uint8Array(f.data) }] : []; }))).flat();
  if (!sheets.length) return new Response("There are no papers in this claim yet.", { status: 404 });
  const name = c.patientName.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "claim";
  return new Response(new Uint8Array(await bundle(c, sheets, new Date())), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="papers-${name}.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
