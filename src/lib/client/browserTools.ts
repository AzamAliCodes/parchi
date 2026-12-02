import { downscaleImage } from "@/lib/image/downscaleImage";
import type { IntakeTools } from "@/lib/intake/prepare";

async function audioSeconds(source: Blob): Promise<number> {
  const context = new AudioContext();
  try {
    // Recorder output often declares no duration, so the audio is decoded to measure it.
    const audio = await context.decodeAudioData(await source.arrayBuffer());
    return audio.duration;
  } finally {
    await context.close();
  }
}

export const browserTools: IntakeTools = { downscale: downscaleImage, audioSeconds };

/** The extract contract has no text type, so typed history is sent as a rendered page. */
export async function renderTypedHistory(history: string): Promise<File> {
  const width = 1200;
  const lineHeight = 36;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable.");
  const font = "26px system-ui, sans-serif";
  context.font = font;
  const lines = ["Typed history"];
  for (const paragraph of history.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && context.measureText(next).width > width - 80) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  canvas.width = width;
  canvas.height = Math.min(1600, lines.length * lineHeight + 80);
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000";
  context.font = font;
  lines.forEach((line, index) => {
    context.fillText(line, 40, 60 + index * lineHeight);
  });
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", 0.9);
  });
  if (!blob) throw new Error("The text could not be rendered.");
  return new File([blob], "typed-history.jpg", { type: "image/jpeg" });
}

export const SAMPLE_FILES = [
  { name: "prescription-1.jpg", type: "image/jpeg" },
  { name: "prescription-2.jpg", type: "image/jpeg" },
  { name: "lab-report.pdf", type: "application/pdf" },
  { name: "discharge-summary.pdf", type: "application/pdf" },
  { name: "history.webm", type: "audio/webm" },
] as const;

export async function loadSampleFiles(): Promise<File[]> {
  return Promise.all(
    SAMPLE_FILES.map(async ({ name, type }) => {
      const response = await fetch(`/samples/${name}`);
      if (!response.ok) throw new Error("Sample documents are unavailable.");
      return new File([await response.blob()], `sample-${name}`, { type });
    }),
  );
}
