/**
 * style.ts: house style for model text that a person reads (draft replies, reasoning).
 *
 * The prompt asks for no em dashes, and this guarantees it when the model slips anyway.
 * The character is written as \u2014 so a repo-wide search for it stays clean.
 */
const DASH = "\u2014";

/** Replace em dashes with the punctuation a person would type: usually a comma. */
export function withoutEmDashes(text: string): string {
  if (!text.includes(DASH)) return text;
  return (
    text
      // a numeric range keeps an en dash so it stays readable
      .replace(/(\d)\s*\u2014+\s*(?=\d)/g, "$1\u2013")
      // a dash that opens the text adds nothing
      .replace(/^\s*\u2014+\s*/, "")
      // a dash right before punctuation, or at the very end, adds nothing
      .replace(/\s*\u2014+\s*(?=[.,;:!?)]|$)/g, "")
      // anything else separates two parts of a sentence: a comma reads naturally
      .replace(/,?\s*\u2014+\s*/g, ", ")
  );
}
