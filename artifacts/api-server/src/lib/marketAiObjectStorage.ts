import { randomUUID } from "node:crypto";
import { Storage, type File } from "@google-cloud/storage";
import { providerTimeoutSignal } from "./providerTimeouts.js";

const REPLIT_SIDECAR_ENDPOINT = "http://127.0.0.1:1106";

const objectStorageClient = new Storage({
  credentials: {
    audience: "replit",
    subject_token_type: "access_token",
    token_url: `${REPLIT_SIDECAR_ENDPOINT}/token`,
    type: "external_account",
    credential_source: {
      url: `${REPLIT_SIDECAR_ENDPOINT}/credential`,
      format: { type: "json", subject_token_field_name: "access_token" },
    },
    universe_domain: "googleapis.com",
  },
  projectId: "",
});

function getPrivateObjectDir(): string {
  const dir = process.env.PRIVATE_OBJECT_DIR?.replace(/\/+$/, "") ?? "";
  if (!dir) throw new Error("PRIVATE_OBJECT_DIR não configurado.");
  return dir;
}

function parseObjectPath(path: string): { bucketName: string; objectName: string } {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const parts = normalized.split("/");
  if (parts.length < 3 || !parts[1] || !parts.slice(2).join("/")) {
    throw new Error("Caminho de objeto inválido.");
  }
  return { bucketName: parts[1], objectName: parts.slice(2).join("/") };
}

async function signObjectUrl(
  bucketName: string,
  objectName: string,
  method: "PUT",
  ttlSeconds = 15 * 60,
): Promise<string> {
  const response = await fetch(`${REPLIT_SIDECAR_ENDPOINT}/object-storage/signed-object-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      bucket_name: bucketName,
      object_name: objectName,
      method,
      expires_at: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    }),
    signal: providerTimeoutSignal("objectStorageControlPlane"),
  });
  if (!response.ok) throw new Error(`Não foi possível preparar o upload privado (${response.status}).`);
  const body = await response.json() as { signed_url?: string };
  if (!body.signed_url) throw new Error("O armazenamento não retornou uma URL de upload.");
  return body.signed_url;
}

function toFile(objectPath: string): File {
  if (!objectPath.startsWith("/objects/uploads/")) {
    throw new Error("Caminho de documento inválido.");
  }
  const entityId = objectPath.slice("/objects/".length);
  const { bucketName, objectName } = parseObjectPath(`${getPrivateObjectDir()}/${entityId}`);
  return objectStorageClient.bucket(bucketName).file(objectName);
}

export async function createMarketAiDocumentUpload(): Promise<{ objectPath: string; uploadUrl: string }> {
  const objectId = randomUUID();
  const { bucketName, objectName } = parseObjectPath(`${getPrivateObjectDir()}/uploads/${objectId}`);
  const uploadUrl = await signObjectUrl(bucketName, objectName, "PUT");
  return { objectPath: `/objects/uploads/${objectId}`, uploadUrl };
}

export async function downloadMarketAiDocument(objectPath: string): Promise<Buffer> {
  const [contents] = await toFile(objectPath).download();
  return contents;
}

export async function deleteMarketAiDocumentObject(objectPath: string): Promise<void> {
  await toFile(objectPath).delete({ ignoreNotFound: true });
}