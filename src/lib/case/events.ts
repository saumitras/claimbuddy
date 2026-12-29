import { z } from "zod";
import { Paper } from "@/lib/chat/papers";
import { Clause, PolicyRule, ReasonKind } from "@/lib/claim/policy";

export const Desk = z.enum(["hospital", "insurer"]);
export type Desk = z.infer<typeof Desk>;

/** The things a desk call tries to find out. */
export const Topic = z.enum([
  "sent", "sent_at", "reference", "missing", "send_by", "resend",
  "received", "received_at", "check_reference", "waiting_for", "decision", "decision_by", "resend_to", "callback",
  "reject_reason", "reject_proof", "reject_papers", "review", "review_to", "review_by",
  /** Asked when we press: who has the file, who can decide, and proof that we complained. */
  "owner", "senior", "complaint",
]);
export type Topic = z.infer<typeof Topic>;

/** What a desk's reply did. Prism decides this. */
export const ReplyKind = z.enum(["answered", "gave_time", "asked_for_paper", "blamed_other", "checking", "dodged", "refused"]);
export type ReplyKind = z.infer<typeof ReplyKind>;

/** Who has to send a missing paper. */
export const Sender = z.enum(["family", "hospital", "insurer"]);
export type Sender = z.infer<typeof Sender>;

/** Things only the family can tell us. */
export const FactKey = z.enum(["covered_since", "admitted_on", "had_before", "accident", "room_rent", "extra_charges"]);
export type FactKey = z.infer<typeof FactKey>;
export const LetterKind = z.enum(["review", "delay", "ombudsman"]);
export type LetterKind = z.infer<typeof LetterKind>;

/** Where a family can post in public. */
export const Network = z.enum(["x", "linkedin"]);
export type Network = z.infer<typeof Network>;

const call = { callId: z.string(), desk: Desk };

export const EventBody = z.discriminatedUnion("type", [
  z.object({ type: z.literal("case.opened"), summary: z.string() }),
  z.object({ type: z.literal("message.received"), text: z.string(), language: z.string().optional(), voice: z.boolean().optional(), fileId: z.string().optional() }),
  /** fromFiles: it repeats something from a paper or voice note, so it goes when they are deleted. */
  z.object({ type: z.literal("message.sent"), text: z.string(), language: z.string().optional(), fromFiles: z.boolean().optional() }),
  z.object({ type: z.literal("paper.read"), fileId: z.string(), paper: Paper }),
  z.object({ type: z.literal("case.updated"), changes: z.record(z.string(), z.string()), fromPaper: z.boolean() }),
  /** The stay got stuck, or the claim was refused, or it turned out to be nothing. */
  z.object({ type: z.literal("kind.changed"), to: z.enum(["stay", "discharge", "rejected"]) }),
  z.object({ type: z.literal("papers.deleted"), count: z.number() }),
  /** What each reason in a rejection letter is about, in the same order as the letter. */
  z.object({ type: z.literal("letter.read"), fileId: z.string(), reasons: z.array(z.object({ kind: ReasonKind, papers: z.array(z.string()), clause: Clause.nullable(), listed: z.enum(["yes", "no"]).nullable() })) }),
  /** The clauses of a policy we may need, word for word. */
  z.object({ type: z.literal("policy.read"), fileId: z.string(), pages: z.number(), clauses: z.number(), rules: z.array(PolicyRule) }),
  z.object({ type: z.literal("fact.told"), key: FactKey, value: z.string().max(200) }),
  /** A paper the insurer said was missing. */
  z.object({ type: z.literal("paper.have"), name: z.string().max(200), fileId: z.string() }),
  /** We asked whether a paper in the claim is the missing one, and it is not. */
  z.object({ type: z.literal("paper.not"), name: z.string().max(200), fileId: z.string() }),
  z.object({ type: z.literal("letter.made"), letterId: z.string(), kind: LetterKind, text: z.string().max(20_000), edited: z.boolean(), fromFiles: z.literal(true) }),
  z.object({ type: z.literal("letter.sent"), letterId: z.string(), kind: LetterKind, on: z.iso.date() }),
  z.object({ type: z.literal("outcome.told"), result: z.enum(["paid", "part_paid", "refused"]), amount: z.number().nullable() }),
  /** A desk did not do what it said it would, by the time it gave. */
  z.object({ type: z.literal("promise.missed"), desk: Desk, topic: Topic, dueAt: z.iso.datetime() }),
  z.object({ type: z.literal("member.added"), name: z.string().max(80), role: z.enum(["approve", "view"]) }),
  z.object({ type: z.literal("member.removed"), name: z.string() }),
  z.object({ type: z.literal("practice.done"), question: z.string(), said: z.string(), points: z.array(z.object({ text: z.string(), made: z.boolean() })), fromFiles: z.literal(true) }),
  /** followUp: the family also agreed to one more call if a promised time passes. */
  z.object({ type: z.literal("calls.approved"), desks: z.array(Desk).min(1), followUp: z.boolean().optional() }),
  /** The family told us to keep phoning the insurer until there is a result. This is their yes to those calls. */
  z.object({ type: z.literal("hound.on") }),
  z.object({ type: z.literal("hound.off"), why: z.enum(["family", "won", "refused", "long", "phone"]) }),
  /** How many hours the insurer gets before a public post is ready, and what the family did with the post. */
  z.object({ type: z.literal("social.limit"), hours: z.number().int().positive() }),
  z.object({ type: z.literal("social.saved"), network: Network, text: z.string().max(3000) }),
  z.object({ type: z.literal("social.posted"), network: Network, text: z.string().max(3000) }),
  z.object({ type: z.literal("call.placed"), ...call }),
  z.object({
    type: z.literal("call.answer"), ...call,
    topic: Topic,
    /** The desk's own words. */
    said: z.string(),
    kind: ReplyKind,
    yes: z.boolean().nullable(),
    text: z.string().nullable(),
    at: z.iso.datetime().nullable(),
    /** "relative" means we worked the time out from words like "an hour ago". */
    timeBasis: z.enum(["clock", "relative"]).nullable(),
    /** For a missing paper: who has to send it, if they said. */
    from: Sender.nullable().default(null),
    /** They sent us to someone senior, or said they are the one handling it. */
    points: z.enum(["senior", "self"]).nullable().optional(),
  }),
  z.object({ type: z.literal("call.ended"), ...call, outcome: z.enum(["talked", "voicemail", "no_answer", "failed"]), seconds: z.number().nullable() }),
]);
export type EventBody = z.infer<typeof EventBody>;

export const Door = z.enum(["whatsapp", "call", "app", "system"]);
export type Door = z.infer<typeof Door>;

export type CaseEvent = { id: number; caseId: string; at: Date; actor: string; door: Door; body: EventBody };
