import { describe, expect, it } from "vitest";
import { asksFor, BUTTON, showLetter, showPosts, withPost, type Reply } from "@/lib/chat/reply";

describe("letters and posts in the chat", () => {
  it("knows when a family asks for the letter or the post", () => {
    for (const w of ["letter", "Show me the letter", "letter dikhaiye", "mera letter bhejo", "मेरा लेटर दिखाइए", "Please send the review letter."]) expect(asksFor(w), w).toBe("letter:show");
    for (const w of ["post", "show the post", "tweet likho", "पोस्ट दिखाओ"]) expect(asksFor(w), w).toBe("post:show");
  });
  it("does not take news about a letter as a request for one", () => {
    for (const w of ["The insurer sent a letter", "letter aaya hai claim reject ho gaya", "they want a letter from the doctor", "post office", "kya hua?", ""]) expect(asksFor(w), w).toBeNull();
  });
  it("fits every button on WhatsApp", () => {
    for (const b of Object.values(BUTTON)) for (const t of [b.en, b.hi, b.hl]) expect(t.length, t).toBeLessThanOrEqual(20);
  });
  it("asks whether the letter went out only while it has not", () => {
    expect(showLetter("Review letter", "the insurer", true, null)).toMatchObject({ buttons: [{ id: "letter:sent" }], say: { en: expect.stringContaining("[brackets]") } });
    expect(showLetter("Review letter", "the insurer", false, "20 December").buttons).toEqual([]);
  });
  it("hands the posts over word for word, and says it does not post", () => {
    const r = showPosts(["one", "two"]);
    expect(r.copy).toEqual(["one", "two"]); expect(r.say.en).toContain("I do not post anything");
  });
  it("offers the post only where a button is free", () => {
    const r = (n: number): Reply => ({ say: { en: "Hello.", hi: "नमस्ते।" }, buttons: [BUTTON.callInsurer, BUTTON.houndOn, BUTTON.notNow].slice(0, n) });
    expect(withPost(r(1)).buttons.map((b) => b.id)).toEqual(["call:insurer", "post:show"]);
    expect(withPost(r(3))).toEqual(r(3));
  });
});
