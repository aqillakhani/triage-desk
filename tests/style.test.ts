import { describe, it, expect } from "vitest";
import { withoutEmDashes } from "@/lib/style";

// Written with \u2014 escapes so a repo-wide search for the character itself stays clean.
const EM = "\u2014";

describe("withoutEmDashes", () => {
  it("turns a dash between clauses into a comma", () => {
    expect(withoutEmDashes(`I'm sorry you're locked out${EM}that's frustrating.`)).toBe(
      "I'm sorry you're locked out, that's frustrating.",
    );
    expect(withoutEmDashes(`Thanks for writing in ${EM} we can help.`)).toBe(
      "Thanks for writing in, we can help.",
    );
  });

  it("does not double a comma that is already there", () => {
    expect(withoutEmDashes(`First, ${EM} then this.`)).toBe("First, then this.");
  });

  it("drops a dash that sits before punctuation or at the end", () => {
    expect(withoutEmDashes(`We're on it ${EM}.`)).toBe("We're on it.");
    expect(withoutEmDashes(`Thanks${EM}`)).toBe("Thanks");
    expect(withoutEmDashes(`${EM}Hi there`)).toBe("Hi there");
  });

  it("keeps numeric ranges readable with an en dash", () => {
    expect(withoutEmDashes(`Expect a reply in 2${EM}3 days.`)).toBe("Expect a reply in 2\u20133 days.");
  });

  it("leaves text without em dashes untouched", () => {
    const s = "Plain text with a hyphen-word and an en dash 2\u20133.";
    expect(withoutEmDashes(s)).toBe(s);
  });
});
