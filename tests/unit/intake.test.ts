import { describe, expect, it, vi } from "vitest";

import { runPool } from "@/lib/client/pool";
import {
  type CanvasPort,
  downscaleWith,
  JPEG_QUALITY,
  targetSize,
} from "@/lib/image/downscale";
import { type IntakeTools, prepareFile } from "@/lib/intake/prepare";
import { allowsStoredReading, pickStoredReading } from "@/lib/intake/storedReadings";

import { docId, fixtures } from "../fixtures/builders";

const jpeg = (name = "a.jpg", tail = 1) =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, tail])], name, {
    type: "image/jpeg",
  });

const tools: IntakeTools = {
  downscale: () => Promise.resolve(new Blob(["small"], { type: "image/jpeg" })),
  audioSeconds: () => Promise.resolve(20),
};
const nothing = { count: 0, hashes: new Set<string>() };

const file = (body: string, name: string) => new File([body], name);

describe("downscaling", () => {
  it("caps the longest edge at 1600 and never enlarges", () => {
    expect(targetSize(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(targetSize(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(targetSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(targetSize(100_000, 1)).toEqual({ width: 1600, height: 1 });
  });

  it("re-encodes from decoded pixels, so source metadata cannot survive", async () => {
    const encode = vi.fn(() => Promise.resolve(new Blob(["pixels"])));
    const port: CanvasPort<{ width: number; height: number }> = {
      decode: () => Promise.resolve({ width: 3200, height: 1600 }),
      encode,
    };
    const result = await downscaleWith(port, new Blob(["Exif GPS"]));
    expect(await result.text()).toBe("pixels");
    expect(encode).toHaveBeenCalledWith(expect.anything(), 1600, 800, JPEG_QUALITY);
  });
});

describe("intake", () => {
  it("accepts an image as a downscaled JPEG with a ULID", async () => {
    const result = await prepareFile(jpeg("photo.png"), nothing, tools);
    expect(result).toMatchObject({
      ok: true,
      file: { kind: "image", mimeType: "image/jpeg" },
    });
    if (result.ok) expect(result.file.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it("rejects the same content twice", async () => {
    const first = await prepareFile(jpeg(), nothing, tools);
    const hashes = new Set(first.ok ? [first.file.hash] : []);
    const again = await prepareFile(jpeg("renamed.jpg"), { count: 1, hashes }, tools);
    expect(again).toMatchObject({ ok: false, message: /already added/ });
    const other = await prepareFile(jpeg("b.jpg", 2), { count: 1, hashes }, tools);
    expect(other.ok).toBe(true);
  });

  const broken: IntakeTools = {
    downscale: () => Promise.reject(new Error("corrupt")),
    audioSeconds: () => Promise.reject(new Error("corrupt")),
  };
  const long: IntakeTools = { ...tools, audioSeconds: () => Promise.resolve(180) };

  it.each([
    ["an eleventh file", jpeg(), { ...nothing, count: 10 }, tools, /Up to 10/],
    ["an empty file", file("", "a.jpg"), nothing, tools, /empty/],
    ["HEIC", file("x", "a.HEIC"), nothing, tools, /HEIC/],
    ["an unknown format", file("hello", "a.txt"), nothing, tools, /isn't supported/],
    ["a corrupt image", jpeg(), nothing, broken, /could not be opened/],
    ["a locked PDF", file("%PDF-1.7 /Encrypt", "a.pdf"), nothing, tools, /password/],
    ["long audio", file("ID3", "a.mp3"), nothing, long, /2 minutes/],
    ["corrupt audio", file("ID3", "a.mp3"), nothing, broken, /could not be opened/],
    [
      "an oversize PDF",
      file(`%PDF-${"x".repeat(9 * 1024 * 1024)}`, "a.pdf"),
      nothing,
      tools,
      /too large/,
    ],
    [
      "an enormous original",
      file("x".repeat(31 * 1024 * 1024), "a.jpg"),
      nothing,
      tools,
      /too large/,
    ],
  ])("rejects %s and names the file", async (_label, input, existing, using, message) => {
    const result = await prepareFile(input, existing, using);
    expect(result).toMatchObject({ ok: false, message });
    if (!result.ok) expect(result.message.startsWith(input.name)).toBe(true);
  });

  it("accepts a PDF and short audio unchanged", async () => {
    for (const input of [file("%PDF-1.7", "a.pdf"), file("ID3", "a.mp3")]) {
      expect((await prepareFile(input, nothing, tools)).ok).toBe(true);
    }
  });
});

describe("promise pool", () => {
  it("never exceeds the cap and preserves order", async () => {
    let active = 0;
    let peak = 0;
    const results = await runPool([5, 1, 4, 2, 3, 1, 2], 4, async (ms) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, ms));
      active -= 1;
      return ms;
    });
    expect(results).toEqual([5, 1, 4, 2, 3, 1, 2]);
    expect(peak).toBe(4);
    await expect(runPool([], 4, () => Promise.resolve(1))).resolves.toEqual([]);
  });
});

describe("stored sample readings", () => {
  const readings = { abc: fixtures.prescription1 };

  it("apply only when the service cannot be reached", () => {
    expect(allowsStoredReading("MODEL_UNAVAILABLE")).toBe(true);
    expect(allowsStoredReading("RATE_LIMITED")).toBe(true);
    expect(allowsStoredReading("API_KEY_MISSING")).toBe(false);
    expect(allowsStoredReading("MODEL_OUTPUT_INVALID")).toBe(false);
  });

  it("apply only to the exact sample bytes, under the new document id", () => {
    const found = pickStoredReading(readings, "abc", docId(7));
    expect(found?.documentId).toBe(docId(7));
    expect(found?.medications[0]?.citation.documentId).toBe(docId(7));
    expect(pickStoredReading(readings, "other", docId(7))).toBeNull();
    expect(pickStoredReading(readings, "toString", docId(7))).toBeNull();
    expect(pickStoredReading(null, "abc", docId(7))).toBeNull();
    expect(pickStoredReading({ abc: { junk: 1 } }, "abc", docId(7))).toBeNull();
  });
});
