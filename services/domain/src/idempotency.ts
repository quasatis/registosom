import { createHash } from "node:crypto";

export type ChecksumPart = { itemKey: string; sha256: string };

export function canonicalImportHash(manifest: unknown, checksums: ChecksumPart[]): string {
  const items = Array.isArray((manifest as { items?: unknown }).items)
    ? [...((manifest as { items: Record<string, unknown>[] }).items)].sort((left, right) =>
        String(left.itemKey).localeCompare(String(right.itemKey)),
      )
    : [];
  const body = {
    items,
    checksums: [...checksums].sort((left, right) => left.itemKey.localeCompare(right.itemKey)),
  };
  return createHash("sha256").update(JSON.stringify(body)).digest("hex");
}
