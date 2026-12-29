import EN from "./text/en.json";

export type Text = Record<keyof typeof EN, string>;
export type Lang = "en" | "hinglish" | "hi" | "bn" | "ta" | "te" | "kn" | "ml" | "mr" | "gu" | "pa" | "od";
export const ENGLISH: Text = EN;

/** The ten languages on the hackathon form, after English and Hinglish. `tag` is what browsers and screen readers expect. */
export const LANGUAGES: { code: Lang; name: string; english: string; tag: string }[] = [
  { code: "en", name: "English", english: "English", tag: "en" },
  { code: "hinglish", name: "Hinglish", english: "Hinglish", tag: "hi-Latn" },
  { code: "hi", name: "हिन्दी", english: "Hindi", tag: "hi" },
  { code: "bn", name: "বাংলা", english: "Bengali", tag: "bn" },
  { code: "ta", name: "தமிழ்", english: "Tamil", tag: "ta" },
  { code: "te", name: "తెలుగు", english: "Telugu", tag: "te" },
  { code: "kn", name: "ಕನ್ನಡ", english: "Kannada", tag: "kn" },
  { code: "ml", name: "മലയാളം", english: "Malayalam", tag: "ml" },
  { code: "mr", name: "मराठी", english: "Marathi", tag: "mr" },
  { code: "gu", name: "ગુજરાતી", english: "Gujarati", tag: "gu" },
  { code: "pa", name: "ਪੰਜਾਬੀ", english: "Punjabi", tag: "pa" },
  { code: "od", name: "ଓଡ଼ିଆ", english: "Odia", tag: "or" },
];
export const isLang = (x: unknown): x is Lang => LANGUAGES.some((l) => l.code === x);

/** Each language is its own small file, fetched only when it is chosen. */
const FILES: Record<Exclude<Lang, "en">, () => Promise<{ default: Text }>> = {
  hinglish: () => import("./text/hinglish.json"), hi: () => import("./text/hi.json"), bn: () => import("./text/bn.json"), ta: () => import("./text/ta.json"),
  te: () => import("./text/te.json"), kn: () => import("./text/kn.json"), ml: () => import("./text/ml.json"), mr: () => import("./text/mr.json"),
  gu: () => import("./text/gu.json"), pa: () => import("./text/pa.json"), od: () => import("./text/od.json"),
};
export const textIn = async (lang: Lang): Promise<Text> => (lang === "en" ? EN : (await FILES[lang]()).default);

/** The voice line, spoken by the same Sarvam voice that makes the calls. Hinglish is Hindi when it is spoken. */
export const voiceIn = (lang: Lang): string => ({
  en: new URL("./voices/en.mp3", import.meta.url), hinglish: new URL("./voices/hi.mp3", import.meta.url), hi: new URL("./voices/hi.mp3", import.meta.url),
  bn: new URL("./voices/bn.mp3", import.meta.url), ta: new URL("./voices/ta.mp3", import.meta.url), te: new URL("./voices/te.mp3", import.meta.url),
  kn: new URL("./voices/kn.mp3", import.meta.url), ml: new URL("./voices/ml.mp3", import.meta.url), mr: new URL("./voices/mr.mp3", import.meta.url),
  gu: new URL("./voices/gu.mp3", import.meta.url), pa: new URL("./voices/pa.mp3", import.meta.url), od: new URL("./voices/od.mp3", import.meta.url),
})[lang].href;

export const STORE = "claimbuddy.language";
export function savedLanguage(): Lang {
  try { const l = localStorage.getItem(STORE); return isLang(l) ? l : "en"; } catch { return "en"; }
}
export function saveLanguage(lang: Lang) { try { localStorage.setItem(STORE, lang); } catch { /* private window: the choice lasts for this visit */ } }

/** The server answers in English. These are its sign-in messages, by how they start. */
const ERRORS: [string, keyof Text][] = [
  ["Signing in is not open", "errClosed"], ["Give a 10-digit", "errNumber"], ["We just sent", "errWait"], ["This number has had too many", "errMany"], ["Too many", "errMany"],
  ["We could not", "errText"], ["That code is not right", "errCode"], ["The code has 6", "errCode"], ["That code no longer", "errOld"], ["That passcode", "errPasscode"], ["You seem to be offline", "errOffline"],
];
export const errorIn = (t: Text, said: string) => (t === ENGLISH ? said : t[ERRORS.find(([start]) => said.startsWith(start))?.[1] ?? "errOther"]);
