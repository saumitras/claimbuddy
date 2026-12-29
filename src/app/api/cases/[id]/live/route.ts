import { getSnapshot, onCaseChange } from "@/lib/server/live";
import { accessTo, whoami } from "@/lib/server/who";

export const dynamic = "force-dynamic";

/** Sends the whole case now, and again each time something is added to it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const who = await whoami();
  if (!(await accessTo(who, id))) return new Response(null, { status: 404 });
  const enc = new TextEncoder();
  let stop = () => {};
  const body = new ReadableStream<Uint8Array>({
    async start(ctl) {
      let sending = false, again = false, closed = false;
      const push = async () => {
        if (sending) { again = true; return; }
        sending = true;
        try {
          do {
            again = false;
            // Asked again each time, so someone who was removed stops seeing the case.
            const may = await accessTo(who, id), snap = may && (await getSnapshot(id, may, who!));
            if (!closed) ctl.enqueue(enc.encode(snap ? `data: ${JSON.stringify(snap)}\n\n` : "event: gone\ndata: {}\n\n"));
          } while (again && !closed);
        } catch (e) { console.error("live update failed:", (e as Error).message); }
        sending = false;
      };
      const off = await onCaseChange(id, push);
      const ping = setInterval(() => !closed && ctl.enqueue(enc.encode(": ping\n\n")), 20_000);
      stop = () => { if (closed) return; closed = true; off(); clearInterval(ping); try { ctl.close(); } catch {} };
      if (req.signal.aborted) return stop();
      req.signal.addEventListener("abort", stop);
      await push();
    },
    cancel() { stop(); },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
}
