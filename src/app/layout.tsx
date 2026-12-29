import type { Metadata, Viewport } from "next";
import { Geist, Noto_Sans_Devanagari } from "next/font/google";
import "./globals.css";

const latin = Geist({ subsets: ["latin", "latin-ext"], variable: "--font-latin" });
const deva = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-deva" });

export const metadata: Metadata = {
  title: { default: "ClaimBuddy", template: "%s | ClaimBuddy" },
  description: "Help for families with a stuck or rejected health insurance claim.",
  robots: { index: false },
  appleWebApp: { capable: true, title: "ClaimBuddy" },
};
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" suppressHydrationWarning className={`${latin.variable} ${deva.variable}`}><body className="font-sans antialiased">{children}</body></html>;
}
