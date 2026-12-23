/** Test sheet: millimetre rulers, zone outlines and the real symbols at their real positions. */
import { FORM_B as L } from "./layout";
import { BASE_CSS, fontFaces, foldMarks, scanStrip } from "./letter";

const box = (x: number, y: number, w: number, h: number, label: string, style = "dashed") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#000" stroke-width="0.1"${style === "dashed" ? ' stroke-dasharray="1 0.7"' : ""}/><text x="${x + w + 1}" y="${y + 2.5}" font-size="2.3">${label}</text>`;

export function calibrationHtml(barcode: string, fonts: { regular: string; bold: string }): string {
  let ruler = "";
  for (let x = 10; x <= 200; x++) ruler += `<path d="M${x} 10v${x % 10 === 0 ? 4 : x % 5 === 0 ? 3 : 1.8}" stroke="#000" stroke-width="0.1"/>${x % 10 === 0 ? `<text x="${x}" y="17" font-size="2.3" text-anchor="middle">${x}</text>` : ""}`;
  for (let y = 20; y <= 285; y++) ruler += `<path d="M197 ${y}h${y % 10 === 0 ? 4 : y % 5 === 0 ? 3 : 1.8}" stroke="#000" stroke-width="0.1"/>${y % 10 === 0 ? `<text x="196" y="${y + 0.8}" font-size="2.3" text-anchor="end">${y}</text>` : ""}`;
  const zones =
    box(L.window.x, L.window.y, L.window.width, L.window.height, "Fenster 85 × 45 mm (x 20, y 45)", "solid") +
    box(L.address.x, L.address.y, L.address.width, 14, "Adresse ab y 62,7") +
    // 100 × 100 mm square to verify that the printer did not scale.
    `<rect x="55" y="130" width="100" height="100" fill="none" stroke="#000" stroke-width="0.2"/>
<text x="105" y="180" font-size="4" text-anchor="middle">Dieses Quadrat muss genau 100 × 100 mm messen.</text>
<text x="105" y="187" font-size="3.2" text-anchor="middle">Drucken mit „Tatsächliche Größe“ (100 %).</text>`;
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>${fontFaces(fonts)}${BASE_CSS}</style></head><body><section class="page">
<svg style="position:absolute;left:0;top:0" width="210mm" height="296.9mm" viewBox="0 0 210 296.9" font-family="Letter">${ruler}${zones}</svg>
${foldMarks()}${scanStrip(barcode)}
</section></body></html>`;
}
