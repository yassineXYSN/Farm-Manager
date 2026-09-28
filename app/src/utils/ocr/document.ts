import type { MlKitPage, OcrDocument, OcrLine } from './types';

/** ML Kit's pages → lines in its reading order, keeping each line's box and block. */
export function documentFromMlKit(pages: MlKitPage[]): OcrDocument {
  const lines: OcrLine[] = [];
  let block = 0;
  pages.forEach((page, pageIndex) => {
    for (const mlBlock of page.blocks) {
      for (const line of mlBlock.lines) {
        const text = line.text.trim();
        if (text) {
          lines.push({ text, frame: line.frame, block, page: pageIndex });
        }
      }
      block += 1;
    }
  });
  const text = pages
    .map((page) => page.text.trim())
    .filter(Boolean)
    .join('\n\n');
  return { lines, text };
}

/**
 * A stored `ocr_raw_text` → lines again, for re-reading it with better
 * rules. No boxes and no blocks any more: each line is its own block, and a
 * blank line starts the next page.
 */
export function documentFromText(raw: string): OcrDocument {
  const lines: OcrLine[] = [];
  let page = 0;
  let blank = false;
  for (const rawLine of raw.split(/\r?\n/)) {
    const text = rawLine.trim();
    if (!text) {
      blank = lines.length > 0;
      continue;
    }
    if (blank) {
      page += 1;
      blank = false;
    }
    lines.push({ text, block: lines.length, page });
  }
  return { lines, text: raw.trim() };
}
