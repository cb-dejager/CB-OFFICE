import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Same-origin PDF.js worker; carries no user data or third-party requests. */
export async function GET() {
  const path = createRequire(`${process.cwd()}/package.json`).resolve("pdfjs-dist/build/pdf.worker.min.mjs");
  const worker = await readFile(path);
  return new Response(new Uint8Array(worker), { headers: {
    "Content-Type": "text/javascript; charset=utf-8",
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff",
  } });
}
