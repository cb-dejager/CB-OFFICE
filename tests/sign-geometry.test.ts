import { describe, expect, it } from 'vitest';
import { pdfRectForMark, signaturesLeft, toPdfPoint, FREE_SIGNATURES } from '@/lib/sign';

// De matrices die pdf.js voor een A4-pagina (595×842 punten, schaal 1) oplevert.
const landscape = { width: 842, height: 595 };
const transforms = {
  0: [1, 0, 0, -1, 0, 842],
  90: [0, 1, 1, 0, 0, 0],
  180: [-1, 0, 0, 1, 595, 0],
  270: [0, -1, -1, 0, 842, 595],
};

/** De vier hoeken van het beeld na draaiing om het ankerpunt (pdf-lib-model). */
function corners(x: number, y: number, w: number, h: number, rotate: number) {
  const angle = (rotate * Math.PI) / 180;
  const along = ([px, py]: [number, number]): [number, number] => [
    x + px * Math.cos(angle) - py * Math.sin(angle),
    y + px * Math.sin(angle) + py * Math.cos(angle),
  ];
  return [
    along([0, 0]),
    along([w, 0]),
    along([0, h]),
    along([w, h]),
  ].map(([px, py]) => [Math.round(px * 100) / 100, Math.round(py * 100) / 100]);
}

describe('pdfRectForMark', () => {
  for (const [angle, transform] of Object.entries(transforms)) {
    it(`legt de handtekening waar de klant klikte op een pagina met /Rotate ${angle}`, () => {
      const view = angle === '0' || angle === '180' ? { width: 595, height: 842 } : landscape;
      const mark = { x: 0.4, y: 0.6, width: 0.25 };
      const rect = pdfRectForMark(transform, view.width, view.height, mark);
      const w = mark.width * view.width;
      const h = w / (600 / 180);

      // De vier schermhoeken van het beeld…
      const u = mark.x * view.width;
      const v = mark.y * view.height;
      const screen = [
        toPdfPoint(transform, u, v),
        toPdfPoint(transform, u + w, v),
        toPdfPoint(transform, u + w, v + h),
        toPdfPoint(transform, u, v + h),
      ].map(([px, py]) => [Math.round(px * 100) / 100, Math.round(py * 100) / 100]);

      // …moeten samenvallen met de hoeken van het geplaatste beeld.
      const placed = corners(rect.x, rect.y, rect.width, rect.height, rect.rotate);
      for (const point of screen) {
        expect(placed).toContainEqual(point);
      }
      expect(rect.width).toBeCloseTo(w, 5);
      expect(rect.height).toBeCloseTo(h, 5);
    });
  }

  it('houdt de handtekening binnen de pagina als hij onderaan wordt gezet', () => {
    const rect = pdfRectForMark(transforms[0], 595, 842, { x: 0.1, y: 0.99, width: 0.3 });
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.y + rect.height).toBeLessThanOrEqual(842);
  });

  it('klemt een absurd brede handtekening binnen de pagina', () => {
    const rect = pdfRectForMark(transforms[0], 595, 842, { x: 0, y: 0.1, width: 4 });
    expect(rect.width).toBeCloseTo(595, 5);
  });
});

describe('signaturesLeft', () => {
  it('telt terug vanaf drie en wordt nooit negatief', () => {
    expect(signaturesLeft(0)).toBe(FREE_SIGNATURES);
    expect(signaturesLeft(2)).toBe(1);
    expect(signaturesLeft(3)).toBe(0);
    expect(signaturesLeft(9)).toBe(0);
    expect(signaturesLeft(-4)).toBe(FREE_SIGNATURES);
  });
});
