import TextRecognition from '@react-native-ml-kit/text-recognition';

import type { MlKitPage } from '../../utils/ocr/types';

// The only file importing ML Kit Text Recognition: on the phone, no
// internet, no cost (the Latin model is bundled in the app).

/** The text on one page image (a file:// URI), in blocks and lines with their boxes. */
export async function lireTexte(imageUri: string): Promise<MlKitPage> {
  const result = await TextRecognition.recognize(imageUri);
  return {
    text: result.text,
    blocks: result.blocks.map((block) => ({
      text: block.text,
      frame: block.frame,
      lines: block.lines.map((line) => ({ text: line.text, frame: line.frame })),
    })),
  };
}
