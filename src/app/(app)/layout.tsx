import { Shell } from "@/components/shell";
import { Welcome } from "@/components/welcome";
import { overview } from "@/lib/server/overview";
import { profile } from "@/lib/server/who";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { who, items } = await overview();
  const me = who.kind === "person" ? await profile(who.phone) : null;
  if (me && !me.agreed) return <Welcome claims={items.length} />;
  const live = items.filter((i) => !i.closed);
  const counts = { cases: items.length, late: live.flatMap((i) => i.follow).filter((f) => f.state === "late").length, turn: live.filter((i) => i.status.whoActs === "family").length };
  return <Shell who={who.kind} name={who.kind === "team" ? "ClaimBuddy team" : who.kind === "guest" ? "Guest" : me?.name || `Number ending ${who.phone.slice(-4)}`} counts={counts}>{children}</Shell>;
}
