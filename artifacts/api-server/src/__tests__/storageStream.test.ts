import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import {
  createValidatedUploadStream,
  uploadReadableStreamToSupabase,
} from "../lib/storageStream.js";

describe("streaming storage uploads", () => {
  it("validates at most 8 KiB before yielding the complete stream", async () => {
    const size = 4 * 1024 * 1024;
    let signatureLength = 0;
    let received = 0;
    let largestChunk = 0;
    const source = Readable.from((async function* () {
      for (let offset = 0; offset < size; offset += 64 * 1024) {
        yield Buffer.alloc(64 * 1024, 0x31);
      }
    })());
    const validated = await createValidatedUploadStream(
      source,
      async (signature) => {
        signatureLength = signature.length;
        return null;
      },
      () => undefined,
    );

    for await (const chunk of validated) {
      received += chunk.length;
      largestChunk = Math.max(largestChunk, chunk.length);
    }

    expect(signatureLength).toBe(8 * 1024);
    expect(received).toBe(size);
    expect(largestChunk).toBeLessThanOrEqual(64 * 1024);
  });

  it("rejects content before yielding its first byte", async () => {
    await expect(createValidatedUploadStream(
      Readable.from([Buffer.alloc(32 * 1024)]),
      async () => "Executáveis não são permitidos.",
      () => undefined,
    )).rejects.toMatchObject({
      message: "Executáveis não são permitidos.",
      statusCode: 415,
    });
  });

  it("sends a chunked Readable rather than a Buffer", async () => {
    const size = 2 * 1024 * 1024;
    const body = Readable.from((async function* () {
      for (let offset = 0; offset < size; offset += 64 * 1024) {
        yield Buffer.alloc(64 * 1024);
      }
    })());
    let received = 0;

    await uploadReadableStreamToSupabase(
      "post-videos",
      "user/folder name/video.mp4",
      body,
      "video/mp4",
      AbortSignal.timeout(5_000),
      async (url, init) => {
        expect(String(url)).toContain("/post-videos/user/folder%20name/video.mp4");
        expect(init.body).toBeInstanceOf(Readable);
        expect(init.headers).toMatchObject({
          "content-type": "video/mp4",
          "x-upsert": "false",
        });
        expect(init.headers).not.toHaveProperty("content-length");
        for await (const chunk of init.body) received += chunk.length;
        return new Response(null, { status: 200 });
      },
    );

    expect(received).toBe(size);
  });

  it("propagates storage errors", async () => {
    await expect(uploadReadableStreamToSupabase(
      "bucket",
      "file.bin",
      Readable.from(["content"]),
      "text/plain",
      AbortSignal.timeout(5_000),
      async () => new Response("quota exceeded", { status: 507 }),
    )).rejects.toThrow("Storage upload failed (507): quota exceeded");
  });
});