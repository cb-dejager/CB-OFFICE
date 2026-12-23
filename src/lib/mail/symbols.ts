/** Pure vector symbols. All returned SVG is sized in millimetres. */
import bwipjs from "bwip-js/node";

/** Module (narrowest bar) width: 4 dots at 300 dpi, 8 dots at 600 dpi. */
export const CODE128_MODULE_MM = 0.33866;

// Bar/space widths of the Code 128 symbols 0–105, then the stop pattern.
const PATTERNS = ("212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 " +
  "221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 " +
  "231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 " +
  "314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 " +
  "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 " +
  "114131 311141 411131 211412 211214 211232 2331112").split(" ");
const START_B = 104;
const STOP = 106;

/** Module widths (bar, space, bar, …) of `text` in code set B only. */
export function code128BWidths(text: string): number[] {
  const values = [...text].map((char) => {
    const value = char.charCodeAt(0) - 32;
    if (value < 0 || value > 94) throw new RangeError("unsupported_barcode_character");
    return value;
  });
  const check = values.reduce((sum, value, index) => sum + value * (index + 1), START_B) % 103;
  return [START_B, ...values, check, STOP].flatMap((symbol) => [...PATTERNS[symbol]].map(Number));
}

const mm = (value: number) => Number(value.toFixed(4));

/** Bars only (the readable line is placed by the letter template). */
export function code128BSvg(text: string, heightMm: number): { svg: string; widthMm: number } {
  const widths = code128BWidths(text);
  let x = 0;
  let path = "";
  widths.forEach((width, index) => {
    if (index % 2 === 0) path += `M${x} 0h${width}v1h-${width}z`;
    x += width;
  });
  const widthMm = mm(x * CODE128_MODULE_MM);
  return { widthMm, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" viewBox="0 0 ${x} 1" preserveAspectRatio="none" shape-rendering="crispEdges"><path d="${path}" fill="#000"/></svg>` };
}

/**
 * Deliberately unusable as postage: the payload says so in plain text. It is not,
 * and must not become, a Deutsche Post franking.
 */
export const musterPayload = (barcode: string) => `MUSTER KEINE FRANKIERUNG ${barcode}`;

/** ECC 200, fixed 26 × 26 modules, printed at 11 × 11 mm. */
export function dataMatrixSvg(payload: string, sizeMm = 11): string {
  // `version` is a BWIPP option that the bundled types do not list.
  const options = { bcid: "datamatrix", text: payload, version: "26x26" };
  const svg = bwipjs.toSVG(options);
  if (!/viewBox="0 0 (\d+) \1"/.test(svg)) throw new Error("datamatrix_not_square");
  return svg.replace("<svg ", `<svg width="${sizeMm}mm" height="${sizeMm}mm" shape-rendering="crispEdges" `);
}
