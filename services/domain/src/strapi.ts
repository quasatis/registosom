import { readFile } from "node:fs/promises";

export type StrapiOrganisation = { documentId: string; name: string };
export type StrapiRecording = {
  documentId: string;
  title: string;
  artist: string;
  versionLabel: string | null;
  durationMs: number | null;
  origin: string | null;
  isrc: string | null;
  authorizationStatus: "missing" | "authorized" | "suspended";
  purpose: string | null;
  restrictions: string | null;
  createdAt: string;
  organisationDocumentId: string | null;
};

const baseUrl = () => process.env.STRAPI_URL ?? "http://registosom-backend:1337";

async function token(): Promise<string> {
  const file = process.env.STRAPI_TOKEN_FILE ?? "/shared/api-token";
  return (await readFile(file, "utf8")).trim();
}

async function strapi(path: string, init: RequestInit = {}): Promise<unknown> {
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${await token()}`);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  const response = await fetch(`${baseUrl()}${path}`, { ...init, headers });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Strapi respondeu ${response.status}: ${text.slice(0, 400)}`);
  }
  return text ? JSON.parse(text) : null;
}

export async function listOrganisations(): Promise<StrapiOrganisation[]> {
  const payload = (await strapi("/api/organisations?pagination[pageSize]=100")) as {
    data: Array<{ documentId: string; name: string }>;
  };
  return payload.data.map((item) => ({ documentId: item.documentId, name: item.name }));
}

export async function listRecordings(): Promise<StrapiRecording[]> {
  const collected: StrapiRecording[] = [];
  let page = 1;
  for (;;) {
    const payload = (await strapi(
      `/api/recordings?populate=organisation&pagination[page]=${page}&pagination[pageSize]=100&sort=createdAt:asc`,
    )) as {
      data: Array<Record<string, unknown>>;
      meta?: { pagination?: { pageCount?: number } };
    };
    collected.push(...payload.data.map(mapRecording));
    const pageCount = payload.meta?.pagination?.pageCount ?? 1;
    if (page >= pageCount) break;
    page += 1;
  }
  return collected;
}

export async function getRecording(documentId: string): Promise<StrapiRecording | null> {
  try {
    const payload = (await strapi(`/api/recordings/${documentId}?populate=organisation`)) as {
      data: Record<string, unknown>;
    };
    return mapRecording(payload.data);
  } catch (error) {
    if (error instanceof Error && error.message.includes("404")) return null;
    throw error;
  }
}

export async function createRecording(input: {
  title: string;
  artist: string;
  versionLabel?: string | null;
  durationMs?: number | null;
  origin?: string | null;
  isrc?: string | null;
  authorizationStatus: "missing" | "authorized" | "suspended";
  purpose?: string | null;
  restrictions?: string | null;
  organisationDocumentId: string;
}): Promise<StrapiRecording> {
  const payload = (await strapi("/api/recordings", {
    method: "POST",
    body: JSON.stringify({
      data: {
        title: input.title,
        artist: input.artist,
        versionLabel: input.versionLabel ?? null,
        durationMs: input.durationMs ?? null,
        origin: input.origin ?? null,
        isrc: input.isrc ?? null,
        authorizationStatus: input.authorizationStatus,
        purpose: input.purpose ?? null,
        restrictions: input.restrictions ?? null,
        organisation: { connect: [input.organisationDocumentId] },
      },
    }),
  })) as { data: Record<string, unknown> };
  return mapRecording(payload.data);
}

export async function updateRecordingAuthorization(
  documentId: string,
  input: { authorizationStatus: "missing" | "authorized" | "suspended"; purpose?: string | null; restrictions?: string | null },
): Promise<StrapiRecording> {
  const payload = (await strapi(`/api/recordings/${documentId}`, {
    method: "PUT",
    body: JSON.stringify({
      data: {
        authorizationStatus: input.authorizationStatus,
        purpose: input.purpose ?? null,
        restrictions: input.restrictions ?? null,
      },
    }),
  })) as { data: Record<string, unknown> };
  return mapRecording(payload.data);
}

function mapRecording(item: Record<string, unknown>): StrapiRecording {
  const organisation = item.organisation as { documentId?: string } | null | undefined;
  return {
    documentId: String(item.documentId),
    title: String(item.title ?? ""),
    artist: String(item.artist ?? ""),
    versionLabel: (item.versionLabel as string | null) ?? null,
    durationMs: (item.durationMs as number | null) ?? null,
    origin: (item.origin as string | null) ?? null,
    isrc: (item.isrc as string | null) ?? null,
    authorizationStatus: (item.authorizationStatus as StrapiRecording["authorizationStatus"]) ?? "missing",
    purpose: (item.purpose as string | null) ?? null,
    restrictions: (item.restrictions as string | null) ?? null,
    createdAt: String(item.createdAt ?? new Date(0).toISOString()),
    organisationDocumentId: organisation?.documentId ?? null,
  };
}
