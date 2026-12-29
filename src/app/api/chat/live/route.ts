import { getChat } from "@/lib/server/chat";
import { onCaseChange } from "@/lib/server/live";
import { stillIn, whoami } from "@/lib/server/who";

export const dynamic = "force-dynamic";

/** Sends the conversation now, and again each time a line is added, from the app, WhatsApp or a finished call. A call that starts or ends counts too. */
export async function GET(req: Request) {
  const who = await whoami();
  if (who?.kind !== "person") return new Response(null, { status: 404 });
  const enc = new TextEncoder();
  let stop = () => {};
  const body = new ReadableStream<Uint8Array>({
    async start(ctl) {
      let sending = false, again = false, closed = false;
      const claims = new Map<string, () => void>();
      const push = async () => {
        if (sending) { again = true; return; }
        sending = true;
        try {
          do {
            again = false;
            // Asked again each time, so a device that was signed out stops getting messages.
            const chat = (await stillIn(who)) && (await getChat(who.phone));
            if (!closed) ctl.enqueue(enc.encode(chat ? `data: ${JSON.stringify(chat)}\n\n` : "event: gone\ndata: {}\n\n"));
            for (const c of (chat || undefined)?.claims ?? []) if (!closed && !claims.has(c.id)) { claims.set(c.id, await onCaseChange(c.id, push)); if (closed) claims.get(c.id)!(); }
          } while (again && !closed);
        } catch (e) { console.error("live chat failed:", (e as Error).message); }
        sending = false;
      };
      const off = await onCaseChange(`chat:${who.phone}`, push);
      const ping = setInterval(() => !closed && ctl.enqueue(enc.encode(": ping\n\n")), 20_000);
      stop = () => { if (closed) return; closed = true; off(); claims.forEach((end) => end()); clearInterval(ping); try { ctl.close(); } catch {} };
      if (req.signal.aborted) return stop();
      req.signal.addEventListener("abort", stop);
      await push();
    },
    cancel() { stop(); },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
}
