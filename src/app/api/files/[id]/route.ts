import { getFile } from "@/lib/server/files";
import { refuse } from "@/lib/server/who";

const SHOWN = new Set(["image/jpeg", "image/png", "application/pdf", "audio/ogg", "audio/wav"]);

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const f = await getFile((await params).id);
  const no = f && (await refuse(f.caseId, "view"));
  if (no) return no;
  if (!f) return new Response("This file was deleted.", { status: 404 });
  return new Response(new Uint8Array(f.data), {
    headers: {
      "Content-Type": SHOWN.has(f.mime) ? f.mime : "application/octet-stream", "Content-Length": String(f.data.length),
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'",
    },
  });
}
