"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bell, Building2, CalendarClock, CircleUser, FileText, FolderOpen, Gauge, House, LogOut, Mail, Megaphone, Menu, MessageCircle, Mic, Phone, Plus, Search, ShieldCheck, X, type LucideIcon } from "lucide-react";

type Counts = { cases: number; late: number; turn: number };
type Entry = { href: string; name: string; Icon: LucideIcon; count?: keyof Counts };
const ITEMS: Entry[] = [
  { href: "/", name: "Overview", Icon: House }, { href: "/cases", name: "Claims", Icon: FolderOpen, count: "turn" }, { href: "/followups", name: "Follow-ups", Icon: CalendarClock, count: "late" },
  { href: "/calls", name: "Calls", Icon: Phone }, { href: "/papers", name: "Papers", Icon: FileText }, { href: "/letters", name: "Letters", Icon: Mail }, { href: "/socials", name: "Socials", Icon: Megaphone }, { href: "/practice", name: "Hearing practice", Icon: Mic },
];
const CHAT: Entry = { href: "/chat", name: "Chat", Icon: MessageCircle };
const MORE: Entry[] = [{ href: "/score", name: "Claim scores", Icon: Gauge }, { href: "/desks", name: "Hospitals and insurers", Icon: Building2 }, { href: "/compliance", name: "Compliance", Icon: ShieldCheck }];

// eslint-disable-next-line @next/next/no-img-element -- a tiny local file
export const Brand = ({ size = 32 }: { size?: number }) => (
  <span lang="en" className="flex items-center gap-2.5 text-ink"><img src="/icon.svg" alt="" width={size} height={size} /><span className="leading-tight"><span className="block text-[1.0625rem] font-bold tracking-[-0.02em]">ClaimBuddy</span><span className="block whitespace-nowrap text-xs font-normal text-soft">Powered by Sarvam AI</span></span></span>
);

export function Shell({ children, who, name, counts }: { children: React.ReactNode; who: "team" | "person" | "guest"; name: string; counts: Counts }) {
  const path = usePathname(), router = useRouter();
  const [open, setOpen] = useState(false);
  const on = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    // Lists change when a desk answers or someone writes on WhatsApp. A case screen keeps itself up to date.
    const t = setInterval(() => { if (document.visibilityState === "visible" && !/^\/(cases\/.|new|add|account|chat|practice\/)/.test(window.location.pathname)) router.refresh(); }, 15_000);
    return () => clearInterval(t);
  }, [router]);
  async function leave() { await fetch("/api/session", { method: "DELETE" }).catch(() => null); window.location.assign("/enter"); }

  const list = (items: Entry[]) => (
    <ul className="grid gap-0.5">
      {items.map(({ href, name, Icon, count }) => (
        <li key={href}>
          <Link href={href} aria-current={on(href) ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded-lg px-2.5 font-semibold transition-colors lg:min-h-9 ${on(href) ? "bg-action-wash text-action" : "text-[#33415a] hover:bg-wash"}`}>
            <Icon size={17} strokeWidth={1.7} aria-hidden className={on(href) ? "" : "text-soft"} /><span className="flex-1">{name}</span>
            {!!count && counts[count] > 0 && <span className={`text-sm tabular-nums ${count === "late" ? "rounded-md bg-alert-wash px-1.5 text-alert" : on(href) ? "" : "text-soft"}`}>{counts[count]}<span className="sr-only">{count === "late" ? " late" : " need you"}</span></span>}
          </Link>
        </li>
      ))}
    </ul>
  );
  const menu = <nav aria-label="Main" className="grid gap-4">{list(who === "person" ? [ITEMS[0]!, CHAT, ...ITEMS.slice(1)] : ITEMS)}<div className="border-t border-line pt-4">{list(MORE)}</div></nav>;
  const account = (
    <div className="mt-auto flex items-center gap-2 border-t border-line pl-2.5 pt-3">
      {who === "person" ? <Link href="/account" aria-current={on("/account") ? "page" : undefined} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg font-semibold hover:text-action aria-[current]:text-action lg:min-h-9"><CircleUser size={17} strokeWidth={1.7} aria-hidden className="shrink-0 text-soft" /><span className="truncate">{name}</span><span className="sr-only">, your account</span></Link> : <span className="min-w-0 flex-1 truncate text-soft">{name}</span>}
      <button onClick={leave} className="grid size-11 place-items-center rounded-lg text-soft hover:bg-wash hover:text-ink lg:size-9" aria-label={who === "guest" ? "Leave the samples" : "Sign out"}><LogOut size={17} strokeWidth={1.7} aria-hidden /></button>
    </div>
  );

  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[14.5rem_1fr]">
      <a href="#main" className="sr-only z-50 rounded bg-card p-3 focus:not-sr-only focus:absolute">Skip to the page</a>
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 overflow-y-auto border-r border-line bg-card px-3 pb-3 pt-4 lg:flex"><Link href="/" className="px-2">{<Brand />}</Link>{menu}{account}</aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-card/95 px-4 backdrop-blur sm:px-6 lg:px-10">
          <button className="-ml-2.5 grid size-11 shrink-0 place-items-center lg:hidden" onClick={() => setOpen(true)} aria-label="Open the menu"><Menu size={20} strokeWidth={1.7} aria-hidden /></button>
          <form action="/cases" role="search" className="relative -ml-2 max-w-sm flex-1">
            <Search size={16} strokeWidth={1.7} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-soft" />
            <input name="q" type="search" aria-label="Search claims" placeholder="Patient, hospital or claim number" className="h-10 w-full rounded-lg bg-transparent pl-9 pr-3 text-base placeholder:text-soft hover:bg-wash focus:bg-wash lg:h-9 lg:text-[0.875rem]" />
          </form>
          <Link href="/followups" className="relative ml-auto grid size-11 shrink-0 place-items-center rounded-lg hover:bg-wash lg:size-9" aria-label={counts.late ? `${counts.late} late follow-ups` : "Follow-ups"}>
            <Bell size={18} strokeWidth={1.7} aria-hidden />{counts.late > 0 && <span aria-hidden className="absolute right-2.5 top-2.5 size-2 rounded-full bg-alert ring-2 ring-card lg:right-1.5 lg:top-1.5" />}
          </Link>
          {who === "guest" ? <a href="/enter#start" className="btn">Sign in</a> : <><Link href="/add" className="btn-quiet max-lg:!hidden">Add a paper</Link><Link href="/new" className="btn max-sm:!hidden"><Plus aria-hidden /> New claim</Link></>}
        </header>
        <main id="main" className="mx-auto max-w-[76rem] px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-16">
          {who === "guest" && <p className="mb-5 text-sm text-soft">These are sample claims. The people, companies and desk replies are invented.</p>}
          {children}
          <p className="mt-12 text-center text-xs text-soft lg:hidden">Powered by Sarvam AI</p>
        </main>
      </div>

      <nav aria-label="Shortcuts" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        <Tab {...ITEMS[0]!} on={on("/")} /><Tab {...ITEMS[1]!} on={on("/cases")} n={counts.turn} />
        <Link href="/add" className="grid min-h-16 content-center justify-items-center gap-1 text-xs font-semibold text-soft"><span className="grid h-[1.375rem] w-9 place-items-center rounded-full bg-action text-on-action"><Plus size={17} aria-hidden /></span>Add</Link>
        {who === "person" ? <Tab {...CHAT} on={on("/chat")} /> : <Tab {...ITEMS[2]!} on={on("/followups")} n={counts.late} />}
        <button onClick={() => setOpen(true)} className="grid min-h-16 content-center justify-items-center gap-1 text-xs font-semibold text-soft"><Menu size={22} strokeWidth={1.6} aria-hidden />More</button>
      </nav>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
          <button aria-label="Close the menu" tabIndex={-1} className="absolute inset-0 bg-ink/35" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[17rem] flex-col gap-4 overflow-y-auto bg-card px-3 pb-3 pt-3 shadow-2xl">
            <div className="flex items-center justify-between pl-2"><Brand /><button autoFocus className="grid size-11 place-items-center" onClick={() => setOpen(false)} aria-label="Close the menu"><X size={20} strokeWidth={1.7} aria-hidden /></button></div>
            {menu}{account}
          </div>
        </div>
      )}
    </div>
  );
}
const Tab = ({ href, name, Icon, on, n }: Entry & { on: boolean; n?: number }) => (
  <Link href={href} aria-current={on ? "page" : undefined} className={`relative grid min-h-16 content-center justify-items-center gap-1 text-xs font-semibold ${on ? "text-action" : "text-soft"}`}>
    <Icon size={22} aria-hidden strokeWidth={1.6} />{name}
    {!!n && <span className="absolute left-1/2 top-2 ml-2 grid h-4 min-w-4 place-items-center rounded-full bg-alert px-1 text-[0.6875rem] font-bold leading-none text-white">{n}</span>}
  </Link>
);
