"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { post } from "./post";
import { Card } from "./ui";

type Claim = { id: string; patient: string; others: number };
const claims = (n: number) => (n === 1 ? "1 claim" : `${n} claims`);

export function AccountForms({ name, gone, stays }: { name: string; gone: Claim[]; stays: Claim[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(""), [note, setNote] = useState<{ on: string; text: string; bad?: boolean } | null>(null), [asking, setAsking] = useState(false);
  async function run(on: string, url: string, body: unknown, done: string, method = "POST") {
    setBusy(on); setNote(null);
    const r = await post(url, body, method);
    setBusy(""); setNote(r.ok ? { on, text: done } : { on, text: r.error, bad: true });
    return r.ok;
  }
  const Note = ({ on }: { on: string }) => (note?.on === on ? <p role={note.bad ? "alert" : "status"} className={`mt-3 ${note.bad ? "text-alert" : "text-good"}`}>{note.text}</p> : null);
  return (
    <div className="grid gap-6">
      <Card title="Your name">
        <form className="flex flex-wrap items-end gap-3" onSubmit={async (e) => { e.preventDefault(); if (await run("name", "/api/me", { name: new FormData(e.currentTarget).get("name") }, "Saved.")) router.refresh(); }}>
          <label className="grid min-w-0 flex-[1_1_14rem] gap-1 text-soft">Shown to family members who share a claim with you<input name="name" defaultValue={name} required minLength={2} maxLength={80} autoComplete="name" className="field" /></label>
          <button className="btn-quiet" disabled={!!busy}>{busy === "name" ? "Saving" : "Save"}</button>
        </form>
        <Note on="name" />
      </Card>
      <Card title="Other phones and computers">
        <p className="text-soft">If you signed in on a phone or computer you no longer use, sign it out from here. This one stays signed in.</p>
        <button className="btn-quiet mt-4" disabled={!!busy} onClick={() => run("devices", "/api/me/devices", {}, "Done. Only this phone or computer is signed in now.")}>{busy === "devices" ? "Signing them out" : "Sign out all others"}</button>
        <Note on="devices" />
      </Card>
      <Card title="Delete your account">
        <p className="text-soft">{gone.length ? "This deletes your number, your name and the claims below, with their papers, voice notes, letters, and what was said on calls." : "This deletes your number and your name."}</p>
        <List title="Deleted" items={gone} note={(c) => (c.others ? `${c.others === 1 ? "1 person who can only look" : `${c.others} people who can only look`} will lose it too` : "")} />
        <List title="Stays with your family" items={stays} note={() => "You will no longer see it"} />
        {stays.length > 0 && <p className="mt-3 text-sm text-soft">Papers and messages you added to a claim that stays are kept with it. To remove them, open that claim and delete its papers first.</p>}
        {asking ? (
          <div role="alertdialog" aria-label="Delete your account" className="mt-4 rounded-xl border border-alert bg-alert-wash p-4">
            <p className="font-semibold">Delete your account{gone.length ? ` and ${claims(gone.length)}` : ""}? This cannot be undone.</p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button className="btn" disabled={!!busy} onClick={async () => { if (await run("delete", "/api/me", { claims: gone.map((c) => c.id) }, "", "DELETE")) window.location.assign("/enter?deleted=1"); }}>{busy === "delete" ? "Deleting" : "Yes, delete"}</button>
              <button className="btn-quiet" disabled={!!busy} onClick={() => setAsking(false)}>Keep my account</button>
            </div>
          </div>
        ) : <button className="btn-quiet mt-4 !text-alert" disabled={!!busy} onClick={() => { setNote(null); setAsking(true); }}>Delete my account</button>}
        <Note on="delete" />
        <p className="mt-4 text-sm text-soft">Sarvam, the service that reads papers and places calls, removes its copies of papers and voice notes within 8 days. Recordings of calls about a deleted claim stay in our Sarvam account, but nobody can open them from ClaimBuddy any more. A count of today&rsquo;s calls stays for up to two days, without your name or number.</p>
      </Card>
    </div>
  );
}

const List = ({ title, items, note }: { title: string; items: Claim[]; note: (c: Claim) => string }) => items.length > 0 && (
  <div className="mt-4"><h3 className="text-sm text-soft">{title}</h3><ul className="mt-1 divide-y divide-line border-y border-line">{items.map((c) => <li key={c.id} className="flex flex-wrap justify-between gap-x-4 py-2"><span className="font-semibold">{c.patient}</span><span className="text-soft">{note(c)}</span></li>)}</ul></div>
);
