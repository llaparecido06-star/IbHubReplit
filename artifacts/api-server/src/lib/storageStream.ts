import { Readable } from "node:stream";
import { config } from "./config.js";

const UPLOAD_TIMEOUT_MS = 90 * 60 * 1000;
const FILE_SIGNATURE_BYTES = 8 * 1024;

type StreamingFetch = (
  input: string | URL | Request,
  init: RequestInit & { duplex: "half"; body: Readable },
) => Promise<Response>;

export async function createValidatedUploadStream(
  source: Readable,
  validate: (signature: Buffer) => Promise<string | null>,
  onBytes: (count: number) => void,
): Promise<Readable> {
  const iterator = source[Symbol.asyncIterator]();
  const buffered: Buffer[] = [];
  let bufferedBytes = 0;
  while (bufferedBytes < FILE_SIGNATURE_BYTES) {
    const item = await iterator.next();
    if (item.done) break;
    const chunk = Buffer.isBuffer(item.value) ? item.value : Buffer.from(item.value);
    buffered.push(chunk);
    bufferedBytes += chunk.length;
  }
  const signature = Buffer.concat(buffered, bufferedBytes).subarray(0, FILE_SIGNATURE_BYTES);
  const validationError = await validate(signature);
  if (validationError) {
    source.destroy();
    throw Object.assign(new Error(validationError), { statusCode: 415 });
  }
  return Readable.from((async function* () {
    try {
      for (const chunk of buffered) {
        onBytes(chunk.length);
        yield chunk;
      }
      for (;;) {
        const item = await iterator.next();
        if (item.done) break;
        const chunk = Buffer.isBuffer(item.value) ? item.value : Buffer.from(item.value);
        onBytes(chunk.length);
        yield chunk;
      }
    } finally {
      await iterator.return?.();
      source.destroy();
    }
  })());
}

async function responsePreview(response: Response, maxBytes = 1_000): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      const slice = value.subarray(0, maxBytes - total);
      chunks.push(slice);
      total += slice.length;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total).toString("utf8");
}

export async function uploadReadableStreamToSupabase(
  bucket: string,
  objectPath: string,
  body: Readable,
  contentType: string,
  signal: AbortSignal = AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  fetchImpl: StreamingFetch = fetch as StreamingFetch,
): Promise<void> {
  const encodedPath = objectPath.split("/").map(encodeURIComponent).join("/");
  const url = `${config.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;
  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        apikey: config.SUPABASE_SERVICE_ROLE_KEY,
        authorization: `Bearer ${config.SUPABASE_SERVICE_ROLE_KEY}`,
        "content-type": contentType,
        "x-upsert": "false",
      },
      body,
      duplex: "half",
      signal,
    });
    if (!response.ok) {
      const message = await responsePreview(response);
      throw new Error(`Storage upload failed (${response.status}): ${message || response.statusText}`);
    }
    await response.body?.cancel();
  } finally {
    body.destroy();
  }
}

export async function removeSupabaseStorageObject(
  bucket: string,
  objectPath: string,
): Promise<void> {
  const response = await fetch(
    `${config.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/${encodeURIComponent(bucket)}`,
    {
      method: "DELETE",
      headers: {
        apikey: config.SUPABASE_SERVICE_ROLE_KEY,
        authorization: `Bearer ${config.SUPABASE_SERVICE_ROLE_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ prefixes: [objectPath] }),
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!response.ok && response.status !== 404) {
    throw new Error(`Storage cleanup failed (${response.status})`);
  }
  await response.body?.cancel();
}
