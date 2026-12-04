// Behaviour of the helpers that replaced slower code paths.
import { describe, expect, it } from "vitest";

import { readBodyCapped } from "@/lib/http/body";
import { containsBytes } from "@/lib/intake/prepare";
import { indexDocuments, sourceNumbers } from "@/lib/present/documents";

import { docId, sourceDocument } from "../fixtures/builders";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("byte search", () => {
  it.each([
    ["%PDF-1.7 trailer /Encrypt 5 0 R", "/Encrypt", true],
    ["/Encryp/Encrypt", "/Encrypt", true],
    ["/Encrypt", "/Encrypt", true],
    ["/Encryp", "/Encrypt", false],
    ["no marker at all", "/Encrypt", false],
    ["", "/Encrypt", false],
    ["anything", "", true],
  ])("finds %j in %j: %s", (haystack, needle, found) => {
    expect(containsBytes(bytes(haystack), bytes(needle))).toBe(found);
  });
});

describe("capped body reader", () => {
  const post = (body: BodyInit | null, headers: Record<string, string> = {}) =>
    new Request("http://localhost/x", { method: "POST", body, headers });

  it("returns the whole body under the limit, across chunks", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes("ab"));
        controller.enqueue(bytes("cd"));
        controller.close();
      },
    });
    // Node requires "duplex" for a streamed request body.
    const init: RequestInit & { duplex: "half" } = {
      method: "POST",
      body: stream,
      duplex: "half",
    };
    const request = new Request("http://localhost/x", init);
    await expect(
      readBodyCapped(request, 10).then((b) => new TextDecoder().decode(b)),
    ).resolves.toBe("abcd");
  });

  it("refuses a declared or streamed body over the limit", async () => {
    await expect(
      readBodyCapped(post("x", { "content-length": "99" }), 10),
    ).rejects.toMatchObject({
      code: "UPLOAD_TOO_LARGE",
    });
    await expect(readBodyCapped(post("x".repeat(11)), 10)).rejects.toMatchObject({
      code: "UPLOAD_TOO_LARGE",
    });
  });

  it("treats a missing body as empty", async () => {
    await expect(
      readBodyCapped(new Request("http://localhost/x"), 10),
    ).resolves.toHaveLength(0);
  });
});

describe("document index", () => {
  const index = indexDocuments([sourceDocument(1), sourceDocument(2), sourceDocument(3)]);

  it("looks documents up by id and numbers them in order", () => {
    expect(index.byId.get(docId(2))?.filename).toBe("document-2.jpg");
    const cite = (n: number) => ({ documentId: docId(n), snippet: "s" });
    expect(sourceNumbers([cite(3), cite(1), cite(3), cite(9)], index)).toEqual([1, 3]);
  });
});
