import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Serve exactly the worker programs matching the installed versions. No external CDN is needed.
const scripts = new Map([
  ['pdf.worker.min.mjs', join(process.cwd(), 'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs')],
  ['worker.min.js', join(process.cwd(), 'node_modules/tesseract.js/dist/worker.min.js')],
  [
    'tesseract-core-lstm.wasm.js',
    join(process.cwd(), 'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js'),
  ],
  [
    'tesseract-core-simd-lstm.wasm.js',
    join(process.cwd(), 'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js'),
  ],
  ['tesseract-core.wasm.js', join(process.cwd(), 'node_modules/tesseract.js-core/tesseract-core.wasm.js')],
  [
    'tesseract-core-simd.wasm.js',
    join(process.cwd(), 'node_modules/tesseract.js-core/tesseract-core-simd.wasm.js'),
  ],
]);
export async function GET(_: Request, { params }: { params: Promise<{ asset: string }> }) {
  const path = scripts.get((await params).asset);
  if (!path) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(await readFile(path)), {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
