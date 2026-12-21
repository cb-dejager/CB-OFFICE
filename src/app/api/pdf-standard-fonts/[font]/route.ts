import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Fixed assets bundled with the exact installed PDF.js version; never resolve an
// arbitrary user-supplied filesystem path. Licences remain available with them.
const fonts = new Set([
  "FoxitDingbats.pfb", "FoxitFixed.pfb", "FoxitFixedBold.pfb", "FoxitFixedBoldItalic.pfb", "FoxitFixedItalic.pfb",
  "FoxitSerif.pfb", "FoxitSerifBold.pfb", "FoxitSerifBoldItalic.pfb", "FoxitSerifItalic.pfb", "FoxitSymbol.pfb",
  "LiberationSans-Bold.ttf", "LiberationSans-BoldItalic.ttf", "LiberationSans-Italic.ttf", "LiberationSans-Regular.ttf",
  "LICENSE_FOXIT", "LICENSE_LIBERATION",
]);

/** Same-origin, static PDF.js fallback data; no access to user documents. */
export async function GET(_req: Request, { params }: { params: Promise<{ font: string }> }) {
  const { font } = await params;
  if (!fonts.has(font)) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    const path = createRequire(`${process.cwd()}/package.json`).resolve(`pdfjs-dist/standard_fonts/${font}`);
    const bytes = await readFile(path);
    const contentType = font.endsWith(".ttf") ? "font/ttf" : font.endsWith(".pfb") ? "application/octet-stream" : "text/plain; charset=utf-8";
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": contentType, "Cache-Control": "public, max-age=0, must-revalidate", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
