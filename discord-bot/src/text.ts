const SMALL_WORDS = new Set(['a', 'an', 'and', 'for', 'in', 'of', 'on', 'the', 'to', 'with']);

export function titleize(key: string): string {
  const words = key
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ');

  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && SMALL_WORDS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/**
 * Discord caps choice names at 100 characters. Prefer a clean word boundary
 * over cutting a description mid-word.
 */
export function choiceLabel(primary: string, description?: string): string {
  const text = description ? `${primary} — ${description}` : primary;
  if (text.length <= 100) return text;

  const cut = text.slice(0, 99);
  const boundary = cut.lastIndexOf(' ');
  const base = boundary >= 60 ? cut.slice(0, boundary) : cut;
  return `${base.trimEnd()}…`;
}
