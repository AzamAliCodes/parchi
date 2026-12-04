// The thin adapters over the Gemini SDK, the browser canvas and the shipped data, with
// their external dependencies replaced by fakes.
import { afterEach, describe, expect, it, vi } from "vitest";

import { createGeminiClient } from "@/lib/gemini/client";
import { SYSTEM_INSTRUCTION, USER_TURN } from "@/lib/gemini/prompts";
import { responseJsonSchema } from "@/lib/gemini/responseSchema";
import {
  JPEG_QUALITY,
  downscaleWith,
  offscreenPort,
  targetSize,
} from "@/lib/image/downscale";
import { isDevelopment } from "@/lib/mode";
import { priceTable } from "@/lib/pricing";

const sdk = vi.hoisted(() => {
  const apiKeys: string[] = [];
  return { generateContent: vi.fn(), apiKeys };
});

vi.mock("@google/genai", () => ({
  ThinkingLevel: { LOW: "LOW" },
  GoogleGenAI: class {
    readonly models = { generateContent: sdk.generateContent };
    constructor(options: { apiKey: string }) {
      sdk.apiKeys.push(options.apiKey);
    }
  },
}));

afterEach(() => {
  sdk.generateContent.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Gemini client", () => {
  const request = () => ({
    model: "gemini-test",
    mimeType: "image/jpeg",
    bytes: new TextEncoder().encode("abc"),
    signal: new AbortController().signal,
  });

  it("asks for strict JSON with the document attached as media", async () => {
    sdk.generateContent.mockResolvedValue({
      text: "{}",
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3 },
    });
    const input = request();
    const reply = await createGeminiClient("key-1").generate(input);

    expect(sdk.apiKeys).toContain("key-1");
    expect(reply).toEqual({ text: "{}", promptTokens: 12, outputTokens: 3 });
    expect(sdk.generateContent).toHaveBeenCalledWith({
      model: "gemini-test",
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: "image/jpeg", data: "YWJj" } },
            { text: USER_TURN },
          ],
        },
      ],
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        temperature: 0,
        responseMimeType: "application/json",
        responseJsonSchema,
        thinkingConfig: { thinkingLevel: "LOW" },
        abortSignal: input.signal,
      },
    });
  });

  it("treats a reply without text as a failure, and tolerates missing usage", async () => {
    sdk.generateContent.mockResolvedValueOnce({ text: "" });
    await expect(createGeminiClient("k").generate(request())).rejects.toThrow(
      "The model returned no text.",
    );
    sdk.generateContent.mockResolvedValueOnce({ text: "{}" });
    await expect(createGeminiClient("k").generate(request())).resolves.toEqual({
      text: "{}",
      promptTokens: undefined,
      outputTokens: undefined,
    });
  });
});

describe("image downscaling", () => {
  function fakeCanvas(withContext: boolean) {
    const context = { fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() };
    const created: { width: number; height: number }[] = [];
    const convertToBlob = vi.fn(() => Promise.resolve(new Blob(["jpeg"])));
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        constructor(width: number, height: number) {
          created.push({ width, height });
        }
        getContext() {
          return withContext ? context : null;
        }
        convertToBlob = convertToBlob;
      },
    );
    return { context, created, convertToBlob };
  }
  const bitmap = () => ({ width: 3200, height: 1600, close: vi.fn() });

  it("caps the longest edge and never enlarges", () => {
    expect(targetSize(3200, 1600)).toEqual({ width: 1600, height: 800 });
    expect(targetSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(targetSize(10_000, 1)).toEqual({ width: 1600, height: 1 });
  });

  it("decodes with the EXIF rotation applied", async () => {
    const decoded = bitmap();
    const create = vi.fn(() => Promise.resolve(decoded));
    vi.stubGlobal("createImageBitmap", create);
    const source = new Blob(["photo"]);
    await expect(offscreenPort.decode(source)).resolves.toBe(decoded);
    expect(create).toHaveBeenCalledWith(source, { imageOrientation: "from-image" });
  });

  it("redraws on white, frees the bitmap and encodes a JPEG", async () => {
    const { context, created, convertToBlob } = fakeCanvas(true);
    const source = bitmap();
    vi.stubGlobal("createImageBitmap", () => Promise.resolve(source));

    await downscaleWith(offscreenPort, new Blob(["photo"]));

    expect(created).toEqual([{ width: 1600, height: 800 }]);
    expect(context.fillStyle).toBe("#fff");
    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 1600, 800);
    expect(context.drawImage).toHaveBeenCalledWith(source, 0, 0, 1600, 800);
    const [fill] = context.fillRect.mock.invocationCallOrder;
    const [draw] = context.drawImage.mock.invocationCallOrder;
    expect(fill).toBeLessThan(draw ?? 0);
    expect(source.close).toHaveBeenCalledOnce();
    expect(convertToBlob).toHaveBeenCalledWith({
      type: "image/jpeg",
      quality: JPEG_QUALITY,
    });
  });

  it("fails plainly when no canvas context is available", async () => {
    fakeCanvas(false);
    await expect(offscreenPort.encode(bitmap(), 10, 10, 0.8)).rejects.toThrow(
      "Canvas is unavailable.",
    );
  });
});

describe("shipped price table", () => {
  it("parses and cannot be changed at run time", () => {
    expect(Array.isArray(priceTable.entries)).toBe(true);
    expect(typeof priceTable.datasetVersion).toBe("string");
    expect(Object.isFrozen(priceTable)).toBe(true);
  });
});

describe("run mode", () => {
  it("is development only when NODE_ENV says so", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(isDevelopment()).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(isDevelopment()).toBe(false);
  });
});
