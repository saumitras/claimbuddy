import { redirect } from "next/navigation";

/** This screen is now Compliance. Old links still work. */
export default function Safety() { redirect("/compliance"); }
