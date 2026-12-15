/**
 * Embed the shape of a break, never its values (#729). A fix's `searchText` and the query
 * similar() sends to Atlas Search and Voyage carry only vendor, field paths, symptom and
 * error class. Anything that came from a payload value (a customer's name, an amount, an
 * email, a date) becomes a placeholder, so memory never stores or embeds a client's data.
 */

export const PLACEHOLDERS = ["<customer>", "<amount>", "<email>", "<date>"] as const;

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** With a currency mark: safe anywhere, since versions and field paths never carry one. */
const MONEY = /(?:[$£€¥]\s?-?\d[\d,]*(?:\.\d+)?|\b(?:USD|GBP|EUR)\s?-?\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s?(?:USD|GBP|EUR)\b)/g;
/** Inside a quoted value only: a version like 2025-03-31.basil outside quotes is shape, not data. */
const DATE = /\b\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+Z?)?\b/g;
const DECIMAL = /(?<![\w.])-?\d[\d,]*\.\d+\b/g;
/** A run of Capitalised words: a name, unless it's one word of template text ("Renewal due:"). */
const NAME = /\b[A-Z][\w'&-]*(?:\s+[A-Z][\w'&-]*)+\b|\b[A-Z][\w'&-]*\b(?!\s*:|\s+[a-z])/g;
/** Double-quoted literals are serialised payload values (`text = "Renewal due: undefined · $1,200.00"`). */
const QUOTED = /"((?:[^"\\]|\\.)*)"/g;
/** Kept inside a value: the symptom itself. */
const SYMPTOM = /^(?:undefined|null|NaN|true|false)$/;

function value(v: string): string {
  return v
    .replace(EMAIL, "<email>")
    .replace(MONEY, "<amount>")
    .replace(DATE, "<date>")
    .replace(DECIMAL, "<amount>")
    .replace(NAME, (m) => (SYMPTOM.test(m) ? m : "<customer>"));
}

/** The text with every payload value replaced by its placeholder. Idempotent. */
export function shapeOnly(text: string): string {
  return text
    .replace(QUOTED, (_, v: string) => `"${value(v)}"`)
    .replace(EMAIL, "<email>")
    .replace(MONEY, "<amount>");
}

/** True when the text carries no payload value: shapeOnly would leave it as it is. */
export const isShapeOnly = (text: string) => shapeOnly(text) === text;

/** Throws when text bound for memory still carries a payload value. */
export function assertShapeOnly(text: string, what = "searchText"): void {
  if (!isShapeOnly(text)) throw new Error(`${what} carries payload values; embed the shape only: ${shapeOnly(text)}`);
}
