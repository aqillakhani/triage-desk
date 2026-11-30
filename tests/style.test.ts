import { describe, it, expect } from "vitest";
import { withoutClauseDashes } from "@/lib/style";

// Dash characters are written as escapes so a repo-wide search for them stays clean.
const EM = "\u2014";
const EN = "\u2013";

describe("withoutClauseDashes", () => {
  it("turns an em dash between clauses into a comma", () => {
    expect(withoutClauseDashes(`I'm sorry you're locked out${EM}that's frustrating.`)).toBe(
      "I'm sorry you're locked out, that's frustrating.",
    );
    expect(withoutClauseDashes(`Thanks for writing in ${EM} we can help.`)).toBe(
      "Thanks for writing in, we can help.",
    );
  });

  it("does not double a comma that is already there", () => {
    expect(withoutClauseDashes(`First, ${EM} then this.`)).toBe("First, then this.");
  });

  it("drops a dash that sits before punctuation or at the end", () => {
    expect(withoutClauseDashes(`We're on it ${EM}.`)).toBe("We're on it.");
    expect(withoutClauseDashes(`Thanks${EM}`)).toBe("Thanks");
    expect(withoutClauseDashes(`${EM}Hi there`)).toBe("Hi there");
  });

  it("keeps numeric ranges readable with an en dash", () => {
    expect(withoutClauseDashes(`Expect a reply in 2${EM}3 days.`)).toBe(`Expect a reply in 2${EN}3 days.`);
  });

  it("treats a spaced hyphen or en dash between clauses the same way", () => {
    expect(withoutClauseDashes("I'm sorry you're locked out - that's frustrating.")).toBe(
      "I'm sorry you're locked out, that's frustrating.",
    );
    expect(withoutClauseDashes(`Thanks for the details ${EN} we'll look today.`)).toBe(
      "Thanks for the details, we'll look today.",
    );
  });

  it("leaves hyphenated words, ranges and list bullets alone", () => {
    const untouched = [
      "A well-known issue.",
      "We're open Monday - Friday.",
      "We're open 9am - 5pm.",
      "It costs 5 - 3 = 2 credits.",
      `Reply in 2${EN}3 days.`,
      "Steps:\n- restart\n- retry",
    ];
    for (const s of untouched) expect(withoutClauseDashes(s)).toBe(s);
  });
});
