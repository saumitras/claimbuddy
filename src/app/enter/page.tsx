import type { Metadata } from "next";
import { Landing } from "@/components/landing";
import { RememberLanguage } from "@/components/remember-language";
import { scripts } from "./fonts";

export const metadata: Metadata = {
  title: { absolute: "ClaimBuddy, powered by Sarvam AI" },
  description: "ClaimBuddy takes your health insurance claim off your hands. It reads the papers, phones the hospital and the insurer, keeps after them and writes the letters.",
};

export default function Enter() {
  return <div className={`landing ${scripts}`}><RememberLanguage /><Landing /></div>;
}
