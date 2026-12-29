"use client";
import { useState } from "react";
import { post } from "./post";
import { Brand } from "./shell";

/** Shown once, before anything a new person adds is read. */
export function Welcome({ claims }: { claims: number }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  async function start(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError("");
    const r = await post("/api/me", { name: new FormData(e.currentTarget).get("name") });
    if (r.ok) return window.location.reload();
    setError(r.error); setBusy(false);
  }
  async function leave() { await fetch("/api/session", { method: "DELETE" }).catch(() => null); window.location.assign("/enter"); }
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center p-5">
      <form onSubmit={start} className="card lift p-6 sm:p-7">
        <Brand />
        <h1 className="mt-6 text-2xl font-bold">You are signed in. One thing first.</h1>
        {claims > 0 && <p className="mt-2">{claims === 1 ? "Someone has shared a claim with you." : `Someone has shared ${claims} claims with you.`}</p>}
        <p className="mt-2 text-soft">To help, we read and save the messages, voice notes and papers you add here or on WhatsApp. Sarvam AI, an Indian company, reads them for us. You can delete your papers at any time.</p>
        <p lang="hi" className="mt-2 text-soft">मदद करने के लिए हम आपके messages, voice notes और papers पढ़ते और save करते हैं। इन्हें हमारे लिए Sarvam AI पढ़ता है। आप अपने papers कभी भी delete कर सकते हैं।</p>
        <label className="mt-5 grid gap-1 font-semibold">Your name<input name="name" required minLength={2} maxLength={80} autoComplete="name" className="field font-normal" /></label>
        {error && <p role="alert" className="mt-3 text-alert">{error}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2"><button className="btn flex-1" disabled={busy}>{busy ? "Saving" : "I agree, start"}</button><button type="button" className="min-h-11 px-2 text-soft hover:text-ink lg:min-h-9" onClick={leave}>No, sign out</button></div>
      </form>
    </main>
  );
}
