// Text as ML Kit reads it, made comparable. Written for Hermes as well as
// Node: no Unicode property classes, no lookbehind, no String.normalize —
// accents are folded with an explicit table.

const ACCENTS: Record<string, string> = {
  à: 'a', á: 'a', â: 'a', ä: 'a', ã: 'a', å: 'a',
  ç: 'c',
  é: 'e', è: 'e', ê: 'e', ë: 'e',
  í: 'i', ì: 'i', î: 'i', ï: 'i',
  ñ: 'n',
  ó: 'o', ò: 'o', ô: 'o', ö: 'o', õ: 'o',
  ú: 'u', ù: 'u', û: 'u', ü: 'u',
  ý: 'y', ÿ: 'y',
  œ: 'oe', æ: 'ae',
  '’': "'", '‘': "'", 'ʼ': "'", '`': "'",
  '–': '-', '—': '-', '‐': '-',
  ' ': ' ', ' ': ' ',
};

/** Upper case, French accents folded, spaces collapsed: for comparing words, never for showing. */
export function fold(text: string): string {
  let out = '';
  for (const char of text.toLowerCase()) {
    out += ACCENTS[char] ?? char;
  }
  return out.toUpperCase().replace(/\s+/g, ' ').trim();
}

const isDigit = (char: string | undefined) => char !== undefined && char >= '0' && char <= '9';
const isLetter = (char: string | undefined) => char !== undefined && /[A-Za-z]/.test(char);
const isSeparator = (char: string | undefined) => char !== undefined && '.,/-:'.includes(char);
const LOOKALIKE = /[Oo|Il]+/g;
const isLookalike = (char: string | undefined) => char !== undefined && 'Oo|Il'.includes(char);

/**
 * Inside a number, ML Kit sometimes reads 0 as O and 1 as l, I or |
 * ("1.25O,OOO"). A run of such letters becomes digits when it touches a digit
 * (directly or across a separator) and is not part of a word.
 */
export function fixDigits(text: string): string {
  return text.replace(LOOKALIKE, (run, start: number) => {
    const end = start + run.length;
    const [prev, prevPrev, next, nextNext] = [text[start - 1], text[start - 2], text[end], text[end + 1]];
    const afterNumber = isDigit(prev) || (isSeparator(prev) && (isDigit(prevPrev) || isLookalike(prevPrev)));
    const beforeNumber = isDigit(next) || (isSeparator(next) && isDigit(nextNext));
    if ((afterNumber && !isLetter(next)) || (beforeNumber && !isLetter(prev))) {
      return run.replace(/[Oo]/g, '0').replace(/[|Il]/g, '1');
    }
    return run;
  });
}
