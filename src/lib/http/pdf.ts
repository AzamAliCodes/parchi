import { PDFDocument } from "pdf-lib";

import { MAX_PDF_PAGES } from "@/lib/intake/media";

import { AppError } from "./errors";

export interface PreparedPdf {
  readonly bytes: Uint8Array;
  readonly truncatedPages: number;
}

/** Keeps the first ten pages. Nothing is written to disk. */
export async function preparePdf(bytes: Uint8Array): Promise<PreparedPdf> {
  let source: PDFDocument;
  let pages: number;
  try {
    // Loaded with encryption ignored so it can be detected below: pdf-lib's own
    // EncryptedPDFError fails an instanceof check, as the library targets ES5.
    source = await PDFDocument.load(bytes, {
      updateMetadata: false,
      ignoreEncryption: true,
    });
    pages = source.getPageCount();
  } catch (error) {
    throw new AppError("INVALID_REQUEST", 400, "The PDF could not be opened.", error);
  }
  if (source.isEncrypted) {
    throw new AppError("PDF_LOCKED", 400, "This PDF is password protected.");
  }
  if (pages <= MAX_PDF_PAGES) return { bytes, truncatedPages: 0 };
  const target = await PDFDocument.create();
  const copied = await target.copyPages(source, [...Array(MAX_PDF_PAGES).keys()]);
  for (const page of copied) target.addPage(page);
  return { bytes: await target.save(), truncatedPages: pages - MAX_PDF_PAGES };
}
