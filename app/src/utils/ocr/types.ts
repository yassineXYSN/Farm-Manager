// The OCR result as the extraction sees it, independent of the native module.

export interface OcrFrame {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** One line of text, in reading order, with its box when the OCR gave one. */
export interface OcrLine {
  text: string;
  frame?: OcrFrame;
  /** Lines of the same ML Kit block share this number. */
  block: number;
  page: number;
}

export interface OcrDocument {
  lines: OcrLine[];
  /** The plain text, pages separated by a blank line: what is stored in `ocr_raw_text`. */
  text: string;
}

// The shape of @react-native-ml-kit/text-recognition's result, per page.
export interface MlKitLine {
  text: string;
  frame?: OcrFrame;
}

export interface MlKitBlock {
  text: string;
  frame?: OcrFrame;
  lines: MlKitLine[];
}

export interface MlKitPage {
  text: string;
  blocks: MlKitBlock[];
}

/** A value read on the document, with the line it was read from. */
export interface ChampLu<T> {
  valeur: T;
  ligne: string;
}

/** What a scan proposes for the purchase form: every field optional, all of them guesses. */
export interface ChampsLus {
  /** 'YYYY-MM-DD' */
  date?: ChampLu<string>;
  montantMillimes?: ChampLu<number>;
  numBonLivraison?: ChampLu<string>;
  fournisseur?: ChampLu<string>;
}
