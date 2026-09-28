/** An entry's document is a PDF (a picked invoice, or a scan of several pages) rather than a photo. */
export const estPdf = (uri: string) => /\.pdf$/i.test(uri.split('?')[0]);
