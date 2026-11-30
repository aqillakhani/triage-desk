/**
 * style.ts: house style for model text that a person reads (draft replies, reasoning).
 *
 * The prompt asks for no dashes between clauses, and this guarantees it when the model
 * slips anyway. Dash characters are written as escapes so a repo-wide search stays clean.
 */

/**
 * Replace dashes that join two parts of a sentence with the punctuation a person would
 * type, usually a comma. Covers every em dash, plus a spaced en dash or hyphen between
 * words ("locked out - that's"). Hyphenated words, numeric ranges, capitalized ranges
 * like "Monday - Friday" and list bullets are left alone.
 */
export function withoutClauseDashes(text: string): string {
  return (
    text
      // a numeric range keeps an en dash so it stays readable
      .replace(/(\d)\s*\u2014+\s*(?=\d)/g, "$1\u2013")
      // a dash that opens the text adds nothing
      .replace(/^\s*\u2014+\s*/, "")
      // a dash right before punctuation, or at the very end, adds nothing
      .replace(/\s*\u2014+\s*(?=[.,;:!?)]|$)/g, "")
      // any other em dash separates two parts of a sentence: a comma reads naturally
      .replace(/,?\s*\u2014+\s*/g, ", ")
      // a spaced hyphen or en dash between a word and a lowercase word is the same aside
      .replace(/(?<=[A-Za-z')"]) [-\u2013] (?=[a-z])/g, ", ")
  );
}
