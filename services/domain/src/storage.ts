import { Client } from "minio";

const bucket = process.env.MINIO_BUCKET ?? "references";

export const storage = new Client({
  endPoint: process.env.MINIO_ENDPOINT ?? "minio",
  port: Number(process.env.MINIO_PORT ?? 9000),
  useSSL: process.env.MINIO_SECURE === "true",
  accessKey: process.env.MINIO_ACCESS_KEY ?? "registosom",
  secretKey: process.env.MINIO_SECRET_KEY ?? "registosom-local",
});

export async function ensureBucket(): Promise<void> {
  const exists = await storage.bucketExists(bucket);
  if (!exists) await storage.makeBucket(bucket);
}

export async function putObject(key: string, body: Buffer, contentType = "application/octet-stream"): Promise<void> {
  await storage.putObject(bucket, key, body, body.length, { "Content-Type": contentType });
}

export function objectBucket(): string {
  return bucket;
}
