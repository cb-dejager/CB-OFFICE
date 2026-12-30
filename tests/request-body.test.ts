import { describe, expect, it } from 'vitest';
import { readJsonBody } from '@/lib/request-body';

function chunked(text: string, size = 7): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += size) controller.enqueue(bytes.slice(i, i + size));
      controller.close();
    },
  });
}

function streamRequest(text: string) {
  // No Content-Length: the case the old `content-length`-only guard let through.
  return new Request('http://localhost/x', {
    method: 'POST',
    body: chunked(text),
    duplex: 'half',
  } as RequestInit);
}

describe('readJsonBody', () => {
  it('parses a small chunked body without a Content-Length header', async () => {
    const req = streamRequest('{"title":"Hallo","n":2}');
    expect(await readJsonBody(req, 1_000)).toEqual({ title: 'Hallo', n: 2 });
  });

  it('rejects a chunked body that exceeds the limit even without Content-Length', async () => {
    const req = streamRequest(JSON.stringify({ text: 'x'.repeat(5_000) }));
    expect(await readJsonBody(req, 1_000)).toBeNull();
  });

  it('rejects an oversized declared Content-Length before reading', async () => {
    const req = new Request('http://localhost/x', {
      method: 'POST',
      headers: { 'content-length': '999999' },
      body: '{}',
    });
    expect(await readJsonBody(req, 1_000)).toBeNull();
  });

  it('returns null for malformed JSON and for an empty body', async () => {
    expect(await readJsonBody(streamRequest('{nope'), 1_000)).toBeNull();
    expect(await readJsonBody(new Request('http://localhost/x', { method: 'POST' }), 1_000)).toBeNull();
  });
});
