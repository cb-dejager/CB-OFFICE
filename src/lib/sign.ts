// Deelbare regels voor "pdf ondertekenen": geen server-imports, zodat de client
// dezelfde getallen gebruikt als de API. Het rekenwerk hieronder is puur en
// wordt in `tests/sign-geometry.test.ts` tegen de vier paginastanden getest.

/** Drie gratis ondertekeningen, anoniem én per account (zie sign-quota.ts). */
export const FREE_SIGNATURES = 3;

/** Het tekenvlak in de handtekening is 600×180 (zie components/InkMark). */
export const MARK_RATIO = 600 / 180;

/** Waar de sleutel in de browser staat voor de anonieme telling. */
export const FREE_STORAGE_KEY = 'office.signatures.free';

export type Quota = {
  /** Actief abonnement: onbeperkt, zonder voetregel. */
  premium: boolean;
  /** Nog gratis te gaan (anoniem: wat de browser zegt, account: wat de server zegt). */
  freeLeft: number;
  /** Gekocht tegoed, in ondertekeningen. */
  credits: number;
  canSign: boolean;
};

/** Eén handtekening op één pagina, in verhoudingen (0–1) van de weergave. */
export type Placement = {
  id: string;
  page: number;
  x: number;
  y: number;
  width: number;
};

export function watermarkText(de: boolean) {
  return de
    ? 'Erstellt mit CollaBrains Office · PDF unterschreiben'
    : 'Gemaakt met CollaBrains Office · pdf ondertekenen';
}

/**
 * De inverse van de pdf.js-viewportmatrix: van schermpunten terug naar
 * pdf-punten (oorsprong linksonder, zoals pdf-lib tekent).
 */
export function toPdfPoint(transform: number[], vx: number, vy: number): [number, number] {
  const [a, b, c, d, e, f] = transform;
  const det = a * d - b * c;
  const x = (d * (vx - e) - c * (vy - f)) / det;
  const y = (-b * (vx - e) + a * (vy - f)) / det;
  return [x, y];
}

/**
 * Zet een handtekening (in weergaveverhoudingen) om naar een rechthoek in
 * pdf-punten plus de draaiing die pdf-lib nodig heeft om hem rechtop te zetten.
 * Werkt voor pagina's met /Rotate 0, 90, 180 en 270.
 */
export function pdfRectForMark(
  transform: number[],
  viewportWidth: number,
  viewportHeight: number,
  mark: { x: number; y: number; width: number },
): { x: number; y: number; width: number; height: number; rotate: number } {
  const w = Math.max(0.02, Math.min(1, mark.width)) * viewportWidth;
  const h = w / MARK_RATIO;
  const u = mark.x * viewportWidth;
  const v = Math.min(mark.y * viewportHeight, Math.max(0, viewportHeight - h));
  const topLeft = toPdfPoint(transform, u, v);
  const topRight = toPdfPoint(transform, u + w, v);
  const bottomLeft = toPdfPoint(transform, u, v + h);

  // Richting van de beeldbreedte in pdf-ruimte bepaalt de draaiing.
  const dx = topRight[0] - topLeft[0];
  const dy = topRight[1] - topLeft[1];
  const vertical = Math.abs(dy) > Math.abs(dx);
  const rotate = vertical ? (dy > 0 ? 90 : 270) : dx > 0 ? 0 : 180;

  const xs = [topLeft[0], topRight[0], bottomLeft[0]];
  const ys = [topLeft[1], topRight[1], bottomLeft[1]];
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);

  // pdf-lib draait om het ankerpunt (linksonder van het beeld) tegen de klok in.
  const anchor: Record<number, [number, number]> = {
    0: [x0, y0],
    90: [x1, y0],
    180: [x1, y1],
    270: [x0, y1],
  };
  const [x, y] = anchor[rotate];
  return { x, y, width: w, height: h, rotate };
}

/** "Nog 2 van 3 gratis" zonder de zin drie keer te typen. */
export function signaturesLeft(used: number) {
  return Math.max(0, FREE_SIGNATURES - Math.max(0, Math.floor(used)));
}
