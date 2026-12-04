import "server-only";

import { GoogleGenAI, ThinkingLevel } from "@google/genai";

import { SYSTEM_INSTRUCTION, USER_TURN } from "./prompts";
import { responseJsonSchema } from "./responseSchema";

export interface GeminiRequest {
  readonly model: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
  readonly signal: AbortSignal;
}

export interface GeminiReply {
  readonly text: string;
  readonly promptTokens?: number | undefined;
  readonly outputTokens?: number | undefined;
}

/** The seam tests replace. No test calls the live API. */
export interface GeminiClient {
  generate(request: GeminiRequest): Promise<GeminiReply>;
}

/** A Gemini client asking for strict JSON, with the document attached as media. */
export function createGeminiClient(apiKey: string): GeminiClient {
  const ai = new GoogleGenAI({ apiKey });
  return {
    async generate({ model, mimeType, bytes, signal }) {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: { mimeType, data: Buffer.from(bytes).toString("base64") },
              },
              { text: USER_TURN },
            ],
          },
        ],
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          temperature: 0,
          responseMimeType: "application/json",
          responseJsonSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          abortSignal: signal,
        },
      });
      // A safety block yields no text. It surfaces as unavailable, never suppressed.
      const text = response.text;
      if (!text) throw new Error("The model returned no text.");
      return {
        text,
        promptTokens: response.usageMetadata?.promptTokenCount,
        outputTokens: response.usageMetadata?.candidatesTokenCount,
      };
    },
  };
}
