// Server-only. Every JSON body in this app has a known, generous upper bound
// (a letter is at most ~480 KB). Reading `req.json()` without one lets a
// chunked request — no Content-Length — buffer an arbitrary amount of memory.
export const MAX_JSON_BYTES = 480_000;

/**
 * Read a JSON body with a hard byte budget.
 *
 * A present Content-Length is checked first so oversized requests are rejected
 * before a single byte is buffered. Requests without it (chunked) are still
 * bounded: the reader stops at `limit + 1` and rejects anything larger.
 */
// Callers validate the shape themselves, as they did with `req.json()`.
export async function readJsonBody<T = any>(
  req: Request,
  limit = MAX_JSON_BYTES,
): Promise<T | null> {
  const declared = Number(req.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) return null;

  const body = req.body;
  if (!body) return null;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return parseLimited(text, limit) as T;
  } catch {
    return null;
  }
}

function parseLimited(text: string, limit: number): unknown {
  if (text.length > limit) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
