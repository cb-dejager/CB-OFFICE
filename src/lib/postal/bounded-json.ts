/** Read small JSON bodies without trusting Content-Length. */
export async function readBoundedJson(req: Request, limit: number): Promise<{ ok: true; value: unknown } | { ok: false; status: number }> {
  const declared = req.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > limit)) return { ok: false, status: 413 };
  if (!req.body) return { ok: false, status: 400 };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); return { ok: false, status: 413 }; }
      chunks.push(value);
    }
  } catch { return { ok: false, status: 400 }; }
  finally { reader.releaseLock(); }
  try { return { ok: true, value: JSON.parse(Buffer.concat(chunks).toString("utf8")) }; }
  catch { return { ok: false, status: 400 }; }
}
