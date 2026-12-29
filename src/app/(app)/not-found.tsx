import Link from "next/link";
export default function NotFound() {
  return <div className="py-10"><h1 className="text-3xl font-bold">We could not find this</h1><p className="mt-2 max-w-prose text-soft">The case may have been removed, or it belongs to someone else.</p><Link href="/cases" className="btn mt-5">See your cases</Link></div>;
}
