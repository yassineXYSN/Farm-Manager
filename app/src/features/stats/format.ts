const NBSP = '\u00a0';

/** A share of a total, 0.234 → "23 %"; a real share never shows as 0 % or 100 %. */
export function formatPart(part: number): string {
  const pourcent = Math.round(part * 100);
  if (part > 0 && pourcent === 0) {
    return `<${NBSP}1${NBSP}%`;
  }
  if (part < 1 && pourcent === 100) {
    return `>${NBSP}99${NBSP}%`;
  }
  return `${pourcent}${NBSP}%`;
}
