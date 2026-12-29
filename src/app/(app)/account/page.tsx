import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountForms } from "@/components/account";
import { PageHead } from "@/components/ui";
import { whatGoes } from "@/lib/server/account";
import { profile, whoami } from "@/lib/server/who";

export const metadata: Metadata = { title: "Your account" };

export default async function Account() {
  const who = await whoami();
  if (who?.kind !== "person") redirect("/");
  const [me, { gone, stays }] = await Promise.all([profile(who.phone), whatGoes(who.phone)]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHead title="Your account" about={`Signed in with the mobile number ending ${who.phone.slice(-4)}.`} />
      <AccountForms name={me.name} gone={gone} stays={stays} />
    </div>
  );
}
