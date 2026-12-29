"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { post } from "@/components/post";
import type { Problem } from "@/lib/case/kind";

const KINDS = [{ id: "stay", name: "Going to hospital, or admitted", about: "Nothing is wrong yet. Keep every paper here, ready for the claim." }, { id: "discharge", name: "Discharge is stuck", about: "The patient is ready to leave but the insurance approval has not come." }, { id: "rejected", name: "The claim was rejected", about: "The insurer refused to pay, or paid only a part." }] as const;

export default function NewCase() {
  const router = useRouter();
  const [kind, setKind] = useState<Problem>("stay");
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const fields = [
    { name: "patientName", label: "Patient's name", required: true }, { name: "hospitalName", label: `Hospital${kind === "discharge" ? "" : ", if you know it"}`, required: kind === "discharge" },
    { name: "insurerName", label: "Insurance company", required: true }, { name: "claimNumber", label: "Claim number, if you have it", required: false },
  ];
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError("");
    const r = await post<{ id: string }>("/api/cases", { kind, ...Object.fromEntries(new FormData(e.currentTarget)) });
    if (r.ok) return router.push(`/cases/${r.data.id}${kind === "discharge" ? "" : "?tab=papers"}`);
    setError(r.error); setBusy(false);
  }
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-3xl font-bold tracking-[-0.02em]">New claim</h1>
      <form onSubmit={submit} className="mt-5 grid gap-4">
        <fieldset className="grid gap-3"><legend className="mb-2 font-semibold">What is happening?</legend>
          {KINDS.map((k) => (
            <label key={k.id} className="card flex cursor-pointer gap-3 p-4 has-checked:border-action has-checked:bg-action-wash has-checked:ring-1 has-checked:ring-action"><input type="radio" name="_kind" className="mt-0.5 size-[1.125rem] shrink-0 accent-[var(--color-action)]" checked={kind === k.id} onChange={() => setKind(k.id)} /><span><b className="block">{k.name}</b><span className="text-soft">{k.about}</span></span></label>
          ))}
        </fieldset>
        {fields.map((f) => <label key={f.name} className="grid gap-1 font-semibold">{f.label}<input name={f.name} required={f.required} minLength={f.required ? 2 : undefined} maxLength={f.name === "claimNumber" ? 60 : 120} className="field font-normal" /></label>)}
        <label className="grid gap-1 font-semibold">What has happened so far?<textarea name="summary" rows={3} maxLength={2000} className="field py-2 font-normal" /></label>
        {error && <p role="alert" className="text-alert">{error}</p>}
        <button className="btn" disabled={busy}>{busy ? "Saving" : "Start the claim"}</button>
        <p className="text-soft">{kind === "stay" ? "Next, add the health card and the policy." : kind === "discharge" ? "We call nobody until you approve it." : "Next, add the rejection letter and the policy."}</p>
      </form>
    </div>
  );
}
