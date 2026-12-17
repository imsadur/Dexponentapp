import type { Values } from "./strategy";

/**
 * The DTF thesis is the one place a manager describes their DTF: rich text (HTML), always sanitised before
 * display. A plain-text summary of it is kept in `values.description` for places that need one line (cards,
 * search, tables), so there is no second description to maintain.
 */

export const THESIS_MAX = 5000;
/** Length of the plain-text summary kept for cards and search. */
export const SUMMARY_MAX = 280;

/** Visible text of stored rich text, for counts and previews. Works without a DOM. */
export function richTextPlain(html: string): string {
  return html
    .replace(/<(br|\/p|\/h[23]|\/li|\/blockquote)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The DTF's thesis. DTFs from before the thesis existed show their old one-line description as the thesis. */
export function thesisOf(values: Values): string {
  const thesis = typeof values.thesis === "string" ? values.thesis : "";
  if (richTextPlain(thesis) || /<img/i.test(thesis)) return thesis;
  const legacy = String(values.description ?? "").trim();
  return legacy ? `<p>${escapeHtml(legacy)}</p>` : "";
}

/** One-line plain summary of a thesis for cards: whole words, at most 280 characters. */
export function thesisSummary(html: string, max = SUMMARY_MAX): string {
  const text = richTextPlain(html).replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).trimEnd()}…`;
}
