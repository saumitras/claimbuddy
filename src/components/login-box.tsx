"use client";
import { useEffect, useState } from "react";
import { errorIn, type Text } from "@/lib/landing/languages";
import { post } from "./post";

/** Sign in with a mobile number and the code we text to it. */
export function LoginBox({ t }: { t: Text }) {
  const put = (line: string, value: React.ReactNode) => { const [a, b] = line.split("{n}"); return <>{a}{value}{b}</>; };
  const [phone, setPhone] = useState(""), [sent, setSent] = useState(false), [code, setCode] = useState(""), [test, setTest] = useState(""), [own, setOwn] = useState(false);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [wait, setWait] = useState(0);
  const waiting = wait > 0;
  useEffect(() => { if (!waiting) return; const t = setInterval(() => setWait((n) => n - 1), 1000); return () => clearInterval(t); }, [waiting]);

  async function send() {
    setBusy(true); setError("");
    const r = await post<{ wait: number; test?: string }>("/api/session/code", { phone });
    if (r.ok) { setSent(true); setOwn(false); setCode(""); setWait(r.data.wait); setTest(r.data.test ?? ""); } else setError(r.error);
    setBusy(false);
  }
  async function check(value: string) {
    setBusy(true); setError("");
    const r = await post("/api/session/code", { phone, code: value }, "PUT");
    if (r.ok) return window.location.assign("/");
    setError(r.error); setCode(""); setBusy(false);
  }
  const note = error && <p role="alert" className="mt-3 text-alert">{errorIn(t, error)}</p>;

  if (!sent) return (
    <form className="mt-4" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <label htmlFor="phone" className="font-semibold">{t.phone}</label>
      <div className="mt-1 flex items-stretch">
        <span aria-hidden className="grid place-items-center rounded-l-lg border border-r-0 border-[#d5dce7] bg-wash px-3 text-soft">+91</span>
        <input id="phone" type="tel" inputMode="tel" autoComplete="tel-national" required maxLength={16} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t.digits10} className="field !rounded-l-none" />
      </div>
      <button className="btn mt-3 w-full" disabled={busy}>{busy ? t.sending : t.sendCode}</button>
      {note}
      {error.startsWith("Signing in is not open") && <button type="button" className="link mt-2" onClick={() => { setOwn(true); setSent(true); setCode(""); setTest(""); setError(""); }}>{t.haveCode}</button>}
    </form>
  );
  return (
    <form className="mt-4" onSubmit={(e) => { e.preventDefault(); void check(code); }}>
      <label htmlFor="code" className="font-semibold">{own ? t.haveCode : put(t.codeSent, phone.replace(/\D/g, "").slice(-4))}</label>
      <input id="code" autoFocus inputMode="numeric" autoComplete="one-time-code" required maxLength={7} value={code} placeholder={t.digits6} className="field mt-1 !text-xl tabular-nums tracking-[0.2em] placeholder:tracking-normal"
        onChange={(e) => { const d = e.target.value.replace(/\D/g, "").slice(0, 6); setCode(d); if (d.length === 6 && !busy) void check(d); }} />
      {test && <p className="mt-2 rounded-lg bg-turn-wash px-3 py-2 text-turn-ink" role="status">{put(t.testCode, <b className="tabular-nums">{test}</b>)}</p>}
      <button className="btn mt-3 w-full" disabled={busy || code.length < 6}>{busy ? t.checking : t.signIn}</button>
      {note}
      <p className="mt-3 flex flex-wrap gap-x-4 text-soft">
        {own ? null : waiting ? <span className="tabular-nums">{put(t.newCodeIn, wait)}</span> : <button type="button" className="link" disabled={busy} onClick={() => void send()}>{t.newCode}</button>}
        <button type="button" className="link" disabled={busy} onClick={() => { setSent(false); setError(""); }}>{t.changeNumber}</button>
      </p>
    </form>
  );
}
