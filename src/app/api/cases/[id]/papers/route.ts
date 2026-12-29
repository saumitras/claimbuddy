import { analyse } from "@/lib/server/analyse";
import { addEvent } from "@/lib/server/cases";
import { deletePapers, typeOf } from "@/lib/server/files";
import { keepPaper } from "@/lib/server/intake";
import { mayRead, READ_ENOUGH } from "@/lib/server/limits";
import { readPaper } from "@/lib/server/reader";
import { notAgreed, refuse, whoami } from "@/lib/server/who";

type Props = { params: Promise<{ id: string }> };
const MAX = 9 * 1024 * 1024;

/** Reads one paper and adds it to the case. `answers` names a paper the insurer said was missing. */
export async function POST(req: Request, { params }: Props) {
  const { id } = await params;
  const no = (await refuse(id, "approve")) ?? (await notAgreed());
  if (no) return no;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file"), answers = form?.get("answers");
  if (!(file instanceof File) || !file.size) return Response.json({ error: "Choose a photo or a PDF." }, { status: 400 });
  if (file.size > MAX) return Response.json({ error: "This file is over 9 MB. Send a photo of the page, or a smaller PDF." }, { status: 413 });
  const data = new Uint8Array(await file.arrayBuffer()), mime = typeOf(data);
  if (!mime) return Response.json({ error: "Only JPG and PNG photos and PDF files can be read." }, { status: 415 });
  const who = await whoami();
  if (who?.kind === "person" && !(await mayRead(who.phone, 1))) return Response.json({ error: READ_ENOUGH }, { status: 429 });
  try {
    const paper = await readPaper(data, mime);
    if (paper.kind === "id_proof") return Response.json({ error: "That is an identity card. We do not need it, so it was not kept." }, { status: 422 });
    if (paper.kind === "unreadable") return Response.json({ error: "We could not read this. Take the photo again, with the whole page in good light." }, { status: 422 });
    const { fileId } = await keepPaper(id, { paper, data, mime }, "app");
    if (typeof answers === "string" && answers.trim()) await addEvent(id, "Family", "app", { type: "paper.have", name: answers.trim().slice(0, 200), fileId });
    await analyse(id);
    return Response.json({ kind: paper.kind });
  } catch (e) {
    console.error("paper from the app failed:", (e as Error).message);
    return Response.json({ error: "We could not finish reading this paper. Try again in a minute." }, { status: 502 });
  }
}

export async function DELETE(_: Request, { params }: Props) {
  const { id } = await params;
  return (await refuse(id, "approve")) ?? Response.json({ deleted: await deletePapers(id, "app") });
}
