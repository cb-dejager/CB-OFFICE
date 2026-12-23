/** Archive integration. Phase 1 uses the mock; Paperless-ngx is only used when fully configured. */
export interface ArchiveAdapter {
  readonly name: "mock" | "paperless";
  /** Stores the barcode in the `post_id` custom field of an existing document. */
  setPostId(documentId: number, barcode: string): Promise<void>;
}

export class ArchiveError extends Error {}

export const mockArchive: ArchiveAdapter = { name: "mock", async setPostId() {} };

export function paperlessArchive(config: { url: string; token: string; fieldId: number }, fetcher: typeof fetch = fetch): ArchiveAdapter {
  const call = async (documentId: number, init?: RequestInit) => {
    const response = await fetcher(`${config.url.replace(/\/$/, "")}/api/documents/${documentId}/`, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Token ${config.token}`, "Content-Type": "application/json", Accept: "application/json" },
    }).catch(() => { throw new ArchiveError("unreachable"); });
    if (!response.ok) throw new ArchiveError(`http_${response.status}`);
    return response.json() as Promise<{ custom_fields?: { field: number; value: unknown }[] }>;
  };
  return {
    name: "paperless",
    async setPostId(documentId, barcode) {
      // PATCH replaces the whole list, so keep the other custom fields.
      const current = await call(documentId);
      const others = (current.custom_fields ?? []).filter((entry) => entry.field !== config.fieldId);
      await call(documentId, { method: "PATCH", body: JSON.stringify({ custom_fields: [...others, { field: config.fieldId, value: barcode }] }) });
    },
  };
}

/** A partly configured Paperless is an error, never a silent mock. */
export function archiveFromEnv(env: Record<string, string | undefined> = process.env): ArchiveAdapter {
  const { PAPERLESS_URL: url, PAPERLESS_TOKEN: token, PAPERLESS_POST_ID_FIELD: field } = env;
  if (!url && !token && !field) return mockArchive;
  const fieldId = Number(field);
  if (!url || !token || !Number.isInteger(fieldId) || fieldId < 1) throw new ArchiveError("misconfigured");
  return paperlessArchive({ url, token, fieldId });
}
