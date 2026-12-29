import { Noto_Sans_Bengali, Noto_Sans_Gujarati, Noto_Sans_Gurmukhi, Noto_Sans_Kannada, Noto_Sans_Malayalam, Noto_Sans_Oriya, Noto_Sans_Tamil, Noto_Sans_Telugu } from "next/font/google";

/* Not preloaded: the browser fetches a script's font only when that script is on the page. */
const bn = Noto_Sans_Bengali({ subsets: ["bengali"], variable: "--font-bn", preload: false, adjustFontFallback: false });
const gu = Noto_Sans_Gujarati({ subsets: ["gujarati"], variable: "--font-gu", preload: false, adjustFontFallback: false });
const pa = Noto_Sans_Gurmukhi({ subsets: ["gurmukhi"], variable: "--font-pa", preload: false, adjustFontFallback: false });
const kn = Noto_Sans_Kannada({ subsets: ["kannada"], variable: "--font-kn", preload: false, adjustFontFallback: false });
const ml = Noto_Sans_Malayalam({ subsets: ["malayalam"], variable: "--font-ml", preload: false, adjustFontFallback: false });
const od = Noto_Sans_Oriya({ subsets: ["oriya"], variable: "--font-od", preload: false, adjustFontFallback: false });
const ta = Noto_Sans_Tamil({ subsets: ["tamil"], variable: "--font-ta", preload: false, adjustFontFallback: false });
const te = Noto_Sans_Telugu({ subsets: ["telugu"], variable: "--font-te", preload: false, adjustFontFallback: false });

export const scripts = [bn, gu, pa, kn, ml, od, ta, te].map((f) => f.variable).join(" ");
