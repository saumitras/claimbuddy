import type { Metadata } from "next";
import Link from "next/link";
import { ChatRoom } from "@/components/chat";
import { Empty, PageHead } from "@/components/ui";
import { getChat } from "@/lib/server/chat";
import { whoami } from "@/lib/server/who";

export const metadata: Metadata = { title: "Chat" };

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ claim?: string }> }) {
  const who = await whoami();
  if (who?.kind !== "person") return <><PageHead title="Chat" /><Empty action={<a href="/enter#start" className="btn">Sign in</a>}>Sign in with your mobile number to tell ClaimBuddy what happened, by voice, text or photo.</Empty></>;
  const chat = await getChat(who.phone), { claim } = await searchParams;
  return <ChatRoom initial={chat} claim={claim === "new" ? "new" : (chat.claims.find((c) => c.id === claim)?.id ?? null)} now={Date.now()} />;
}
