/** Letters that Unicode doesn't treat as another letter with an accent, but people type as one. */
const plainLetters: Record<string, string> = {
  æ: 'ae',
  ð: 'd',
  ø: 'o',
  þ: 'th',
  đ: 'd',
  ħ: 'h',
  ı: 'i',
  ł: 'l',
  œ: 'oe',
  ß: 'ss',
  // The form of sigma that ends a word.
  ς: 'σ',
};

/**
 * Text without case or accents, for searching and sorting. Done here because the databases differ in
 * what they can do: SQLite's `lower()` only knows A to Z. Stored in the `folded` columns, so changing
 * it needs a migration that fills them in again.
 */
export function foldText(text: string): string {
  return (
    text
      .normalize('NFKD')
      // Only the accents of Latin, Greek and Cyrillic. In other scripts, marks can be vowels.
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[æðøþđħıłœßς]/g, (letter) => plainLetters[letter] ?? letter)
      .normalize('NFC')
  );
}

/**
 * What composers are sorted by: the surname, then the other names. The surname is the part before the
 * first comma, or else the last word, so "Bach, J. S." and "J. S. Bach" sort together.
 */
export function composerSortKey(composer: string): string | null {
  const name = foldText(composer).trim();
  if (!name) return null;
  const [beforeComma = '', ...afterComma] = name.split(',');
  const words = name.split(/\s+/);
  const [surname, others] =
    afterComma.length > 0 && beforeComma.trim()
      ? [beforeComma.trim(), afterComma.join(',').trim()]
      : [words.at(-1), words.slice(0, -1).join(' ')];
  // A line break comes before anything that can be in a name, so "Bach" sorts before "Bach Smith".
  return `${String(surname)}\n${others}`;
}

/** Two names in a managed list are the same if this is. Accents count, but not how they are typed. */
export function nameKey(name: string): string {
  return name.normalize('NFC').toLowerCase();
}
