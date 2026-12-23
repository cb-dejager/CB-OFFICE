/** DIN 5008 Form B with the CollaBrains scan strip. All values in mm from the top left of the A4 sheet. */
export const FORM_B = {
  page: { width: 210, height: 297 },
  margin: { left: 25, right: 20, bottom: 20 },
  window: { x: 20, y: 45, width: 85, height: 45 },
  noteZone: { top: 45, bottom: 62.7 },
  address: { x: 25, y: 62.7, width: 75, lineHeight: 3.5, maxLines: 4, fontPt: 9.5 },
  /** 11 mm does not fit the 78.5–88.5 strip, so the symbol starts 1 mm higher and keeps 1.5 mm to the window edge. */
  dataMatrix: { x: 20, y: 77.5, size: 11 },
  /** Bars are centred on `centerX`, so bars and quiet zones also stay visible if the sheet slides in the envelope. */
  code128: { zoneX: 34, zoneWidth: 69, centerX: 68, y: 80, height: 6, textBaseline: 88.35, textDigitHeight: 2.2 },
  info: { x: 125, y: 50, width: 65 },
  subjectY: 103.4,
  marks: { fold1: 105, punch: 148.5, fold2: 210 },
} as const;
