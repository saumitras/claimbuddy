import { describe, expect, it } from "vitest";
import { ENGLISH, errorIn, isLang, LANGUAGES, textIn, type Text } from "@/lib/landing/languages";

const parts = (s: string) => (s.match(/\d+|\{n\}/g) ?? []).sort();

describe("front page languages", () => {
  it.each(LANGUAGES)("$english has every line, with the same numbers", async ({ code }) => {
    const text = await textIn(code);
    expect(Object.keys(text)).toEqual(Object.keys(ENGLISH));
    for (const key of Object.keys(ENGLISH) as (keyof Text)[]) {
      expect(text[key].trim(), key).not.toBe("");
      expect(parts(text[key]), `${code} ${key}`).toEqual(parts(ENGLISH[key]));
    }
  });
  it("offers English, Hinglish and the ten languages on the form", () => {
    expect(LANGUAGES.map((l) => l.english)).toEqual(["English", "Hinglish", "Hindi", "Bengali", "Tamil", "Telugu", "Kannada", "Malayalam", "Marathi", "Gujarati", "Punjabi", "Odia"]);
    expect(isLang("fr")).toBe(false); expect(isLang(null)).toBe(false);
  });
  it("says the server's sign-in messages in the chosen language", async () => {
    const hi = await textIn("hi");
    expect(errorIn(hi, "Signing in is not open yet. You can open the sample claims.")).toBe(hi.errClosed);
    expect(errorIn(hi, "That code is not right. Check the SMS and try again.")).toBe(hi.errCode);
    expect(errorIn(hi, "Something new")).toBe(hi.errOther);
    expect(errorIn(ENGLISH, "Something new")).toBe("Something new");
  });
});
