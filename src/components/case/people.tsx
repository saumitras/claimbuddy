import { useState } from "react";
import { Card, Pill } from "../ui";
import type { View } from "./screen";

export function PeopleTab({ v }: { v: View }) {
  const { snap, canEdit, act } = v;
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [removing, setRemoving] = useState<string | null>(null);
  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
      <Card title="Who can see this case">
        {!snap.people.length ? <p className="text-soft">Nobody from the family has been added yet.</p> : (
          <ul className="divide-y divide-line">{snap.people.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><span><b>{p.name || "Family member"}</b><span className="block text-soft">{p.phone}</span></span>
              <span className="flex items-center gap-2"><Pill>{p.role === "approve" ? "Can approve" : "Can view"}</Pill>{canEdit && (removing === p.id ? <><button className="link" onClick={async () => { setError(await act({ do: "person.remove", id: p.id })); setRemoving(null); }}>Yes, remove</button><button className="link" onClick={() => setRemoving(null)}>Keep</button></> : <button className="min-h-11 px-2 text-soft hover:text-alert lg:min-h-9" aria-label={`Remove ${p.name || p.phone}`} onClick={() => setRemoving(p.id)}>Remove</button>)}</span></li>
          ))}</ul>
        )}
      </Card>
      {canEdit && (
        <Card title="Add a family member">
          <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); const form = e.currentTarget; setBusy(true); const x = await act({ do: "person.add", ...Object.fromEntries(new FormData(form)) }); setError(x); if (!x) form.reset(); setBusy(false); }}>
            <label className="grid gap-1 font-semibold">Name<input name="name" required maxLength={80} className="field font-normal" /></label>
            <label className="grid gap-1 font-semibold">Mobile number<input name="phone" type="tel" inputMode="tel" required maxLength={20} className="field font-normal" placeholder="10 digits" /></label>
            <label className="grid gap-1 font-semibold">What can they do?<select name="role" className="field font-normal"><option value="view">Only see the case</option><option value="approve">See it, approve calls and add papers</option></select></label>
            <button className="btn justify-self-start" disabled={busy}>Add</button>
          </form>
          <p className="mt-4 text-soft">We never message anyone first. Ask them to sign in to ClaimBuddy with this mobile number. This claim is there when they do.</p>
        </Card>
      )}
      {error && <p role="alert" className="text-alert">{error}</p>}
    </div>
  );
}
