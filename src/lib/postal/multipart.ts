import { MAX_IMPORT_BYTES } from "./pdf-text";

export class UploadBodyError extends Error {
  constructor(public readonly status: number) { super("invalid_upload"); }
}

/** Read at most the bounded limit even when Content-Length is missing or dishonest. */
export async function readPdfUpload(req: Request): Promise<{ filename: string; bytes: Buffer; form: FormData }> {
  const limit = MAX_IMPORT_BYTES + 64 * 1024;
  const declared = req.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > limit)) throw new UploadBodyError(413);
  if (!req.body) throw new UploadBodyError(400);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new UploadBodyError(413);
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  let form: FormData;
  try {
    form = await new Request(req.url, {
      method: "POST",
      headers: { "content-type": req.headers.get("content-type") ?? "" },
      body: Buffer.concat(chunks),
    }).formData();
  } catch { throw new UploadBodyError(400); }
  const file = form.get("file");
  if (!(file instanceof File) || file.type !== "application/pdf" || !file.size || file.size > MAX_IMPORT_BYTES || form.getAll("file").length !== 1) throw new UploadBodyError(422);
  const filename = file.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 180) || "document.pdf";
  return { filename, bytes: Buffer.from(await file.arrayBuffer()), form };
}
