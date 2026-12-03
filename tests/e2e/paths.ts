export const DOCUMENT_DIR = "tests/e2e/.generated";

export const documentPath = (file: string) => `${DOCUMENT_DIR}/${file}`;

export const ALL_FILES = [
  "prescription-1.jpg",
  "prescription-2.jpg",
  "lab-report.pdf",
  "discharge-summary.pdf",
  "history.wav",
] as const;
