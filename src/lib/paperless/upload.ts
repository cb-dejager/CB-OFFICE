import { readFileSync } from "node:fs";

/**
 * Stores the document a user uploaded in the letter generator in Paperless-ngx.
 * Paperless runs its own OCR on consumption, so the OCR text ends up there too.
 * Best-effort: a failure never blocks the letter, it is only logged.
 */

export type PaperlessUploadResult =
  | { status: "skipped"; reason: string }
  | { status: "queued"; taskId: string | null }
  | { status: "duplicate" }
  | { status: "failed"; reason: string };

export interface PaperlessUploadConfig {
  url: string;
  token: string;
}

export interface UploadFile {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
}

type ReadFile = (path: string) => string;

/** Returns null when not configured. A partly configured upload is an error. */
export function paperlessUploadConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
  readFile: ReadFile = (path) => readFileSync(path, "utf8"),
): PaperlessUploadConfig | null {
  const url = env.PAPERLESS_UPLOAD_URL?.trim();
  if (!url) return null;
  let token = env.PAPERLESS_UPLOAD_TOKEN?.trim() ?? "";
  if (!token && env.PAPERLESS_UPLOAD_TOKEN_FILE) {
    try {
      token = readFile(env.PAPERLESS_UPLOAD_TOKEN_FILE).trim();
    } catch {
      token = "";
    }
  }
  if (!token) throw new Error("paperless_token_missing");
  return { url: url.replace(/\/$/, ""), token };
}

export async function uploadToPaperless(
  config: PaperlessUploadConfig,
  file: UploadFile,
  title: string,
  fetcher: typeof fetch = fetch,
): Promise<PaperlessUploadResult> {
  const form = new FormData();
  form.append("document", new Blob([new Uint8Array(file.buffer)], { type: file.mimeType }), file.fileName);
  form.append("title", title.slice(0, 120));
  const response = await fetcher(`${config.url}/api/documents/post_document/`, {
    method: "POST",
    body: form,
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Token ${config.token}`, Accept: "application/json" },
  }).catch(() => null);
  if (!response) return { status: "failed", reason: "unreachable" };

  const text = await response.text().catch(() => "");
  if (response.status === 400 && /duplicate/i.test(text)) return { status: "duplicate" };
  if (!response.ok) return { status: "failed", reason: `http_${response.status}` };

  let taskId: string | null = null;
  try {
    const parsed: unknown = JSON.parse(text);
    taskId = typeof parsed === "string" ? parsed : null;
  } catch {
    taskId = text.trim() || null;
  }
  return { status: "queued", taskId: taskId && taskId.length < 100 ? taskId : null };
}

/** Never throws. Logs the outcome only, never the token or the document. */
export async function archiveUploadSafely(
  file: UploadFile,
  title: string,
  env: Record<string, string | undefined> = process.env,
  fetcher: typeof fetch = fetch,
): Promise<PaperlessUploadResult> {
  try {
    const config = paperlessUploadConfigFromEnv(env);
    if (!config) return { status: "skipped", reason: "not_configured" };
    const result = await uploadToPaperless(config, file, title, fetcher);
    const detail = "reason" in result ? ` ${result.reason}` : "";
    console.info(`[paperless-upload] ${result.status}${detail}`);
    return result;
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown";
    console.warn(`[paperless-upload] failed ${reason}`);
    return { status: "failed", reason };
  }
}
